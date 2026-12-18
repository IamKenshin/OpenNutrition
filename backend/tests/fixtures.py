"""Shared test data."""

import datetime

from app.foods.models import Food, FoodCategory, FoodNutrient, FoodPortion, MeasureUnit, Nutrient


def coconut_oil() -> Food:
    """ "Oil, coconut" (fdc 330458) as SQLAlchemy loads it with every relation."""

    def value(
        nutrient: Nutrient, amount: float, derivation_code: str | None = None, **stats: float
    ) -> FoodNutrient:
        return FoodNutrient(
            food_id=330458,
            nutrient_id=nutrient.id,
            amount=amount,
            min=stats.get("min"),
            max=stats.get("max"),
            median=stats.get("median"),
            data_points=int(stats["data_points"]) if "data_points" in stats else None,
            derivation_code=derivation_code,
            nutrient=nutrient,
        )

    def nutrient(id: int, name: str, unit_name: str, rank: int | None) -> Nutrient:
        return Nutrient(id=id, number=None, name=name, unit_name=unit_name, rank=rank)

    return Food(
        fdc_id=330458,
        description="Oil, coconut",
        category_id=4,
        category=FoodCategory(id=4, code=None, description="Fats and Oils"),
        ndb_number=4047,
        publication_date=datetime.date(2019, 4, 1),
        is_historical_reference=False,
        protein_conversion_factor=6.25,
        calorie_factor_protein=3.47,
        calorie_factor_fat=8.37,
        calorie_factor_carbohydrate=4.07,
        nutrients=[
            value(
                nutrient(1004, "Total lipid (fat)", "g", 800),
                99.1,
                "A",
                min=98.6,
                max=99.4,
                median=99.1,
                data_points=6,
            ),
            value(nutrient(1062, "Energy", "kJ", 400), 3480),
            value(nutrient(1008, "Energy", "kcal", 300), 833, "NC"),
            value(nutrient(9999, "Unranked", "g", None), 1),
        ],
        portions=[
            FoodPortion(
                id=2,
                food_id=330458,
                amount=1,
                measure_unit_id=None,
                measure_unit=None,
                modifier=None,
                portion_description="shredded",
                gram_weight=5,
                sequence_number=None,
                min_year_acquired=None,
            ),
            FoodPortion(
                id=119748,
                food_id=330458,
                amount=1,
                measure_unit_id=1001,
                measure_unit=MeasureUnit(id=1001, name="tablespoon", abbreviation="tbsp"),
                modifier="liquid oil",
                portion_description=None,
                gram_weight=11.6,
                sequence_number=1,
                min_year_acquired=2014,
            ),
        ],
    )
