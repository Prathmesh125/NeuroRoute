"""Unit and integration tests for AI Model Providers and Registry."""

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.providers.base import LLMResponse
from app.providers.gemini import GeminiProvider
from app.providers.registry import registry


@pytest.fixture
def gemini_provider():
    """Provides a GeminiProvider instance operating in deterministic test mode."""
    return GeminiProvider(mock_mode=True)


def test_model_tier_resolution(gemini_provider: GeminiProvider):
    assert gemini_provider.get_model_for_tier("light") == settings.GEMINI_MODEL_LIGHT
    assert gemini_provider.get_model_for_tier("standard") == settings.GEMINI_MODEL_STANDARD
    assert gemini_provider.get_model_for_tier("advanced") == settings.GEMINI_MODEL_ADVANCED
    # Fallback to standard for unknown tier
    assert gemini_provider.get_model_for_tier("unknown_tier") == settings.GEMINI_MODEL_STANDARD


def test_cost_calculation(gemini_provider: GeminiProvider):
    # Test Light model pricing
    # 1000 input tokens, 2000 output tokens
    cost_light = gemini_provider.calculate_cost(settings.GEMINI_MODEL_LIGHT, 1000, 2000)
    expected_light = (1000 / 1_000_000 * settings.PRICING_GEMINI_LIGHT_INPUT) + (
        2000 / 1_000_000 * settings.PRICING_GEMINI_LIGHT_OUTPUT
    )
    assert pytest.approx(cost_light, rel=1e-5) == expected_light

    # Test Advanced model pricing
    cost_adv = gemini_provider.calculate_cost(settings.GEMINI_MODEL_ADVANCED, 10_000, 5_000)
    expected_adv = (10_000 / 1_000_000 * settings.PRICING_GEMINI_ADVANCED_INPUT) + (
        5_000 / 1_000_000 * settings.PRICING_GEMINI_ADVANCED_OUTPUT
    )
    assert pytest.approx(cost_adv, rel=1e-5) == expected_adv


@pytest.mark.asyncio
async def test_gemini_generate_response(gemini_provider: GeminiProvider):
    response: LLMResponse = await gemini_provider.generate(
        prompt="What is the capital of Japan?",
        model_tier="light",
    )

    assert isinstance(response, LLMResponse)
    assert "Tokyo" in response.content
    assert response.prompt_tokens > 0
    assert response.completion_tokens > 0
    assert response.total_tokens == response.prompt_tokens + response.completion_tokens
    assert response.latency_ms > 0
    assert response.cost_usd > 0
    assert response.model_name == settings.GEMINI_MODEL_LIGHT
    assert response.provider_name == "google"


@pytest.mark.asyncio
async def test_gemini_streaming(gemini_provider: GeminiProvider):
    chunks = []
    async for chunk in gemini_provider.stream("What is the capital of Japan?", model_tier="light"):
        chunks.append(chunk)

    assert len(chunks) > 0
    full_text = "".join(chunks)
    assert "Tokyo" in full_text


@pytest.mark.asyncio
async def test_gemini_health_check(gemini_provider: GeminiProvider):
    health = await gemini_provider.health_check()
    assert health["status"] in ["ready", "connected", "degraded"]
    assert health["provider"] == "google"


def test_registry_models():
    models = registry.list_models()
    assert len(models) >= 3

    light_model = registry.get_model_for_tier("light")
    assert light_model.tier == "light"
    assert light_model.model_id in [settings.GEMINI_MODEL_LIGHT, settings.GROQ_MODEL_LIGHT]
    assert "fast" in light_model.capabilities

    standard_model = registry.get_model_for_tier("standard")
    assert standard_model.tier == "standard"
    assert standard_model.model_id == settings.GEMINI_MODEL_STANDARD

    advanced_model = registry.get_model_for_tier("advanced")
    assert advanced_model.tier == "advanced"
    assert advanced_model.model_id == settings.GEMINI_MODEL_ADVANCED
    assert "complex_reasoning" in advanced_model.capabilities


@pytest.mark.asyncio
async def test_models_api_endpoints(client: AsyncClient):
    # GET /api/v1/models
    response = await client.get("/api/v1/models")
    assert response.status_code == 200
    models_data = response.json()
    assert len(models_data) >= 3

    model_ids = [m["model_id"] for m in models_data]
    assert settings.GEMINI_MODEL_LIGHT in model_ids
    assert settings.GEMINI_MODEL_STANDARD in model_ids
    assert settings.GEMINI_MODEL_ADVANCED in model_ids

    # GET /api/v1/models/{model_id}
    res_single = await client.get(f"/api/v1/models/{settings.GEMINI_MODEL_LIGHT}")
    assert res_single.status_code == 200
    single_data = res_single.json()
    assert single_data["model_id"] == settings.GEMINI_MODEL_LIGHT
    assert single_data["tier"] == "light"
    assert single_data["input_cost_per_million"] == settings.PRICING_GEMINI_LIGHT_INPUT

    # GET /api/v1/models/non-existent -> 404
    res_not_found = await client.get("/api/v1/models/non-existent-model")
    assert res_not_found.status_code == 404


@pytest.mark.asyncio
async def test_registry_database_sync():
    from sqlalchemy import select

    from app.database.models import ComponentRegistryModel
    from app.database.session import AsyncSessionLocal

    async with AsyncSessionLocal() as session:
        await registry.sync_to_database(session)

        stmt = select(ComponentRegistryModel)
        res = await session.execute(stmt)
        models_in_db = res.scalars().all()
        assert len(models_in_db) >= 3
        tiers = [m.configuration.get("tier") for m in models_in_db]
        assert "light" in tiers
        assert "standard" in tiers
        assert "advanced" in tiers


@pytest.mark.asyncio
async def test_mock_isolates_active_prompt_from_conversation_memory(gemini_provider: GeminiProvider):
    """Ensure older turns in conversation memory never hijack unrelated new prompts."""
    enriched_mumbai = (
        "What is the capital city of mumbai?\n\n"
        "=== RELEVANT CONTEXT & ATTACHMENTS ===\n"
        "--- CONVERSATION MEMORY & PRIOR FILE CONTEXT ---\n"
        "USER: Analyze regional_sales.csv and compute average monthly revenue.\n"
        "ASSISTANT: The average monthly revenue is 250.0.\n"
        "--- END CONVERSATION MEMORY ---"
    )
    res_mumbai = await gemini_provider.generate(prompt=enriched_mumbai, model_tier="light")
    assert "Mumbai" in res_mumbai.content
    assert "250.0" not in res_mumbai.content
    assert "monthly revenue" not in res_mumbai.content.lower()

    enriched_fib = (
        "Write a Python function `fibonacci(n)` with memoization.\n\n"
        "=== RELEVANT CONTEXT & ATTACHMENTS ===\n"
        "--- CONVERSATION MEMORY & PRIOR FILE CONTEXT ---\n"
        "USER: What is the capital of India?\n"
        "ASSISTANT: The capital of India is New Delhi.\n"
        "--- END CONVERSATION MEMORY ---"
    )
    res_fib = await gemini_provider.generate(prompt=enriched_fib, model_tier="standard")
    assert "def fibonacci" in res_fib.content
    assert "New Delhi" not in res_fib.content
