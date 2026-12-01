"""Dynamic PostgreSQL-backed Governance & Guardrail Settings with lock-free runtime snapshot."""

from datetime import datetime, timezone
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import settings
from app.core.logging import logger
from app.database.models import SystemSettingModel, utc_now


class GovernanceSettings(BaseModel):
    """Authoritative runtime governance limits & security policy switches."""

    # Execution guardrails & ceilings
    max_escalations: int = Field(default=settings.MAX_ESCALATIONS, ge=0, le=5)
    execution_timeout_sec: float = Field(default=settings.MAX_EXECUTION_TIME, ge=2.0, le=300.0)
    python_sandbox_timeout_sec: float = Field(default=settings.PYTHON_EXECUTION_TIMEOUT, ge=0.5, le=30.0)
    token_ceiling: int = Field(default=settings.MAX_TOKEN_BUDGET, ge=256, le=500000)
    max_cost_per_request_usd: float = Field(default=settings.MAX_REQUEST_COST, ge=0.0001, le=50.0)
    max_model_calls: int = Field(default=settings.MAX_MODEL_CALLS, ge=1, le=20)
    max_tool_calls: int = Field(default=settings.MAX_TOOL_CALLS, ge=0, le=20)

    # Security & routing policy toggles
    pii_firewall_enabled: bool = True
    pii_mask_emails: bool = True
    pii_mask_phones: bool = True
    pii_strict_block: bool = False
    allow_auto_escalation: bool = True
    enable_semantic_cache: bool = True
    enable_bandit_routing: bool = True

    updated_at: Optional[str] = None


class GovernanceSettingsUpdate(BaseModel):
    """Partial or full update payload validated before persistence."""

    max_escalations: Optional[int] = Field(default=None, ge=0, le=5)
    execution_timeout_sec: Optional[float] = Field(default=None, ge=2.0, le=300.0)
    python_sandbox_timeout_sec: Optional[float] = Field(default=None, ge=0.5, le=30.0)
    token_ceiling: Optional[int] = Field(default=None, ge=256, le=500000)
    max_cost_per_request_usd: Optional[float] = Field(default=None, ge=0.0001, le=50.0)
    max_model_calls: Optional[int] = Field(default=None, ge=1, le=20)
    max_tool_calls: Optional[int] = Field(default=None, ge=0, le=20)

    pii_firewall_enabled: Optional[bool] = None
    pii_mask_emails: Optional[bool] = None
    pii_mask_phones: Optional[bool] = None
    pii_strict_block: Optional[bool] = None
    allow_auto_escalation: Optional[bool] = None
    enable_semantic_cache: Optional[bool] = None
    enable_bandit_routing: Optional[bool] = None


def _default_governance() -> GovernanceSettings:
    return GovernanceSettings(
        max_escalations=settings.MAX_ESCALATIONS,
        execution_timeout_sec=settings.MAX_EXECUTION_TIME,
        python_sandbox_timeout_sec=settings.PYTHON_EXECUTION_TIMEOUT,
        token_ceiling=settings.MAX_TOKEN_BUDGET,
        max_cost_per_request_usd=settings.MAX_REQUEST_COST,
        max_model_calls=settings.MAX_MODEL_CALLS,
        max_tool_calls=settings.MAX_TOOL_CALLS,
    )


