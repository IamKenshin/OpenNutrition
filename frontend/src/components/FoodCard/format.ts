const gramsFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const kcalFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

/**
 * No food has a negative amount of a nutrient, but USDA data can contain one: carbohydrate
 * "by difference" is 100 g minus the other components, so lab rounding can push it below
 * zero (raw chicken breast: -0.4 g). Show those as 0.
 */
function nonNegative(value: number): number {
  return Math.max(0, value);
}

/** "12.3 g", never negative. */
export function formatGrams(value: number): string {
  return `${gramsFormat.format(nonNegative(value))} g`;
}

/** "133" (the unit is shown separately), never negative. */
export function formatKcal(value: number): string {
  return kcalFormat.format(nonNegative(value));
}
