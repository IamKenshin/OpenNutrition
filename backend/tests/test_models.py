"""Schema facts the old TypeORM entities defined, checked on the metadata (no database needed)."""

from sqlalchemy import Double, ForeignKeyConstraint, Identity, Integer

from app.db.models import Base


def foreign_keys(table: str) -> dict[str, tuple[str, str | None]]:
    return {
        fk.name: (fk.referred_table.name, fk.ondelete)
        for fk in Base.metadata.tables[table].constraints
        if isinstance(fk, ForeignKeyConstraint) and isinstance(fk.name, str)
    }


def test_tables() -> None:
    assert set(Base.metadata.tables) == {
        "food_categories",
        "measure_units",
        "nutrients",
        "foods",
        "food_nutrients",
        "food_portions",
    }


def test_foreign_keys_keep_their_on_delete_rules() -> None:
    assert foreign_keys("foods") == {
        "fk_foods_category_id_food_categories": ("food_categories", "RESTRICT")
    }
    assert foreign_keys("food_nutrients") == {
        "fk_food_nutrients_food_id_foods": ("foods", "CASCADE"),
        "fk_food_nutrients_nutrient_id_nutrients": ("nutrients", "RESTRICT"),
    }
    assert foreign_keys("food_portions") == {
        "fk_food_portions_food_id_foods": ("foods", "CASCADE"),
        "fk_food_portions_measure_unit_id_measure_units": ("measure_units", "RESTRICT"),
    }


def test_usda_ids_are_not_generated_but_category_ids_are() -> None:
    tables = Base.metadata.tables
    for table, column in [
        ("foods", "fdc_id"),
        ("nutrients", "id"),
        ("measure_units", "id"),
        ("food_portions", "id"),
    ]:
        col = tables[table].c[column]
        assert isinstance(col.type, Integer)
        assert col.autoincrement is False, f"{table}.{column} must not be SERIAL"
    identity = tables["food_categories"].c["id"].identity
    assert isinstance(identity, Identity)
    assert identity.always is True


def test_indexes() -> None:
    names = {i.name for t in Base.metadata.tables.values() for i in t.indexes}
    assert names == {
        "ix_foods_description_trgm",
        "ix_foods_category_id",
        "ix_food_nutrients_nutrient_id",
        "ix_food_portions_food_id",
    }


def test_amounts_are_double_precision() -> None:
    nutrients = Base.metadata.tables["food_nutrients"]
    for column in ("amount", "min", "max", "median"):
        assert isinstance(nutrients.c[column].type, Double)
    assert nutrients.c["amount"].nullable is False
