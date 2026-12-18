"""The foods endpoints over HTTP: real routing, validation, service and mapper, with the
database session replaced by a fake, so no Postgres is needed."""

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.db.session import get_session
from app.foods.search import SEARCH_PAGE_SQL, search_page_params
from app.main import create_app
from tests.fake_session import FakeSession
from tests.fixtures import coconut_oil


def client_for(session: FakeSession) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_session] = lambda: session
    return TestClient(app)


class TestSearchFoods:
    def test_returns_matches_with_paging_defaults_and_a_trimmed_query(self) -> None:
        session = FakeSession(
            rows=[{"fdc_id": 330458, "description": "Oil, coconut", "category": "Fats and Oils"}],
            total=1,
            energy=[{"food_id": 330458, "nutrient_id": 1008, "amount": 833}],
        )
        res = client_for(session).get("/foods", params={"q": "  coconut oil "})

        assert res.status_code == 200
        assert res.json() == {
            "items": [
                {
                    "fdcId": 330458,
                    "description": "Oil, coconut",
                    "category": "Fats and Oils",
                    "energyKcal": 833,
                }
            ],
            "total": 1,
            "limit": 20,
            "offset": 0,
        }
        assert (SEARCH_PAGE_SQL, search_page_params(["coconut", "oil"], "coconut oil", 20, 0)) in (
            session.calls
        )

    @pytest.mark.parametrize(
        ("params", "message"),
        [
            ({}, "q must be a string"),
            ({"q": "a"}, "q must be longer than or equal to 2 characters"),
            ({"q": "  a  "}, "q must be longer than or equal to 2 characters"),
            ({"q": "x" * 101}, "q must be shorter than or equal to 100 characters"),
            ({"q": "rice", "limit": "0"}, "limit must not be less than 1"),
            ({"q": "rice", "limit": "51"}, "limit must not be greater than 50"),
            ({"q": "rice", "limit": "2.5"}, "limit must be an integer number"),
            ({"q": "rice", "limit": "abc"}, "limit must be an integer number"),
            ({"q": "rice", "offset": "-1"}, "offset must not be less than 0"),
            ({"q": "rice", "offset": "10001"}, "offset must not be greater than 10000"),
            ({"q": "rice", "sort": "name"}, "property sort should not exist"),
            ([("q", "rice"), ("q", "beans")], "q must be a string"),
            ([("q", "rice"), ("limit", "1"), ("limit", "2")], "limit must be an integer number"),
        ],
    )
    def test_rejects_bad_queries_with_a_nest_style_400(self, params: Any, message: str) -> None:
        session = FakeSession()
        res = client_for(session).get("/foods", params=params)

        assert res.status_code == 400
        body = res.json()
        assert body["statusCode"] == 400
        assert body["error"] == "Bad Request"
        assert message in body["message"]
        assert session.calls == []


class TestGetFood:
    def test_returns_the_food_detail(self) -> None:
        res = client_for(FakeSession(food=coconut_oil())).get("/foods/330458")

        assert res.status_code == 200
        body = res.json()
        assert body["fdcId"] == 330458
        assert body["description"] == "Oil, coconut"
        assert body["energy"] == {"kcal": 833, "nutrientId": 1008, "nutrientName": "Energy"}
        assert [p["gramWeight"] for p in body["portions"]] == [11.6, 5]
        assert body["portions"][0]["unit"]["name"] == "tablespoon"

    def test_returns_404_for_an_unknown_food(self) -> None:
        res = client_for(FakeSession(food=None)).get("/foods/1")
        assert res.status_code == 404
        assert res.json() == {
            "statusCode": 404,
            "message": "Food 1 not found",
            "error": "Not Found",
        }

    @pytest.mark.parametrize("fdc_id", ["0", "-5", "2147483648"])
    def test_returns_404_for_out_of_range_ids(self, fdc_id: str) -> None:
        res = client_for(FakeSession(food=coconut_oil())).get(f"/foods/{fdc_id}")
        assert res.status_code == 404
        assert res.json()["message"] == f"Food {fdc_id} not found"

    @pytest.mark.parametrize("fdc_id", ["abc", "1.5", "1e3", "+5", "12a"])
    def test_returns_400_for_a_non_numeric_id(self, fdc_id: str) -> None:
        session = FakeSession(food=coconut_oil())
        res = client_for(session).get(f"/foods/{fdc_id}")
        assert res.status_code == 400
        assert res.json() == {
            "statusCode": 400,
            "message": "Validation failed (numeric string is expected)",
            "error": "Bad Request",
        }
        session.scalar.assert_not_called()
