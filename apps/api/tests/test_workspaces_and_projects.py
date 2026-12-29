from datetime import UTC, datetime, timedelta

from app.core.email import email_dispatcher
from app.modules.workflows.models import Status, Workflow
from app.modules.workspaces.models import Invitation
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import sessionmaker


def _signup(client: TestClient, name: str, email: str) -> dict[str, str]:
    resp = client.post(
        "/api/v1/auth/signup",
        json={"name": name, "email": email, "password": "StrongPassword!1"},
    )
    assert resp.status_code == 201
    return {"Authorization": f"Bearer {resp.json()['accessToken']}"}


def test_invitations_expiry_email_mismatch_and_revocation(
    client: TestClient, test_db_engine
) -> None:
    owner_h = _signup(client, "Owner", "owner@flowbit.dev")
    alice_h = _signup(client, "Alice", "alice@flowbit.dev")
    bob_h = _signup(client, "Bob", "bob@flowbit.dev")

    ws = client.post("/api/v1/workspaces", json={"name": "Acme"}, headers=owner_h).json()
    ws_id = ws["id"]

    # Create invitation for Alice
    inv_resp = client.post(
        f"/api/v1/workspaces/{ws_id}/invitations",
        json={"email": "alice@flowbit.dev", "role": "MEMBER", "expiresInDays": 7},
        headers=owner_h,
    )
    assert inv_resp.status_code == 201
    inv_id = inv_resp.json()["id"]
    token = [m for m in email_dispatcher.sent if m.kind == "workspace_invitation"][-1].metadata[
        "token"
    ]

    # Bob cannot accept Alice's invite
    wrong_user = client.post("/api/v1/invitations/accept", json={"token": token}, headers=bob_h)
    assert wrong_user.status_code == 403

    # Expired invite rejected
    SessionMaker = sessionmaker(bind=test_db_engine)
    with SessionMaker() as db:
        inv_row = db.scalar(select(Invitation).where(Invitation.id == inv_id))
        assert inv_row is not None
        inv_row.expires_at = datetime.now(UTC) - timedelta(hours=1)
        db.commit()

    expired_resp = client.post("/api/v1/invitations/accept", json={"token": token}, headers=alice_h)
    assert expired_resp.status_code == 400
    assert expired_resp.json()["error"]["code"] == "INVITATION_EXPIRED"

    # Fresh invite can be revoked before acceptance
    inv2 = client.post(
        f"/api/v1/workspaces/{ws_id}/invitations",
        json={"email": "bob@flowbit.dev", "role": "VIEWER"},
        headers=owner_h,
    ).json()
    token2 = [m for m in email_dispatcher.sent if m.kind == "workspace_invitation"][-1].metadata[
        "token"
    ]
    revoked = client.delete(
        f"/api/v1/workspaces/{ws_id}/invitations/{inv2['id']}",
        headers=owner_h,
    )
    assert revoked.status_code == 200
    assert revoked.json()["status"] == "REVOKED"

    after_revoke = client.post("/api/v1/invitations/accept", json={"token": token2}, headers=bob_h)
    assert after_revoke.status_code == 400


def test_project_lifecycle_and_overview_metrics(
    client: TestClient, test_db_engine
) -> None:
    owner_h = _signup(client, "Owner", "lead@flowbit.dev")
    ws = client.post("/api/v1/workspaces", json={"name": "Product Eng"}, headers=owner_h).json()
    ws_id = ws["id"]

    due_dt = (datetime.now(UTC) + timedelta(days=14)).isoformat()
    proj_resp = client.post(
        f"/api/v1/workspaces/{ws_id}/projects",
        json={
            "name": "Roadmap Q1",
            "key": "RMQ",
            "description": "Deliver multi-tenant workspaces.",
            "color": "#22D3EE",
            "icon": "rocket",
            "dueDate": due_dt,
        },
        headers=owner_h,
    )
    assert proj_resp.status_code == 201
    proj = proj_resp.json()
    proj_id = proj["id"]
    assert proj["key"] == "RMQ"
    assert proj["color"] == "#22D3EE"
    assert proj["icon"] == "rocket"

    # Lookup Done status ID from DB
    SessionMaker = sessionmaker(bind=test_db_engine)
    with SessionMaker() as db:
        done_status = db.scalar(
            select(Status)
            .join(Workflow, Workflow.id == Status.workflow_id)
            .where(Workflow.project_id == proj_id, Status.category == "DONE")
        )
        assert done_status is not None
        done_status_id = str(done_status.id)

    # Create 1 Done task and 1 Todo task with deadline
    t1 = client.post(
        f"/api/v1/workspaces/{ws_id}/projects/{proj_id}/tasks",
        json={"title": "Ship schema", "statusId": done_status_id},
        headers=owner_h,
    )
    assert t1.status_code == 201

    task_due = (datetime.now(UTC) + timedelta(days=3)).isoformat()
    t2 = client.post(
        f"/api/v1/workspaces/{ws_id}/projects/{proj_id}/tasks",
        json={"title": "Verify overview", "priority": "URGENT", "dueAt": task_due},
        headers=owner_h,
    )
    assert t2.status_code == 201

    overview = client.get(
        f"/api/v1/workspaces/{ws_id}/projects/{proj_id}/overview",
        headers=owner_h,
    )
    assert overview.status_code == 200
    body = overview.json()
    assert body["totalTasks"] == 2
    assert body["completedTasks"] == 1
    assert body["completionPercent"] == 50
    assert len(body["upcomingDeadlines"]) == 1
    assert body["upcomingDeadlines"][0]["key"] == "RMQ-2"
    assert len(body["recentActivity"]) >= 3

    # Archive project hides it from default list, shows with includeArchived=true
    archived = client.patch(
        f"/api/v1/workspaces/{ws_id}/projects/{proj_id}",
        json={"archived": True, "name": "Roadmap Q1 Final"},
        headers=owner_h,
    )
    assert archived.status_code == 200
    assert archived.json()["archivedAt"] is not None
    assert client.get(f"/api/v1/workspaces/{ws_id}/projects", headers=owner_h).json() == []
    assert (
        len(
            client.get(
                f"/api/v1/workspaces/{ws_id}/projects?includeArchived=true",
                headers=owner_h,
            ).json()
        )
        == 1
    )
