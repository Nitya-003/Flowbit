import uuid
from datetime import datetime

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_permission
from app.core.errors import AppError
from app.db.session import get_db
from app.modules.audit.models import ActivityLog, OutboxEvent
from app.modules.auth.models import User
from app.modules.projects.models import Project
from app.modules.tasks.key_generator import allocate_next_task_key
from app.modules.tasks.models import Task
from app.modules.workflows.models import Status, Workflow
from app.modules.workspaces.models import Membership

router = APIRouter(
    prefix="/api/v1/workspaces/{workspace_id}/projects/{project_id}/tasks",
    tags=["tasks"],
)


class CreateTaskRequest(BaseModel):
    title: str = Field(min_length=2, max_length=240)
    description: str | None = Field(default=None, max_length=4000)
    priority: str = Field(default="MEDIUM", pattern=r"^(LOW|MEDIUM|HIGH|URGENT)$")
    estimate: int | None = Field(default=None, ge=1, le=40)
    due_at: datetime | None = Field(default=None, alias="dueAt")
    status_id: uuid.UUID | None = Field(default=None, alias="statusId")
    assignee_id: uuid.UUID | None = Field(default=None, alias="assigneeId")

    model_config = ConfigDict(populate_by_name=True)


class BulkCreateTasksRequest(BaseModel):
    tasks: list[CreateTaskRequest] = Field(min_length=1, max_length=20)


class UpdateTaskRequest(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=240)
    description: str | None = Field(default=None, max_length=4000)
    priority: str | None = Field(default=None, pattern=r"^(LOW|MEDIUM|HIGH|URGENT)$")
    estimate: int | None = Field(default=None, ge=1, le=40)
    assignee_id: uuid.UUID | None = Field(default=None, alias="assigneeId")
    due_at: datetime | None = Field(default=None, alias="dueAt")
    status_id: uuid.UUID | None = Field(default=None, alias="statusId")
    expected_version: int = Field(alias="expectedVersion", ge=1)

    model_config = ConfigDict(populate_by_name=True)


class TaskOut(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID = Field(serialization_alias="workspaceId")
    project_id: uuid.UUID = Field(serialization_alias="projectId")
    status_id: uuid.UUID = Field(serialization_alias="statusId")
    assignee_id: uuid.UUID | None = Field(default=None, serialization_alias="assigneeId")
    number: int
    key: str
    title: str
    description: str | None
    priority: str
    estimate: int | None = None
    position: str
    version: int
    due_at: datetime | None = Field(default=None, serialization_alias="dueAt")
    created_at: datetime = Field(serialization_alias="createdAt")

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


@router.get("", response_model=list[TaskOut])
def list_project_tasks(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    _: Membership = Depends(require_permission("task:read")),
    db: Session = Depends(get_db),
) -> list[TaskOut]:
    tasks = db.scalars(
        select(Task)
        .where(
            Task.workspace_id == workspace_id,
            Task.project_id == project_id,
            Task.deleted_at.is_(None),
        )
        .order_by(Task.number.asc())
    ).all()
    return [TaskOut.model_validate(t) for t in tasks]


@router.post("", response_model=TaskOut, status_code=201)
def create_project_task(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    payload: CreateTaskRequest,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("task:create")),
    db: Session = Depends(get_db),
) -> TaskOut:
    project = db.scalar(
        select(Project).where(
            Project.id == project_id,
            Project.workspace_id == workspace_id,
            Project.deleted_at.is_(None),
        )
    )
    if project is None:
        raise AppError(404, "PROJECT_NOT_FOUND", "Project not found in workspace.")

    status_id = payload.status_id
    if status_id is None:
        default_status = db.scalar(
            select(Status)
            .join(Workflow, Workflow.id == Status.workflow_id)
            .where(
                Workflow.workspace_id == workspace_id,
                Workflow.project_id == project_id,
                Workflow.deleted_at.is_(None),
            )
            .order_by(Status.position.asc())
        )
        if default_status is None:
            raise AppError(400, "WORKFLOW_NOT_FOUND", "Project has no workflow statuses.")
        status_id = default_status.id
    else:
        valid_status = db.scalar(
            select(Status)
            .join(Workflow, Workflow.id == Status.workflow_id)
            .where(
                Status.id == status_id,
                Workflow.workspace_id == workspace_id,
                Workflow.project_id == project_id,
            )
        )
        if valid_status is None:
            raise AppError(400, "INVALID_STATUS", "Status does not belong to this project.")

    allocated = allocate_next_task_key(db, workspace_id, project_id)
    task = Task(
        workspace_id=workspace_id,
        project_id=project_id,
        status_id=status_id,
        assignee_id=payload.assignee_id,
        reporter_id=current_user.id,
        number=allocated.number,
        key=allocated.key,
        title=payload.title.strip(),
        description=payload.description.strip() if payload.description else None,
        priority=payload.priority,
        estimate=payload.estimate,
        position=f"a{allocated.number}",
        due_at=payload.due_at,
    )
    db.add(task)
    db.flush()

    db.add(
        ActivityLog(
            workspace_id=workspace_id,
            actor_id=current_user.id,
            entity_type="task",
            entity_id=task.id,
            action="task.created",
            metadata_json={"key": task.key, "title": task.title},
        )
    )
    db.add(
        OutboxEvent(
            workspace_id=workspace_id,
            event_type="task.created",
            aggregate_type="task",
            aggregate_id=task.id,
            payload_json={"key": task.key, "project_id": str(project_id)},
        )
    )
    db.commit()
    db.refresh(task)
    return TaskOut.model_validate(task)


