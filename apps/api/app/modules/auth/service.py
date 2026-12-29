import hashlib
import uuid
from base64 import urlsafe_b64encode
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Protocol
from urllib.parse import urlencode

import httpx
import jwt
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.email import EmailMessage, email_dispatcher
from app.core.errors import AppError
from app.core.security import (
    constant_time_equals,
    create_access_token,
    generate_opaque_token,
    hash_password,
    hash_token,
    verify_password,
)
from app.modules.audit.models import OutboxEvent
from app.modules.auth.models import (
    EmailVerificationToken,
    PasswordResetToken,
    User,
)
from app.modules.auth.models import Session as AuthSession


@dataclass(frozen=True)
class IssuedAuthSession:
    user: User
    access_token: str
    refresh_token: str
    csrf_token: str


@dataclass(frozen=True)
class GoogleUserInfo:
    sub: str
    email: str
    name: str
    avatar_url: str | None
    email_verified: bool


class GoogleOAuthClient(Protocol):
    def exchange_code(self, code: str, code_verifier: str) -> GoogleUserInfo: ...


class HttpxGoogleOAuthClient:
    def exchange_code(self, code: str, code_verifier: str) -> GoogleUserInfo:
        if not settings.google_client_id or not settings.google_client_secret:
            raise AppError(
                503,
                "GOOGLE_OAUTH_NOT_CONFIGURED",
                "Google OAuth credentials are not configured on the server.",
            )

        with httpx.Client(timeout=10.0) as client:
            token_resp = client.post(
                "https://oauth2.googleapis.com/token",
                data={
                    "client_id": settings.google_client_id,
                    "client_secret": settings.google_client_secret,
                    "code": code,
                    "code_verifier": code_verifier,
                    "grant_type": "authorization_code",
                    "redirect_uri": settings.google_redirect_uri,
                },
            )
            if token_resp.status_code != 200:
                raise AppError(
                    401,
                    "GOOGLE_OAUTH_EXCHANGE_FAILED",
                    "Unable to exchange Google authorization code.",
                )
            access_token = token_resp.json().get("access_token")
            if not access_token:
                raise AppError(
                    401,
                    "GOOGLE_OAUTH_EXCHANGE_FAILED",
                    "Google token response did not include an access token.",
                )

            profile_resp = client.get(
                "https://openidconnect.googleapis.com/v1/userinfo",
                headers={"Authorization": f"Bearer {access_token}"},
            )
            if profile_resp.status_code != 200:
                raise AppError(
                    401,
                    "GOOGLE_OAUTH_PROFILE_FAILED",
                    "Unable to retrieve Google user profile.",
                )
            profile = profile_resp.json()
            return GoogleUserInfo(
                sub=str(profile["sub"]),
                email=str(profile["email"]).strip().lower(),
                name=str(profile.get("name") or profile["email"]),
                avatar_url=profile.get("picture"),
                email_verified=bool(profile.get("email_verified", False)),
            )


