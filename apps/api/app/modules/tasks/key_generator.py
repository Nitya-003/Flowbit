import uuid
from dataclasses import dataclass

from sqlalchemy import text
from sqlalchemy.orm import Session


@dataclass(frozen=True)
class AllocatedTaskKey:
    number: int
    key: str


def allocate_next_task_key(
    db: Session,
    workspace_id: uuid.UUID,
    project_id: uuid.UUID,
) -> AllocatedTaskKey:
    """
    Atomically allocate the next sequential task number & readable key (e.g. FLW-12)
    scoped strictly by workspace_id and project_id.
    """
    stmt = text(
        """
        UPDATE projects
        SET next_task_number = next_task_number + 1
        WHERE id = :project_id
          AND workspace_id = :workspace_id
          AND deleted_at IS NULL
        RETURNING key, next_task_number - 1 AS allocated_number
        """
    )
    row = db.execute(
        stmt,
        {
            "project_id": str(project_id),
            "workspace_id": str(workspace_id),
        },
    ).first()

    if row is None:
        raise ValueError("Project not found in workspace or has been deleted")

    project_key = str(row[0])
    allocated_number = int(row[1])
    return AllocatedTaskKey(
        number=allocated_number,
        key=f"{project_key}-{allocated_number}",
    )