class RuntimeSettingsManager:
    """Maintains an in-memory snapshot synchronized with the PostgreSQL/SQLite system_settings row."""

    ROW_ID = "default"

    def __init__(self) -> None:
        self._current: GovernanceSettings = _default_governance()

    def get(self) -> GovernanceSettings:
        """Zero-latency read used across orchestrator, router, guardrails, and firewall."""
        return self._current

    def reset(self) -> None:
        """Restore env defaults in memory (isolated test helper)."""
        self._current = _default_governance()

    def set_snapshot(self, cfg: GovernanceSettings) -> GovernanceSettings:
        self._current = cfg
        return self._current

    def _from_row(self, row: SystemSettingModel) -> GovernanceSettings:
        return GovernanceSettings(
            max_escalations=int(row.max_escalations),
            execution_timeout_sec=float(row.execution_timeout_sec),
            python_sandbox_timeout_sec=float(row.python_sandbox_timeout_sec),
            token_ceiling=int(row.token_ceiling),
            max_cost_per_request_usd=float(row.max_cost_per_request_usd),
            max_model_calls=int(row.max_model_calls),
            max_tool_calls=int(row.max_tool_calls),
            pii_firewall_enabled=bool(row.pii_firewall_enabled),
            pii_mask_emails=bool(row.pii_mask_emails),
            pii_mask_phones=bool(row.pii_mask_phones),
            pii_strict_block=bool(row.pii_strict_block),
            allow_auto_escalation=bool(row.allow_auto_escalation),
            enable_semantic_cache=bool(row.enable_semantic_cache),
            enable_bandit_routing=bool(row.enable_bandit_routing),
            updated_at=row.updated_at.isoformat() if row.updated_at else None,
        )

    async def load_from_db(self, db: AsyncSession) -> GovernanceSettings:
        """Load persisted governance settings row, seeding defaults on first boot."""
        res = await db.execute(select(SystemSettingModel).where(SystemSettingModel.id == self.ROW_ID))
        row = res.scalar_one_or_none()
        if row is None:
            defaults = _default_governance()
            row = SystemSettingModel(
                id=self.ROW_ID,
                max_escalations=defaults.max_escalations,
                execution_timeout_sec=defaults.execution_timeout_sec,
                python_sandbox_timeout_sec=defaults.python_sandbox_timeout_sec,
                token_ceiling=defaults.token_ceiling,
                max_cost_per_request_usd=defaults.max_cost_per_request_usd,
                max_model_calls=defaults.max_model_calls,
                max_tool_calls=defaults.max_tool_calls,
                pii_firewall_enabled=defaults.pii_firewall_enabled,
                pii_mask_emails=defaults.pii_mask_emails,
                pii_mask_phones=defaults.pii_mask_phones,
                pii_strict_block=defaults.pii_strict_block,
                allow_auto_escalation=defaults.allow_auto_escalation,
                enable_semantic_cache=defaults.enable_semantic_cache,
                enable_bandit_routing=defaults.enable_bandit_routing,
                updated_at=utc_now(),
            )
            db.add(row)
            await db.commit()
            await db.refresh(row)

        self._current = self._from_row(row)
        logger.info(
            f"Loaded runtime governance settings (max_cost=${self._current.max_cost_per_request_usd:.4f}, "
            f"tokens={self._current.token_ceiling}, pii_firewall={self._current.pii_firewall_enabled})."
        )
        return self._current

    async def update(self, db: AsyncSession, patch: GovernanceSettingsUpdate) -> GovernanceSettings:
        """Validate, persist to DB, and refresh in-memory runtime settings atomically."""
        res = await db.execute(select(SystemSettingModel).where(SystemSettingModel.id == self.ROW_ID))
        row = res.scalar_one_or_none()
        if row is None:
            await self.load_from_db(db)
            res = await db.execute(select(SystemSettingModel).where(SystemSettingModel.id == self.ROW_ID))
            row = res.scalar_one()

        merged_data = self._from_row(row).model_dump()
        patch_data = patch.model_dump(exclude_none=True)
        merged_data.update(patch_data)
        validated = GovernanceSettings(**merged_data)

        for field_name in (
            "max_escalations",
            "execution_timeout_sec",
            "python_sandbox_timeout_sec",
            "token_ceiling",
            "max_cost_per_request_usd",
            "max_model_calls",
            "max_tool_calls",
            "pii_firewall_enabled",
            "pii_mask_emails",
            "pii_mask_phones",
            "pii_strict_block",
            "allow_auto_escalation",
            "enable_semantic_cache",
            "enable_bandit_routing",
        ):
            setattr(row, field_name, getattr(validated, field_name))

        row.updated_at = utc_now()
        await db.commit()
        await db.refresh(row)
        self._current = self._from_row(row)
        return self._current

    async def reset_to_defaults(self, db: AsyncSession) -> GovernanceSettings:
        """Restore .env default ceilings & policy toggles in database and memory."""
        defaults = _default_governance()
        patch = GovernanceSettingsUpdate(
            max_escalations=defaults.max_escalations,
            execution_timeout_sec=defaults.execution_timeout_sec,
            python_sandbox_timeout_sec=defaults.python_sandbox_timeout_sec,
            token_ceiling=defaults.token_ceiling,
            max_cost_per_request_usd=defaults.max_cost_per_request_usd,
            max_model_calls=defaults.max_model_calls,
            max_tool_calls=defaults.max_tool_calls,
            pii_firewall_enabled=True,
            pii_mask_emails=True,
            pii_mask_phones=True,
            pii_strict_block=False,
            allow_auto_escalation=True,
            enable_semantic_cache=True,
            enable_bandit_routing=True,
        )
        return await self.update(db, patch)


runtime_settings = RuntimeSettingsManager()
