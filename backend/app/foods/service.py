"""Food search and food detail."""

from typing import Annotated

from fastapi import Depends
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.db.session import get_session
from app.foods.energy import ENERGY_KCAL_NUTRIENT_IDS, resolve_energy_kcal
from app.foods.mapper import to_food_detail
from app.foods.models import Food, FoodNutrient, FoodPortion
from app.foods.schemas import FoodDetail, FoodSearchResult, FoodSummary
from app.foods.search import (
    SEARCH_COUNT_SQL,
    SEARCH_PAGE_SQL,
    SET_THRESHOLD_SQL,
    WORD_SIMILARITY_THRESHOLD,
    search_page_params,
    search_words,
)

# fdc_id is a Postgres `integer`; anything outside this range can't exist.
MAX_INT4 = 2_147_483_647


class FoodNotFoundError(LookupError):
    def __init__(self, fdc_id: int) -> None:
        super().__init__(f"Food {fdc_id} not found")
        self.fdc_id = fdc_id


class FoodsService:
    def __init__(self, session: Session) -> None:
        self.session = session

    def find_one(self, fdc_id: int) -> FoodDetail:
        """A food with every relation the detail response needs, or FoodNotFoundError."""
        food = (
            self.session.scalar(
                select(Food)
                .where(Food.fdc_id == fdc_id)
                .options(
                    joinedload(Food.category),
                    selectinload(Food.nutrients).joinedload(FoodNutrient.nutrient),
                    selectinload(Food.portions).joinedload(FoodPortion.measure_unit),
                )
            )
            if 1 <= fdc_id <= MAX_INT4
            else None
        )
        if food is None:
            raise FoodNotFoundError(fdc_id)
        return to_food_detail(food)

    def search(self, q: str, limit: int, offset: int) -> FoodSearchResult:
        """One page of matches, best first, plus the total, all read in one transaction."""
        words = search_words(q)
        if not words:
            return FoodSearchResult(items=[], total=0, limit=limit, offset=offset)

        session = self.session
        # The threshold is transaction-local (set_config(..., true)), so everything below must
        # share the session's single transaction.
        session.execute(SET_THRESHOLD_SQL, {"threshold": str(WORD_SIMILARITY_THRESHOLD)})
        rows = session.execute(SEARCH_PAGE_SQL, search_page_params(words, q, limit, offset)).all()
        total: int = session.execute(
            SEARCH_COUNT_SQL, {"words": words, "first_word": words[0]}
        ).scalar_one()

        energy = (
            session.execute(
                select(FoodNutrient.food_id, FoodNutrient.nutrient_id, FoodNutrient.amount).where(
                    FoodNutrient.food_id.in_([r.fdc_id for r in rows]),
                    FoodNutrient.nutrient_id.in_(ENERGY_KCAL_NUTRIENT_IDS),
                )
            ).all()
            if rows
            else []
        )

        items = []
        for r in rows:
            kcal = resolve_energy_kcal(e for e in energy if e.food_id == r.fdc_id)
            items.append(
                FoodSummary(
                    fdc_id=r.fdc_id,
                    description=r.description,
                    category=r.category,
                    energy_kcal=kcal.amount if kcal is not None else None,
                )
            )
        return FoodSearchResult(items=items, total=total, limit=limit, offset=offset)


def get_foods_service(session: Annotated[Session, Depends(get_session)]) -> FoodsService:
    return FoodsService(session)
