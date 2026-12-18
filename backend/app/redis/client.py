"""The one shared Redis client. It is `None` when `REDIS_URL` is unset, so callers must handle that.

`connect_redis()` runs once in the app lifespan and the client lives on `app.state.redis`.
Inject it with `Depends(get_redis)`, typed `Redis | None`, never by creating a second client.
"""

import logging
import time

from fastapi import Request
from redis import Redis
from redis.exceptions import RedisError

from app.core.config import Settings

logger = logging.getLogger("app.redis")

# Bounds every connect and command, so a dead Redis fails a call instead of hanging it.
SOCKET_TIMEOUT_S = 5.0
MAX_RETRY_DELAY_S = 5.0


def create_redis_client(url: str) -> Redis:
    return Redis.from_url(
        url,
        decode_responses=True,
        socket_connect_timeout=SOCKET_TIMEOUT_S,
        socket_timeout=SOCKET_TIMEOUT_S,
    )


def describe_error(err: BaseException) -> str:
    return str(err).strip() or type(err).__name__


def connect_redis(settings: Settings) -> Redis | None:
    """Create the shared client and wait until Redis answers PING.

    If Redis is down at startup this keeps retrying, so the app does not listen without Redis
    (the same as Postgres). Later outages need no handling here: redis-py opens a new connection
    on the next command once Redis is back.
    """
    if not settings.redis_url:
        logger.warning("REDIS_URL is not set: Redis is disabled.")
        return None

    client = create_redis_client(settings.redis_url)
    delay = 0.5
    reported = False
    while True:
        try:
            client.ping()
        except RedisError as err:
            if not reported:
                logger.error(
                    "Connection error: %s. Retrying until Redis is reachable.", describe_error(err)
                )
                reported = True
            time.sleep(delay)
            delay = min(delay * 2, MAX_RETRY_DELAY_S)
        else:
            logger.info("Connected")
            return client


def get_redis(request: Request) -> Redis | None:
    """FastAPI dependency: the shared client, or `None` when Redis is disabled."""
    client: Redis | None = getattr(request.app.state, "redis", None)
    return client
