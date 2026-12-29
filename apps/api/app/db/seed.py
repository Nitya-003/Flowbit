import hashlib
import uuid
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.permissions import WorkspaceRole
from app.db.session import SessionLocal
from app.modules.audit.models import ActivityLog, OutboxEvent
from app.modules.auth.models import User
from app.modules.comments.models import Comment, Mention
from app.modules.files.models import Attachment
from app.modules.notifications.models import Notification
from app.modules.projects.models import Project, ProjectMember
from app.modules.tasks.key_generator import allocate_next_task_key
from app.modules.tasks.models import (
    Label,
    Sprint,
    Subtask,
    Task,
    TaskDependency,
    TaskLabel,
)
from app.modules.workflows.models import Status, Transition, Workflow
from app.modules.workspaces.models import Invitation, Membership, Workspace

_hasher = PasswordHasher()


def seed_demo_workspace(db: Session) -> dict[str, str]:
    """Idempotently seed a complete Flowbit demo workspace."""
    existing_ws = db.scalar(select(Workspace).where(Workspace.slug == "flowbit-demo"))
    if existing_ws is not None:
        return {"workspace_id": str(existing_ws.id), "status": "already_seeded"}

    now = datetime.now(UTC)
    demo_pw_hash = _hasher.hash("FlowbitDemo!2026")

    owner = User(
        email="owner@flowbit.dev",
        name="Ava Patel",
        password_hash=demo_pw_hash,
        email_verified_at=now,
    )
    admin = User(
        email="admin@flowbit.dev",
        name="Marcus Lin",
        password_hash=demo_pw_hash,
        email_verified_at=now,
    )
    member = User(
        email="member@flowbit.dev",
        name="Elena Rostova",
        password_hash=demo_pw_hash,
        email_verified_at=now,
    )
    viewer = User(
        email="viewer@flowbit.dev",
        name="Noah Kim",
        password_hash=demo_pw_hash,
        email_verified_at=now,
    )
    db.add_all([owner, admin, member, viewer])
    db.flush()

    workspace = Workspace(
        name="Flowbit Demo",
        slug="flowbit-demo",
        owner_id=owner.id,
    )
    db.add(workspace)
    db.flush()

    db.add_all(
        [
            Membership(workspace_id=workspace.id, user_id=owner.id, role=WorkspaceRole.OWNER.value),
            Membership(workspace_id=workspace.id, user_id=admin.id, role=WorkspaceRole.ADMIN.value),
            Membership(
                workspace_id=workspace.id, user_id=member.id, role=WorkspaceRole.MEMBER.value
            ),
            Membership(
                workspace_id=workspace.id, user_id=viewer.id, role=WorkspaceRole.VIEWER.value
            ),
        ]
    )

    invite_token = "demo-invite-token-flowbit-2026"
    db.add(
        Invitation(
            workspace_id=workspace.id,
            email="new.engineer@flowbit.dev",
            role=WorkspaceRole.MEMBER.value,
            token_hash=hashlib.sha256(invite_token.encode()).hexdigest(),
            invited_by_id=owner.id,
            expires_at=now + timedelta(days=7),
        )
    )

    project = Project(
        workspace_id=workspace.id,
        key="FLW",
        name="Flowbit Core Platform",
        description="Core authentication, multi-tenant workflows, and real-time board.",
        color="#8B5CF6",
        icon="rocket",
        due_date=now + timedelta(days=21),
        created_by_id=owner.id,
    )
    db.add(project)
    db.flush()

    db.add_all(
        [
            ProjectMember(
                workspace_id=workspace.id,
                project_id=project.id,
                user_id=owner.id,
                role="LEAD",
            ),
            ProjectMember(
                workspace_id=workspace.id,
                project_id=project.id,
                user_id=admin.id,
                role="CONTRIBUTOR",
            ),
            ProjectMember(
                workspace_id=workspace.id,
                project_id=project.id,
                user_id=member.id,
                role="CONTRIBUTOR",
            ),
            ProjectMember(
                workspace_id=workspace.id,
                project_id=project.id,
                user_id=viewer.id,
                role="VIEWER",
            ),
        ]
    )

    workflow = Workflow(
        workspace_id=workspace.id,
        project_id=project.id,
        name="Default Engineering Workflow",
        is_default=True,
    )
    db.add(workflow)
    db.flush()

    st_backlog = Status(
        workspace_id=workspace.id,
        workflow_id=workflow.id,
        name="Backlog",
        slug="backlog",
        category="TODO",
        color="#9A9AA8",
        position="a0",
    )
    st_todo = Status(
        workspace_id=workspace.id,
        workflow_id=workflow.id,
        name="Todo",
        slug="todo",
        category="TODO",
        color="#22D3EE",
        position="a1",
    )
    st_progress = Status(
        workspace_id=workspace.id,
        workflow_id=workflow.id,
        name="In Progress",
        slug="in_progress",
        category="IN_PROGRESS",
        color="#8B5CF6",
        position="a2",
        wip_limit=5,
    )
    st_done = Status(
        workspace_id=workspace.id,
        workflow_id=workflow.id,
        name="Done",
        slug="done",
        category="DONE",
        color="#34D399",
        position="a3",
    )
    db.add_all([st_backlog, st_todo, st_progress, st_done])
    db.flush()

    db.add_all(
        [
            Transition(
                workspace_id=workspace.id,
                workflow_id=workflow.id,
                from_status_id=st_backlog.id,
                to_status_id=st_todo.id,
                name="Prioritize",
            ),
            Transition(
                workspace_id=workspace.id,
                workflow_id=workflow.id,
                from_status_id=st_todo.id,
                to_status_id=st_progress.id,
                name="Start Work",
            ),
            Transition(
                workspace_id=workspace.id,
                workflow_id=workflow.id,
                from_status_id=st_progress.id,
                to_status_id=st_done.id,
                name="Complete",
            ),
        ]
    )

    sprint = Sprint(
        workspace_id=workspace.id,
        project_id=project.id,
        name="Sprint 1 — Foundation",
        goal="Ship auth, RBAC, and project overview.",
        status="ACTIVE",
        starts_at=now - timedelta(days=3),
        ends_at=now + timedelta(days=11),
    )
    db.add(sprint)
    db.flush()

    lbl_security = Label(
        workspace_id=workspace.id, project_id=project.id, name="Security", color="#FB7185"
    )
    lbl_ui = Label(
        workspace_id=workspace.id, project_id=project.id, name="UI", color="#22D3EE"
    )
    db.add_all([lbl_security, lbl_ui])
    db.flush()

    k1 = allocate_next_task_key(db, workspace.id, project.id)
    k2 = allocate_next_task_key(db, workspace.id, project.id)
    k3 = allocate_next_task_key(db, workspace.id, project.id)

    task1 = Task(
        workspace_id=workspace.id,
        project_id=project.id,
        status_id=st_done.id,
        sprint_id=sprint.id,
        assignee_id=owner.id,
        reporter_id=owner.id,
        number=k1.number,
        key=k1.key,
        title="Define dark design system tokens and /design showcase",
        description="Establish CSS variables, Tailwind tokens, and accessible primitives.",
        priority="HIGH",
        position="a0",
        completed_at=now - timedelta(days=1),
    )
    task2 = Task(
        workspace_id=workspace.id,
        project_id=project.id,
        status_id=st_progress.id,
        sprint_id=sprint.id,
        assignee_id=admin.id,
        reporter_id=owner.id,
        number=k2.number,
        key=k2.key,
        title="Implement rotating refresh tokens with reuse detection",
        description="Revoke entire token family if a rotated refresh token is replayed.",
        priority="URGENT",
        position="a0",
        due_at=now + timedelta(days=2),
    )
    task3 = Task(
        workspace_id=workspace.id,
        project_id=project.id,
        status_id=st_todo.id,
        sprint_id=sprint.id,
        assignee_id=member.id,
        reporter_id=admin.id,
        number=k3.number,
        key=k3.key,
        title="Wire workspace switcher and project overview metrics",
        description="Compute live progress, deadlines, and recent activity feed.",
        priority="MEDIUM",
        position="a0",
        due_at=now + timedelta(days=5),
    )
    db.add_all([task1, task2, task3])
    db.flush()

    db.add_all(
        [
            TaskLabel(workspace_id=workspace.id, task_id=task1.id, label_id=lbl_ui.id),
            TaskLabel(workspace_id=workspace.id, task_id=task2.id, label_id=lbl_security.id),
            Subtask(
                workspace_id=workspace.id,
                task_id=task2.id,
                title="Hash refresh tokens with SHA-256 before persistence",
                is_completed=True,
                position="a0",
                assignee_id=admin.id,
            ),
            Subtask(
                workspace_id=workspace.id,
                task_id=task2.id,
                title="Add reuse-detection integration test",
                is_completed=False,
                position="a1",
                assignee_id=admin.id,
            ),
            TaskDependency(
                workspace_id=workspace.id,
                blocker_task_id=task2.id,
                blocked_task_id=task3.id,
                dependency_type="BLOCKS",
            ),
        ]
    )

    comment = Comment(
        workspace_id=workspace.id,
        task_id=task2.id,
        author_id=owner.id,
        body="Hey @Elena Rostova, please verify the CSRF header interceptor once this lands.",
    )
    db.add(comment)
    db.flush()

    db.add(
        Mention(
            workspace_id=workspace.id,
            comment_id=comment.id,
            mentioned_user_id=member.id,
        )
    )
    db.add(
        Attachment(
            workspace_id=workspace.id,
            task_id=task2.id,
            uploaded_by_id=owner.id,
            object_key=f"workspaces/{workspace.id}/tasks/{task2.id}/auth-sequence.pdf",
            filename="auth-sequence.pdf",
            mime_type="application/pdf",
            size_bytes=48210,
            status="READY",
        )
    )

    event_id = uuid.uuid4()
    db.add(
        OutboxEvent(
            id=event_id,
            workspace_id=workspace.id,
            event_type="comment.created",
            aggregate_type="comment",
            aggregate_id=comment.id,
            payload_json={"task_key": task2.key, "mentioned_user_id": str(member.id)},
            processed_at=now,
        )
    )
    db.add(
        Notification(
            workspace_id=workspace.id,
            user_id=member.id,
            type="comment.mention",
            title="You were mentioned on FLW-2",
            body="Ava Patel mentioned you in a comment.",
            payload_json={"task_id": str(task2.id), "task_key": task2.key},
            source_event_id=event_id,
        )
    )
    db.add(
        ActivityLog(
            workspace_id=workspace.id,
            actor_id=owner.id,
            entity_type="project",
            entity_id=project.id,
            action="project.seeded",
            metadata_json={"project_key": project.key},
        )
    )

    db.commit()
    return {"workspace_id": str(workspace.id), "status": "seeded"}


if __name__ == "__main__":
    with SessionLocal() as session:
        result = seed_demo_workspace(session)
        print(result)
