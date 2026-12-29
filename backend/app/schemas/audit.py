from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from app.core.audit_store import RETENTION_DAYS


class AuditSearch(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    page: int = Field(default=1, ge=1, le=10_000)
    page_size: int = Field(default=25, ge=1, le=100)
    days: int = Field(default=7, ge=1, le=RETENTION_DAYS)
    event_type: str = Field(default="", max_length=48)
    outcome: Literal["", "success", "failure", "blocked"] = ""
    q: str = Field(default="", max_length=120)


class AuditEventResponse(BaseModel):
    id: int
    created_at: datetime
    event_type: str
    outcome: str
    # Nome e e-mail atuais da conta; depois de excluída, resta o e-mail mascarado
    actor_name: str | None
    actor_email: str | None
    actor_label: str | None
    ip_address: str | None
    resource_type: str | None
    resource_id: str | None
    resource_label: str | None
    details: dict[str, Any] | None


class AuditPage(BaseModel):
    items: list[AuditEventResponse]
    total: int
    page: int
    page_size: int
    retention_days: int = RETENTION_DAYS
