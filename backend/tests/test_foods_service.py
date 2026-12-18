from typing import Any, cast

import pytest
from sqlalchemy.dialects.postgresql.base import PGDialect
from sqlalchemy.orm import Session

from app.foods.search import (
    SEARCH_COUNT_SQL,
    SEARCH_PAGE_SQL,
    SET_THRESHOLD_SQL,
    search_page_params,
)
from app.foods.service import FoodNotFoundError, FoodsService
from tests.fake_session import FakeSession
from tests.fixtures import coconut_oil

PG = PGDialect()  # type: ignore[no-untyped-call]


def service_over(session: FakeSession) -> FoodsService:
    return FoodsService(cast(Session, session))


class TestFindOne:
    def test_loads_the_food_with_every_relation_the_response_needs(self) -> None:
        session = FakeSession(food=coconut_oil())
        service_over(session).find_one(330458)
        sql = str(session.scalar.call_args.args[0].compile(dialect=PG))
        assert "WHERE foods.fdc_id = " in sql
        # The category is joined in. Nutrients and portions load in follow-up SELECTs, which
        # the database tests (tests/db) exercise for real.
        assert "LEFT OUTER JOIN food_categories" in sql

    def test_shapes_the_food_detail(self) -> None:
        food = service_over(FakeSession(food=coconut_oil())).find_one(330458)
        body = food.model_dump(mode="json")
        assert {k: body[k] for k in ("fdcId", "description", "category", "ndbNumber")} == {
            "fdcId": 330458,
            "description": "Oil, coconut",
            "category": "Fats and Oils",
            "ndbNumber": 4047,
        }
        assert body["publicationDate"] == "2019-04-01"
        assert body["energy"] == {"kcal": 833, "nutrientId": 1008, "nutrientName": "Energy"}
        assert body["macros"] == {"proteinG": None, "fatG": 99.1, "carbohydrateG": None}
        assert body["conversionFactors"] == {
            "protein": 6.25,
            "calorie": {"protein": 3.47, "fat": 8.37, "carbohydrate": 4.07},
        }
        assert body["nutrients"][2] == {
            "id": 1004,
            "number": None,
            "name": "Total lipid (fat)",
            "unit": "g",
            "amount": 99.1,
            "min": 98.6,
            "max": 99.4,
            "median": 99.1,
            "dataPoints": 6,
            "derivationCode": "A",
        }

    def test_orders_nutrients_by_usda_rank_unranked_last(self) -> None:
        food = service_over(FakeSession(food=coconut_oil())).find_one(330458)
        assert [n.id for n in food.nutrients] == [1008, 1062, 1004, 9999]

    def test_orders_portions_by_sequence_number_and_keeps_unitless_ones(self) -> None:
        food = service_over(FakeSession(food=coconut_oil())).find_one(330458)
        assert [p.model_dump(mode="json") for p in food.portions] == [
            {
                "id": 119748,
                "amount": 1,
                "unit": {"id": 1001, "name": "tablespoon", "abbreviation": "tbsp"},
                "modifier": "liquid oil",
                "description": None,
                "gramWeight": 11.6,
            },
            {
                "id": 2,
                "amount": 1,
                "unit": None,
                "modifier": None,
                "description": "shredded",
                "gramWeight": 5,
            },
        ]

    def test_reports_none_energy_when_the_food_has_no_kcal_value(self) -> None:
        salt = coconut_oil()
        salt.nutrients, salt.portions, salt.category = [], [], None
        food = service_over(FakeSession(food=salt)).find_one(330458)
        assert food.energy is None
        assert food.category is None

    def test_raises_not_found_for_an_unknown_food(self) -> None:
        with pytest.raises(FoodNotFoundError, match="Food 1 not found"):
            service_over(FakeSession(food=None)).find_one(1)

    @pytest.mark.parametrize("fdc_id", [0, -5, 2_147_483_648])
    def test_raises_not_found_for_out_of_range_id_without_querying(self, fdc_id: int) -> None:
        session = FakeSession(food=coconut_oil())
        with pytest.raises(FoodNotFoundError):
            service_over(session).find_one(fdc_id)
        session.scalar.assert_not_called()


PAGE: list[dict[str, Any]] = [
    {"fdc_id": 330137, "description": "Yogurt, Greek, plain, nonfat", "category": "Dairy"},
    {"fdc_id": 2346404, "description": "Sweet potatoes, raw", "category": None},
    {"fdc_id": 746775, "description": "Salt, table, iodized", "category": "Spices"},
]


class TestSearch:
    def test_returns_a_page_of_summaries_with_calories_by_the_detail_rule(self) -> None:
        session = FakeSession(
            rows=PAGE,
            total=42,
            energy=[
                {"food_id": 330137, "nutrient_id": 1008, "amount": 61},
                {"food_id": 2346404, "nutrient_id": 2047, "amount": 85.6},
                {"food_id": 2346404, "nutrient_id": 2048, "amount": 77.4},
            ],
        )
        result = service_over(session).search("Greek, yogurt", 3, 6)
        assert result.model_dump(mode="json") == {
            "items": [
                {
                    "fdcId": 330137,
                    "description": "Yogurt, Greek, plain, nonfat",
                    "category": "Dairy",
                    "energyKcal": 61,
                },
                {
                    "fdcId": 2346404,
                    "description": "Sweet potatoes, raw",
                    "category": None,
                    "energyKcal": 77.4,
                },
                {
                    "fdcId": 746775,
                    "description": "Salt, table, iodized",
                    "category": "Spices",
                    "energyKcal": None,
                },
            ],
            "total": 42,
            "limit": 3,
            "offset": 6,
        }

    def test_sets_the_threshold_first_then_queries_with_the_right_binds(self) -> None:
        session = FakeSession(rows=PAGE, total=3)
        service_over(session).search("Greek, yo_gurt", 3, 6)

        stmts = [stmt for stmt, _ in session.calls]
        assert stmts[:3] == [SET_THRESHOLD_SQL, SEARCH_PAGE_SQL, SEARCH_COUNT_SQL]
        assert session.calls[0][1] == {"threshold": "0.5"}
        assert session.calls[1][1] == search_page_params(
            ["greek", "yo_gurt"], "Greek, yo_gurt", 3, 6
        )
        assert session.calls[2][1] == {"words": ["greek", "yo_gurt"], "first_word": "greek"}

        [energy] = session.energy_queries
        compiled = energy.compile(dialect=PG)
        assert compiled.params["food_id_1"] == [330137, 2346404, 746775]
        assert compiled.params["nutrient_id_1"] == [1008, 2048, 2047]

    def test_skips_the_energy_lookup_for_an_empty_page(self) -> None:
        session = FakeSession(rows=[], total=0)
        result = service_over(session).search("zzzz", 20, 0)
        assert result.model_dump() == {"items": [], "total": 0, "limit": 20, "offset": 0}
        assert session.energy_queries == []

    def test_returns_nothing_without_querying_when_the_query_has_no_words(self) -> None:
        session = FakeSession()
        assert service_over(session).search(", ,", 20, 0).items == []
        assert session.calls == []
