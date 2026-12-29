import uuid
from datetime import date, datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

# --- Internal Structured Output Schemas (Validated directly against AI JSON) ---


class AIBreakdownTaskRaw(BaseModel):
    title: str = Field(min_length=2, max_length=240)
    description: str = Field(default="", max_length=2000)
    priority: str = Field(default="MEDIUM", pattern=r"^(LOW|MEDIUM|HIGH|URGENT)$")
    estimate: int | None = Field(default=None, ge=1, le=40)


class AIBreakdownRawOutput(BaseModel):
    tasks: list[AIBreakdownTaskRaw] = Field(min_length=3, max_length=8)


class AISummaryRawOutput(BaseModel):
    summary: str = Field(min_length=10, max_length=2500)
    highlights: list[str] = Field(default_factory=list, max_length=8)
    mentioned_task_keys: list[str] = Field(default_factory=list, alias="mentionedTaskKeys")

    model_config = ConfigDict(populate_by_name=True)


class AICatchUpItemRaw(BaseModel):
    text: str = Field(min_length=3, max_length=500)
    source_comment_id: str = Field(alias="sourceCommentId")

    model_config = ConfigDict(populate_by_name=True)


class AICatchUpActionRaw(BaseModel):
    text: str = Field(min_length=3, max_length=500)
    suggested_title: str = Field(min_length=2, max_length=240, alias="suggestedTitle")
    suggested_priority: str = Field(
        default="MEDIUM",
        pattern=r"^(LOW|MEDIUM|HIGH|URGENT)$",
        alias="suggestedPriority",
    )
    source_comment_id: str = Field(alias="sourceCommentId")

    model_config = ConfigDict(populate_by_name=True)


class AICatchUpRawOutput(BaseModel):
    decisions: list[AICatchUpItemRaw] = Field(default_factory=list)
    open_questions: list[AICatchUpItemRaw] = Field(
        default_factory=list, alias="openQuestions"
    )
    action_items: list[AICatchUpActionRaw] = Field(
        default_factory=list, alias="actionItems"
    )

    model_config = ConfigDict(populate_by_name=True)


class AIRiskReasonRawItem(BaseModel):
    task_key: str = Field(alias="taskKey")
    one_line_reason: str = Field(min_length=5, max_length=180, alias="oneLineReason")

    model_config = ConfigDict(populate_by_name=True)


class AIRiskReasonsRawOutput(BaseModel):
    items: list[AIRiskReasonRawItem] = Field(default_factory=list)


class AIAssigneeWhyRawItem(BaseModel):
    user_id: str = Field(alias="userId")
    why: str = Field(min_length=5, max_length=240)

    model_config = ConfigDict(populate_by_name=True)


class AIAssigneeSuggestionsRawOutput(BaseModel):
    suggestions: list[AIAssigneeWhyRawItem] = Field(default_factory=list)


# --- Public HTTP Request / Response DTOs ---


class BreakdownRequest(BaseModel):
    goal: str = Field(min_length=5, max_length=1000)


class BreakdownTaskDraftOut(BaseModel):
    title: str
    description: str
    priority: str
    estimate: int | None


class BreakdownResponse(BaseModel):
    tasks: list[BreakdownTaskDraftOut]


class SummarizeProjectRequest(BaseModel):
    from_date: date = Field(alias="fromDate")
    to_date: date = Field(alias="toDate")

    model_config = ConfigDict(populate_by_name=True)

    @model_validator(mode="after")
    def validate_range(self) -> "SummarizeProjectRequest":
        if self.from_date > self.to_date:
            raise ValueError("fromDate must be on or before toDate")
        return self


class ProjectFactsCountsOut(BaseModel):
    completed_count: int = Field(serialization_alias="completedCount")
    in_progress_count: int = Field(serialization_alias="inProgressCount")
    overdue_count: int = Field(serialization_alias="overdueCount")
    blocked_count: int = Field(serialization_alias="blockedCount")

    model_config = ConfigDict(populate_by_name=True)


