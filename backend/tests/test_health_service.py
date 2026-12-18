import time
from unittest.mock import MagicMock

import pytest
from redis.exceptions import ConnectionError as RedisConnectionError
from redis.exceptions import ResponseError
from sqlalchemy.exc import OperationalError

from app.health.service import (
    Indicator,
    build_indicators,
    database_indicator,
    redis_indicator,
    run_checks,
)


def ok() -> None:
    return None


def fail(err: Exception) -> Indicator:
    def check() -> None:
        raise err

    return Indicator("database", check)


def test_ok_when_every_check_passes() -> None:
    result = run_checks([Indicator("database", ok), Indicator("redis", ok)])
    assert result.status == "ok"
    assert result.error == {}
    assert result.info.keys() == result.details.keys() == {"database", "redis"}
    assert result.details["database"].status == "up"


def test_a_failing_check_is_reported_down_not_raised() -> None:
    result = run_checks([fail(OSError("connect ECONNREFUSED")), Indicator("redis", ok)])
    assert result.status == "error"
    assert result.error["database"].message == "connect ECONNREFUSED"
    assert set(result.info) == {"redis"}


def test_a_slow_check_times_out_as_down() -> None:
    result = run_checks([Indicator("database", lambda: time.sleep(0.5))], timeout_s=0.05)
    assert result.error["database"].message == "timeout of 50ms exceeded"


def test_up_results_leave_message_out_of_the_json() -> None:
    details = run_checks([Indicator("database", ok)]).to_json()["details"]
    assert isinstance(details, dict)
    assert details["database"].keys() == {"status", "responseTime"}


def test_skips_redis_when_not_configured() -> None:
    assert [i.key for i in build_indicators(MagicMock(), None)] == ["database"]
    assert [i.key for i in build_indicators(MagicMock(), MagicMock())] == ["database", "redis"]


class TestRedisIndicator:
    def test_up_when_redis_answers_ping(self) -> None:
        client = MagicMock()
        client.ping.return_value = True
        assert run_checks([redis_indicator(client)]).details["redis"].status == "up"
        client.ping.assert_called_once()

    @pytest.mark.parametrize(
        ("err", "message"),
        [
            (RedisConnectionError("Error 111 connecting"), "Redis is not connected"),
            (ResponseError("NOAUTH Authentication required."), "NOAUTH Authentication required."),
        ],
    )
    def test_down_when_ping_fails(self, err: Exception, message: str) -> None:
        client = MagicMock()
        client.ping.side_effect = err
        result = run_checks([redis_indicator(client)])
        assert result.error["redis"].model_dump(exclude_none=True, exclude={"response_time"}) == {
            "status": "down",
            "message": message,
        }


def test_database_errors_show_the_driver_message() -> None:
    engine = MagicMock()
    engine.connect.side_effect = OperationalError(
        "SELECT 1", {}, Exception("connection failed: Connection refused\n\tIs the server running?")
    )
    result = run_checks([database_indicator(engine)])
    assert result.error["database"].message == "connection failed: Connection refused"
