"""Search, detail and import against real Postgres, with the sample Foundation file.

These cover what the stubbed tests can't: the ranking SQL, the pg_trgm threshold, relation
loading and the upserts.
"""

import copy
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, text
from sqlalchemy.orm import Session, sessionmaker

from app.db.session import get_session
from app.foods.importer.foundation import import_foundation_foods
from app.foods.models import Food, FoodCategory, FoodNutrient, FoodPortion
from app.main import create_app

ALL_TABLES = "food_nutrients, food_portions, foods, nutrients, measure_units, food_categories"


@pytest.fixture
def empty_db(migrated_engine: Engine) -> Iterator[sessionmaker[Session]]:
    with migrated_engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {ALL_TABLES} RESTART IDENTITY"))
    yield sessionmaker(bind=migrated_engine)


@pytest.fixture
def client(empty_db: sessionmaker[Session], sample: dict[str, Any]) -> TestClient:
    with empty_db() as session:
        import_foundation_foods(session, sample)

    def session_dependency() -> Iterator[Session]:
        with empty_db() as session:
            yield session

    app = create_app()
    app.dependency_overrides[get_session] = session_dependency
    return TestClient(app)


def descriptions(client: TestClient, q: str, **params: Any) -> list[str]:
    res = client.get("/foods", params={"q": q, **params})
    assert res.status_code == 200, res.text
    return [item["description"] for item in res.json()["items"]]


class TestSearchRanking:
    def test_whole_raw_food_first_then_other_name_matches_then_derived_foods(
        self, client: TestClient
    ) -> None:
        assert descriptions(client, "grape") == [
            "Grapes, red, seedless, raw",
            "Grapes, green, seedless, raw",
            "Tomatoes, grape, raw",
            "Grape juice, purple, with added vitamin C",
        ]

    def test_typed_processing_words_are_not_penalised(self, client: TestClient) -> None:
        assert descriptions(client, "grape juice")[0] == (
            "Grape juice, purple, with added vitamin C"
        )

    def test_group_heads_match_on_the_second_part(self, client: TestClient) -> None:
        assert descriptions(client, "almonds")[0] == "Nuts, almonds, whole, raw"

    def test_stemming_matches_plurals(self, client: TestClient) -> None:
        assert descriptions(client, "tomato") == ["Tomatoes, grape, raw"]

    def test_tolerates_typos(self, client: TestClient) -> None:
        assert descriptions(client, "greek yogrt") == ["Yogurt, Greek, plain, nonfat"]

    def test_threshold_keeps_salmon_from_matching_almond(self, client: TestClient) -> None:
        assert descriptions(client, "salmon") == ["Fish, salmon, Atlantic, farm raised, raw"]

    def test_pages_and_counts_every_match(self, client: TestClient) -> None:
        res = client.get("/foods", params={"q": "grape", "limit": 2, "offset": 1}).json()
        assert res["total"] == 4
        assert (res["limit"], res["offset"]) == (2, 1)
        assert [i["description"] for i in res["items"]] == [
            "Grapes, green, seedless, raw",
            "Tomatoes, grape, raw",
        ]

    def test_reports_calories_by_the_detail_rule(self, client: TestClient) -> None:
        items = {i["fdcId"]: i for i in client.get("/foods", params={"q": "grape"}).json()["items"]}
        assert items[2346411]["energyKcal"] == 80.5  # 2048 preferred over 2047
        assert items[2346412]["energyKcal"] == 60.2  # only 2047
        assert items[2346411]["category"] == "Fruits and Fruit Juices"

    def test_no_match(self, client: TestClient) -> None:
        assert client.get("/foods", params={"q": "zzzz"}).json() == {
            "items": [],
            "total": 0,
            "limit": 20,
            "offset": 0,
        }


