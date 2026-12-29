from datetime import UTC, datetime, timedelta

from app.core.email import email_dispatcher
from app.modules.auth.models import EmailVerificationToken, User
from app.modules.auth.models import Session as AuthSession
from app.modules.auth.service import GoogleUserInfo, auth_service
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker


def test_signup_verify_login_logout_flow(client: TestClient, test_db_engine) -> None:
    signup = client.post(
        "/api/v1/auth/signup",
        json={"name": "Ava Patel", "email": "Ava@Flowbit.dev", "password": "StrongPassword!1"},
    )
    assert signup.status_code == 201
    data = signup.json()
    assert data["user"]["email"] == "ava@flowbit.dev"
    assert data["user"]["emailVerifiedAt"] is None
    assert "accessToken" in data

    # Password stored as Argon2id hash, never plaintext
    SessionMaker = sessionmaker(bind=test_db_engine)
    with SessionMaker() as db:
        user = db.scalar(select(User).where(User.email == "ava@flowbit.dev"))
        assert user is not None
        assert user.password_hash is not None
        assert user.password_hash.startswith("$argon2id$")

    # Verification email captured
    verify_emails = [m for m in email_dispatcher.sent if m.kind == "email_verification"]
    assert len(verify_emails) == 1
    token = verify_emails[0].metadata["token"]

    verify_resp = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert verify_resp.status_code == 200
    assert verify_resp.json()["emailVerifiedAt"] is not None

    # Token cannot be reused
    reuse_verify = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert reuse_verify.status_code == 400

    # Login
    login_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "ava@flowbit.dev", "password": "StrongPassword!1"},
    )
    assert login_resp.status_code == 200
    access_token = login_resp.json()["accessToken"]
    csrf_cookie = client.cookies.get("flowbit_csrf")
    assert csrf_cookie is not None

    me_resp = client.get(
        "/api/v1/auth/me", headers={"Authorization": f"Bearer {access_token}"}
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["email"] == "ava@flowbit.dev"

    # Logout requires CSRF
    bad_logout = client.post("/api/v1/auth/logout")
    assert bad_logout.status_code == 403

    good_logout = client.post(
        "/api/v1/auth/logout", headers={"X-CSRF-Token": csrf_cookie}
    )
    assert good_logout.status_code == 200


def test_refresh_token_rotation_and_reuse_detection(
    client: TestClient, test_db_engine
) -> None:
    res = client.post(
        "/api/v1/auth/signup",
        json={"name": "Marcus", "email": "marcus@flowbit.dev", "password": "StrongPassword!1"},
    )
    assert res.status_code == 201
    old_refresh = client.cookies.get("flowbit_refresh")
    old_csrf = client.cookies.get("flowbit_csrf")
    assert old_refresh and old_csrf

    # Refresh without CSRF rejected
    assert client.post("/api/v1/auth/refresh").status_code == 403

    # Valid refresh rotates token
    r1 = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": old_csrf})
    assert r1.status_code == 200
    new_refresh = client.cookies.get("flowbit_refresh")
    new_csrf = client.cookies.get("flowbit_csrf")
    assert new_refresh and new_refresh != old_refresh
    assert new_csrf

    # Replay the old refresh token -> reuse detection revokes whole family
    client.cookies.set("flowbit_refresh", old_refresh)
    replay = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": new_csrf})
    assert replay.status_code == 401
    assert replay.json()["error"]["code"] == "TOKEN_REUSE_DETECTED"

    # Even the previously valid new_refresh token is now revoked
    client.cookies.set("flowbit_refresh", new_refresh)
    after_reuse = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": new_csrf})
    assert after_reuse.status_code == 401

    SessionMaker = sessionmaker(bind=test_db_engine)
    with SessionMaker() as db:
        active_sessions = list(
            db.scalars(select(AuthSession).where(AuthSession.revoked_at.is_(None)))
        )
        assert active_sessions == []


def test_password_reset_revokes_existing_sessions(
    client: TestClient, test_db_engine
) -> None:
    client.post(
        "/api/v1/auth/signup",
        json={"name": "Elena", "email": "elena@flowbit.dev", "password": "OldPassword!1"},
    )
    refresh_cookie = client.cookies.get("flowbit_refresh")
    csrf_cookie = client.cookies.get("flowbit_csrf")
    assert refresh_cookie and csrf_cookie

    forgot = client.post("/api/v1/auth/forgot-password", json={"email": "elena@flowbit.dev"})
    assert forgot.status_code == 200

    reset_emails = [m for m in email_dispatcher.sent if m.kind == "password_reset"]
    assert len(reset_emails) == 1
    reset_token = reset_emails[0].metadata["token"]

    reset_resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": reset_token, "newPassword": "NewPassword!2"},
    )
    assert reset_resp.status_code == 200

    # Prior session was revoked on password reset
    stale_refresh = client.post("/api/v1/auth/refresh", headers={"X-CSRF-Token": csrf_cookie})
    assert stale_refresh.status_code == 401

    # Old password fails, new password works
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "elena@flowbit.dev", "password": "OldPassword!1"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "elena@flowbit.dev", "password": "NewPassword!2"},
        ).status_code
        == 200
    )


def test_expired_email_verification_token_rejected(
    client: TestClient, test_db_engine
) -> None:
    client.post(
        "/api/v1/auth/signup",
        json={"name": "Noah", "email": "noah@flowbit.dev", "password": "StrongPassword!1"},
    )
    verify_sent = [m for m in email_dispatcher.sent if m.kind == "email_verification"]
    token = verify_sent[0].metadata["token"]

    SessionMaker = sessionmaker(bind=test_db_engine)
    with SessionMaker() as db:
        row = db.scalar(select(EmailVerificationToken))
        assert row is not None
        row.expires_at = datetime.now(UTC) - timedelta(minutes=5)
        db.commit()

    resp = client.post("/api/v1/auth/verify-email", json={"token": token})
    assert resp.status_code == 400


def test_google_oauth_callback_and_rate_limiting(client: TestClient) -> None:
    class FakeGoogleClient:
        def exchange_code(self, code: str, code_verifier: str) -> GoogleUserInfo:
            assert code == "auth-code-123"
            assert len(code_verifier) >= 20
            return GoogleUserInfo(
                sub="google-sub-999",
                email="google.user@flowbit.dev",
                name="Google User",
                avatar_url="https://example.com/avatar.png",
                email_verified=True,
            )

    original_client = auth_service.google_client
    auth_service.google_client = FakeGoogleClient()
    try:
        auth_start = client.get("/api/v1/auth/google")
        assert auth_start.status_code == 200
        url = auth_start.json()["authorizationUrl"]
        state = url.split("state=")[1].split("&")[0]

        cb = client.get(f"/api/v1/auth/google/callback?code=auth-code-123&state={state}")
        assert cb.status_code == 200
        assert cb.json()["user"]["email"] == "google.user@flowbit.dev"
        assert cb.json()["user"]["emailVerifiedAt"] is not None
    finally:
        auth_service.google_client = original_client

    # Rate limiter blocks >10 login attempts per minute
    for _ in range(10):
        r = client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@flowbit.dev", "password": "wrong"},
        )
        assert r.status_code == 401
    blocked = client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@flowbit.dev", "password": "wrong"},
    )
    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMITED"


def test_google_oauth_returns_503_when_unconfigured(client: TestClient) -> None:
    resp = client.get("/api/v1/auth/google")
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "GOOGLE_OAUTH_NOT_CONFIGURED"
