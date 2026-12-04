/**
 * USDA reports some macronutrients under more than one nutrient, all in g per 100 g.
 * Each list is in priority order; coverage below is for the 2026-10-29 Foundation release.
 */
export const MACRO_NUTRIENT_IDS = {
  /** 1003 Protein (17 of 424 foods have none). */
  protein: [1003],
  /** 1004 Total lipid (fat), then 1085 Total fat (NLEA), which 8 foods have instead. */
  fat: [1004, 1085],
  /** 1005 Carbohydrate, by difference, then 1050 by summation (50 foods have neither). */
  carbohydrate: [1005, 1050],
} as const;

export interface Macros {
  proteinG: number | null;
  fatG: number | null;
  carbohydrateG: number | null;
}

interface MacroCandidate {
  nutrientId: number;
  amount: number;
}

function pick(nutrients: readonly MacroCandidate[], ids: readonly number[]): number | null {
  for (const id of ids) {
    const match = nutrients.find((n) => n.nutrientId === id);
    if (match) return match.amount;
  }
  return null;
}

/** Protein, fat and carbohydrate in g per 100 g; null where USDA reports none. */
export function resolveMacros(nutrients: readonly MacroCandidate[]): Macros {
  return {
    proteinG: pick(nutrients, MACRO_NUTRIENT_IDS.protein),
    fatG: pick(nutrients, MACRO_NUTRIENT_IDS.fat),
    carbohydrateG: pick(nutrients, MACRO_NUTRIENT_IDS.carbohydrate),
  };
}
