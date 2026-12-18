"""Import a USDA FoodData Central Foundation Foods JSON download.

    uv run python -m app.scripts.import_foundation <FoodData_Central_foundation_food_json_*.json>

From the repo root: npm run import:foundation -- <file>. Relative paths are resolved from where
npm was invoked (INIT_CWD), else from the current directory.
"""

import json
import os
import sys
from pathlib import Path

from app.db.session import get_sessionmaker
from app.foods.importer.foundation import ImportSummary, import_foundation_foods


def format_summary(summary: ImportSummary) -> tuple[list[str], list[str]]:
    """The report as (stdout lines, stderr lines)."""
    out = [
        f"Imported {summary.foods} foods, {summary.food_nutrients} nutrient values, "
        f"{summary.portions} portions ({summary.nutrients} nutrients, "
        f"{summary.measure_units} measure units, {summary.categories} categories)."
    ]
    err: list[str] = []
    if summary.warnings:
        err.append(f"{len(summary.warnings)} entries skipped:")
        err.extend(f"  - {w}" for w in summary.warnings)
    if summary.stale_food_ids:
        err.append(
            f"{len(summary.stale_food_ids)} foods in the database are not in this file and were "
            f"left in place: {', '.join(map(str, summary.stale_food_ids))}"
        )
    return out, err


def main(argv: list[str]) -> int:
    if len(argv) < 1:
        print("Usage: npm run import:foundation -- <foundation-food.json>", file=sys.stderr)
        return 1
    path = Path(os.environ.get("INIT_CWD", Path.cwd())) / argv[0]
    with path.open(encoding="utf-8") as f:
        data = json.load(f)

    with get_sessionmaker()() as session:
        summary = import_foundation_foods(session, data)

    out, err = format_summary(summary)
    for line in out:
        print(line)
    for line in err:
        print(line, file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
