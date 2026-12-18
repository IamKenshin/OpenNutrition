import pytest

from app.core.config import Settings


def settings_from(monkeypatch: pytest.MonkeyPatch, **env: str) -> Settings:
    """Settings from exactly these variables: no .env file and no inherited environment."""
    for name in ("REDIS_URL", "CACHE_TTL_MS", "CACHE_NAMESPACE", "DB_LOGGING", "DB_HOST"):
        monkeypatch.delenv(name, raising=False)
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    return Settings(_env_file=None)


def test_reads_redis_url_ttl_and_namespace(monkeypatch: pytest.MonkeyPatch) -> None:
    s = settings_from(
        monkeypatch, REDIS_URL="redis://cache:6379", CACHE_TTL_MS="5000", CACHE_NAMESPACE="shop"
    )
    assert (s.redis_url, s.cache_ttl_ms, s.cache_namespace) == ("redis://cache:6379", 5000, "shop")


@pytest.mark.parametrize("url", [None, "", "  "])
def test_redis_is_disabled_when_url_is_unset_or_blank(
    monkeypatch: pytest.MonkeyPatch, url: str | None
) -> None:
    env = {} if url is None else {"REDIS_URL": url}
    assert settings_from(monkeypatch, **env).redis_url is None


@pytest.mark.parametrize("ttl", [None, "soon", "-1", "0"])
def test_missing_or_invalid_ttl_falls_back_to_default(
    monkeypatch: pytest.MonkeyPatch, ttl: str | None
) -> None:
    env = {} if ttl is None else {"CACHE_TTL_MS": ttl}
    assert settings_from(monkeypatch, **env).cache_ttl_ms == 60_000


def test_blank_namespace_falls_back_to_default(monkeypatch: pytest.MonkeyPatch) -> None:
    assert settings_from(monkeypatch).cache_namespace == "nutrition"
    assert settings_from(monkeypatch, CACHE_NAMESPACE=" ").cache_namespace == "nutrition"


@pytest.mark.parametrize(("value", "expected"), [("true", True), ("false", False), ("1", False)])
def test_db_logging_is_on_only_for_true(
    monkeypatch: pytest.MonkeyPatch, value: str, expected: bool
) -> None:
    assert settings_from(monkeypatch, DB_LOGGING=value).db_logging is expected


def test_database_url_uses_psycopg_and_escapes_credentials(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DB_PASSWORD", "p@ss/word")
    url = settings_from(monkeypatch, DB_HOST="db").database_url
    assert url.drivername == "postgresql+psycopg"
    assert (url.host, url.password) == ("db", "p@ss/word")
    assert "p%40ss%2Fword" in url.render_as_string(hide_password=False)
