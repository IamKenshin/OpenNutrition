"""Protein, fat and carbohydrate for a food, in g per 100 g.

USDA reports some macronutrients under more than one nutrient. Each list is in priority order;
coverage below is for the 2026-10-29 Foundation release.
"""

from collections.abc import Iterable
from dataclasses import dataclass

from app.foods.energy import NutrientAmount

# 1003 Protein (17 of 424 foods have none).
PROTEIN_IDS: tuple[int, ...] = (1003,)
# 1004 Total lipid (fat), then 1085 Total fat (NLEA), which 8 foods have instead.
FAT_IDS: tuple[int, ...] = (1004, 1085)
# 1005 Carbohydrate, by difference, then 1050 by summation (50 foods have neither).
CARBOHYDRATE_IDS: tuple[int, ...] = (1005, 1050)


@dataclass(frozen=True)
class Macros:
    protein_g: float | None
    fat_g: float | None
    carbohydrate_g: float | None


def _pick(amounts: dict[int, float], ids: tuple[int, ...]) -> float | None:
    for nutrient_id in ids:
        if nutrient_id in amounts:
            return amounts[nutrient_id]
    return None


def resolve_macros(nutrients: Iterable[NutrientAmount]) -> Macros:
    """None where USDA reports none. A reported 0 is kept, not replaced by a fallback."""
    amounts: dict[int, float] = {}
    for n in nutrients:
        amounts.setdefault(n.nutrient_id, n.amount)
    return Macros(
        protein_g=_pick(amounts, PROTEIN_IDS),
        fat_g=_pick(amounts, FAT_IDS),
        carbohydrate_g=_pick(amounts, CARBOHYDRATE_IDS),
    )
