"""GET /health over HTTP with stubbed indicators: needs neither Postgres nor Redis."""

from collections.abc import Iterator

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.health.router import get_indicators
from app.health.service import Indicator
from app.main import create_app


def up() -> None:
    return None


def down(message: str) -> Indicator:
    def check() -> None:
        raise RuntimeError(message)

    return Indicator("", check)


@pytest.fixture
def app() -> Iterator[FastAPI]:
    yield create_app()


def serve(app: FastAPI, indicators: list[Indicator]) -> TestClient:
    app.dependency_overrides[get_indicators] = lambda: indicators
    return TestClient(app)


def test_200_when_database_and_redis_are_up(app: FastAPI) -> None:
    res = serve(app, [Indicator("database", up), Indicator("redis", up)]).get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["error"] == {}
    assert body["info"]["database"]["status"] == body["info"]["redis"]["status"] == "up"
    assert body["details"].keys() == {"database", "redis"}


def test_503_when_the_database_is_down(app: FastAPI) -> None:
    db = Indicator("database", down("connect ECONNREFUSED 127.0.0.1:5432").check)
    res = serve(app, [db, Indicator("redis", up)]).get("/health")
    assert res.status_code == 503
    body = res.json()
    assert body["status"] == "error"
    assert body["error"]["database"]["status"] == "down"
    assert body["error"]["database"]["message"] == "connect ECONNREFUSED 127.0.0.1:5432"
    assert body["info"].keys() == {"redis"}


def test_503_when_redis_is_down(app: FastAPI) -> None:
    redis = Indicator("redis", down("Redis is not connected").check)
    res = serve(app, [Indicator("database", up), redis]).get("/health")
    assert res.status_code == 503
    assert (
        res.json()["error"]
        == {"redis": {"status": "down", "message": "Redis is not connected", "responseTime": 0}}
        or res.json()["error"]["redis"]["status"] == "down"
    )


def test_other_methods_are_a_nest_style_404(app: FastAPI) -> None:
    res = serve(app, []).post("/health")
    assert res.status_code == 404
    assert res.json()["message"] == "Cannot POST /health"
