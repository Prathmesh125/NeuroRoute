"""Component and Model Registry managing capabilities, pricing, and availability."""

from typing import Dict, List, Optional

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import logger
from app.database.models import ComponentRegistryModel
from app.providers.base import BaseLLMProvider
from app.providers.gemini import GeminiProvider
from app.providers.groq import GroqProvider


class ModelMetadata(BaseModel):
    """Detailed metadata for a registered AI model."""
    model_id: str = Field(..., description="Provider model identifier")
    provider: str = Field(..., description="Provider name (google, groq, openrouter)")
    display_name: str = Field(..., description="Human-readable model name")
    tier: str = Field(..., description="Logical tier: light, standard, advanced")
    capabilities: List[str] = Field(default_factory=list, description="Supported capability tags")
    context_window: int = Field(default=1048576, description="Context window size in tokens")
    input_cost_per_million: float = Field(..., description="USD per 1M input tokens")
    output_cost_per_million: float = Field(..., description="USD per 1M output tokens")
    availability: str = Field(default="available", description="available, degraded, unavailable")
    enabled: bool = Field(default=True, description="Whether the model is enabled for routing")
    description: str = Field(default="", description="Summary of model strengths and use cases")
    live_status: str = Field(default="active", description="active, degraded, standby")
    total_calls: int = Field(default=0, description="Total queries routed to this model in database")
    avg_latency_ms: Optional[float] = Field(default=None, description="Observed average latency in ms")
    tokens_processed: int = Field(default=0, description="Total tokens processed by this model")
    circuit_state: str = Field(default="CLOSED", description="Proactive circuit breaker state: CLOSED, OPEN, HALF_OPEN")
    cooldown_remaining_s: int = Field(default=0, description="Remaining cooldown seconds when OPEN")
    p95_latency_ms: Optional[float] = Field(default=None, description="Sliding window p95 latency in ms")
    rpm_1m: int = Field(default=0, description="Trailing 60-second request rate")
    rpd_count: int = Field(default=0, description="Recorded requests today")
    open_reason: Optional[str] = Field(default=None, description="Reason circuit breaker opened")


