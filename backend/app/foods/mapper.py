"""Shapes a loaded `Food` into the `GET /foods/{fdcId}` response."""

import sys

from app.foods.energy import resolve_energy_kcal
from app.foods.macros import resolve_macros
from app.foods.models import Food
from app.foods.schemas import (
    CalorieFactors,
    ConversionFactors,
    Energy,
    FoodDetail,
    FoodNutrientOut,
    FoodPortionOut,
    MacrosOut,
    MeasureUnitOut,
)

# Sorts missing ranks and sequence numbers last.
_LAST = sys.maxsize


def to_food_detail(food: Food) -> FoodDetail:
    """Expects `category`, `nutrients.nutrient` and `portions.measure_unit` to be loaded."""
    food_nutrients = sorted(
        food.nutrients,
        key=lambda fn: (
            fn.nutrient.rank if fn.nutrient.rank is not None else _LAST,
            fn.nutrient_id,
        ),
    )
    nutrients = [
        FoodNutrientOut(
            id=fn.nutrient_id,
            number=fn.nutrient.number,
            name=fn.nutrient.name,
            unit=fn.nutrient.unit_name,
            amount=fn.amount,
            min=fn.min,
            max=fn.max,
            median=fn.median,
            data_points=fn.data_points,
            derivation_code=fn.derivation_code,
        )
        for fn in food_nutrients
    ]

    portions = [
        FoodPortionOut(
            id=p.id,
            amount=p.amount,
            unit=(
                MeasureUnitOut(
                    id=p.measure_unit.id,
                    name=p.measure_unit.name,
                    abbreviation=p.measure_unit.abbreviation,
                )
                if p.measure_unit is not None
                else None
            ),
            modifier=p.modifier,
            description=p.portion_description,
            gram_weight=p.gram_weight,
        )
        for p in sorted(
            food.portions,
            key=lambda p: (p.sequence_number if p.sequence_number is not None else _LAST, p.id),
        )
    ]

    energy = resolve_energy_kcal(food_nutrients)
    macros = resolve_macros(food_nutrients)

    return FoodDetail(
        fdc_id=food.fdc_id,
        description=food.description,
        category=food.category.description if food.category is not None else None,
        ndb_number=food.ndb_number,
        publication_date=food.publication_date,
        is_historical_reference=food.is_historical_reference,
        energy=(
            Energy(
                kcal=energy.amount,
                nutrient_id=energy.nutrient_id,
                nutrient_name=energy.nutrient.name,
            )
            if energy is not None
            else None
        ),
        macros=MacrosOut(
            protein_g=macros.protein_g, fat_g=macros.fat_g, carbohydrate_g=macros.carbohydrate_g
        ),
        conversion_factors=ConversionFactors(
            protein=food.protein_conversion_factor,
            calorie=CalorieFactors(
                protein=food.calorie_factor_protein,
                fat=food.calorie_factor_fat,
                carbohydrate=food.calorie_factor_carbohydrate,
            ),
        ),
        nutrients=nutrients,
        portions=portions,
    )
