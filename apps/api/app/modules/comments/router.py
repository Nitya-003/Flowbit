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
from app.modules.comments.models import Comment
from app.modules.tasks.models import Task
from app.modules.workspaces.models import Membership

router = APIRouter(
    prefix="/api/v1/workspaces/{workspace_id}/projects/{project_id}/tasks/{task_id}/comments",
    tags=["comments"],
)


class CreateCommentRequest(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    parent_comment_id: uuid.UUID | None = Field(default=None, alias="parentCommentId")

    model_config = ConfigDict(populate_by_name=True)


class CommentOut(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID = Field(serialization_alias="workspaceId")
    task_id: uuid.UUID = Field(serialization_alias="taskId")
    author_id: uuid.UUID = Field(serialization_alias="authorId")
    author_name: str = Field(serialization_alias="authorName")
    parent_comment_id: uuid.UUID | None = Field(
        default=None, serialization_alias="parentCommentId"
    )
    body: str
    created_at: datetime = Field(serialization_alias="createdAt")

    model_config = ConfigDict(populate_by_name=True)


def _assert_task_in_project(
    db: Session, workspace_id: uuid.UUID, project_id: uuid.UUID, task_id: uuid.UUID
) -> Task:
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
    return task


@router.get("", response_model=list[CommentOut])
def list_task_comments(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    _: Membership = Depends(require_permission("comment:read")),
    db: Session = Depends(get_db),
) -> list[CommentOut]:
    _assert_task_in_project(db, workspace_id, project_id, task_id)
    rows = db.execute(
        select(Comment, User.name)
        .join(User, User.id == Comment.author_id)
        .where(
            Comment.workspace_id == workspace_id,
            Comment.task_id == task_id,
            Comment.deleted_at.is_(None),
        )
        .order_by(Comment.created_at.asc())
    ).all()
    return [
        CommentOut(
            id=c.id,
            workspace_id=c.workspace_id,
            task_id=c.task_id,
            author_id=c.author_id,
            author_name=author_name,
            parent_comment_id=c.parent_comment_id,
            body=c.body,
            created_at=c.created_at,
        )
        for c, author_name in rows
    ]


@router.post("", response_model=CommentOut, status_code=201)
def create_task_comment(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    payload: CreateCommentRequest,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("comment:create")),
    db: Session = Depends(get_db),
) -> CommentOut:
    task = _assert_task_in_project(db, workspace_id, project_id, task_id)
    if payload.parent_comment_id is not None:
        parent = db.scalar(
            select(Comment.id).where(
                Comment.id == payload.parent_comment_id,
                Comment.workspace_id == workspace_id,
                Comment.task_id == task_id,
                Comment.deleted_at.is_(None),
            )
        )
        if parent is None:
            raise AppError(404, "PARENT_COMMENT_NOT_FOUND", "Parent comment not found.")

    comment = Comment(
        workspace_id=workspace_id,
        task_id=task_id,
        author_id=current_user.id,
        parent_comment_id=payload.parent_comment_id,
        body=payload.body.strip(),
    )
    db.add(comment)
    db.flush()

    db.add(
        ActivityLog(
            workspace_id=workspace_id,
            actor_id=current_user.id,
            entity_type="task",
            entity_id=task.id,
            action="comment.created",
            metadata_json={"comment_id": str(comment.id), "key": task.key},
        )
    )
    db.add(
        OutboxEvent(
            workspace_id=workspace_id,
            event_type="comment.created",
            aggregate_type="comment",
            aggregate_id=comment.id,
            payload_json={"task_id": str(task.id), "key": task.key},
        )
    )
    db.commit()
    db.refresh(comment)
    return CommentOut(
        id=comment.id,
        workspace_id=comment.workspace_id,
        task_id=comment.task_id,
        author_id=comment.author_id,
        author_name=current_user.name,
        parent_comment_id=comment.parent_comment_id,
        body=comment.body,
        created_at=comment.created_at,
    )
