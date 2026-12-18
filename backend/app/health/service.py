"""Health checks: each indicator runs with a timeout and reports up or down. None of them raise."""

import time
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from dataclasses import dataclass

from redis import Redis
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy import Engine, text

from app.db.session import describe_db_error
from app.health.schemas import HealthCheckResult, IndicatorResult

CHECK_TIMEOUT_S = 1.0

# Checks run here so a hung dependency costs at most CHECK_TIMEOUT_S per request. The engine's
# connect_timeout and the Redis socket timeouts bound how long a stuck worker thread lives on.
_executor = ThreadPoolExecutor(max_workers=8, thread_name_prefix="health")


def describe_error(err: BaseException) -> str:
    return str(err).strip() or type(err).__name__


@dataclass(frozen=True)
class Indicator:
    """A named check. `check` returns on success and raises on failure."""

    key: str
    check: Callable[[], object]
    describe_error: Callable[[BaseException], str] = describe_error


def database_indicator(engine: Engine) -> Indicator:
    def ping() -> None:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))

    return Indicator("database", ping, describe_db_error)


def redis_indicator(client: Redis) -> Indicator:
    def describe(err: BaseException) -> str:
        if isinstance(err, RedisConnectionError):
            return "Redis is not connected"
        return describe_error(err)

    return Indicator("redis", client.ping, describe)


def build_indicators(engine: Engine, redis: Redis | None) -> list[Indicator]:
    """The database always; Redis only when it is configured (REDIS_URL set)."""
    indicators = [database_indicator(engine)]
    if redis is not None:
        indicators.append(redis_indicator(redis))
    return indicators


def run_checks(
    indicators: list[Indicator], timeout_s: float = CHECK_TIMEOUT_S
) -> HealthCheckResult:
    """Runs every indicator in parallel; the overall status is ok only if all are up."""
    started = time.monotonic()
    futures = [(ind, _executor.submit(ind.check)) for ind in indicators]
    details: dict[str, IndicatorResult] = {}
    for ind, future in futures:
        remaining = max(0.0, timeout_s - (time.monotonic() - started))
        try:
            future.result(timeout=remaining)
        except FutureTimeout:
            details[ind.key] = IndicatorResult(
                status="down",
                message=f"timeout of {round(timeout_s * 1000)}ms exceeded",
                response_time=_elapsed_ms(started),
            )
        except Exception as err:
            details[ind.key] = IndicatorResult(
                status="down", message=ind.describe_error(err), response_time=_elapsed_ms(started)
            )
        else:
            details[ind.key] = IndicatorResult(status="up", response_time=_elapsed_ms(started))

    info = {k: v for k, v in details.items() if v.status == "up"}
    error = {k: v for k, v in details.items() if v.status == "down"}
    return HealthCheckResult(
        status="error" if error else "ok", info=info, error=error, details=details
    )


def _elapsed_ms(started: float) -> int:
    return round((time.monotonic() - started) * 1000)
