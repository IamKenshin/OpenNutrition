from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture(scope="module")
def schema() -> dict[str, Any]:
    res = TestClient(create_app()).get("/openapi.json")
    assert res.status_code == 200
    body: dict[str, Any] = res.json()
    return body


def responses(schema: dict[str, Any], path: str) -> dict[str, Any]:
    result: dict[str, Any] = schema["paths"][path]["get"]["responses"]
    return result


def ref(response: dict[str, Any]) -> str:
    ref_: str = response["content"]["application/json"]["schema"]["$ref"]
    return ref_.rsplit("/", 1)[-1]


@pytest.mark.parametrize("path", ["/docs", "/redoc"])
def test_docs_pages_are_served(path: str) -> None:
    res = TestClient(create_app()).get(path)
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/html")
    assert "/openapi.json" in res.text


def test_schema_lists_every_route(schema: dict[str, Any]) -> None:
    assert set(schema["paths"]) == {"/health", "/foods", "/foods/{fdc_id}"}


def test_schema_documents_the_real_responses(schema: dict[str, Any]) -> None:
    health = responses(schema, "/health")
    assert {code: ref(r) for code, r in health.items()} == {
        "200": "HealthCheckResult",
        "503": "HealthCheckResult",
    }
    search = responses(schema, "/foods")
    assert {code: ref(r) for code, r in search.items()} == {
        "200": "FoodSearchResult",
        "400": "ErrorResponse",
    }
    detail = responses(schema, "/foods/{fdc_id}")
    assert {code: ref(r) for code, r in detail.items()} == {
        "200": "FoodDetail",
        "400": "ErrorResponse",
        "404": "ErrorResponse",
    }


def test_schema_has_no_fastapi_422(schema: dict[str, Any]) -> None:
    # Invalid input is a 400 in the NestJS error shape, never FastAPI's 422.
    for path_item in schema["paths"].values():
        for operation in path_item.values():
            assert "422" not in operation["responses"]
    assert "HTTPValidationError" not in schema["components"]["schemas"]
    assert "ValidationError" not in schema["components"]["schemas"]


def test_schema_uses_the_json_field_names(schema: dict[str, Any]) -> None:
    schemas = schema["components"]["schemas"]
    assert set(schemas["ErrorResponse"]["properties"]) == {"statusCode", "message", "error"}
    assert "fdcId" in schemas["FoodSummary"]["properties"]
    assert "energyKcal" in schemas["FoodSummary"]["properties"]
    assert "responseTime" in schemas["IndicatorResult"]["properties"]


def test_schema_documents_the_search_limits(schema: dict[str, Any]) -> None:
    params = {p["name"]: p for p in schema["paths"]["/foods"]["get"]["parameters"]}
    assert params["q"]["required"] is True
    assert params["q"]["schema"]["minLength"] == 2
    assert params["limit"]["schema"] == {
        "type": "integer",
        "minimum": 1,
        "maximum": 50,
        "default": 20,
        "title": "Limit",
    }
