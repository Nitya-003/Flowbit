import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, require_permission
from app.db.session import get_db
from app.modules.ai.schemas import (
    AIUsageResponse,
    BreakdownRequest,
    BreakdownResponse,
    CatchUpResponse,
    RiskAnalysisResponse,
    SuggestAssigneesResponse,
    SummarizeProjectRequest,
    SummarizeProjectResponse,
)
from app.modules.ai.service import ai_service
from app.modules.auth.models import User
from app.modules.workspaces.models import Membership

router = APIRouter(prefix="/api/v1/workspaces/{workspace_id}", tags=["ai"])


@router.get("/ai/usage", response_model=AIUsageResponse)
def get_ai_usage(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("task:read")),
    db: Session = Depends(get_db),
) -> AIUsageResponse:
    return ai_service.get_usage(db, workspace_id, current_user.id)


@router.post("/projects/{project_id}/ai/breakdown", response_model=BreakdownResponse)
def break_down_project_with_ai(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    payload: BreakdownRequest,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("task:create")),
    db: Session = Depends(get_db),
) -> BreakdownResponse:
    return ai_service.break_down_project(
        db=db,
        workspace_id=workspace_id,
        project_id=project_id,
        user=current_user,
        goal=payload.goal,
    )


@router.post("/projects/{project_id}/ai/summarize", response_model=SummarizeProjectResponse)
def summarize_project_with_ai(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    payload: SummarizeProjectRequest,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("project:read")),
    db: Session = Depends(get_db),
) -> SummarizeProjectResponse:
    return ai_service.summarize_project(
        db=db,
        workspace_id=workspace_id,
        project_id=project_id,
        user=current_user,
        from_date=payload.from_date,
        to_date=payload.to_date,
    )


@router.post(
    "/projects/{project_id}/tasks/{task_id}/ai/catch-up",
    response_model=CatchUpResponse,
)
def catch_up_task_with_ai(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("comment:read")),
    db: Session = Depends(get_db),
) -> CatchUpResponse:
    return ai_service.catch_up_task(
        db=db,
        workspace_id=workspace_id,
        project_id=project_id,
        task_id=task_id,
        user=current_user,
    )


@router.post(
    "/projects/{project_id}/ai/risk-analysis",
    response_model=RiskAnalysisResponse,
)
def analyze_project_risks(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    stale_days: int = Query(default=7, alias="staleDays", ge=1, le=90),
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("project:read")),
    db: Session = Depends(get_db),
) -> RiskAnalysisResponse:
    return ai_service.analyze_project_risks(
        db=db,
        workspace_id=workspace_id,
        project_id=project_id,
        user=current_user,
        stale_days=stale_days,
    )


@router.post(
    "/projects/{project_id}/tasks/{task_id}/ai/suggest-assignees",
    response_model=SuggestAssigneesResponse,
)
def suggest_task_assignees(
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
    task_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    _: Membership = Depends(require_permission("task:read")),
    db: Session = Depends(get_db),
) -> SuggestAssigneesResponse:
    return ai_service.suggest_assignees(
        db=db,
        workspace_id=workspace_id,
        project_id=project_id,
        task_id=task_id,
        user=current_user,
    )
