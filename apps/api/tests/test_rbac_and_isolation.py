import json
from pathlib import Path

from app.core.email import email_dispatcher
from app.core.permissions import ROLE_PERMISSIONS, WorkspaceRole
from fastapi.testclient import TestClient


def _signup_and_headers(client: TestClient, name: str, email: str) -> tuple[dict[str, str], str]:
    resp = client.post(
        "/api/v1/auth/signup",
        json={"name": name, "email": email, "password": "StrongPassword!1"},
    )
    assert resp.status_code == 201
    data = resp.json()
    return {"Authorization": f"Bearer {data['accessToken']}"}, data["user"]["id"]


def test_python_permission_matrix_matches_shared_json() -> None:
    repo_root = Path(__file__).resolve().parents[3]
    matrix_file = repo_root / "packages" / "shared" / "src" / "permission-matrix.json"
    with matrix_file.open("r", encoding="utf-8") as fh:
        shared_matrix = json.load(fh)["matrix"]

    for role in WorkspaceRole:
        assert set(ROLE_PERMISSIONS[role]) == set(shared_matrix[role.value])


def test_cross_workspace_tenant_isolation(client: TestClient) -> None:
    headers_a, user_a_id = _signup_and_headers(client, "User A", "a@flowbit.dev")
    headers_b, user_b_id = _signup_and_headers(client, "User B", "b@flowbit.dev")

    # User A creates Workspace A and Project A + Task A
    ws_a = client.post(
        "/api/v1/workspaces", json={"name": "Tenant Alpha"}, headers=headers_a
    ).json()
    ws_a_id = ws_a["id"]
    proj_a = client.post(
        f"/api/v1/workspaces/{ws_a_id}/projects",
        json={"name": "Alpha Core", "key": "ALP"},
        headers=headers_a,
    ).json()
    proj_a_id = proj_a["id"]
    task_a = client.post(
        f"/api/v1/workspaces/{ws_a_id}/projects/{proj_a_id}/tasks",
        json={"title": "Secret Alpha Task"},
        headers=headers_a,
    )
    assert task_a.status_code == 201

    # User B creates Workspace B
    ws_b = client.post("/api/v1/workspaces", json={"name": "Tenant Beta"}, headers=headers_b).json()
    ws_b_id = ws_b["id"]

    # User B only sees Workspace B in /workspaces
    b_list = client.get("/api/v1/workspaces", headers=headers_b).json()
    assert [w["id"] for w in b_list] == [ws_b_id]

    # User B CANNOT read or mutate ANY resource in Workspace A
    assert client.get(f"/api/v1/workspaces/{ws_a_id}", headers=headers_b).status_code == 403
    assert (
        client.patch(
            f"/api/v1/workspaces/{ws_a_id}",
            json={"name": "Hijacked"},
            headers=headers_b,
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/workspaces/{ws_a_id}/members", headers=headers_b).status_code == 403
    assert (
        client.post(
            f"/api/v1/workspaces/{ws_a_id}/invitations",
            json={"email": "hacker@flowbit.dev", "role": "ADMIN"},
            headers=headers_b,
        ).status_code
        == 403
    )
    assert (
        client.get(f"/api/v1/workspaces/{ws_a_id}/projects", headers=headers_b).status_code == 403
    )
    assert (
        client.get(
            f"/api/v1/workspaces/{ws_a_id}/projects/{proj_a_id}/overview",
            headers=headers_b,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/workspaces/{ws_a_id}/projects/{proj_a_id}/tasks",
            json={"title": "Cross-tenant injection"},
            headers=headers_b,
        ).status_code
        == 403
    )

    # Even inside Workspace B, User B cannot pull Workspace A's projectId or userId into Workspace B
    proj_b = client.post(
        f"/api/v1/workspaces/{ws_b_id}/projects",
        json={"name": "Beta Core", "key": "BET"},
        headers=headers_b,
    ).json()
    assert (
        client.get(
            f"/api/v1/workspaces/{ws_b_id}/projects/{proj_a_id}",
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/api/v1/workspaces/{ws_b_id}/projects/{proj_b['id']}/members",
            json={"userId": user_a_id, "role": "CONTRIBUTOR"},
            headers=headers_b,
        ).status_code
        == 400
    )


def test_rbac_permission_matrix_enforcement_across_all_roles(client: TestClient) -> None:
    owner_h, owner_id = _signup_and_headers(client, "Owner", "owner@flowbit.dev")
    admin_h, admin_id = _signup_and_headers(client, "Admin", "admin@flowbit.dev")
    member_h, member_id = _signup_and_headers(client, "Member", "member@flowbit.dev")
    viewer_h, viewer_id = _signup_and_headers(client, "Viewer", "viewer@flowbit.dev")

    ws = client.post("/api/v1/workspaces", json={"name": "RBAC Corp"}, headers=owner_h).json()
    ws_id = ws["id"]

    for email, role, hdrs in [
        ("admin@flowbit.dev", "ADMIN", admin_h),
        ("member@flowbit.dev", "MEMBER", member_h),
        ("viewer@flowbit.dev", "VIEWER", viewer_h),
    ]:
        inv = client.post(
            f"/api/v1/workspaces/{ws_id}/invitations",
            json={"email": email, "role": role},
            headers=owner_h,
        )
        assert inv.status_code == 201
        token = [
            m for m in email_dispatcher.sent if m.kind == "workspace_invitation" and m.to == email
        ][-1].metadata["token"]
        acc = client.post("/api/v1/invitations/accept", json={"token": token}, headers=hdrs)
        assert acc.status_code == 200

    # Admin can create projects & invite members, cannot promote to Owner
    proj = client.post(
        f"/api/v1/workspaces/{ws_id}/projects",
        json={"name": "Core", "key": "COR"},
        headers=admin_h,
    )
    assert proj.status_code == 201
    proj_id = proj.json()["id"]

    assert (
        client.patch(
            f"/api/v1/workspaces/{ws_id}/members/{member_id}",
            json={"role": "OWNER"},
            headers=admin_h,
        ).status_code
        == 403
    )

    # Member can create tasks, CANNOT create projects or invite members
    assert (
        client.post(
            f"/api/v1/workspaces/{ws_id}/projects/{proj_id}/tasks",
            json={"title": "Member task"},
            headers=member_h,
        ).status_code
        == 201
    )
    assert (
        client.post(
            f"/api/v1/workspaces/{ws_id}/projects",
            json={"name": "Forbidden", "key": "FRB"},
            headers=member_h,
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/workspaces/{ws_id}/invitations",
            json={"email": "x@flowbit.dev", "role": "VIEWER"},
            headers=member_h,
        ).status_code
        == 403
    )

    # Viewer can read workspace, projects, overview, and tasks; CANNOT create tasks or mutate
    assert (
        client.get(
            f"/api/v1/workspaces/{ws_id}/projects/{proj_id}/overview",
            headers=viewer_h,
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/v1/workspaces/{ws_id}/projects/{proj_id}/tasks",
            json={"title": "Viewer forbidden task"},
            headers=viewer_h,
        ).status_code
        == 403
    )

    # Last owner cannot be demoted or removed
    assert (
        client.patch(
            f"/api/v1/workspaces/{ws_id}/members/{owner_id}",
            json={"role": "ADMIN"},
            headers=owner_h,
        ).status_code
        == 400
    )
    assert (
        client.delete(
            f"/api/v1/workspaces/{ws_id}/members/{owner_id}",
            headers=owner_h,
        ).status_code
        == 400
    )
