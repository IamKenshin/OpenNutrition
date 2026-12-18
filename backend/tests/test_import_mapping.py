from typing import Any

import pytest

from app.foods.importer.mapping import (
    extract_foundation_foods,
    map_foundation_food,
    parse_fdc_date,
)


def derivation(code: str) -> dict[str, Any]:
    return {"code": code, "description": "x", "foodNutrientSource": {"id": 1}}


def yogurt(**overrides: Any) -> dict[str, Any]:
    """Trimmed from "Yogurt, Greek, plain, nonfat" in the 2026-10-29 Foundation release."""
    food: dict[str, Any] = {
        "fdcId": 330137,
        "description": "Yogurt, Greek, plain, nonfat",
        "ndbNumber": 1256,
        "publicationDate": "4/1/2019",
        "isHistoricalReference": False,
        "foodCategory": {"description": "Dairy and Egg Products"},
        "nutrientConversionFactors": [
            {"type": ".ProteinConversionFactor", "value": 6.38},
            {
                "type": ".CalorieConversionFactor",
                "proteinValue": 4.27,
                "fatValue": 8.79,
                "carbohydrateValue": 3.87,
            },
        ],
        "foodNutrients": [
            {
                "nutrient": {
                    "id": 1003,
                    "number": "203",
                    "name": "Protein",
                    "rank": 600,
                    "unitName": "g",
                },
                "foodNutrientDerivation": derivation("NC"),
                "max": 12.2,
                "min": 6.89,
                "median": 10.4,
                "amount": 10.3,
            },
            {
                "nutrient": {
                    "id": 1063,
                    "number": "269.3",
                    "name": "Sugars, Total",
                    "rank": 1500,
                    "unitName": "g",
                },
                "foodNutrientDerivation": derivation("AS"),
                "amount": 3.27,
            },
            {
                "nutrient": {
                    "id": 1062,
                    "number": "268",
                    "name": "Energy",
                    "rank": 400,
                    "unitName": "kJ",
                },
                "amount": 3.48e3,
            },
        ],
        "foodPortions": [
            {
                "id": 119735,
                "value": 1,
                "amount": 1,
                "measureUnit": {"id": 1023, "name": "container", "abbreviation": "container"},
                "gramWeight": 156,
                "sequenceNumber": 1,
                "minYearAcquired": 2012,
            }
        ],
    }
    return food | overrides


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("4/1/2019", "2019-04-01"),
        ("12/25/2023", "2023-12-25"),
        ("2024-10-31", "2024-10-31"),
        ("not a date", None),
        (None, None),
    ],
)
def test_parse_fdc_date(value: str | None, expected: str | None) -> None:
    assert parse_fdc_date(value) == expected


class TestExtractFoundationFoods:
    def test_reads_the_official_download_wrapper(self) -> None:
        assert len(extract_foundation_foods({"FoundationFoods": [yogurt()]})) == 1

    def test_accepts_a_bare_list_of_foods(self) -> None:
        assert len(extract_foundation_foods([yogurt(), yogurt()])) == 2

    @pytest.mark.parametrize("data", [{"SRLegacyFoods": []}, None, "foods"])
    def test_rejects_anything_else(self, data: Any) -> None:
        with pytest.raises(ValueError, match="FoundationFoods"):
            extract_foundation_foods(data)


