"""Response body of `GET /health`, in the shape @nestjs/terminus produced.

{"status": "ok" | "error",
 "info":    {<key>: {"status": "up", ...}},     # checks that passed
 "error":   {<key>: {"status": "down", ...}},   # checks that failed
 "details": {<key>: {...}}}                     # every check
"""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class IndicatorResult(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    status: Literal["up", "down"]
    message: str | None = None
    response_time: int | None = Field(default=None, alias="responseTime")


class HealthCheckResult(BaseModel):
    status: Literal["ok", "error"]
    info: dict[str, IndicatorResult]
    error: dict[str, IndicatorResult]
    details: dict[str, IndicatorResult]

    def to_json(self) -> dict[str, object]:
        # Like Terminus: absent fields are left out, not sent as null.
        return self.model_dump(mode="json", by_alias=True, exclude_none=True)
