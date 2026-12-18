from fastapi.testclient import TestClient

from app.main import create_app


def test_unknown_route_is_a_nest_style_404() -> None:
    res = TestClient(create_app()).get("/nope")
    assert res.status_code == 404
    assert res.json() == {"statusCode": 404, "message": "Cannot GET /nope", "error": "Not Found"}


def test_no_docs_or_openapi_routes() -> None:
    client = TestClient(create_app())
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404
