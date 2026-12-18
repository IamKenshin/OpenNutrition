"""Loads a USDA Foundation Foods download into the database."""

from collections.abc import Iterator, Sequence
from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.db.base import Base
from app.foods.importer.mapping import (
    MappedFood,
    Row,
    extract_foundation_foods,
    map_foundation_food,
)
from app.foods.models import Food, FoodCategory, FoodNutrient, FoodPortion, MeasureUnit, Nutrient

# Rows per INSERT; keeps every statement well under Postgres' 65535-parameter limit.
CHUNK_SIZE = 1000


@dataclass
class ImportSummary:
    foods: int = 0
    nutrients: int = 0
    measure_units: int = 0
    categories: int = 0
    food_nutrients: int = 0
    portions: int = 0
    # fdc_ids already in the database that this file no longer contains (left untouched).
    stale_food_ids: list[int] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)


def import_foundation_foods(session: Session, data: Any) -> ImportSummary:
    """Imports in a single transaction, committed at the end, rolled back on any error.

    Re-running with a newer release is safe: reference rows and foods are upserted, and each
    imported food's nutrients and portions are replaced wholesale.
    """
    mapped = [map_foundation_food(raw) for raw in extract_foundation_foods(data)]

    nutrients = dedupe_by_id(row for m in mapped for row in m.nutrients)
    measure_units = dedupe_by_id(row for m in mapped for row in m.measure_units)
    categories = collect_categories(mapped)
    food_ids = [m.food["fdc_id"] for m in mapped]
    if len(set(food_ids)) != len(food_ids):
        raise ValueError("The file lists the same fdcId more than once")

    with session.begin():
        upsert(session, Nutrient, nutrients, ["id"])
        upsert(session, MeasureUnit, measure_units, ["id"])
        upsert_categories(session, categories)

        # Not dict(result): a Result has .keys(), so dict() would treat it as a mapping.
        category_ids = {  # noqa: C416
            description: category_id
            for description, category_id in session.execute(
                select(FoodCategory.description, FoodCategory.id)
            )
        }
        foods: list[Row] = []
        for m in mapped:
            row = {
                k: v
                for k, v in m.food.items()
                if k not in ("category_description", "category_code")
            }
            description = m.food["category_description"]
            row["category_id"] = category_ids.get(description) if description else None
            foods.append(row)
        upsert(session, Food, foods, ["fdc_id"])

        food_nutrients = [row for m in mapped for row in m.food_nutrients]
        portions = [row for m in mapped for row in m.portions]
        if food_ids:
            session.execute(delete(FoodNutrient).where(FoodNutrient.food_id.in_(food_ids)))
            session.execute(delete(FoodPortion).where(FoodPortion.food_id.in_(food_ids)))
        for chunk in chunks(food_nutrients):
            session.execute(insert(FoodNutrient).values(chunk))
        # Upsert, not insert: portion ids are global, so one that USDA moved off a food missing
        # from this file (left in place as stale) moves with it instead of failing the import.
        upsert(session, FoodPortion, portions, ["id"])

        stale = session.scalars(
            select(Food.fdc_id).where(Food.fdc_id.not_in(food_ids)).order_by(Food.fdc_id)
        ).all()

    return ImportSummary(
        foods=len(foods),
        nutrients=len(nutrients),
        measure_units=len(measure_units),
        categories=len(categories),
        food_nutrients=len(food_nutrients),
        portions=len(portions),
        stale_food_ids=list(stale),
        warnings=[w for m in mapped for w in m.warnings],
    )


def dedupe_by_id(rows: Iterator[Row] | Sequence[Row]) -> list[Row]:
    """One row per id: the last one's values, at the first one's position."""
    by_id: dict[Any, Row] = {}
    for row in rows:
        by_id[row["id"]] = row
    return list(by_id.values())


def collect_categories(mapped: Sequence[MappedFood]) -> list[Row]:
    """One row per category description, with the first code the file gives for it."""
    by_description: dict[str, str | None] = {}
    for m in mapped:
        description = m.food["category_description"]
        if not description:
            continue
        known = by_description.get(description)
        by_description[description] = known if known is not None else m.food["category_code"]
    return [{"description": d, "code": c} for d, c in by_description.items()]


def upsert_categories(session: Session, categories: list[Row]) -> None:
    """Upsert by description, keeping a stored code when the file omits it."""
    for chunk in chunks(categories):
        stmt = insert(FoodCategory).values(chunk)
        session.execute(
            stmt.on_conflict_do_update(
                index_elements=[FoodCategory.description],
                set_={"code": func.coalesce(stmt.excluded.code, FoodCategory.code)},
            )
        )


def chunks[T](rows: Sequence[T]) -> Iterator[Sequence[T]]:
    for start in range(0, len(rows), CHUNK_SIZE):
        yield rows[start : start + CHUNK_SIZE]


def upsert(session: Session, model: type[Base], rows: Sequence[Row], conflict: list[str]) -> None:
    """INSERT ... ON CONFLICT (conflict) DO UPDATE every other column, in chunks."""
    for chunk in chunks(rows):
        stmt = insert(model).values(chunk)
        columns = [c for c in chunk[0] if c not in conflict]
        session.execute(
            stmt.on_conflict_do_update(
                index_elements=conflict, set_={c: stmt.excluded[c] for c in columns}
            )
        )
