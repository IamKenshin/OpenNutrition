"""Which USDA nutrient a food's calories come from.

USDA reports a food's energy under one of several nutrients, all in kcal per 100 g: Foundation
foods analysed before ~2020 use 1008 ("Energy"); newer ones only carry the Atwater values 2048
(specific factors, the more accurate) and/or 2047 (general factors). In the 2026-10-29 release
no food has 1008 together with an Atwater value.
"""

from collections.abc import Iterable
from typing import Protocol

ENERGY_KCAL_NUTRIENT_IDS: tuple[int, ...] = (1008, 2048, 2047)


class NutrientAmount(Protocol):
    @property
    def nutrient_id(self) -> int: ...

    @property
    def amount(self) -> float: ...


def resolve_energy_kcal[T: NutrientAmount](nutrients: Iterable[T]) -> T | None:
    """Picks the food's calorie value by priority; None when USDA reports none (e.g. salt)."""
    by_id: dict[int, T] = {}
    for n in nutrients:
        by_id.setdefault(n.nutrient_id, n)
    for nutrient_id in ENERGY_KCAL_NUTRIENT_IDS:
        if nutrient_id in by_id:
            return by_id[nutrient_id]
    return None
