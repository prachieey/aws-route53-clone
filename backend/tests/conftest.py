from __future__ import annotations

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app


@pytest.fixture()
def test_settings(tmp_path: Path) -> Settings:
    db_file = tmp_path / "test_route53.db"
    return Settings(
        app_env="test",
        database_url=f"sqlite:///{db_file}",
        cors_origins="http://localhost:3000",
        pbkdf2_iterations=100_000,
        demo_user_email="demo@route53.local",
        demo_user_password="DemoPassword!123",
        demo_user_name="Demo Admin",
    )


@pytest.fixture()
def client(test_settings: Settings) -> Generator[TestClient, None, None]:
    app = create_app(settings=test_settings)
    with TestClient(app) as test_client:
        yield test_client
