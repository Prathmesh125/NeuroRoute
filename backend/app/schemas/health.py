"""Health Check and System Status response schemas."""

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class DatabaseHealth(BaseModel):
    status: str
    engine: str
    message: Optional[str] = None


class ProviderStatus(BaseModel):
    gemini: str
    groq: str
    openrouter: str


class HealthCheckResponse(BaseModel):
    status: str = Field(..., description="Overall service status (healthy/degraded)")
    timestamp: str = Field(..., description="ISO 8601 UTC timestamp")
    app_name: str
    version: str
    environment: str
    database: DatabaseHealth
    providers: ProviderStatus


class TableStatus(BaseModel):
    name: str
    count: int


class DatabaseStatus(BaseModel):
    status: str
    engine: str
    host_type: str
    tables: List[TableStatus]
    total_records: int


class ProviderConfig(BaseModel):
    provider_name: str
    status: str
    key_masked: str
    key_format: str
    models_configured: List[str]
    p50_latency_estimate: str
    notice: Optional[str] = None


class GuardrailsConfig(BaseModel):
    max_escalations: int
    execution_timeout_sec: float
    python_sandbox_timeout_sec: float
    token_ceiling: int
    max_cost_per_request_usd: float
    max_model_calls: int
    max_tool_calls: int


class GovernanceToggles(BaseModel):
    pii_firewall_enabled: bool = True
    pii_mask_emails: bool = True
    pii_mask_phones: bool = True
    pii_strict_block: bool = False
    allow_auto_escalation: bool = True
    enable_semantic_cache: bool = True
    enable_bandit_routing: bool = True


class PricingTierRates(BaseModel):
    input_usd_per_million: float
    output_usd_per_million: float


class SystemStatusResponse(BaseModel):
    app_name: str
    version: str
    environment: str
    debug: bool
    server_time: str
    database: DatabaseStatus
    providers: Dict[str, ProviderConfig]
    guardrails: GuardrailsConfig
    governance_toggles: GovernanceToggles = Field(default_factory=GovernanceToggles)
    pricing: Dict[str, Dict[str, PricingTierRates]]
    security_boundaries: List[Dict[str, str]]
    circuit_breakers: Dict[str, Any] = Field(default_factory=dict)


class PingResponse(BaseModel):
    database_status: str
    database_ping_ms: float
    gemini_status: str
    gemini_ping_ms: float
    groq_status: str
    groq_ping_ms: float
    timestamp: str