class ProviderRegistry:
    """Central registry for all AI model providers and registered models."""

    def __init__(self) -> None:
        self._providers: Dict[str, BaseLLMProvider] = {}
        self._models: Dict[str, ModelMetadata] = {}
        self._initialized = False

    def initialize(self) -> None:
        """Register default models and provider adapters using application settings."""
        if self._initialized:
            return

        # 1. Register Gemini Provider
        gemini_provider = GeminiProvider()
        self._providers["google"] = gemini_provider

        # 2. Register Gemini Model Tiers
        self._models["gemini-3.5-flash-lite"] = ModelMetadata(
            model_id="gemini-3.5-flash-lite",
            provider="google",
            display_name="Gemini 3.5 Flash-Lite",
            tier="light",
            capabilities=["fast", "basic_factual", "summarization", "low_latency"],
            context_window=1048576,
            input_cost_per_million=settings.PRICING_GEMINI_LIGHT_INPUT,
            output_cost_per_million=settings.PRICING_GEMINI_LIGHT_OUTPUT,
            availability="available",
            enabled=True,
            description="Ultra-fast, cost-effective model for Level 1 simple queries and extraction.",
        )

        self._models["gemini-3.5-flash"] = ModelMetadata(
            model_id="gemini-3.5-flash",
            provider="google",
            display_name="Gemini 3.5 Flash",
            tier="standard",
            capabilities=["balanced", "reasoning", "multimodal", "code_generation", "structured_output"],
            context_window=1048576,
            input_cost_per_million=settings.PRICING_GEMINI_STANDARD_INPUT,
            output_cost_per_million=settings.PRICING_GEMINI_STANDARD_OUTPUT,
            availability="available",
            enabled=True,
            description="High-speed, high-capability model for Level 2 & 3 tasks and agentic workflows.",
        )

        self._models["gemini-3.6-flash"] = ModelMetadata(
            model_id="gemini-3.6-flash",
            provider="google",
            display_name="Gemini 3.6 Flash / Advanced",
            tier="advanced",
            capabilities=["complex_reasoning", "code_analysis", "mathematics", "synthesis", "verification"],
            context_window=2097152,
            input_cost_per_million=settings.PRICING_GEMINI_ADVANCED_INPUT,
            output_cost_per_million=settings.PRICING_GEMINI_ADVANCED_OUTPUT,
            availability="available",
            enabled=True,
            description="Frontier reasoning model for Level 4 tasks, deep analytical synthesis, and verification.",
        )

        # 3. Register Groq LPU Provider & Models
        if settings.GROQ_API_KEY:
            groq_provider = GroqProvider()
            self._providers["groq"] = groq_provider

            self._models[settings.GROQ_MODEL_LIGHT] = ModelMetadata(
                model_id=settings.GROQ_MODEL_LIGHT,
                provider="groq",
                display_name="Groq LPU GPT-OSS 20B",
                tier="light",
                capabilities=["ultra_fast", "fast", "lpu_accelerated", "low_latency", "factual"],
                context_window=131072,
                input_cost_per_million=settings.PRICING_GROQ_LIGHT_INPUT,
                output_cost_per_million=settings.PRICING_GROQ_LIGHT_OUTPUT,
                availability="available",
                enabled=True,
                description="Ultra-fast Groq LPU accelerated 20B model delivering sub-200ms responses.",
            )

            self._models[settings.GROQ_MODEL_STANDARD] = ModelMetadata(
                model_id=settings.GROQ_MODEL_STANDARD,
                provider="groq",
                display_name="Groq LPU GPT-OSS 120B",
                tier="standard",
                capabilities=["deep_reasoning", "lpu_accelerated", "structured_output", "code"],
                context_window=131072,
                input_cost_per_million=settings.PRICING_GROQ_STANDARD_INPUT,
                output_cost_per_million=settings.PRICING_GROQ_STANDARD_OUTPUT,
                availability="available",
                enabled=True,
                description="High-capacity 120B reasoning model on Groq LPUs for complex multi-step tasks.",
            )

        self._initialized = True
        logger.info(f"Component registry initialized with {len(self._models)} models.")

    def get_provider(self, provider_name: str = "google") -> BaseLLMProvider:
        """Retrieve provider adapter by name."""
        if not self._initialized:
            self.initialize()
        provider = self._providers.get(provider_name)
        if not provider:
            raise ValueError(f"Provider '{provider_name}' is not registered.")
        return provider

    def get_model(self, model_id: str) -> Optional[ModelMetadata]:
        """Retrieve model metadata by model ID."""
        if not self._initialized:
            self.initialize()
        return self._models.get(model_id)

    def get_model_for_tier_and_provider(self, tier: str, provider: str) -> ModelMetadata:
        """Retrieve model metadata for a given tier specifically under a designated provider."""
        if not self._initialized:
            self.initialize()
        tier_clean = tier.lower().strip()
        prov_clean = provider.lower().strip()
        for model in self._models.values():
            if model.tier == tier_clean and model.provider == prov_clean and model.enabled and model.availability == "available":
                return model
        for model in self._models.values():
            if model.provider == prov_clean and model.enabled and model.availability == "available":
                return model
        return self.get_model_for_tier(tier)

    def get_model_for_tier_exact(self, tier: str) -> Optional[ModelMetadata]:
        """Retrieve model metadata registered specifically for this tier regardless of enabled status."""
        if not self._initialized:
            self.initialize()
        tier_clean = tier.lower().strip()
        for model in self._models.values():
            if model.tier == tier_clean:
                return model
        return None

    def get_model_for_tier(self, tier: str) -> ModelMetadata:
        """Retrieve enabled model metadata for a given logical tier (light, standard, advanced)."""
        if not self._initialized:
            self.initialize()
        tier_clean = tier.lower().strip()

        # For light tier (L1 Factual), prioritize Groq LPU for sub-150ms execution if active
        if tier_clean == "light" and "groq" in self._providers and self._providers["groq"].is_available():
            for model in self._models.values():
                if model.tier == "light" and model.provider == "groq" and model.enabled and model.availability == "available":
                    return model

        # For standard & advanced tiers (L2/L3/L4 Reasoning, Multimodal, Verification), prioritize Google Gemini
        for model in self._models.values():
            if model.tier == tier_clean and model.provider == "google" and model.enabled and model.availability == "available":
                return model

        # General fallback to any enabled model for the requested tier
        for model in self._models.values():
            if model.tier == tier_clean and model.enabled and model.availability == "available":
                return model
        # Default fallback to standard if available, else first enabled model
        for model in self._models.values():
            if model.enabled and model.availability == "available":
                return model
        return self._models[settings.GEMINI_MODEL_STANDARD]

    def list_models(self) -> List[ModelMetadata]:
        """List all registered models."""
        if not self._initialized:
            self.initialize()
        return list(self._models.values())

    async def sync_to_database(self, db: AsyncSession) -> None:
        """Sync in-memory registry records into the database component_registry table."""
        if not self._initialized:
            self.initialize()

        for model in self._models.values():
            stmt = select(ComponentRegistryModel).where(ComponentRegistryModel.id == model.model_id)
            result = await db.execute(stmt)
            existing = result.scalar_one_or_none()

            config_data = {
                "context_window": model.context_window,
                "input_cost_per_million": model.input_cost_per_million,
                "output_cost_per_million": model.output_cost_per_million,
                "tier": model.tier,
                "description": model.description,
            }

            if not existing:
                record = ComponentRegistryModel(
                    id=model.model_id,
                    name=model.display_name,
                    component_type="MODEL",
                    provider=model.provider,
                    model_identifier=model.model_id,
                    capabilities=model.capabilities,
                    enabled=model.enabled,
                    configuration=config_data,
                )
                db.add(record)
            else:
                existing.name = model.display_name
                existing.capabilities = model.capabilities
                existing.enabled = model.enabled
                existing.configuration = config_data

        await db.commit()
        logger.info("Synchronized component registry models to database.")


registry = ProviderRegistry()
registry.initialize()