class TestFoodDetail:
    def test_coconut_oil(self, client: TestClient) -> None:
        body = client.get("/foods/330458").json()
        assert body["description"] == "Oil, coconut"
        assert body["category"] == "Fats and Oils"
        assert body["publicationDate"] == "2019-04-01"
        assert body["energy"] == {"kcal": 833, "nutrientId": 1008, "nutrientName": "Energy"}
        assert body["macros"] == {"proteinG": None, "fatG": 99.1, "carbohydrateG": None}
        assert [n["id"] for n in body["nutrients"]] == [1008, 1062, 1004, 1085]
        assert [(p["id"], p["unit"] and p["unit"]["name"]) for p in body["portions"]] == [
            (119748, "tablespoon"),
            (2, "undetermined"),
        ]

    def test_falls_back_to_carbohydrate_by_summation(self, client: TestClient) -> None:
        body = client.get("/foods/2346420").json()
        assert body["macros"]["carbohydrateG"] == 17
        assert body["energy"]["nutrientId"] == 2048

    def test_food_without_energy(self, client: TestClient) -> None:
        body = client.get("/foods/2346417").json()
        assert body["energy"] is None
        assert body["nutrients"] == body["portions"] == []

    def test_unknown_food_is_404(self, client: TestClient) -> None:
        assert client.get("/foods/1").status_code == 404


class TestImport:
    def test_summary(self, empty_db: sessionmaker[Session], sample: dict[str, Any]) -> None:
        with empty_db() as session:
            summary = import_foundation_foods(session, sample)
        assert (summary.foods, summary.food_nutrients, summary.portions) == (13, 31, 4)
        assert (summary.nutrients, summary.measure_units, summary.categories) == (9, 4, 7)
        assert summary.stale_food_ids == []
        assert len(summary.warnings) == 3

    def test_rerun_is_idempotent_and_reports_foods_missing_from_the_file(
        self, empty_db: sessionmaker[Session], sample: dict[str, Any]
    ) -> None:
        with empty_db() as session:
            import_foundation_foods(session, sample)
            before = count_rows(session)

        newer = copy.deepcopy(sample)
        dropped = newer["FoundationFoods"].pop()  # a food USDA removed
        newer["FoundationFoods"][0]["description"] = "Oil, coconut, refined"
        with empty_db() as session:
            summary = import_foundation_foods(session, newer)
            assert summary.stale_food_ids == [dropped["fdcId"]]
            assert count_rows(session) == before  # nothing duplicated, the stale food kept
            assert session.get(Food, 330458).description == "Oil, coconut, refined"  # type: ignore[union-attr]

    def test_replaces_nutrients_and_portions_of_imported_foods(
        self, empty_db: sessionmaker[Session], sample: dict[str, Any]
    ) -> None:
        with empty_db() as session:
            import_foundation_foods(session, sample)
        newer = copy.deepcopy(sample)
        coconut = newer["FoundationFoods"][0]
        coconut["foodNutrients"] = coconut["foodNutrients"][:1]
        coconut["foodPortions"] = []
        with empty_db() as session:
            import_foundation_foods(session, newer)
            assert session.scalar(select(func.count()).where(FoodNutrient.food_id == 330458)) == 1
            assert session.scalar(select(func.count()).where(FoodPortion.food_id == 330458)) == 0

    def test_keeps_a_stored_category_code_when_the_file_omits_it(
        self, empty_db: sessionmaker[Session], sample: dict[str, Any]
    ) -> None:
        with empty_db() as session:
            import_foundation_foods(session, sample)
        newer = copy.deepcopy(sample)
        newer["FoundationFoods"][0]["foodCategory"] = {"description": "Fats and Oils"}
        with empty_db() as session:
            import_foundation_foods(session, newer)
            code = session.scalar(
                select(FoodCategory.code).where(FoodCategory.description == "Fats and Oils")
            )
        assert code == "0400"

    def test_rolls_back_everything_when_a_row_is_rejected(
        self, empty_db: sessionmaker[Session], sample: dict[str, Any]
    ) -> None:
        bad = copy.deepcopy(sample)
        bad["FoundationFoods"][-1]["fdcId"] = 2**31  # out of range for integer
        with empty_db() as session, pytest.raises(Exception, match="out of range"):
            import_foundation_foods(session, bad)
        with empty_db() as session:
            assert count_rows(session)["foods"] == 0


def count_rows(session: Session) -> dict[str, int]:
    return {
        table: session.execute(text(f"SELECT count(*) FROM {table}")).scalar_one()
        for table in ALL_TABLES.split(", ")
    }
