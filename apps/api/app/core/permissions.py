import json
from enum import StrEnum
from pathlib import Path


class WorkspaceRole(StrEnum):
    OWNER = "OWNER"
    ADMIN = "ADMIN"
    MEMBER = "MEMBER"
    VIEWER = "VIEWER"


def _load_matrix() -> dict[WorkspaceRole, frozenset[str]]:
    repo_root = Path(__file__).resolve().parents[4]
    matrix_path = repo_root / "packages" / "shared" / "src" / "permission-matrix.json"
    with matrix_path.open("r", encoding="utf-8") as fh:
        raw = json.load(fh)
    return {
        WorkspaceRole(role): frozenset(perms)
        for role, perms in raw["matrix"].items()
    }


ROLE_PERMISSIONS: dict[WorkspaceRole, frozenset[str]] = _load_matrix()


def has_permission(role: WorkspaceRole | str | None, permission: str) -> bool:
    if role is None:
        return False
    try:
        normalized = WorkspaceRole(role)
    except ValueError:
        return False
    return permission in ROLE_PERMISSIONS.get(normalized, frozenset())
