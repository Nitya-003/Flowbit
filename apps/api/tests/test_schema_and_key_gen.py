from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from alembic import command
from alembic.config import Config
from app.core.config import settings
from app.db.seed import seed_demo_workspace
from app.db.session import create_app_engine
from app.modules.auth.models import User
from app.modules.projects.models import Project
from app.modules.tasks.key_generator import allocate_next_task_key
from app.modules.tasks.models import Task
from app.modules.workflows.models import Status, Workflow
from app.modules.workspaces.models import Membership, Workspace
from sqlalchemy import inspect, select
from sqlalchemy.orm import sessionmaker


def _run_alembic_upgrade(db_path: Path) -> None:
    api_dir = Path(__file__).resolve().parents[1]
    cfg = Config(str(api_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(api_dir / "alembic"))
    prev_url = settings.database_url
    settings.database_url = f"sqlite:///{db_path.as_posix()}"
    try:
        command.upgrade(cfg, "head")
    finally:
        settings.database_url = prev_url


def test_alembic_migration_tables_and_seed(tmp_path: Path) -> None:
    db_path = tmp_path / "migration_test.db"
    _run_alembic_upgrade(db_path)

    engine = create_app_engine(f"sqlite:///{db_path.as_posix()}")
    try:
        table_names = set(inspect(engine).get_table_names())
        expected_tables = {
            "users",
            "sessions",
            "email_verification_tokens",
            "password_reset_tokens",
            "workspaces",
            "memberships",
            "invitations",
            "projects",
            "project_members",
            "workflows",
            "statuses",
            "transitions",
            "tasks",
            "subtasks",
            "task_dependencies",
            "labels",
            "task_labels",
            "sprints",
            "comments",
            "mentions",
            "attachments",
            "notifications",
            "activity_log",
            "outbox_events",
        }
        assert expected_tables.issubset(table_names)

        SessionMaker = sessionmaker(bind=engine, autoflush=False, autocommit=False)
        with SessionMaker() as db:
            first = seed_demo_workspace(db)
            second = seed_demo_workspace(db)
            assert first["status"] == "seeded"
            assert second["status"] == "already_seeded"

            ws = db.scalar(select(Workspace).where(Workspace.slug == "flowbit-demo"))
            assert ws is not None
            task_keys = list(
                db.scalars(select(Task.key).where(Task.workspace_id == ws.id).order_by(Task.number))
            )
            assert task_keys == ["FLW-1", "FLW-2", "FLW-3"]
    finally:
        engine.dispose()


def test_concurrent_task_key_allocation_is_unique(tmp_path: Path) -> None:
    db_path = tmp_path / "concurrent_keys.db"
    _run_alembic_upgrade(db_path)
    engine = create_app_engine(f"sqlite:///{db_path.as_posix()}")
    SessionMaker = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    try:
        with SessionMaker() as db:
            user = User(email="conc@flowbit.dev", name="Concurrent Tester")
            db.add(user)
            db.flush()

            ws = Workspace(name="Conc WS", slug="conc-ws", owner_id=user.id)
            db.add(ws)
            db.flush()
            db.add(Membership(workspace_id=ws.id, user_id=user.id, role="OWNER"))

            project = Project(
                workspace_id=ws.id,
                key="FLW",
                name="Concurrent Project",
                created_by_id=user.id,
            )
            db.add(project)
            db.flush()

            wf = Workflow(workspace_id=ws.id, project_id=project.id, name="Default")
            db.add(wf)
            db.flush()

            status = Status(
                workspace_id=ws.id,
                workflow_id=wf.id,
                name="Todo",
                slug="todo",
                category="TODO",
                position="a0",
            )
            db.add(status)
            db.commit()

            ws_id = ws.id
            proj_id = project.id
            status_id = status.id
            user_id = user.id

        def create_task(idx: int) -> str:
            with SessionMaker() as session:
                allocated = allocate_next_task_key(session, ws_id, proj_id)
                task = Task(
                    workspace_id=ws_id,
                    project_id=proj_id,
                    status_id=status_id,
                    reporter_id=user_id,
                    number=allocated.number,
                    key=allocated.key,
                    title=f"Concurrent task {idx}",
                    position=f"a{idx}",
                )
                session.add(task)
                session.commit()
                return allocated.key

        with ThreadPoolExecutor(max_workers=6) as pool:
            keys = list(pool.map(create_task, range(12)))

        assert len(set(keys)) == 12
        assert set(keys) == {f"FLW-{i}" for i in range(1, 13)}
    finally:
        engine.dispose()
