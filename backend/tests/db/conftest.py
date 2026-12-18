"""Fixtures for tests that need a real Postgres.

Each throwaway database is created next to the configured one (DB_* settings, root .env),
migrated with Alembic and dropped afterwards. With no reachable server, or no permission to
create databases, every test in tests/db is skipped rather than failed.
"""

import json
import uuid
from collections.abc import Callable, Iterator
from contextlib import AbstractContextManager, contextmanager
from typing import Any

import pytest
from alembic.config import Config
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session, sessionmaker

from alembic import command
from app.core.config import BACKEND_DIR, get_settings

SAMPLE_FILE = BACKEND_DIR / "tests" / "data" / "foundation_sample.json"

type DatabaseFactory = Callable[[], AbstractContextManager[Engine]]


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    for item in items:
        if "tests/db/" in item.nodeid:
            item.add_marker(pytest.mark.db)


@contextmanager
def run_alembic(engine: Engine) -> Iterator[Config]:
    """An Alembic config that runs on `engine` (one transaction) instead of the settings URL."""
    with engine.begin() as connection:
        cfg = Config(BACKEND_DIR / "alembic.ini")
        cfg.attributes["connection"] = connection
        cfg.attributes["configure_logger"] = False
        yield cfg


@pytest.fixture(scope="session")
def admin_engine() -> Iterator[Engine]:
    url = get_settings().database_url.set(database="postgres")
    engine = create_engine(url, isolation_level="AUTOCOMMIT", connect_args={"connect_timeout": 3})
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except DBAPIError as err:
        engine.dispose()
        pytest.skip(f"Postgres is not reachable at {url.host}:{url.port} ({err.orig})")
    yield engine
    engine.dispose()


@pytest.fixture(scope="session")
def throwaway_database(admin_engine: Engine) -> DatabaseFactory:
    """Creates an empty database for the duration of a `with` block, then drops it."""

    @contextmanager
    def create() -> Iterator[Engine]:
        name = f"{get_settings().db_name}_test_{uuid.uuid4().hex[:8]}"
        try:
            with admin_engine.connect() as conn:
                conn.execute(text(f'CREATE DATABASE "{name}"'))
        except DBAPIError as err:
            pytest.skip(f"cannot create a test database ({err.orig})")
        engine = create_engine(get_settings().database_url.set(database=name))
        try:
            yield engine
        finally:
            engine.dispose()
            with admin_engine.connect() as conn:
                conn.execute(text(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)'))

    return create


@pytest.fixture(scope="session")
def migrated_engine(throwaway_database: DatabaseFactory) -> Iterator[Engine]:
    """A database at Alembic head, shared by the tests of a session."""
    with throwaway_database() as engine:
        with run_alembic(engine) as cfg:
            command.upgrade(cfg, "head")
        yield engine


@pytest.fixture
def db_session(migrated_engine: Engine) -> Iterator[Session]:
    with sessionmaker(bind=migrated_engine)() as session:
        yield session


@pytest.fixture(scope="session")
def sample() -> dict[str, Any]:
    data: dict[str, Any] = json.loads(SAMPLE_FILE.read_text(encoding="utf-8"))
    return data