class MentionedTaskLinkOut(BaseModel):
    task_id: uuid.UUID = Field(serialization_alias="taskId")
    key: str
    title: str
    status_name: str = Field(serialization_alias="statusName")

    model_config = ConfigDict(populate_by_name=True)


class SummarizeProjectResponse(BaseModel):
    summary: str
    highlights: list[str]
    counts: ProjectFactsCountsOut
    mentioned_tasks: list[MentionedTaskLinkOut] = Field(serialization_alias="mentionedTasks")
    generated_at: datetime = Field(serialization_alias="generatedAt")

    model_config = ConfigDict(populate_by_name=True)


class CatchUpItemOut(BaseModel):
    text: str
    source_comment_id: uuid.UUID = Field(serialization_alias="sourceCommentId")
    author_name: str = Field(serialization_alias="authorName")
    comment_created_at: datetime = Field(serialization_alias="commentCreatedAt")

    model_config = ConfigDict(populate_by_name=True)


class CatchUpActionItemOut(CatchUpItemOut):
    suggested_title: str = Field(serialization_alias="suggestedTitle")
    suggested_priority: str = Field(serialization_alias="suggestedPriority")

    model_config = ConfigDict(populate_by_name=True)


class CatchUpResponse(BaseModel):
    decisions: list[CatchUpItemOut]
    open_questions: list[CatchUpItemOut] = Field(serialization_alias="openQuestions")
    action_items: list[CatchUpActionItemOut] = Field(serialization_alias="actionItems")
    comment_count: int = Field(serialization_alias="commentCount")
    generated_at: datetime = Field(serialization_alias="generatedAt")

    model_config = ConfigDict(populate_by_name=True)


class RiskTaskOut(BaseModel):
    task_id: uuid.UUID = Field(serialization_alias="taskId")
    key: str
    title: str
    priority: str
    due_at: datetime | None = Field(default=None, serialization_alias="dueAt")
    risk_reasons: list[str] = Field(serialization_alias="riskReasons")
    one_line_reason: str = Field(serialization_alias="oneLineReason")

    model_config = ConfigDict(populate_by_name=True)


class RiskAnalysisResponse(BaseModel):
    tasks: list[RiskTaskOut]
    scanned_count: int = Field(serialization_alias="scannedCount")
    generated_at: datetime = Field(serialization_alias="generatedAt")

    model_config = ConfigDict(populate_by_name=True)


class AssigneeSuggestionOut(BaseModel):
    user_id: uuid.UUID = Field(serialization_alias="userId")
    name: str
    email: str
    open_task_count: int = Field(serialization_alias="openTaskCount")
    open_estimate_points: int = Field(serialization_alias="openEstimatePoints")
    similar_task_keys: list[str] = Field(serialization_alias="similarTaskKeys")
    why: str

    model_config = ConfigDict(populate_by_name=True)


class SuggestAssigneesResponse(BaseModel):
    suggestions: list[AssigneeSuggestionOut]
    auto_assigned: bool = Field(default=False, serialization_alias="autoAssigned")
    generated_at: datetime = Field(serialization_alias="generatedAt")

    model_config = ConfigDict(populate_by_name=True)


class AIRequestLogOut(BaseModel):
    id: uuid.UUID
    feature: str
    provider: str
    model: str
    status: str
    latency_ms: int = Field(serialization_alias="latencyMs")
    prompt_tokens: int | None = Field(default=None, serialization_alias="promptTokens")
    completion_tokens: int | None = Field(default=None, serialization_alias="completionTokens")
    error_code: str | None = Field(default=None, serialization_alias="errorCode")
    created_at: datetime = Field(serialization_alias="createdAt")

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class AIUsageResponse(BaseModel):
    used_today: int = Field(serialization_alias="usedToday")
    daily_cap: int = Field(serialization_alias="dailyCap")
    remaining_today: int = Field(serialization_alias="remainingToday")
    recent_requests: list[AIRequestLogOut] = Field(serialization_alias="recentRequests")

    model_config = ConfigDict(populate_by_name=True)