@router.post("/bulk", response_model=list[TaskOut], status_code=201)
def bulk_create_project_tasks(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    payload: BulkCreateTasksRequest,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("task:create")),
    db: Session = Depends(get_db),
) -> list[TaskOut]:
    """Save all approved tasks atomically in a single database transaction."""
    project = db.scalar(
        select(Project).where(
            Project.id == project_id,
            Project.workspace_id == workspace_id,
            Project.deleted_at.is_(None),
        )
    )
    if project is None:
        raise AppError(404, "PROJECT_NOT_FOUND", "Project not found in workspace.")

    default_status = db.scalar(
        select(Status)
        .join(Workflow, Workflow.id == Status.workflow_id)
        .where(
            Workflow.workspace_id == workspace_id,
            Workflow.project_id == project_id,
            Workflow.deleted_at.is_(None),
        )
        .order_by(Status.position.asc())
    )
    if default_status is None:
        raise AppError(400, "WORKFLOW_NOT_FOUND", "Project has no workflow statuses.")

    created_tasks: list[Task] = []
    try:
        for item in payload.tasks:
            status_id = item.status_id or default_status.id
            if item.status_id is not None:
                valid_status = db.scalar(
                    select(Status)
                    .join(Workflow, Workflow.id == Status.workflow_id)
                    .where(
                        Status.id == item.status_id,
                        Workflow.workspace_id == workspace_id,
                        Workflow.project_id == project_id,
                    )
                )
                if valid_status is None:
                    raise AppError(
                        400, "INVALID_STATUS", "Status does not belong to this project."
                    )

            if item.assignee_id is not None:
                member = db.scalar(
                    select(Membership.id).where(
                        Membership.workspace_id == workspace_id,
                        Membership.user_id == item.assignee_id,
                    )
                )
                if member is None:
                    raise AppError(
                        400,
                        "USER_NOT_IN_WORKSPACE",
                        "Assignee is not a member of this workspace.",
                    )

            allocated = allocate_next_task_key(db, workspace_id, project_id)
            task = Task(
                workspace_id=workspace_id,
                project_id=project_id,
                status_id=status_id,
                assignee_id=item.assignee_id,
                reporter_id=current_user.id,
                number=allocated.number,
                key=allocated.key,
                title=item.title.strip(),
                description=item.description.strip() if item.description else None,
                priority=item.priority,
                estimate=item.estimate,
                position=f"a{allocated.number}",
                due_at=item.due_at,
            )
            db.add(task)
            db.flush()
            db.add(
                ActivityLog(
                    workspace_id=workspace_id,
                    actor_id=current_user.id,
                    entity_type="task",
                    entity_id=task.id,
                    action="task.created",
                    metadata_json={"key": task.key, "title": task.title, "source": "ai_breakdown"},
                )
            )
            db.add(
                OutboxEvent(
                    workspace_id=workspace_id,
                    event_type="task.created",
                    aggregate_type="task",
                    aggregate_id=task.id,
                    payload_json={"key": task.key, "project_id": str(project_id)},
                )
            )
            created_tasks.append(task)

        db.commit()
    except Exception:
        db.rollback()
        raise

    for task in created_tasks:
        db.refresh(task)
    return [TaskOut.model_validate(t) for t in created_tasks]


@router.patch("/{task_id}", response_model=TaskOut)
def update_project_task(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    payload: UpdateTaskRequest,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("task:update")),
    db: Session = Depends(get_db),
) -> TaskOut:
    task = db.scalar(
        select(Task).where(
            Task.id == task_id,
            Task.workspace_id == workspace_id,
            Task.project_id == project_id,
            Task.deleted_at.is_(None),
        )
    )
    if task is None:
        raise AppError(404, "TASK_NOT_FOUND", "Task not found in this project.")

    if task.version != payload.expected_version:
        raise AppError(
            409,
            "TASK_VERSION_CONFLICT",
            "The task was updated by another user. Refresh and retry.",
            {"expectedVersion": payload.expected_version, "currentVersion": task.version},
        )

    fields = payload.model_fields_set
    if "title" in fields and payload.title is not None:
        task.title = payload.title.strip()
    if "description" in fields:
        task.description = payload.description.strip() if payload.description else None
    if "priority" in fields and payload.priority is not None:
        task.priority = payload.priority
    if "estimate" in fields:
        task.estimate = payload.estimate
    if "due_at" in fields:
        task.due_at = payload.due_at
    if "assignee_id" in fields:
        if payload.assignee_id is not None:
            member = db.scalar(
                select(Membership.id).where(
                    Membership.workspace_id == workspace_id,
                    Membership.user_id == payload.assignee_id,
                )
            )
            if member is None:
                raise AppError(
                    400,
                    "USER_NOT_IN_WORKSPACE",
                    "Assignee must be an active member of this workspace.",
                )
        task.assignee_id = payload.assignee_id
    if "status_id" in fields and payload.status_id is not None:
        valid_status = db.scalar(
            select(Status)
            .join(Workflow, Workflow.id == Status.workflow_id)
            .where(
                Status.id == payload.status_id,
                Workflow.workspace_id == workspace_id,
                Workflow.project_id == project_id,
            )
        )
        if valid_status is None:
            raise AppError(400, "INVALID_STATUS", "Status does not belong to this project.")
        task.status_id = payload.status_id

    task.version += 1
    db.add(
        ActivityLog(
            workspace_id=workspace_id,
            actor_id=current_user.id,
            entity_type="task",
            entity_id=task.id,
            action="task.updated",
            metadata_json={"key": task.key, "version": task.version},
        )
    )
    db.add(
        OutboxEvent(
            workspace_id=workspace_id,
            event_type="task.updated",
            aggregate_type="task",
            aggregate_id=task.id,
            payload_json={"key": task.key, "version": task.version},
        )
    )
    db.commit()
    db.refresh(task)
    return TaskOut.model_validate(task)
