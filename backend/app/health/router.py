from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from redis import Redis

from app.db.session import get_engine
from app.health.service import Indicator, build_indicators, run_checks
from app.redis.client import get_redis

router = APIRouter(tags=["health"])


def get_indicators(redis: Annotated[Redis | None, Depends(get_redis)]) -> list[Indicator]:
    return build_indicators(get_engine(), redis)


@router.get("/health")
def health(indicators: Annotated[list[Indicator], Depends(get_indicators)]) -> JSONResponse:
    """200 when the database and Redis (if configured) are reachable, 503 otherwise."""
    result = run_checks(indicators)
    return JSONResponse(result.to_json(), status_code=200 if result.status == "ok" else 503)
