import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class CreateProjectRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    key: str = Field(min_length=2, max_length=10, pattern=r"^[A-Za-z][A-Za-z0-9]{1,9}$")
    description: str | None = Field(default=None, max_length=1000)
    color: str = Field(default="#8B5CF6", pattern=r"^#[0-9A-Fa-f]{6}$")
    icon: str = Field(default="layers", min_length=1, max_length=32)
    due_date: datetime | None = Field(default=None, alias="dueDate")

    model_config = ConfigDict(populate_by_name=True)


class UpdateProjectRequest(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=1000)
    color: str | None = Field(default=None, pattern=r"^#[0-9A-Fa-f]{6}$")
    icon: str | None = Field(default=None, min_length=1, max_length=32)
    due_date: datetime | None = Field(default=None, alias="dueDate")
    archived: bool | None = None

    model_config = ConfigDict(populate_by_name=True)


class AddProjectMemberRequest(BaseModel):
    user_id: uuid.UUID = Field(alias="userId")
    role: str = Field(default="CONTRIBUTOR", pattern=r"^(LEAD|CONTRIBUTOR|VIEWER)$")

    model_config = ConfigDict(populate_by_name=True)


class ProjectOut(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID = Field(serialization_alias="workspaceId")
    key: str
    name: str
    description: str | None
    color: str
    icon: str
    due_date: datetime | None = Field(default=None, serialization_alias="dueDate")
    archived_at: datetime | None = Field(default=None, serialization_alias="archivedAt")
    member_count: int = Field(default=0, serialization_alias="memberCount")
    task_count: int = Field(default=0, serialization_alias="taskCount")
    completed_task_count: int = Field(default=0, serialization_alias="completedTaskCount")
    created_at: datetime = Field(serialization_alias="createdAt")
    updated_at: datetime = Field(serialization_alias="updatedAt")

    model_config = ConfigDict(populate_by_name=True)


class ProjectMemberOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID = Field(serialization_alias="userId")
    name: str
    email: str
    avatar_url: str | None = Field(default=None, serialization_alias="avatarUrl")
    role: str
    joined_at: datetime = Field(serialization_alias="joinedAt")

    model_config = ConfigDict(populate_by_name=True)


class StatusBreakdownItem(BaseModel):
    id: uuid.UUID
    name: str
    category: str
    color: str
    count: int


class UpcomingDeadlineItem(BaseModel):
    id: uuid.UUID
    key: str
    title: str
    priority: str
    due_at: datetime = Field(serialization_alias="dueAt")
    status_name: str = Field(serialization_alias="statusName")
    assignee_name: str | None = Field(default=None, serialization_alias="assigneeName")

    model_config = ConfigDict(populate_by_name=True)


class ActivityItem(BaseModel):
    id: uuid.UUID
    action: str
    entity_type: str = Field(serialization_alias="entityType")
    entity_id: uuid.UUID = Field(serialization_alias="entityId")
    actor_name: str | None = Field(default=None, serialization_alias="actorName")
    metadata: dict[str, object]
    created_at: datetime = Field(serialization_alias="createdAt")

    model_config = ConfigDict(populate_by_name=True)


class ProjectOverviewOut(BaseModel):
    project: ProjectOut
    total_tasks: int = Field(serialization_alias="totalTasks")
    completed_tasks: int = Field(serialization_alias="completedTasks")
    in_progress_tasks: int = Field(serialization_alias="inProgressTasks")
    todo_tasks: int = Field(serialization_alias="todoTasks")
    completion_percent: int = Field(serialization_alias="completionPercent")
    status_breakdown: list[StatusBreakdownItem] = Field(serialization_alias="statusBreakdown")
    upcoming_deadlines: list[UpcomingDeadlineItem] = Field(serialization_alias="upcomingDeadlines")
    recent_activity: list[ActivityItem] = Field(serialization_alias="recentActivity")
    members: list[ProjectMemberOut]

    model_config = ConfigDict(populate_by_name=True)
