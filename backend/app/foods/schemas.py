"""Request and response bodies of the foods endpoints. JSON field names are camelCase."""

import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.alias_generators import to_camel


class SearchFoodsQuery(BaseModel):
    """Query string of `GET /foods`. Unknown parameters are rejected with 400."""

    model_config = ConfigDict(extra="forbid")

    # Trimmed before the length check.
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]
    limit: Annotated[int, Field(ge=1, le=50)] = 20
    offset: Annotated[int, Field(ge=0, le=10_000)] = 0


class CamelModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel, validate_by_name=True, serialize_by_alias=True
    )


class FoodSummary(CamelModel):
    fdc_id: int
    description: str
    category: str | None
    # kcal per 100 g, by the same rule as the food detail; None when USDA reports none.
    energy_kcal: float | None


class FoodSearchResult(CamelModel):
    """Response body of `GET /foods`."""

    items: list[FoodSummary]
    # Matches across all pages.
    total: int
    limit: int
    offset: int


class Energy(CamelModel):
    kcal: float
    # Which USDA nutrient the value came from: 1008, 2048 or 2047.
    nutrient_id: int
    nutrient_name: str


class MacrosOut(CamelModel):
    protein_g: float | None
    fat_g: float | None
    carbohydrate_g: float | None


class CalorieFactors(CamelModel):
    protein: float | None
    fat: float | None
    carbohydrate: float | None


class ConversionFactors(CamelModel):
    protein: float | None
    calorie: CalorieFactors


class FoodNutrientOut(CamelModel):
    id: int
    number: str | None
    name: str
    unit: str
    amount: float
    min: float | None
    max: float | None
    median: float | None
    data_points: int | None
    derivation_code: str | None


class MeasureUnitOut(CamelModel):
    id: int
    name: str
    abbreviation: str | None


class FoodPortionOut(CamelModel):
    id: int
    amount: float
    unit: MeasureUnitOut | None
    modifier: str | None
    description: str | None
    gram_weight: float


class FoodDetail(CamelModel):
    """Response body of `GET /foods/{fdcId}`. All nutrient amounts are per 100 g of the food."""

    fdc_id: int
    description: str
    category: str | None
    ndb_number: int | None
    # ISO date (YYYY-MM-DD).
    publication_date: datetime.date | None
    is_historical_reference: bool
    # kcal per 100 g, picked by resolve_energy_kcal; None when USDA reports no energy.
    energy: Energy | None
    # g per 100 g, picked by resolve_macros; each None when USDA reports none.
    macros: MacrosOut
    conversion_factors: ConversionFactors
    # Sorted in USDA display order (nutrient rank).
    nutrients: list[FoodNutrientOut]
    # Household measures, in USDA sequence order. Grams are always available as a unit.
    portions: list[FoodPortionOut]
