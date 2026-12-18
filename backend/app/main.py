"""App factory: settings, lifespan (Postgres, Redis), error handlers and routers."""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.errors import install_error_handlers
from app.db.session import get_engine, wait_for_database
from app.foods.router import router as foods_router
from app.health.router import router as health_router
from app.redis.client import connect_redis

logger = logging.getLogger("app")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    engine = get_engine()
    # Don't accept requests until Postgres (and Redis, when configured) are reachable.
    await run_in_threadpool(wait_for_database, engine)
    app.state.redis = await run_in_threadpool(connect_redis, settings)
    logger.info("Backend listening on http://localhost:%d", settings.port)
    try:
        yield
    finally:
        if app.state.redis is not None:
            app.state.redis.close()
        engine.dispose()


def create_app() -> FastAPI:
    # No route prefix and no CORS: in dev the frontend reaches us through Vite's /api proxy.
    # No OpenAPI or docs routes either: the old backend had none, and the API stays the same.
    app = FastAPI(
        title="OpenNutrition API",
        lifespan=lifespan,
        openapi_url=None,
        docs_url=None,
        redoc_url=None,
    )
    app.state.redis = None
    install_error_handlers(app)
    app.include_router(health_router)
    app.include_router(foods_router)
    return app


app = create_app()
