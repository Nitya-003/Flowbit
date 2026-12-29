import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.permissions import WorkspaceRole


class CreateWorkspaceRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    slug: str | None = Field(
        default=None,
        min_length=2,
        max_length=50,
        pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$",
    )


class UpdateWorkspaceRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)


class WorkspaceOut(BaseModel):
    id: uuid.UUID
    name: str
    slug: str
    owner_id: uuid.UUID = Field(serialization_alias="ownerId")
    role: WorkspaceRole
    member_count: int = Field(default=1, serialization_alias="memberCount")
    created_at: datetime = Field(serialization_alias="createdAt")

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class MemberOut(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID = Field(serialization_alias="userId")
    name: str
    email: EmailStr
    avatar_url: str | None = Field(default=None, serialization_alias="avatarUrl")
    role: WorkspaceRole
    joined_at: datetime = Field(serialization_alias="joinedAt")

    model_config = ConfigDict(populate_by_name=True)


class UpdateMemberRoleRequest(BaseModel):
    role: WorkspaceRole


class CreateInvitationRequest(BaseModel):
    email: EmailStr
    role: WorkspaceRole = WorkspaceRole.MEMBER
    expires_in_days: int = Field(default=7, alias="expiresInDays", ge=1, le=30)

    model_config = ConfigDict(populate_by_name=True)


class AcceptInvitationRequest(BaseModel):
    token: str = Field(min_length=10, max_length=256)


class InvitationOut(BaseModel):
    id: uuid.UUID
    workspace_id: uuid.UUID = Field(serialization_alias="workspaceId")
    email: EmailStr
    role: WorkspaceRole
    expires_at: datetime = Field(serialization_alias="expiresAt")
    accepted_at: datetime | None = Field(default=None, serialization_alias="acceptedAt")
    revoked_at: datetime | None = Field(default=None, serialization_alias="revokedAt")
    created_at: datetime = Field(serialization_alias="createdAt")
    status: str

    model_config = ConfigDict(populate_by_name=True)
