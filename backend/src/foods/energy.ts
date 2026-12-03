/**
 * USDA reports a food's energy under one of several nutrients, all in kcal per 100 g:
 * Foundation foods analysed before ~2020 use 1008 ("Energy"); newer ones only carry the
 * Atwater values 2048 (specific factors, the more accurate) and/or 2047 (general factors).
 * In the 2026-10-29 release no food has 1008 together with an Atwater value.
 */
export const ENERGY_KCAL_NUTRIENT_IDS = [1008, 2048, 2047] as const;

export interface EnergyCandidate {
  nutrientId: number;
  amount: number;
}

/** Picks the food's calorie value by priority; null when USDA reports no energy (e.g. salt). */
export function resolveEnergyKcal<T extends EnergyCandidate>(nutrients: readonly T[]): T | null {
  for (const id of ENERGY_KCAL_NUTRIENT_IDS) {
    const match = nutrients.find((n) => n.nutrientId === id);
    if (match) return match;
  }
  return null;
}