class TestMapFoundationFood:
    def test_maps_the_food_row_including_conversion_factors_and_the_parsed_date(self) -> None:
        assert map_foundation_food(yogurt()).food == {
            "fdc_id": 330137,
            "description": "Yogurt, Greek, plain, nonfat",
            "category_description": "Dairy and Egg Products",
            "category_code": None,
            "ndb_number": 1256,
            "publication_date": "2019-04-01",
            "is_historical_reference": False,
            "protein_conversion_factor": 6.38,
            "calorie_factor_protein": 4.27,
            "calorie_factor_fat": 8.79,
            "calorie_factor_carbohydrate": 3.87,
        }

    def test_keeps_lab_provenance_and_leaves_absent_stats_none(self) -> None:
        food_nutrients = map_foundation_food(yogurt()).food_nutrients
        assert food_nutrients[0] == {
            "food_id": 330137,
            "nutrient_id": 1003,
            "amount": 10.3,
            "min": 6.89,
            "max": 12.2,
            "median": 10.4,
            "data_points": None,
            "derivation_code": "NC",
        }
        assert food_nutrients[2]["amount"] == 3480
        assert food_nutrients[2]["derivation_code"] is None

    def test_keeps_the_nutrient_number_as_text(self) -> None:
        sugars = next(n for n in map_foundation_food(yogurt()).nutrients if n["id"] == 1063)
        assert sugars == {
            "id": 1063,
            "number": "269.3",
            "name": "Sugars, Total",
            "unit_name": "g",
            "rank": 1500,
        }

    def test_maps_portions_and_their_measure_units(self) -> None:
        mapped = map_foundation_food(yogurt())
        assert mapped.portions == [
            {
                "id": 119735,
                "food_id": 330137,
                "amount": 1,
                "measure_unit_id": 1023,
                "modifier": None,
                "portion_description": None,
                "gram_weight": 156,
                "sequence_number": 1,
                "min_year_acquired": 2012,
            }
        ]
        assert mapped.measure_units == [
            {"id": 1023, "name": "container", "abbreviation": "container"}
        ]
        assert mapped.warnings == []

    def test_skips_nutrients_without_an_amount_with_a_warning(self) -> None:
        mapped = map_foundation_food(
            yogurt(
                foodNutrients=[{"nutrient": {"id": 1104, "name": "Vitamin A", "unitName": "IU"}}]
            )
        )
        assert mapped.food_nutrients == []
        assert mapped.nutrients == []
        assert mapped.warnings == ["food 330137: nutrient 1104 (Vitamin A) has no amount, skipped"]

    def test_keeps_the_first_of_duplicate_nutrients_with_a_warning(self) -> None:
        protein = {"nutrient": {"id": 1003, "name": "Protein", "unitName": "g"}}
        mapped = map_foundation_food(
            yogurt(foodNutrients=[protein | {"amount": 1}, protein | {"amount": 2}])
        )
        assert [n["amount"] for n in mapped.food_nutrients] == [1]
        assert len(mapped.warnings) == 1

    def test_skips_portions_without_a_positive_gram_weight_with_a_warning(self) -> None:
        mapped = map_foundation_food(yogurt(foodPortions=[{"id": 1, "gramWeight": 0}, {"id": 2}]))
        assert mapped.portions == []
        assert len(mapped.warnings) == 2

    def test_defaults_portion_amount_to_value_then_1(self) -> None:
        mapped = map_foundation_food(
            yogurt(
                foodPortions=[{"id": 1, "value": 2, "gramWeight": 10}, {"id": 2, "gramWeight": 10}]
            )
        )
        assert [p["amount"] for p in mapped.portions] == [2, 1]

    def test_tolerates_a_food_with_no_nutrients_portions_factors_or_category(self) -> None:
        mapped = map_foundation_food({"fdcId": 1, "description": "Salt"})
        assert mapped.food["category_description"] is None
        assert mapped.food["protein_conversion_factor"] is None
        assert mapped.food["publication_date"] is None
        assert mapped.food["ndb_number"] is None
        assert mapped.food_nutrients == []
        assert mapped.portions == []

    @pytest.mark.parametrize(
        ("ndb_number", "expected"),
        [("", None), ("  ", None), ("1256", 1256), ("12a", None), (12.5, None), (True, None)],
    )
    def test_ndb_number(self, ndb_number: Any, expected: int | None) -> None:
        assert map_foundation_food(yogurt(ndbNumber=ndb_number)).food["ndb_number"] == expected

    def test_booleans_are_not_numbers(self) -> None:
        mapped = map_foundation_food(
            yogurt(
                foodNutrients=[
                    {"nutrient": {"id": 1003, "name": "Protein", "unitName": "g"}, "amount": True}
                ]
            )
        )
        assert mapped.food_nutrients == []

    def test_rejects_a_food_without_fdc_id_or_description(self) -> None:
        with pytest.raises(ValueError, match="fdcId"):
            map_foundation_food({"description": "x"})
        with pytest.raises(ValueError, match="description"):
            map_foundation_food({"fdcId": 1, "description": " "})
