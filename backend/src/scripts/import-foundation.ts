// CLI: npm run import:foundation -w backend -- <path/to/FoodData_Central_foundation_food_json_*.json>
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import dataSource from '../data-source';
import { importFoundationFoods } from '../foods/import/foundation-importer';

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) {
    console.error('Usage: npm run import:foundation -w backend -- <foundation-food.json>');
    process.exitCode = 1;
    return;
  }
  // Relative paths are resolved from where npm was invoked, not from backend/.
  const path = resolve(process.env.INIT_CWD ?? process.cwd(), file);
  const json: unknown = JSON.parse(await readFile(path, 'utf8'));

  await dataSource.initialize();
  try {
    const summary = await importFoundationFoods(dataSource.manager, json);
    console.log(
      `Imported ${summary.foods} foods, ${summary.foodNutrients} nutrient values, ` +
        `${summary.portions} portions (${summary.nutrients} nutrients, ` +
        `${summary.measureUnits} measure units, ${summary.categories} categories).`,
    );
    if (summary.warnings.length > 0) {
      console.warn(`${summary.warnings.length} entries skipped:`);
      for (const w of summary.warnings) console.warn(`  - ${w}`);
    }
    if (summary.staleFoodIds.length > 0) {
      console.warn(
        `${summary.staleFoodIds.length} foods in the database are not in this file and were left ` +
          `in place: ${summary.staleFoodIds.join(', ')}`,
      );
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err: unknown) => {
  console.error(err);
  process.exitCode = 1;
});
