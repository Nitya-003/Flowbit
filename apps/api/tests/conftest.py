from collections.abc import Generator
from pathlib import Path

import pytest
from app.core.email import email_dispatcher
from app.core.security import rate_limiter
from app.db.models import Base
from app.db.session import create_app_engine, get_db
from app.main import create_app
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session, sessionmaker


@pytest.fixture()
def test_db_engine(tmp_path: Path):
    db_path = tmp_path / "test_api.db"
    engine = create_app_engine(f"sqlite:///{db_path.as_posix()}")
    Base.metadata.create_all(bind=engine)
    try:
        yield engine
    finally:
        engine.dispose()


@pytest.fixture()
def client(test_db_engine) -> Generator[TestClient, None, None]:
    TestingSessionLocal = sessionmaker(
        bind=test_db_engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    def override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    email_dispatcher.clear()
    rate_limiter.reset()

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client

    email_dispatcher.clear()
    rate_limiter.reset()
