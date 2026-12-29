import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class SignUpRequest(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class VerifyEmailRequest(BaseModel):
    token: str = Field(min_length=10, max_length=256)


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=10, max_length=256)
    new_password: str = Field(alias="newPassword", min_length=8, max_length=128)

    model_config = ConfigDict(populate_by_name=True)


class UserOut(BaseModel):
    id: uuid.UUID
    email: EmailStr
    name: str
    avatar_url: str | None = Field(default=None, serialization_alias="avatarUrl")
    email_verified_at: datetime | None = Field(
        default=None, serialization_alias="emailVerifiedAt"
    )

    model_config = ConfigDict(from_attributes=True, populate_by_name=True)


class AuthResponse(BaseModel):
    access_token: str = Field(serialization_alias="accessToken")
    user: UserOut

    model_config = ConfigDict(populate_by_name=True)


class MessageResponse(BaseModel):
    message: str


class GoogleAuthorizeResponse(BaseModel):
    authorization_url: str = Field(serialization_alias="authorizationUrl")

    model_config = ConfigDict(populate_by_name=True)
