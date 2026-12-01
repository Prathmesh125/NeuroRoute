"""Abstract Base Class and data containers for AI Model Providers."""

from abc import ABC, abstractmethod
from typing import Any, AsyncGenerator, Dict, List, Optional
from pydantic import BaseModel, Field


class LLMResponse(BaseModel):
    """Standardized result returned by any model provider."""
    content: str = Field(..., description="Generated text response")
    prompt_tokens: int = Field(default=0, description="Input tokens used")
    completion_tokens: int = Field(default=0, description="Output tokens generated")
    total_tokens: int = Field(default=0, description="Total tokens consumed")
    latency_ms: float = Field(default=0.0, description="Provider round-trip latency in milliseconds")
    model_name: str = Field(..., description="Actual model identifier invoked")
    provider_name: str = Field(..., description="Provider name (e.g. google, groq)")
    cost_usd: float = Field(default=0.0, description="Calculated cost of invocation in USD")
    finish_reason: Optional[str] = Field(default="STOP", description="Reason model stopped generating")
    raw_metadata: Dict[str, Any] = Field(default_factory=dict, description="Underlying provider metadata")


class LLMStreamChunk(BaseModel):
    """Incremental chunk emitted during response streaming."""
    text: str = Field(..., description="Incremental text fragment")
    is_final: bool = Field(default=False, description="Whether this is the final chunk")
    finish_reason: Optional[str] = Field(default=None)
    usage_metadata: Optional[Dict[str, Any]] = Field(default=None)


class BaseLLMProvider(ABC):
    """Abstract interface that all model providers must implement."""

    @abstractmethod
    async def generate(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        model_tier: str = "standard",
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
        timeout: Optional[float] = None,
    ) -> LLMResponse:
        """Asynchronously invoke the model and return structured response."""
        pass

    @abstractmethod
    async def stream(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        model_tier: str = "standard",
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
    ) -> AsyncGenerator[str, None]:
        """Asynchronously stream chunks of generated response."""
        pass

    @abstractmethod
    async def health_check(self) -> Dict[str, Any]:
        """Verify API connectivity and model accessibility."""
        pass

    @abstractmethod
    def get_model_for_tier(self, tier: str) -> str:
        """Translate logical tier (light, standard, advanced) to provider model ID."""
        pass

    @abstractmethod
    def calculate_cost(self, model_name: str, prompt_tokens: int, completion_tokens: int) -> float:
        """Calculate USD cost based on configured rates per 1M tokens."""
        pass

