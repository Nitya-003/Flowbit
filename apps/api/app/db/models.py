"""Import all module models here so Alembic autogenerate discovers every table."""

from app.db.base import Base
from app.modules.ai.models import AIRequest
from app.modules.audit.models import ActivityLog, OutboxEvent
from app.modules.auth.models import (
    EmailVerificationToken,
    PasswordResetToken,
    Session,
    User,
)
from app.modules.comments.models import Comment, Mention
from app.modules.files.models import Attachment
from app.modules.notifications.models import Notification
from app.modules.projects.models import Project, ProjectMember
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

__all__ = [
    "AIRequest",
    "ActivityLog",
    "Attachment",
    "Base",
    "Comment",
    "EmailVerificationToken",
    "Invitation",
    "Label",
    "Membership",
    "Mention",
    "Notification",
    "OutboxEvent",
    "PasswordResetToken",
    "Project",
    "ProjectMember",
    "Session",
    "Sprint",
    "Status",
    "Subtask",
    "Task",
    "TaskDependency",
    "TaskLabel",
    "Transition",
    "User",
    "Workflow",
    "Workspace",
]
