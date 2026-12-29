import uuid

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_permission
from app.db.session import get_db
from app.modules.auth.models import User
from app.modules.projects.schemas import (
    AddProjectMemberRequest,
    CreateProjectRequest,
    ProjectMemberOut,
    ProjectOut,
    ProjectOverviewOut,
    UpdateProjectRequest,
)
from app.modules.projects.service import projects_service
from app.modules.workspaces.models import Membership

router = APIRouter(
    prefix="/api/v1/workspaces/{workspace_id}/projects",
    tags=["projects"],
)


@router.get("", response_model=list[ProjectOut])
def list_projects(
    workspace_id: uuid.UUID,
    include_archived: bool = Query(default=False, alias="includeArchived"),
    _: Membership = Depends(require_permission("project:read")),
    db: Session = Depends(get_db),
) -> list[ProjectOut]:
    return projects_service.list_projects(db, workspace_id, include_archived)


@router.post("", response_model=ProjectOut, status_code=201)
def create_project(
    workspace_id: uuid.UUID,
    payload: CreateProjectRequest,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("project:create")),
    db: Session = Depends(get_db),
) -> ProjectOut:
    return projects_service.create_project(db, workspace_id, current_user, payload)


@router.get("/{project_id}", response_model=ProjectOut)
def get_project(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    _: Membership = Depends(require_permission("project:read")),
    db: Session = Depends(get_db),
) -> ProjectOut:
    return projects_service.get_project(db, workspace_id, project_id)


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    payload: UpdateProjectRequest,
    current_user: User = Depends(get_current_user),
    membership: Membership = Depends(require_permission("project:update")),
    db: Session = Depends(get_db),
) -> ProjectOut:
    return projects_service.update_project(
        db=db,
        workspace_id=workspace_id,
        project_id=project_id,
        actor=current_user,
        membership=membership,
        data=payload,
    )


@router.get("/{project_id}/overview", response_model=ProjectOverviewOut)
def get_project_overview(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    _: Membership = Depends(require_permission("project:read")),
    db: Session = Depends(get_db),
) -> ProjectOverviewOut:
    return projects_service.get_project_overview(db, workspace_id, project_id)


@router.get("/{project_id}/members", response_model=list[ProjectMemberOut])
def list_project_members(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    _: Membership = Depends(require_permission("project:read")),
    db: Session = Depends(get_db),
) -> list[ProjectMemberOut]:
    return projects_service.list_project_members(db, workspace_id, project_id)


@router.post("/{project_id}/members", response_model=ProjectMemberOut, status_code=201)
def add_project_member(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    payload: AddProjectMemberRequest,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("project:manage_members")),
    db: Session = Depends(get_db),
) -> ProjectMemberOut:
    return projects_service.add_project_member(
        db=db,
        workspace_id=workspace_id,
        project_id=project_id,
        actor=current_user,
        target_user_id=payload.user_id,
        role=payload.role,
    )


@router.delete("/{project_id}/members/{target_user_id}", status_code=204)
def remove_project_member(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    target_user_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("project:manage_members")),
    db: Session = Depends(get_db),
) -> Response:
    projects_service.remove_project_member(
        db=db,
        workspace_id=workspace_id,
        project_id=project_id,
        actor=current_user,
        target_user_id=target_user_id,
    )
    return Response(status_code=204)
