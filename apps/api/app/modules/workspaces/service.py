import re
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.email import EmailMessage, email_dispatcher
from app.core.errors import AppError
from app.core.permissions import WorkspaceRole
from app.core.security import generate_opaque_token, hash_token
from app.modules.audit.models import ActivityLog, OutboxEvent
from app.modules.auth.models import User
from app.modules.workspaces.models import Invitation, Membership, Workspace
from app.modules.workspaces.schemas import (
    InvitationOut,
    MemberOut,
    WorkspaceOut,
)


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")
    return slug[:48] or "workspace"


def _ensure_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt


class WorkspacesService:
    def _unique_slug(self, db: Session, base_slug: str) -> str:
        candidate = base_slug
        suffix = 1
        while db.scalar(select(Workspace.id).where(Workspace.slug == candidate)) is not None:
            suffix += 1
            candidate = f"{base_slug[:42]}-{suffix}"
        return candidate

    def list_user_workspaces(self, db: Session, user_id: uuid.UUID) -> list[WorkspaceOut]:
        rows = db.execute(
            select(Workspace, Membership.role)
            .join(Membership, Membership.workspace_id == Workspace.id)
            .where(
                Membership.user_id == user_id,
                Workspace.deleted_at.is_(None),
            )
            .order_by(Workspace.created_at.asc())
        ).all()

        results: list[WorkspaceOut] = []
        for ws, role in rows:
            count = db.scalar(
                select(func.count(Membership.id)).where(Membership.workspace_id == ws.id)
            ) or 0
            results.append(
                WorkspaceOut(
                    id=ws.id,
                    name=ws.name,
                    slug=ws.slug,
                    owner_id=ws.owner_id,
                    role=WorkspaceRole(role),
                    member_count=int(count),
                    created_at=ws.created_at,
                )
            )
        return results

    def create_workspace(
        self,
        db: Session,
        user: User,
        name: str,
        slug: str | None = None,
    ) -> WorkspaceOut:
        clean_name = name.strip()
        if slug:
            existing = db.scalar(select(Workspace.id).where(Workspace.slug == slug))
            if existing is not None:
                raise AppError(409, "WORKSPACE_SLUG_EXISTS", "Workspace slug is already in use.")
            final_slug = slug
        else:
            final_slug = self._unique_slug(db, _slugify(clean_name))

        workspace = Workspace(
            name=clean_name,
            slug=final_slug,
            owner_id=user.id,
        )
        db.add(workspace)
        db.flush()

        db.add(
            Membership(
                workspace_id=workspace.id,
                user_id=user.id,
                role=WorkspaceRole.OWNER.value,
            )
        )
        db.add(
            ActivityLog(
                workspace_id=workspace.id,
                actor_id=user.id,
                entity_type="workspace",
                entity_id=workspace.id,
                action="workspace.created",
                metadata_json={"name": workspace.name, "slug": workspace.slug},
            )
        )
        db.add(
            OutboxEvent(
                workspace_id=workspace.id,
                event_type="workspace.created",
                aggregate_type="workspace",
                aggregate_id=workspace.id,
                payload_json={"name": workspace.name, "owner_id": str(user.id)},
            )
        )
        db.commit()
        db.refresh(workspace)

        return WorkspaceOut(
            id=workspace.id,
            name=workspace.name,
            slug=workspace.slug,
            owner_id=workspace.owner_id,
            role=WorkspaceRole.OWNER,
            member_count=1,
            created_at=workspace.created_at,
        )

    def get_workspace(
        self, db: Session, workspace_id: uuid.UUID, membership: Membership
    ) -> WorkspaceOut:
        workspace = db.scalar(
            select(Workspace).where(
                Workspace.id == workspace_id,
                Workspace.deleted_at.is_(None),
            )
        )
        if workspace is None:
            raise AppError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.")
        count = db.scalar(
            select(func.count(Membership.id)).where(Membership.workspace_id == workspace_id)
        ) or 0
        return WorkspaceOut(
            id=workspace.id,
            name=workspace.name,
            slug=workspace.slug,
            owner_id=workspace.owner_id,
            role=WorkspaceRole(membership.role),
            member_count=int(count),
            created_at=workspace.created_at,
        )

    def update_workspace(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        actor: User,
        membership: Membership,
        name: str,
    ) -> WorkspaceOut:
        workspace = db.scalar(
            select(Workspace).where(
                Workspace.id == workspace_id,
                Workspace.deleted_at.is_(None),
            )
        )
        if workspace is None:
            raise AppError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.")

        workspace.name = name.strip()
        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor.id,
                entity_type="workspace",
                entity_id=workspace_id,
                action="workspace.updated",
                metadata_json={"name": workspace.name},
            )
        )
        db.commit()
        db.refresh(workspace)
        return self.get_workspace(db, workspace_id, membership)

    def list_members(self, db: Session, workspace_id: uuid.UUID) -> list[MemberOut]:
        rows = db.execute(
            select(Membership, User)
            .join(User, User.id == Membership.user_id)
            .where(Membership.workspace_id == workspace_id)
            .order_by(Membership.created_at.asc())
        ).all()
        return [
            MemberOut(
                id=m.id,
                user_id=u.id,
                name=u.name,
                email=u.email,
                avatar_url=u.avatar_url,
                role=WorkspaceRole(m.role),
                joined_at=m.created_at,
            )
            for m, u in rows
        ]

    def update_member_role(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        actor_membership: Membership,
        target_user_id: uuid.UUID,
        new_role: WorkspaceRole,
    ) -> MemberOut:
        target = db.scalar(
            select(Membership).where(
                Membership.workspace_id == workspace_id,
                Membership.user_id == target_user_id,
            )
        )
        if target is None:
            raise AppError(404, "MEMBER_NOT_FOUND", "Workspace member not found.")

        actor_role = WorkspaceRole(actor_membership.role)
        current_target_role = WorkspaceRole(target.role)

        if (
            current_target_role == WorkspaceRole.OWNER or new_role == WorkspaceRole.OWNER
        ) and actor_role != WorkspaceRole.OWNER:
            raise AppError(
                403,
                "OWNER_REQUIRED",
                "Only workspace owners can assign or modify the Owner role.",
            )

        if current_target_role == WorkspaceRole.OWNER and new_role != WorkspaceRole.OWNER:
            owner_count = db.scalar(
                select(func.count(Membership.id)).where(
                    Membership.workspace_id == workspace_id,
                    Membership.role == WorkspaceRole.OWNER.value,
                )
            ) or 0
            if owner_count <= 1:
                raise AppError(
                    400,
                    "LAST_OWNER_REQUIRED",
                    "A workspace must retain at least one Owner.",
                )

        target.role = new_role.value
        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor_membership.user_id,
                entity_type="membership",
                entity_id=target.id,
                action="member.role_updated",
                metadata_json={"target_user_id": str(target_user_id), "role": new_role.value},
            )
        )
        db.commit()

        user = db.scalar(select(User).where(User.id == target_user_id))
        assert user is not None
        return MemberOut(
            id=target.id,
            user_id=user.id,
            name=user.name,
            email=user.email,
            avatar_url=user.avatar_url,
            role=new_role,
            joined_at=target.created_at,
        )

    def remove_member(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        actor_membership: Membership,
        target_user_id: uuid.UUID,
    ) -> None:
        target = db.scalar(
            select(Membership).where(
                Membership.workspace_id == workspace_id,
                Membership.user_id == target_user_id,
            )
        )
        if target is None:
            raise AppError(404, "MEMBER_NOT_FOUND", "Workspace member not found.")

        if (
            WorkspaceRole(target.role) == WorkspaceRole.OWNER
            and WorkspaceRole(actor_membership.role) != WorkspaceRole.OWNER
        ):
            raise AppError(403, "OWNER_REQUIRED", "Only owners can remove another owner.")

        if WorkspaceRole(target.role) == WorkspaceRole.OWNER:
            owner_count = db.scalar(
                select(func.count(Membership.id)).where(
                    Membership.workspace_id == workspace_id,
                    Membership.role == WorkspaceRole.OWNER.value,
                )
            ) or 0
            if owner_count <= 1:
                raise AppError(
                    400,
                    "LAST_OWNER_REQUIRED",
                    "Cannot remove the last Owner of a workspace.",
                )

        target_id = target.id
        db.delete(target)
        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor_membership.user_id,
                entity_type="membership",
                entity_id=target_id,
                action="member.removed",
                metadata_json={"target_user_id": str(target_user_id)},
            )
        )
        db.commit()

    def _to_invitation_out(self, inv: Invitation) -> InvitationOut:
        now = datetime.now(UTC)
        if inv.revoked_at is not None:
            status = "REVOKED"
        elif inv.accepted_at is not None:
            status = "ACCEPTED"
        elif _ensure_utc(inv.expires_at) <= now:
            status = "EXPIRED"
        else:
            status = "PENDING"
        return InvitationOut(
            id=inv.id,
            workspace_id=inv.workspace_id,
            email=inv.email,
            role=WorkspaceRole(inv.role),
            expires_at=inv.expires_at,
            accepted_at=inv.accepted_at,
            revoked_at=inv.revoked_at,
            created_at=inv.created_at,
            status=status,
        )

    def list_invitations(
        self, db: Session, workspace_id: uuid.UUID
    ) -> list[InvitationOut]:
        invs = db.scalars(
            select(Invitation)
            .where(Invitation.workspace_id == workspace_id)
            .order_by(Invitation.created_at.desc())
        ).all()
        return [self._to_invitation_out(inv) for inv in invs]

    def create_invitation(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        actor: User,
        actor_membership: Membership,
        email: str,
        role: WorkspaceRole,
        expires_in_days: int = 7,
    ) -> InvitationOut:
        if (
            role == WorkspaceRole.OWNER
            and WorkspaceRole(actor_membership.role) != WorkspaceRole.OWNER
        ):
            raise AppError(403, "OWNER_REQUIRED", "Only owners can invite another owner.")

        normalized_email = email.strip().lower()
        existing_member = db.scalar(
            select(Membership.id)
            .join(User, User.id == Membership.user_id)
            .where(
                Membership.workspace_id == workspace_id,
                User.email == normalized_email,
            )
        )
        if existing_member is not None:
            raise AppError(409, "MEMBER_ALREADY_EXISTS", "This user is already a workspace member.")

        workspace = db.scalar(select(Workspace).where(Workspace.id == workspace_id))
        assert workspace is not None

        raw_token = generate_opaque_token(32)
        now = datetime.now(UTC)
        invitation = Invitation(
            workspace_id=workspace_id,
            email=normalized_email,
            role=role.value,
            token_hash=hash_token(raw_token),
            invited_by_id=actor.id,
            expires_at=now + timedelta(days=expires_in_days),
        )
        db.add(invitation)
        db.flush()

        invite_url = f"{settings.web_origin}/accept-invite?token={raw_token}"
        email_dispatcher.send(
            EmailMessage(
                to=normalized_email,
                subject=f"You're invited to {workspace.name} on Flowbit",
                body=f"Accept your invitation: {invite_url}",
                kind="workspace_invitation",
                metadata={
                    "token": raw_token,
                    "workspace_id": str(workspace_id),
                    "role": role.value,
                },
            )
        )
        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor.id,
                entity_type="invitation",
                entity_id=invitation.id,
                action="invitation.created",
                metadata_json={"email": normalized_email, "role": role.value},
            )
        )
        db.add(
            OutboxEvent(
                workspace_id=workspace_id,
                event_type="invitation.created",
                aggregate_type="invitation",
                aggregate_id=invitation.id,
                payload_json={"email": normalized_email, "role": role.value},
            )
        )
        db.commit()
        db.refresh(invitation)
        return self._to_invitation_out(invitation)

    def revoke_invitation(
        self,
        db: Session,
        workspace_id: uuid.UUID,
        invitation_id: uuid.UUID,
        actor: User,
    ) -> InvitationOut:
        invitation = db.scalar(
            select(Invitation).where(
                Invitation.id == invitation_id,
                Invitation.workspace_id == workspace_id,
            )
        )
        if invitation is None:
            raise AppError(404, "INVITATION_NOT_FOUND", "Invitation not found.")
        if invitation.accepted_at is not None:
            raise AppError(
                400,
                "INVITATION_ALREADY_ACCEPTED",
                "Accepted invitations cannot be revoked.",
            )

        invitation.revoked_at = datetime.now(UTC)
        db.add(
            ActivityLog(
                workspace_id=workspace_id,
                actor_id=actor.id,
                entity_type="invitation",
                entity_id=invitation.id,
                action="invitation.revoked",
                metadata_json={"email": invitation.email},
            )
        )
        db.commit()
        db.refresh(invitation)
        return self._to_invitation_out(invitation)

    def accept_invitation(
        self, db: Session, user: User, raw_token: str
    ) -> WorkspaceOut:
        token_hash = hash_token(raw_token)
        invitation = db.scalar(
            select(Invitation).where(Invitation.token_hash == token_hash)
        )
        now = datetime.now(UTC)

        if invitation is None or invitation.revoked_at is not None:
            raise AppError(400, "INVITATION_INVALID", "Invitation is invalid or has been revoked.")
        if invitation.accepted_at is not None:
            raise AppError(
                400,
                "INVITATION_ALREADY_ACCEPTED",
                "Invitation has already been accepted.",
            )
        if _ensure_utc(invitation.expires_at) <= now:
            raise AppError(400, "INVITATION_EXPIRED", "Invitation has expired.")
        if invitation.email.strip().lower() != user.email.strip().lower():
            raise AppError(
                403,
                "INVITATION_EMAIL_MISMATCH",
                "This invitation was issued for a different email address.",
            )

        existing = db.scalar(
            select(Membership).where(
                Membership.workspace_id == invitation.workspace_id,
                Membership.user_id == user.id,
            )
        )
        if existing is None:
            existing = Membership(
                workspace_id=invitation.workspace_id,
                user_id=user.id,
                role=invitation.role,
            )
            db.add(existing)

        invitation.accepted_at = now
        db.add(
            ActivityLog(
                workspace_id=invitation.workspace_id,
                actor_id=user.id,
                entity_type="invitation",
                entity_id=invitation.id,
                action="invitation.accepted",
                metadata_json={"email": user.email, "role": invitation.role},
            )
        )
        db.commit()
        return self.get_workspace(db, invitation.workspace_id, existing)


workspaces_service = WorkspacesService()
