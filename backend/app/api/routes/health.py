"""Health check and system settings status routes verifying runtime, database, providers, and guardrails."""

import time
from datetime import datetime, timezone
from typing import List, Optional

from fastapi import APIRouter, Depends, status
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.runtime_settings import (
    GovernanceSettings,
    GovernanceSettingsUpdate,
    runtime_settings,
)
from app.database.models import (
    BenchmarkResultModel,
    BenchmarkRunModel,
    ComponentRegistryModel,
    DocumentChunkModel,
    ExecutionEdgeModel,
    ExecutionEventModel,
    ExecutionModel,
    ExecutionNodeModel,
    RequestModel,
)
from app.database.session import (
    check_db_health,
    ensure_db_initialized,
    get_db,
    is_db_connectivity_error,
    raise_db_unavailable,
)
from app.providers.registry import registry
from app.routing.circuit_breaker import circuit_breaker
from app.schemas.health import (
    DatabaseHealth,
    DatabaseStatus,
    GovernanceToggles,
    GuardrailsConfig,
    HealthCheckResponse,
    PingResponse,
    PricingTierRates,
    ProviderConfig,
    ProviderStatus,
    SystemStatusResponse,
    TableStatus,
)

router = APIRouter(tags=["Health & Status"])


def _mask_credential(key: str) -> str:
    if not key:
        return "Not Configured"
    clean = key.strip()
    if len(clean) <= 8:
        return "••••••••"
    return f"{clean[:4]}...{clean[-4:]}"


def _detect_gemini_format(key: str) -> tuple[str, Optional[str]]:
    if not key:
        return "Unconfigured", None
    clean = key.strip()
    if clean.startswith("AQ"):
        return (
            "AQ. (Google Cloud Bound Key)",
            "Ensure Google Cloud Console credential has Generative Language API enabled under API restrictions.",
        )
    elif clean.startswith("AIzaSy"):
        return (
            "AIzaSy... (Google AI Studio Key)",
            "Direct Google AI Studio developer credential with official GenAI SDK quota.",
        )
    return "Custom Google GenAI Key", None


@router.get(
    "/health",
    response_model=HealthCheckResponse,
    status_code=status.HTTP_200_OK,
    summary="Service Health Check",
    description="Returns connectivity status for database, AI providers, and application runtime.",
)
async def get_health_status() -> HealthCheckResponse:
    db_result = await check_db_health()

    gemini_status = "configured" if bool(settings.GEMINI_API_KEY) else "unconfigured_mock_fallback"
    groq_status = "configured" if bool(settings.GROQ_API_KEY) else "disabled"
    openrouter_status = "configured" if bool(settings.OPENROUTER_API_KEY) else "disabled"

    db_health = DatabaseHealth(
        status=db_result.get("status", "unknown"),
        engine=db_result.get("engine", "unknown"),
        message=db_result.get("message"),
    )

    overall_status = "healthy" if db_health.status == "connected" else "degraded"

    return HealthCheckResponse(
        status=overall_status,
        timestamp=datetime.now(timezone.utc).isoformat(),
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        database=db_health,
        providers=ProviderStatus(
            gemini=gemini_status,
            groq=groq_status,
            openrouter=openrouter_status,
        ),
    )


