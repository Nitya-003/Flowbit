from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import (
    CSRF_COOKIE_NAME,
    OAUTH_STATE_COOKIE_NAME,
    REFRESH_COOKIE_NAME,
    get_current_user,
    require_csrf,
)
from app.core.security import rate_limiter
from app.db.session import get_db
from app.modules.auth.models import User
from app.modules.auth.schemas import (
    AuthResponse,
    ForgotPasswordRequest,
    GoogleAuthorizeResponse,
    LoginRequest,
    MessageResponse,
    ResetPasswordRequest,
    SignUpRequest,
    UserOut,
    VerifyEmailRequest,
)
from app.modules.auth.service import IssuedAuthSession, auth_service

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _set_auth_cookies(response: Response, issued: IssuedAuthSession) -> None:
    max_age = settings.refresh_token_ttl_days * 24 * 60 * 60
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
        value=issued.refresh_token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/v1/auth",
        max_age=max_age,
    )
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=issued.csrf_token,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/",
        max_age=max_age,
    )


def _clear_auth_cookies(response: Response) -> None:
    response.delete_cookie(key=REFRESH_COOKIE_NAME, path="/api/v1/auth")
    response.delete_cookie(key=CSRF_COOKIE_NAME, path="/")


@router.post("/signup", response_model=AuthResponse, status_code=201)
def signup(
    payload: SignUpRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    rate_limiter.check(f"auth:signup:{_client_ip(request)}", limit=10, window_seconds=60)
    issued = auth_service.signup(
        db=db,
        name=payload.name,
        email=payload.email,
        password=payload.password,
        user_agent=request.headers.get("user-agent"),
        ip_address=_client_ip(request),
    )
    _set_auth_cookies(response, issued)
    return AuthResponse(
        access_token=issued.access_token,
        user=UserOut.model_validate(issued.user),
    )


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    ip = _client_ip(request)
    rate_limiter.check(f"auth:login:{ip}:{payload.email.lower()}", limit=10, window_seconds=60)
    issued = auth_service.login(
        db=db,
        email=payload.email,
        password=payload.password,
        user_agent=request.headers.get("user-agent"),
        ip_address=ip,
    )
    _set_auth_cookies(response, issued)
    return AuthResponse(
        access_token=issued.access_token,
        user=UserOut.model_validate(issued.user),
    )


@router.post("/refresh", response_model=AuthResponse)
def refresh(
    request: Request,
    response: Response,
    _: None = Depends(require_csrf),
    db: Session = Depends(get_db),
) -> AuthResponse:
    rate_limiter.check(f"auth:refresh:{_client_ip(request)}", limit=30, window_seconds=60)
    issued = auth_service.refresh(
        db=db,
        raw_refresh_token=request.cookies.get(REFRESH_COOKIE_NAME),
        user_agent=request.headers.get("user-agent"),
        ip_address=_client_ip(request),
    )
    _set_auth_cookies(response, issued)
    return AuthResponse(
        access_token=issued.access_token,
        user=UserOut.model_validate(issued.user),
    )


@router.post("/logout", response_model=MessageResponse)
def logout(
    request: Request,
    response: Response,
    _: None = Depends(require_csrf),
    db: Session = Depends(get_db),
) -> MessageResponse:
    auth_service.logout(db, request.cookies.get(REFRESH_COOKIE_NAME))
    _clear_auth_cookies(response)
    return MessageResponse(message="Logged out successfully.")


@router.post("/verify-email", response_model=UserOut)
def verify_email(
    payload: VerifyEmailRequest,
    db: Session = Depends(get_db),
) -> UserOut:
    user = auth_service.verify_email(db, payload.token)
    return UserOut.model_validate(user)


@router.post("/resend-verification", response_model=MessageResponse)
def resend_verification(
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    rate_limiter.check(
        f"auth:resend:{current_user.id}:{_client_ip(request)}",
        limit=5,
        window_seconds=60,
    )
    auth_service.resend_verification(db, current_user)
    return MessageResponse(message="Verification email sent if address was unverified.")


@router.post("/forgot-password", response_model=MessageResponse)
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    rate_limiter.check(f"auth:forgot:{_client_ip(request)}", limit=5, window_seconds=60)
    auth_service.forgot_password(db, payload.email)
    return MessageResponse(
        message="If an account exists for that email, a password reset link has been sent."
    )


@router.post("/reset-password", response_model=MessageResponse)
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> MessageResponse:
    rate_limiter.check(f"auth:reset:{_client_ip(request)}", limit=10, window_seconds=60)
    auth_service.reset_password(db, payload.token, payload.new_password)
    return MessageResponse(message="Password has been reset successfully.")


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current_user)


@router.get("/google", response_model=GoogleAuthorizeResponse)
def google_authorize(
    response: Response,
    redirect: bool = Query(default=False),
) -> GoogleAuthorizeResponse | RedirectResponse:
    auth_url, signed_state = auth_service.build_google_authorize_url()
    if redirect:
        redirect_resp = RedirectResponse(url=auth_url, status_code=302)
        redirect_resp.set_cookie(
            key=OAUTH_STATE_COOKIE_NAME,
            value=signed_state,
            httponly=True,
            secure=settings.cookie_secure,
            samesite="lax",
            path="/api/v1/auth",
            max_age=600,
        )
        return redirect_resp

    response.set_cookie(
        key=OAUTH_STATE_COOKIE_NAME,
        value=signed_state,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api/v1/auth",
        max_age=600,
    )
    return GoogleAuthorizeResponse(authorization_url=auth_url)


@router.get("/google/callback", response_model=AuthResponse)
def google_callback(
    code: str,
    state: str,
    request: Request,
    response: Response,
    mode: str = Query(default="json"),
    db: Session = Depends(get_db),
) -> AuthResponse | RedirectResponse:
    issued = auth_service.handle_google_callback(
        db=db,
        code=code,
        state=state,
        signed_state_cookie=request.cookies.get(OAUTH_STATE_COOKIE_NAME),
        user_agent=request.headers.get("user-agent"),
        ip_address=_client_ip(request),
    )
    if mode == "redirect":
        redirect_resp = RedirectResponse(
            url=f"{settings.web_origin}/auth/google/callback?status=ok",
            status_code=302,
        )
        redirect_resp.delete_cookie(key=OAUTH_STATE_COOKIE_NAME, path="/api/v1/auth")
        _set_auth_cookies(redirect_resp, issued)
        return redirect_resp

    response.delete_cookie(key=OAUTH_STATE_COOKIE_NAME, path="/api/v1/auth")
    _set_auth_cookies(response, issued)
    return AuthResponse(
        access_token=issued.access_token,
        user=UserOut.model_validate(issued.user),
    )
