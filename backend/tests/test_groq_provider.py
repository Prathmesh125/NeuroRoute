"""Unit and integration tests for Groq LPU Provider Adapter."""

import pytest

from app.core.config import settings
from app.providers.base import LLMResponse
from app.providers.groq import GroqProvider


@pytest.fixture
def groq_provider():
    """Provides a GroqProvider operating in deterministic mock mode."""
    return GroqProvider(mock_mode=True)


def test_groq_model_tier_resolution(groq_provider: GroqProvider):
    assert groq_provider.get_model_for_tier("light") == settings.GROQ_MODEL_LIGHT
    assert groq_provider.get_model_for_tier("standard") == settings.GROQ_MODEL_STANDARD
    assert groq_provider.get_model_for_tier("advanced") == settings.GROQ_MODEL_ADVANCED
    assert groq_provider.get_model_for_tier("unknown") == settings.GROQ_MODEL_STANDARD


def test_groq_cost_calculation(groq_provider: GroqProvider):
    # 1000 input, 2000 output tokens for Light model
    cost_light = groq_provider.calculate_cost(settings.GROQ_MODEL_LIGHT, 1000, 2000)
    expected = (1000 / 1_000_000 * settings.PRICING_GROQ_LIGHT_INPUT) + (
        2000 / 1_000_000 * settings.PRICING_GROQ_LIGHT_OUTPUT
    )
    assert pytest.approx(cost_light, rel=1e-5) == expected


@pytest.mark.asyncio
async def test_groq_generate_response(groq_provider: GroqProvider):
    response: LLMResponse = await groq_provider.generate(
        prompt="What is the capital of Japan?",
        model_tier="light",
    )
    assert isinstance(response, LLMResponse)
    assert "Tokyo" in response.content
    assert response.prompt_tokens > 0
    assert response.completion_tokens > 0
    assert response.total_tokens == response.prompt_tokens + response.completion_tokens
    assert response.cost_usd > 0
    assert response.model_name == settings.GROQ_MODEL_LIGHT
    assert response.finish_reason == "STOP"


@pytest.mark.asyncio
async def test_groq_health_check(groq_provider: GroqProvider):
    health = await groq_provider.health_check()
    assert health["provider"] == "groq"
    assert "status" in health
