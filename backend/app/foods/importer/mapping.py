"""Maps one USDA Foundation food (JSON, as downloaded) to rows for our tables.

The download is untrusted input: every field is checked before use, and entries that can't be
stored are skipped with a warning rather than failing the import.
"""

import json
import math
import re
from dataclasses import dataclass, field
from typing import Any

# Row dicts are keyed by column name (model attribute names equal column names), ready to insert.
type Row = dict[str, Any]


@dataclass
class MappedFood:
    food: Row
    nutrients: list[Row]
    measure_units: list[Row]
    food_nutrients: list[Row]
    portions: list[Row]
    # Entries skipped because they could not be stored; reported by the importer.
    warnings: list[str] = field(default_factory=list)


def finite(value: Any) -> int | float | None:
    """A JSON number, or None. Booleans are not numbers (they are in Python, not in JSON)."""
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return value if math.isfinite(value) else None


def text(value: Any) -> str | None:
    """A trimmed, non-blank string, or None."""
    return value.strip() if isinstance(value, str) and value.strip() else None


def _dict(value: Any) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def _list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


_US_DATE = re.compile(r"(\d{1,2})/(\d{1,2})/(\d{4})")
_ISO_DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


def parse_fdc_date(value: Any) -> str | None:
    """ "4/1/2019" -> "2019-04-01"; ISO dates pass through; anything else -> None."""
    if not isinstance(value, str) or not value:
        return None
    value = value.strip()
    if us := _US_DATE.fullmatch(value):
        month, day, year = us.groups()
        return f"{year}-{month.zfill(2)}-{day.zfill(2)}"
    return value if _ISO_DATE.fullmatch(value) else None


def _ndb_number(value: Any) -> int | None:
    """An integer NDB number from a JSON number or a numeric string, else None."""
    number: float | None
    if isinstance(value, int | float) and not isinstance(value, bool):
        number = value
    elif text(value) is not None:
        try:
            number = float(value)
        except ValueError:
            return None
    else:
        return None
    return int(number) if math.isfinite(number) and float(number).is_integer() else None


def extract_foundation_foods(data: Any) -> list[Any]:
    """Accepts the official `{"FoundationFoods": [...]}` download or a bare list of foods."""
    foods = data if isinstance(data, list) else _dict(data).get("FoundationFoods")
    if not isinstance(foods, list):
        raise ValueError(
            'Expected a Foundation Foods download ({ "FoundationFoods": [...] }) '
            "or an array of foods"
        )
    return foods


def map_foundation_food(raw: Any) -> MappedFood:
    raw = _dict(raw)
    fdc_id = finite(raw.get("fdcId"))
    description = text(raw.get("description"))
    if fdc_id is None or description is None:
        snippet = json.dumps(raw, separators=(",", ":"))[:120]
        raise ValueError(f"Food is missing fdcId or description: {snippet}")
    warnings: list[str] = []

    factors = [_dict(f) for f in _list(raw.get("nutrientConversionFactors"))]
    protein = next(
        (f for f in factors if str(f.get("type", "")).endswith("ProteinConversionFactor")), {}
    )
    calorie = next(
        (f for f in factors if str(f.get("type", "")).endswith("CalorieConversionFactor")), {}
    )
    category = _dict(raw.get("foodCategory"))

    food: Row = {
        "fdc_id": fdc_id,
        "description": description,
        "category_description": text(category.get("description")),
        "category_code": text(category.get("code")),
        "ndb_number": _ndb_number(raw.get("ndbNumber")),
        "publication_date": parse_fdc_date(raw.get("publicationDate")),
        "is_historical_reference": raw.get("isHistoricalReference") is True,
        "protein_conversion_factor": finite(protein.get("value")),
        "calorie_factor_protein": finite(calorie.get("proteinValue")),
        "calorie_factor_fat": finite(calorie.get("fatValue")),
        "calorie_factor_carbohydrate": finite(calorie.get("carbohydrateValue")),
    }

    nutrients: dict[Any, Row] = {}
    food_nutrients: dict[Any, Row] = {}
    for fn in map(_dict, _list(raw.get("foodNutrients"))):
        n = _dict(fn.get("nutrient"))
        nutrient_id, name = n.get("id"), n.get("name")
        amount = finite(fn.get("amount"))
        if amount is None:
            warnings.append(
                f"food {fdc_id}: nutrient {nutrient_id} ({name}) has no amount, skipped"
            )
            continue
        if nutrient_id in food_nutrients:
            warnings.append(
                f"food {fdc_id}: duplicate nutrient {nutrient_id} ({name}), kept the first"
            )
            continue
        nutrients[nutrient_id] = {
            "id": nutrient_id,
            "number": text(n.get("number")),
            "name": name,
            "unit_name": n.get("unitName"),
            "rank": finite(n.get("rank")),
        }
        food_nutrients[nutrient_id] = {
            "food_id": fdc_id,
            "nutrient_id": nutrient_id,
            "amount": amount,
            "min": finite(fn.get("min")),
            "max": finite(fn.get("max")),
            "median": finite(fn.get("median")),
            "data_points": finite(fn.get("dataPoints")),
            "derivation_code": text(_dict(fn.get("foodNutrientDerivation")).get("code")),
        }

    measure_units: dict[Any, Row] = {}
    portions: list[Row] = []
    for p in map(_dict, _list(raw.get("foodPortions"))):
        gram_weight = finite(p.get("gramWeight"))
        if gram_weight is None or gram_weight <= 0:
            warnings.append(
                f"food {fdc_id}: portion {p.get('id')} has no positive gramWeight, skipped"
            )
            continue
        unit = p.get("measureUnit")
        if isinstance(unit, dict):
            measure_units[unit.get("id")] = {
                "id": unit.get("id"),
                "name": unit.get("name"),
                "abbreviation": text(unit.get("abbreviation")),
            }
        amount = finite(p.get("amount"))
        if amount is None:
            amount = finite(p.get("value"))
        portions.append(
            {
                "id": p.get("id"),
                "food_id": fdc_id,
                "amount": amount if amount is not None else 1,
                "measure_unit_id": unit.get("id") if isinstance(unit, dict) else None,
                "modifier": text(p.get("modifier")),
                "portion_description": text(p.get("portionDescription")),
                "gram_weight": gram_weight,
                "sequence_number": finite(p.get("sequenceNumber")),
                "min_year_acquired": finite(p.get("minYearAcquired")),
            }
        )

    return MappedFood(
        food=food,
        nutrients=list(nutrients.values()),
        measure_units=list(measure_units.values()),
        food_nutrients=list(food_nutrients.values()),
        portions=portions,
        warnings=warnings,
    )
