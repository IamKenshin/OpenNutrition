"""Importer behavior that needs no database. The full import runs against Postgres in tests/db."""

from typing import Any
from unittest.mock import MagicMock

import pytest

from app.foods.importer.foundation import (
    CHUNK_SIZE,
    ImportSummary,
    chunks,
    collect_categories,
    dedupe_by_id,
    import_foundation_foods,
)
from app.foods.importer.mapping import map_foundation_food
from app.scripts.import_foundation import format_summary, main


def food(fdc_id: int, category: str | None = "Dairy", code: str | None = None) -> dict[str, Any]:
    category_json = {"description": category, "code": code} if category else None
    return {"fdcId": fdc_id, "description": f"Food {fdc_id}", "foodCategory": category_json}


def test_rejects_a_file_that_repeats_an_fdc_id_before_touching_the_database() -> None:
    session = MagicMock()
    with pytest.raises(ValueError, match="same fdcId"):
        import_foundation_foods(session, [food(1), food(1)])
    session.begin.assert_not_called()
    session.execute.assert_not_called()


def test_splits_rows_into_chunks_of_1000() -> None:
    assert CHUNK_SIZE == 1000
    assert [len(c) for c in chunks(list(range(2500)))] == [1000, 1000, 500]
    assert list(chunks([])) == []


def test_dedupe_by_id_keeps_the_last_values_at_the_first_position() -> None:
    rows = [{"id": 1, "v": "a"}, {"id": 2, "v": "b"}, {"id": 1, "v": "c"}]
    assert dedupe_by_id(rows) == [{"id": 1, "v": "c"}, {"id": 2, "v": "b"}]


def test_collect_categories_keeps_the_first_code_given() -> None:
    mapped = [
        map_foundation_food(f)
        for f in [
            food(1, "Dairy"),
            food(2, "Dairy", "0100"),
            food(3, "Dairy", "0999"),
            food(4, None),
        ]
    ]
    assert collect_categories(mapped) == [{"description": "Dairy", "code": "0100"}]


def test_format_summary_matches_the_old_report() -> None:
    out, err = format_summary(
        ImportSummary(
            foods=3,
            nutrients=2,
            measure_units=1,
            categories=2,
            food_nutrients=4,
            portions=3,
            stale_food_ids=[999, 1000],
            warnings=["food 7: nutrient 1104 (Vitamin A) has no amount, skipped"],
        )
    )
    assert out == [
        "Imported 3 foods, 4 nutrient values, 3 portions "
        "(2 nutrients, 1 measure units, 2 categories)."
    ]
    assert err == [
        "1 entries skipped:",
        "  - food 7: nutrient 1104 (Vitamin A) has no amount, skipped",
        "2 foods in the database are not in this file and were left in place: 999, 1000",
    ]


def test_cli_prints_usage_and_fails_without_a_file(capsys: pytest.CaptureFixture[str]) -> None:
    assert main([]) == 1
    assert "Usage: uv run poe import:foundation" in capsys.readouterr().err