@router.get(
    "/system/status",
    response_model=SystemStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Complete System Settings & Configuration Status",
    description="Inspects real backend configuration, live database tables, dynamic credential masking, and guardrail budgets.",
)
async def get_system_status(db: AsyncSession = Depends(get_db)) -> SystemStatusResponse:
    db_result = await check_db_health()

    # 1. Query live row counts across all 9 synchronized models
    tables_to_count = [
        ("requests", RequestModel),
        ("executions", ExecutionModel),
        ("execution_nodes", ExecutionNodeModel),
        ("execution_edges", ExecutionEdgeModel),
        ("execution_events", ExecutionEventModel),
        ("component_registry", ComponentRegistryModel),
        ("benchmark_runs", BenchmarkRunModel),
        ("benchmark_results", BenchmarkResultModel),
        ("document_chunks", DocumentChunkModel),
    ]

    table_statuses: List[TableStatus] = []
    total_records = 0
    for name, model_cls in tables_to_count:
        try:
            cnt = (await db.execute(select(func.count(model_cls.id)))).scalar() or 0
        except Exception:
            cnt = 0
        table_statuses.append(TableStatus(name=name, count=cnt))
        total_records += cnt

    # Detect DB host type
    db_url_str = str(settings.DATABASE_URL)
    if "supabase" in db_url_str:
        host_type = "Cloud Supabase (PostgreSQL 15 + pgvector)"
    elif "postgresql" in db_url_str:
        host_type = "Remote PostgreSQL Instance (asyncpg pool)"
    else:
        host_type = "Local SQLite (aiosqlite embedded)"

    db_status = DatabaseStatus(
        status=db_result.get("status", "connected"),
        engine=db_result.get("engine", "PostgreSQL asyncpg"),
        host_type=host_type,
        tables=table_statuses,
        total_records=total_records,
    )

    # 2. Dynamic Provider Configurations
    gemini_fmt, gemini_notice = _detect_gemini_format(settings.GEMINI_API_KEY)
    gemini_cfg = ProviderConfig(
        provider_name="Google GenAI SDK",
        status="configured" if settings.GEMINI_API_KEY else "unconfigured_fallback",
        key_masked=_mask_credential(settings.GEMINI_API_KEY),
        key_format=gemini_fmt,
        models_configured=[
            settings.GEMINI_MODEL_LIGHT,
            settings.GEMINI_MODEL_STANDARD,
            settings.GEMINI_MODEL_ADVANCED,
        ],
        p50_latency_estimate="180ms - 280ms",
        notice=gemini_notice,
    )

    groq_cfg = ProviderConfig(
        provider_name="GroqCloud OpenAI-Compatible API",
        status="configured" if settings.GROQ_API_KEY else "disabled",
        key_masked=_mask_credential(settings.GROQ_API_KEY),
        key_format="gsk_... (GroqCloud LPU Key)" if settings.GROQ_API_KEY else "Not Configured",
        models_configured=[
            settings.GROQ_MODEL_LIGHT,
            settings.GROQ_MODEL_STANDARD,
        ],
        p50_latency_estimate="120ms - 150ms",
        notice="Hardware LPU-accelerated sub-150ms execution tier with zero-token failover support.",
    )

    providers = {
        "gemini": gemini_cfg,
        "groq": groq_cfg,
    }

    # 3. Dynamic Execution Guardrails & Governance Toggles (from PostgreSQL-backed runtime_settings)
    gov = runtime_settings.get()
    guardrails = GuardrailsConfig(
        max_escalations=gov.max_escalations,
        execution_timeout_sec=gov.execution_timeout_sec,
        python_sandbox_timeout_sec=gov.python_sandbox_timeout_sec,
        token_ceiling=gov.token_ceiling,
        max_cost_per_request_usd=gov.max_cost_per_request_usd,
        max_model_calls=gov.max_model_calls,
        max_tool_calls=gov.max_tool_calls,
    )
    governance_toggles = GovernanceToggles(
        pii_firewall_enabled=gov.pii_firewall_enabled,
        pii_mask_emails=gov.pii_mask_emails,
        pii_mask_phones=gov.pii_mask_phones,
        pii_strict_block=gov.pii_strict_block,
        allow_auto_escalation=gov.allow_auto_escalation,
        enable_semantic_cache=gov.enable_semantic_cache,
        enable_bandit_routing=gov.enable_bandit_routing,
    )

    # 4. Configured Pricing Rates
    pricing = {
        "google": {
            "light": PricingTierRates(
                input_usd_per_million=settings.PRICING_GEMINI_LIGHT_INPUT,
                output_usd_per_million=settings.PRICING_GEMINI_LIGHT_OUTPUT,
            ),
            "standard": PricingTierRates(
                input_usd_per_million=settings.PRICING_GEMINI_STANDARD_INPUT,
                output_usd_per_million=settings.PRICING_GEMINI_STANDARD_OUTPUT,
            ),
            "advanced": PricingTierRates(
                input_usd_per_million=settings.PRICING_GEMINI_ADVANCED_INPUT,
                output_usd_per_million=settings.PRICING_GEMINI_ADVANCED_OUTPUT,
            ),
        },
        "groq": {
            "light": PricingTierRates(
                input_usd_per_million=settings.PRICING_GROQ_LIGHT_INPUT,
                output_usd_per_million=settings.PRICING_GROQ_LIGHT_OUTPUT,
            ),
            "standard": PricingTierRates(
                input_usd_per_million=settings.PRICING_GROQ_STANDARD_INPUT,
                output_usd_per_million=settings.PRICING_GROQ_STANDARD_OUTPUT,
            ),
        },
    }

    # 5. Security Boundaries
    security_boundaries = [
        {
            "name": "Python Sandbox Subprocess",
            "rule": "Executes in -I isolated mode with sanitized environment, 5s hard timeout, and 50KB stdout cap.",
        },
        {
            "name": "AST Calculator Runtimes",
            "rule": "Parses mathematical AST grammar with zero eval() vulnerabilities or globals access.",
        },
        {
            "name": "In-Memory Tabular Streamer",
            "rule": "Pandas streaming without external filesystem modifications or arbitrary shell calls.",
        },
        {
            "name": "Credential & Environment Shield",
            "rule": "Multi-layer .gitignore and environment isolation strictly guarding all credentials.",
        },
    ]

    cb_statuses = {
        m.model_id: circuit_breaker.get_status(m.model_id)
        for m in registry.list_models()
    }

    return SystemStatusResponse(
        app_name=settings.APP_NAME,
        version=settings.APP_VERSION,
        environment=settings.APP_ENV,
        debug=settings.APP_DEBUG,
        server_time=datetime.now(timezone.utc).isoformat(),
        database=db_status,
        providers=providers,
        guardrails=guardrails,
        governance_toggles=governance_toggles,
        pricing=pricing,
        security_boundaries=security_boundaries,
        circuit_breakers=cb_statuses,
    )