class AuthService:
    def __init__(self, google_client: GoogleOAuthClient | None = None) -> None:
        self.google_client = google_client or HttpxGoogleOAuthClient()

    def _ensure_utc(self, dt: datetime) -> datetime:
        if dt.tzinfo is None:
            return dt.replace(tzinfo=UTC)
        return dt

    def _issue_session(
        self,
        db: Session,
        user: User,
        user_agent: str | None,
        ip_address: str | None,
        family_id: uuid.UUID | None = None,
    ) -> tuple[AuthSession, IssuedAuthSession]:
        raw_refresh = generate_opaque_token(48)
        csrf_token = generate_opaque_token(24)
        now = datetime.now(UTC)

        auth_session = AuthSession(
            user_id=user.id,
            family_id=family_id or uuid.uuid4(),
            refresh_token_hash=hash_token(raw_refresh),
            expires_at=now + timedelta(days=settings.refresh_token_ttl_days),
            user_agent=user_agent[:512] if user_agent else None,
            ip_address=ip_address[:64] if ip_address else None,
        )
        db.add(auth_session)
        db.flush()

        access_token = create_access_token(user.id, user.email)
        return auth_session, IssuedAuthSession(
            user=user,
            access_token=access_token,
            refresh_token=raw_refresh,
            csrf_token=csrf_token,
        )

    def _create_verification_token(self, db: Session, user: User) -> str:
        raw_token = generate_opaque_token(32)
        db.add(
            EmailVerificationToken(
                user_id=user.id,
                token_hash=hash_token(raw_token),
                expires_at=datetime.now(UTC) + timedelta(hours=24),
            )
        )
        db.flush()
        verify_url = f"{settings.web_origin}/verify-email?token={raw_token}"
        email_dispatcher.send(
            EmailMessage(
                to=user.email,
                subject="Verify your Flowbit email",
                body=f"Verify your email by opening: {verify_url}",
                kind="email_verification",
                metadata={"token": raw_token, "user_id": str(user.id)},
            )
        )
        return raw_token

    def signup(
        self,
        db: Session,
        name: str,
        email: str,
        password: str,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> IssuedAuthSession:
        normalized_email = email.strip().lower()
        existing = db.scalar(select(User).where(User.email == normalized_email))
        if existing is not None:
            raise AppError(
                409,
                "EMAIL_ALREADY_REGISTERED",
                "An account with this email already exists.",
            )

        user = User(
            email=normalized_email,
            name=name.strip(),
            password_hash=hash_password(password),
        )
        db.add(user)
        db.flush()

        self._create_verification_token(db, user)
        _, issued = self._issue_session(db, user, user_agent, ip_address)
        db.add(
            OutboxEvent(
                event_type="auth.user_signed_up",
                aggregate_type="user",
                aggregate_id=user.id,
                payload_json={"email": user.email},
            )
        )
        db.commit()
        return issued

    def verify_email(self, db: Session, raw_token: str) -> User:
        token_hash = hash_token(raw_token)
        record = db.scalar(
            select(EmailVerificationToken).where(
                EmailVerificationToken.token_hash == token_hash
            )
        )
        now = datetime.now(UTC)
        if (
            record is None
            or record.consumed_at is not None
            or self._ensure_utc(record.expires_at) <= now
        ):
            raise AppError(
                400,
                "INVALID_VERIFICATION_TOKEN",
                "Verification link is invalid or has expired.",
            )

        user = db.scalar(select(User).where(User.id == record.user_id))
        if user is None:
            raise AppError(404, "USER_NOT_FOUND", "User account not found.")

        record.consumed_at = now
        if user.email_verified_at is None:
            user.email_verified_at = now
        db.add(
            OutboxEvent(
                event_type="auth.email_verified",
                aggregate_type="user",
                aggregate_id=user.id,
                payload_json={"email": user.email},
            )
        )
        db.commit()
        db.refresh(user)
        return user

    def resend_verification(self, db: Session, user: User) -> None:
        if user.email_verified_at is not None:
            return
        self._create_verification_token(db, user)
        db.commit()

    def login(
        self,
        db: Session,
        email: str,
        password: str,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> IssuedAuthSession:
        normalized_email = email.strip().lower()
        user = db.scalar(select(User).where(User.email == normalized_email))
        if user is None or not verify_password(user.password_hash, password):
            raise AppError(
                401,
                "INVALID_CREDENTIALS",
                "Invalid email or password.",
            )

        _, issued = self._issue_session(db, user, user_agent, ip_address)
        db.add(
            OutboxEvent(
                event_type="auth.user_logged_in",
                aggregate_type="user",
                aggregate_id=user.id,
                payload_json={"email": user.email},
            )
        )
        db.commit()
        return issued

    def refresh(
        self,
        db: Session,
        raw_refresh_token: str | None,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> IssuedAuthSession:
        if not raw_refresh_token:
            raise AppError(401, "REFRESH_TOKEN_MISSING", "Refresh token cookie is missing.")

        token_hash = hash_token(raw_refresh_token)
        session_row = db.scalar(
            select(AuthSession).where(AuthSession.refresh_token_hash == token_hash)
        )
        if session_row is None:
            raise AppError(401, "INVALID_REFRESH_TOKEN", "Invalid refresh token.")

        now = datetime.now(UTC)

        # Reuse detection: token already rotated or revoked -> revoke entire family
        if session_row.revoked_at is not None or session_row.replaced_by_session_id is not None:
            db.execute(
                update(AuthSession)
                .where(
                    AuthSession.family_id == session_row.family_id,
                    AuthSession.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
            db.add(
                OutboxEvent(
                    event_type="auth.token_reuse_detected",
                    aggregate_type="session_family",
                    aggregate_id=session_row.family_id,
                    payload_json={"user_id": str(session_row.user_id)},
                )
            )
            db.commit()
            raise AppError(
                401,
                "TOKEN_REUSE_DETECTED",
                "Refresh token reuse detected. All sessions in this family were revoked.",
            )

        if self._ensure_utc(session_row.expires_at) <= now:
            session_row.revoked_at = now
            db.commit()
            raise AppError(401, "REFRESH_TOKEN_EXPIRED", "Refresh token has expired.")

        user = db.scalar(select(User).where(User.id == session_row.user_id))
        if user is None:
            raise AppError(401, "UNAUTHORIZED", "User account no longer exists.")

        new_session, issued = self._issue_session(
            db,
            user,
            user_agent,
            ip_address,
            family_id=session_row.family_id,
        )
        session_row.revoked_at = now
        session_row.replaced_by_session_id = new_session.id
        db.commit()
        return issued

    def logout(self, db: Session, raw_refresh_token: str | None) -> None:
        if not raw_refresh_token:
            return
        token_hash = hash_token(raw_refresh_token)
        session_row = db.scalar(
            select(AuthSession).where(AuthSession.refresh_token_hash == token_hash)
        )
        if session_row is not None and session_row.revoked_at is None:
            session_row.revoked_at = datetime.now(UTC)
            db.commit()

    def forgot_password(self, db: Session, email: str) -> None:
        normalized_email = email.strip().lower()
        user = db.scalar(select(User).where(User.email == normalized_email))
        if user is None:
            return

        raw_token = generate_opaque_token(32)
        db.add(
            PasswordResetToken(
                user_id=user.id,
                token_hash=hash_token(raw_token),
                expires_at=datetime.now(UTC) + timedelta(hours=1),
            )
        )
        db.flush()

        reset_url = f"{settings.web_origin}/reset-password?token={raw_token}"
        email_dispatcher.send(
            EmailMessage(
                to=user.email,
                subject="Reset your Flowbit password",
                body=f"Reset your password by opening: {reset_url}",
                kind="password_reset",
                metadata={"token": raw_token, "user_id": str(user.id)},
            )
        )
        db.commit()

    def reset_password(self, db: Session, raw_token: str, new_password: str) -> None:
        token_hash = hash_token(raw_token)
        record = db.scalar(
            select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
        )
        now = datetime.now(UTC)
        if (
            record is None
            or record.consumed_at is not None
            or self._ensure_utc(record.expires_at) <= now
        ):
            raise AppError(
                400,
                "INVALID_RESET_TOKEN",
                "Password reset link is invalid or has expired.",
            )

        user = db.scalar(select(User).where(User.id == record.user_id))
        if user is None:
            raise AppError(404, "USER_NOT_FOUND", "User account not found.")

        user.password_hash = hash_password(new_password)
        record.consumed_at = now
        # Revoke all active sessions on password reset
        db.execute(
            update(AuthSession)
            .where(AuthSession.user_id == user.id, AuthSession.revoked_at.is_(None))
            .values(revoked_at=now)
        )
        db.add(
            OutboxEvent(
                event_type="auth.password_reset",
                aggregate_type="user",
                aggregate_id=user.id,
                payload_json={"email": user.email},
            )
        )
        db.commit()

    def build_google_authorize_url(self) -> tuple[str, str]:
        if not settings.google_client_id and isinstance(
            self.google_client, HttpxGoogleOAuthClient
        ):
            raise AppError(
                503,
                "GOOGLE_OAUTH_NOT_CONFIGURED",
                "Google OAuth credentials are not configured on the server.",
            )

        state = generate_opaque_token(24)
        code_verifier = generate_opaque_token(48)
        challenge_digest = hashlib.sha256(code_verifier.encode("ascii")).digest()
        code_challenge = urlsafe_b64encode(challenge_digest).rstrip(b"=").decode("ascii")

        signed_cookie = jwt.encode(
            {
                "state": state,
                "code_verifier": code_verifier,
                "exp": int((datetime.now(UTC) + timedelta(minutes=10)).timestamp()),
            },
            settings.jwt_secret,
            algorithm="HS256",
        )
        params = urlencode(
            {
                "client_id": settings.google_client_id or "flowbit-google-client",
                "redirect_uri": settings.google_redirect_uri,
                "response_type": "code",
                "scope": "openid email profile",
                "state": state,
                "code_challenge": code_challenge,
                "code_challenge_method": "S256",
                "access_type": "offline",
                "prompt": "consent",
            }
        )
        return f"https://accounts.google.com/o/oauth2/v2/auth?{params}", signed_cookie

    def handle_google_callback(
        self,
        db: Session,
        code: str,
        state: str,
        signed_state_cookie: str | None,
        user_agent: str | None = None,
        ip_address: str | None = None,
    ) -> IssuedAuthSession:
        if not signed_state_cookie:
            raise AppError(400, "OAUTH_STATE_MISSING", "OAuth state cookie is missing.")

        try:
            state_payload = jwt.decode(
                signed_state_cookie, settings.jwt_secret, algorithms=["HS256"]
            )
        except jwt.InvalidTokenError as exc:
            raise AppError(400, "OAUTH_STATE_INVALID", "Invalid or expired OAuth state.") from exc

        if not constant_time_equals(str(state_payload.get("state", "")), state):
            raise AppError(400, "OAUTH_STATE_MISMATCH", "OAuth state mismatch.")

        code_verifier = str(state_payload["code_verifier"])
        profile = self.google_client.exchange_code(code, code_verifier)

        now = datetime.now(UTC)
        user = db.scalar(select(User).where(User.google_id == profile.sub))
        if user is None:
            user = db.scalar(select(User).where(User.email == profile.email))
            if user is not None:
                user.google_id = profile.sub
                if profile.email_verified and user.email_verified_at is None:
                    user.email_verified_at = now
                if not user.avatar_url and profile.avatar_url:
                    user.avatar_url = profile.avatar_url
            else:
                user = User(
                    email=profile.email,
                    name=profile.name,
                    google_id=profile.sub,
                    avatar_url=profile.avatar_url,
                    email_verified_at=now if profile.email_verified else None,
                )
                db.add(user)
                db.flush()

        _, issued = self._issue_session(db, user, user_agent, ip_address)
        db.add(
            OutboxEvent(
                event_type="auth.google_login",
                aggregate_type="user",
                aggregate_id=user.id,
                payload_json={"email": user.email},
            )
        )
        db.commit()
        return issued


auth_service = AuthService()
