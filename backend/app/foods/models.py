"""USDA FoodData Central Foundation foods schema.

A faithful port of the old TypeORM entities: the same tables, columns, types, nullability,
defaults, foreign keys (with their ON DELETE rules) and indexes. Attribute names equal column
names. Amounts stay `double precision` as in the TypeORM schema rather than `numeric`: the
port changes no column types, and the API returns them as plain JSON numbers. Constraint and
index names come from the naming convention in `app/db/base.py`.
"""

import datetime

from sqlalchemy import (
    CheckConstraint,
    Double,
    ForeignKey,
    Identity,
    Index,
    Integer,
    Text,
    false,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


class FoodCategory(Base):
    """USDA food category (e.g. "Dairy and Egg Products").

    Foundation foods carry only the description at the top level, so it is the natural key and
    the id is our own.
    """

    __tablename__ = "food_categories"

    id: Mapped[int] = mapped_column(Integer, Identity(always=True), primary_key=True)
    # FDC category code (e.g. "0100") when the source provides it.
    code: Mapped[str | None] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text, unique=True)


class MeasureUnit(Base):
    """USDA FDC household measure unit (e.g. 1001 = tablespoon)."""

    __tablename__ = "measure_units"

    # FDC `measureUnit.id`.
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    name: Mapped[str] = mapped_column(Text)
    abbreviation: Mapped[str | None] = mapped_column(Text)


class Nutrient(Base):
    """USDA FDC nutrient definition (e.g. 1003 = Protein, 1008 = Energy in kcal)."""

    __tablename__ = "nutrients"

    # FDC `nutrient.id`.
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    # Legacy SR nutrient number. Text, because values like "269.3" occur.
    number: Mapped[str | None] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text)
    # g, mg, µg, kcal, kJ, IU.
    unit_name: Mapped[str] = mapped_column(Text)
    # USDA display order; lower sorts first.
    rank: Mapped[int | None] = mapped_column(Integer)


class Food(Base):
    """A USDA FDC Foundation food. Nutrient amounts in `nutrients` are per 100 g."""

    __tablename__ = "foods"
    __table_args__ = (
        # Fuzzy description search (pg_trgm word similarity). The migration creates the pg_trgm
        # extension before this index.
        Index(
            "ix_foods_description_trgm",
            "description",
            postgresql_using="gin",
            postgresql_ops={"description": "gin_trgm_ops"},
        ),
    )

    # FDC `fdcId`.
    fdc_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    description: Mapped[str] = mapped_column(Text)
    category_id: Mapped[int | None] = mapped_column(
        ForeignKey("food_categories.id", ondelete="RESTRICT"), index=True
    )
    # Legacy SR NDB number, links back to SR Legacy.
    ndb_number: Mapped[int | None] = mapped_column(Integer)
    publication_date: Mapped[datetime.date | None]
    is_historical_reference: Mapped[bool] = mapped_column(server_default=false(), default=False)
    # Nitrogen-to-protein factor (e.g. 6.38 for dairy).
    protein_conversion_factor: Mapped[float | None] = mapped_column(Double)
    # Atwater-specific kcal/g factors used to compute this food's energy.
    calorie_factor_protein: Mapped[float | None] = mapped_column(Double)
    calorie_factor_fat: Mapped[float | None] = mapped_column(Double)
    calorie_factor_carbohydrate: Mapped[float | None] = mapped_column(Double)

    category: Mapped[FoodCategory | None] = relationship()
    nutrients: Mapped[list["FoodNutrient"]] = relationship(
        back_populates="food", passive_deletes=True
    )
    portions: Mapped[list["FoodPortion"]] = relationship(
        back_populates="food", passive_deletes=True
    )


class FoodNutrient(Base):
    """Amount of one nutrient in one food, per 100 g, with USDA lab provenance."""

    __tablename__ = "food_nutrients"

    food_id: Mapped[int] = mapped_column(
        ForeignKey("foods.fdc_id", ondelete="CASCADE"), primary_key=True, autoincrement=False
    )
    nutrient_id: Mapped[int] = mapped_column(
        ForeignKey("nutrients.id", ondelete="RESTRICT"),
        primary_key=True,
        autoincrement=False,
        index=True,
    )
    # Per 100 g, in the nutrient's `unit_name`.
    amount: Mapped[float] = mapped_column(Double)
    min: Mapped[float | None] = mapped_column(Double)
    max: Mapped[float | None] = mapped_column(Double)
    median: Mapped[float | None] = mapped_column(Double)
    # Number of analytical samples behind `amount`.
    data_points: Mapped[int | None] = mapped_column(Integer)
    # FDC derivation code: A = analytical, NC = calculated, AS = summed, ...
    derivation_code: Mapped[str | None] = mapped_column(Text)

    food: Mapped[Food] = relationship(back_populates="nutrients")
    nutrient: Mapped[Nutrient] = relationship()


class FoodPortion(Base):
    """A household measure for a food, e.g. "1 container (5.3 oz) = 150 g"."""

    __tablename__ = "food_portions"
    __table_args__ = (CheckConstraint("gram_weight > 0", name="gram_weight_positive"),)

    # FDC `foodPortions[].id`.
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)
    food_id: Mapped[int] = mapped_column(ForeignKey("foods.fdc_id", ondelete="CASCADE"), index=True)
    # How many of the unit, e.g. the "1" in "1 tbsp".
    amount: Mapped[float] = mapped_column(Double)
    measure_unit_id: Mapped[int | None] = mapped_column(
        ForeignKey("measure_units.id", ondelete="RESTRICT")
    )
    # Free-text qualifier, e.g. "5.3 oz", "liquid oil".
    modifier: Mapped[str | None] = mapped_column(Text)
    # Free-text description used when the unit is "undetermined".
    portion_description: Mapped[str | None] = mapped_column(Text)
    gram_weight: Mapped[float] = mapped_column(Double)
    sequence_number: Mapped[int | None] = mapped_column(Integer)
    min_year_acquired: Mapped[int | None] = mapped_column(Integer)

    food: Mapped[Food] = relationship(back_populates="portions")
    measure_unit: Mapped[MeasureUnit | None] = relationship()