@router.post(
    "/system/ping",
    response_model=PingResponse,
    status_code=status.HTTP_200_OK,
    summary="Interactive Diagnostic Ping Test",
    description="Measures real-time round-trip latency to Database, Gemini API, and Groq LPU engine.",
)
async def ping_system(db: AsyncSession = Depends(get_db)) -> PingResponse:
    # 1. Ping Database
    t0_db = time.perf_counter()
    try:
        await db.execute(text("SELECT 1"))
        db_ms = round((time.perf_counter() - t0_db) * 1000, 1)
        db_st = "connected"
    except Exception as exc:
        db_ms = round((time.perf_counter() - t0_db) * 1000, 1)
        db_st = f"degraded: {str(exc)[:30]}"

    # 2. Ping Google Gemini Provider
    t0_gem = time.perf_counter()
    if settings.GEMINI_API_KEY:
        try:
            gem_provider = registry.get_provider("google")
            gem_hc = await gem_provider.health_check()
            gem_ms = round((time.perf_counter() - t0_gem) * 1000, 1)
            if isinstance(gem_hc, dict):
                raw_st = str(gem_hc.get("status", "unknown"))
                if raw_st == "connected":
                    gem_st = "connected"
                elif raw_st == "ready":
                    gem_st = "mock_offline"
                elif raw_st == "geo_blocked":
                    gem_st = "geo_blocked: Render region unsupported by Google Gemini (move to Oregon/Ohio)"
                else:
                    err_snippet = str(gem_hc.get("error") or raw_st)[:90]
                    gem_st = f"degraded: {err_snippet}"
            else:
                gem_st = "connected" if gem_hc else "unreachable"
        except Exception:
            gem_ms = round((time.perf_counter() - t0_gem) * 1000, 1)
            gem_st = "offline_fallback"
    else:
        gem_ms = 0.0
        gem_st = "unconfigured"

    # 3. Ping Groq LPU Provider
    t0_groq = time.perf_counter()
    if settings.GROQ_API_KEY:
        try:
            groq_provider = registry.get_provider("groq")
            groq_hc = await groq_provider.health_check()
            groq_ms = round((time.perf_counter() - t0_groq) * 1000, 1)
            if isinstance(groq_hc, dict):
                raw_st = str(groq_hc.get("status", "unknown"))
                if raw_st == "connected":
                    groq_st = "connected"
                elif raw_st == "ready":
                    groq_st = "mock_offline"
                else:
                    err_snippet = str(groq_hc.get("error") or raw_st)[:90]
                    groq_st = f"degraded: {err_snippet}"
            else:
                groq_st = "connected" if groq_hc else "unreachable"
        except Exception:
            groq_ms = round((time.perf_counter() - t0_groq) * 1000, 1)
            groq_st = "offline"
    else:
        groq_ms = 0.0
        groq_st = "disabled"

    return PingResponse(
        database_status=db_st,
        database_ping_ms=db_ms,
        gemini_status=gem_st,
        gemini_ping_ms=gem_ms,
        groq_status=groq_st,
        groq_ping_ms=groq_ms,
        timestamp=datetime.now(timezone.utc).isoformat(),
    )


@router.get(
    "/system/settings",
    response_model=GovernanceSettings,
    status_code=status.HTTP_200_OK,
    summary="Get Persisted Governance & Guardrail Settings",
    description="Retrieve live PostgreSQL-backed budget ceilings, timeouts, and security policy toggles.",
)
async def get_system_settings(db: AsyncSession = Depends(get_db)) -> GovernanceSettings:
    try:
        await ensure_db_initialized()
        return await runtime_settings.load_from_db(db)
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="loading system settings")
        raise


@router.put(
    "/system/settings",
    response_model=GovernanceSettings,
    status_code=status.HTTP_200_OK,
    summary="Update & Persist Governance & Guardrail Settings",
    description="Persist edited budget ceilings, timeouts, and security policy toggles into PostgreSQL and apply immediately.",
)
@router.patch(
    "/system/settings",
    response_model=GovernanceSettings,
    status_code=status.HTTP_200_OK,
    include_in_schema=False,
)
async def update_system_settings(
    payload: GovernanceSettingsUpdate,
    db: AsyncSession = Depends(get_db),
) -> GovernanceSettings:
    try:
        await ensure_db_initialized()
        return await runtime_settings.update(db, payload)
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="updating system settings")
        raise


@router.post(
    "/system/settings/reset",
    response_model=GovernanceSettings,
    status_code=status.HTTP_200_OK,
    summary="Reset Governance Settings to Environment Defaults",
)
async def reset_system_settings(db: AsyncSession = Depends(get_db)) -> GovernanceSettings:
    try:
        await ensure_db_initialized()
        return await runtime_settings.reset_to_defaults(db)
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="resetting system settings")
        raise

