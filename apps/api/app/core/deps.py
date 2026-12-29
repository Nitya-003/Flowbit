import uuid
from collections.abc import Callable

from fastapi import Depends, Header, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.core.permissions import has_permission
from app.core.security import constant_time_equals, decode_access_token
from app.db.session import get_db
from app.modules.auth.models import User
from app.modules.workspaces.models import Membership, Workspace

_bearer = HTTPBearer(auto_error=False)

REFRESH_COOKIE_NAME = "flowbit_refresh"
CSRF_COOKIE_NAME = "flowbit_csrf"
OAUTH_STATE_COOKIE_NAME = "flowbit_oauth_state"


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise AppError(401, "UNAUTHORIZED", "Authentication required.")

    claims = decode_access_token(credentials.credentials)
    try:
        user_id = uuid.UUID(claims["sub"])
    except ValueError as exc:
        raise AppError(401, "INVALID_ACCESS_TOKEN", "Malformed subject claim.") from exc

    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise AppError(401, "UNAUTHORIZED", "Authenticated user no longer exists.")
    return user


def require_csrf(
    request: Request,
    x_csrf_token: str | None = Header(default=None, alias="X-CSRF-Token"),
) -> None:
    csrf_cookie = request.cookies.get(CSRF_COOKIE_NAME)
    if not constant_time_equals(csrf_cookie, x_csrf_token):
        raise AppError(403, "CSRF_INVALID", "Invalid or missing CSRF token.")


def get_workspace_membership(
    workspace_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Membership:
    workspace = db.scalar(
        select(Workspace).where(
            Workspace.id == workspace_id,
            Workspace.deleted_at.is_(None),
        )
    )
    if workspace is None:
        raise AppError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.")

    membership = db.scalar(
        select(Membership).where(
            Membership.workspace_id == workspace_id,
            Membership.user_id == current_user.id,
        )
    )
    if membership is None:
        raise AppError(403, "WORKSPACE_ACCESS_DENIED", "You do not have access to this workspace.")
    return membership


def require_permission(permission: str) -> Callable[..., Membership]:
    def _dependency(
        membership: Membership = Depends(get_workspace_membership),
    ) -> Membership:
        if not has_permission(membership.role, permission):
            raise AppError(
                403,
                "PERMISSION_DENIED",
                f"Role '{membership.role}' lacks permission '{permission}'.",
                {"requiredPermission": permission, "role": membership.role},
            )
        return membership

    return _dependency
