"""Unit tests for AdaptiveRouter constraints, consensus mode, and breaker-aware fallback."""

import pytest

from app.core.config import settings
from app.providers.registry import ModelMetadata
from app.providers.registry import registry as provider_registry
from app.routing.adaptive_router import adaptive_router
from app.routing.circuit_breaker import circuit_breaker
from app.schemas.complexity import UserConstraints


@pytest.mark.asyncio
async def test_adaptive_router_provider_override_and_consensus() -> None:
    """Verify AdaptiveRouter respects explicit Groq/Google overrides and consensus toggle."""
    provider_registry.initialize()
    added_models: list[str] = []
    if settings.GROQ_MODEL_LIGHT not in provider_registry._models:
        provider_registry._models[settings.GROQ_MODEL_LIGHT] = ModelMetadata(
            model_id=settings.GROQ_MODEL_LIGHT,
            provider="groq",
            display_name="Groq LPU GPT-OSS 20B",
            tier="light",
            capabilities=["ultra_fast", "fast", "lpu_accelerated"],
            context_window=131072,
            input_cost_per_million=settings.PRICING_GROQ_LIGHT_INPUT,
            output_cost_per_million=settings.PRICING_GROQ_LIGHT_OUTPUT,
            availability="available",
            enabled=True,
        )
        added_models.append(settings.GROQ_MODEL_LIGHT)

    try:
        groq_decision = await adaptive_router.route(
            prompt="Explain microservices architecture patterns.",
            constraints=UserConstraints(preferred_provider="groq"),
        )
        assert "openai/gpt-oss" in groq_decision.selected_model_id

        consensus_decision = await adaptive_router.route(
            prompt="Compare CAP theorem trade-offs in distributed databases.",
            constraints=UserConstraints(consensus_mode=True),
            force_complexity_level=4,
        )
        assert consensus_decision.selected_model_tier in ("standard", "advanced")
        assert consensus_decision.selected_model_id != ""
    finally:
        for mid in added_models:
            provider_registry._models.pop(mid, None)


@pytest.mark.asyncio
async def test_adaptive_router_bypasses_open_circuit_breaker_model() -> None:
    """Verify AdaptiveRouter steers away from models whose circuit breaker is OPEN."""
    circuit_breaker.record_failure(
        "gemini-3.6-flash",
        reason="429 quota cap",
        is_daily_quota=True,
        cooldown_seconds=300.0,
    )
    decision = await adaptive_router.route(
        prompt="Design a fault-tolerant distributed ledger architecture.",
        force_complexity_level=4,
    )
    assert decision.selected_model_id != "gemini-3.6-flash"
