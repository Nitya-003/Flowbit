import uuid

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_permission
from app.db.session import get_db
from app.modules.auth.models import User
from app.modules.workspaces.models import Membership
from app.modules.workspaces.schemas import (
    AcceptInvitationRequest,
    CreateInvitationRequest,
    CreateWorkspaceRequest,
    InvitationOut,
    MemberOut,
    UpdateMemberRoleRequest,
    UpdateWorkspaceRequest,
    WorkspaceOut,
)
from app.modules.workspaces.service import workspaces_service

router = APIRouter(prefix="/api/v1", tags=["workspaces"])


@router.get("/workspaces", response_model=list[WorkspaceOut])
def list_workspaces(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WorkspaceOut]:
    return workspaces_service.list_user_workspaces(db, current_user.id)


@router.post("/workspaces", response_model=WorkspaceOut, status_code=201)
def create_workspace(
    payload: CreateWorkspaceRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceOut:
    return workspaces_service.create_workspace(
        db=db,
        user=current_user,
        name=payload.name,
        slug=payload.slug,
    )


@router.get("/workspaces/{workspace_id}", response_model=WorkspaceOut)
def get_workspace(
    workspace_id: uuid.UUID,
    membership: Membership = Depends(require_permission("workspace:read")),
    db: Session = Depends(get_db),
) -> WorkspaceOut:
    return workspaces_service.get_workspace(db, workspace_id, membership)


@router.patch("/workspaces/{workspace_id}", response_model=WorkspaceOut)
def update_workspace(
    workspace_id: uuid.UUID,
    payload: UpdateWorkspaceRequest,
    current_user: User = Depends(get_current_user),
    membership: Membership = Depends(require_permission("workspace:update")),
    db: Session = Depends(get_db),
) -> WorkspaceOut:
    return workspaces_service.update_workspace(
        db=db,
        workspace_id=workspace_id,
        actor=current_user,
        membership=membership,
        name=payload.name,
    )


@router.get("/workspaces/{workspace_id}/members", response_model=list[MemberOut])
def list_members(
    workspace_id: uuid.UUID,
    _: Membership = Depends(require_permission("member:read")),
    db: Session = Depends(get_db),
) -> list[MemberOut]:
    return workspaces_service.list_members(db, workspace_id)


@router.patch(
    "/workspaces/{workspace_id}/members/{target_user_id}",
    response_model=MemberOut,
)
def update_member_role(
    workspace_id: uuid.UUID,
    target_user_id: uuid.UUID,
    payload: UpdateMemberRoleRequest,
    actor_membership: Membership = Depends(require_permission("member:update_role")),
    db: Session = Depends(get_db),
) -> MemberOut:
    return workspaces_service.update_member_role(
        db=db,
        workspace_id=workspace_id,
        actor_membership=actor_membership,
        target_user_id=target_user_id,
        new_role=payload.role,
    )


@router.delete(
    "/workspaces/{workspace_id}/members/{target_user_id}",
    status_code=204,
)
def remove_member(
    workspace_id: uuid.UUID,
    target_user_id: uuid.UUID,
    actor_membership: Membership = Depends(require_permission("member:remove")),
    db: Session = Depends(get_db),
) -> Response:
    workspaces_service.remove_member(
        db=db,
        workspace_id=workspace_id,
        actor_membership=actor_membership,
        target_user_id=target_user_id,
    )
    return Response(status_code=204)


@router.get("/workspaces/{workspace_id}/invitations", response_model=list[InvitationOut])
def list_invitations(
    workspace_id: uuid.UUID,
    _: Membership = Depends(require_permission("member:invite")),
    db: Session = Depends(get_db),
) -> list[InvitationOut]:
    return workspaces_service.list_invitations(db, workspace_id)


@router.post(
    "/workspaces/{workspace_id}/invitations",
    response_model=InvitationOut,
    status_code=201,
)
def create_invitation(
    workspace_id: uuid.UUID,
    payload: CreateInvitationRequest,
    current_user: User = Depends(get_current_user),
    actor_membership: Membership = Depends(require_permission("member:invite")),
    db: Session = Depends(get_db),
) -> InvitationOut:
    return workspaces_service.create_invitation(
        db=db,
        workspace_id=workspace_id,
        actor=current_user,
        actor_membership=actor_membership,
        email=payload.email,
        role=payload.role,
        expires_in_days=payload.expires_in_days,
    )


@router.delete(
    "/workspaces/{workspace_id}/invitations/{invitation_id}",
    response_model=InvitationOut,
)
def revoke_invitation(
    workspace_id: uuid.UUID,
    invitation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("member:invite")),
    db: Session = Depends(get_db),
) -> InvitationOut:
    return workspaces_service.revoke_invitation(
        db=db,
        workspace_id=workspace_id,
        invitation_id=invitation_id,
        actor=current_user,
    )


@router.post("/invitations/accept", response_model=WorkspaceOut)
def accept_invitation(
    payload: AcceptInvitationRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceOut:
    return workspaces_service.accept_invitation(db, current_user, payload.token)
