"""Engine and per-request session. Connection settings come only from `Settings.database_url`."""

import logging
import time
from collections.abc import Iterator
from functools import lru_cache

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings

logger = logging.getLogger("app.db")

# Matches TypeORM's defaults in the old backend: 10 tries, 3 s apart, then give up.
STARTUP_ATTEMPTS = 10
STARTUP_RETRY_DELAY_S = 3.0


@lru_cache
def get_engine() -> Engine:
    settings = get_settings()
    return create_engine(
        settings.database_url,
        echo=settings.db_logging,
        pool_pre_ping=True,
        # Fail a connection attempt instead of hanging on an unreachable host.
        connect_args={"connect_timeout": 5},
    )


@lru_cache
def get_sessionmaker() -> sessionmaker[Session]:
    return sessionmaker(bind=get_engine(), expire_on_commit=False)


def get_session() -> Iterator[Session]:
    """FastAPI dependency: one session, and so one transaction, per request.

    Nothing commits it: read-only handlers just close it, which rolls the transaction back.
    Handlers that write must call `session.commit()` themselves.
    """
    with get_sessionmaker()() as session:
        yield session


def describe_db_error(err: BaseException) -> str:
    """The driver's own first line, without SQLAlchemy's wrapper text and links."""
    source = err.orig if isinstance(err, DBAPIError) and err.orig is not None else err
    lines = str(source).strip().splitlines()
    return lines[0] if lines else type(source).__name__


def wait_for_database(
    engine: Engine,
    attempts: int = STARTUP_ATTEMPTS,
    delay_s: float = STARTUP_RETRY_DELAY_S,
) -> None:
    """Block until Postgres answers, so the app never listens without a database."""
    for attempt in range(1, attempts + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception as err:
            if attempt == attempts:
                raise
            logger.error(
                "Unable to connect to the database (%s). Retrying (%d)...",
                describe_db_error(err),
                attempt,
            )
            time.sleep(delay_s)
        else:
            return
