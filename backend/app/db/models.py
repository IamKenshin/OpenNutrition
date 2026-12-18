"""Imports every model module so `Base.metadata` holds the full schema.

Alembic's env.py imports this module. A new feature's models.py must be added here, or
autogenerate won't see its tables.
"""

from app.db.base import Base
from app.foods import models as foods_models

__all__ = ["Base", "foods_models"]
