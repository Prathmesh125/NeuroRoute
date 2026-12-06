"""Groq LPU Model Provider Adapter implementing the unified BaseLLMProvider interface."""

import asyncio
import json
import time
from typing import Any, AsyncGenerator, Callable, Dict, List, Optional

import httpx

from app.core.config import settings
from app.core.exceptions import ProviderException
from app.core.logging import logger
from app.providers.base import BaseLLMProvider, LLMResponse


class GroqProvider(BaseLLMProvider):
    """Adapter for ultra-fast LPU inference via GroqCloud OpenAI-compatible API."""

    BASE_URL = "https://api.groq.com/openai/v1"

    def __init__(self, api_key: Optional[str] = None, mock_mode: bool = False):
        self.api_key = api_key or settings.GROQ_API_KEY
        self.mock_mode = mock_mode or not bool(self.api_key)
        self._headers = {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
        }
        if not self.mock_mode and self.api_key:
            logger.info("Initialized Groq LPU Provider with active API key.")
        else:
            logger.info("No Groq API key detected. Running in mock/offline mode.")

    def is_available(self) -> bool:
        """Return True if live Groq API key is present."""
        return bool(self.api_key) and not self.mock_mode

    def get_model_for_tier(self, tier: str) -> str:
        """Map logical model tier to configured Groq model identifier."""
        tier_clean = tier.lower().strip()
        if tier_clean == "light":
            return settings.GROQ_MODEL_LIGHT
        elif tier_clean == "advanced":
            return settings.GROQ_MODEL_ADVANCED
        else:
            return settings.GROQ_MODEL_STANDARD

    def calculate_cost(self, model_name: str, prompt_tokens: int, completion_tokens: int) -> float:
        """Compute cost in USD based on configured rates per 1M tokens."""
        if model_name == settings.GROQ_MODEL_LIGHT:
            cost_in = (prompt_tokens / 1_000_000) * settings.PRICING_GROQ_LIGHT_INPUT
            cost_out = (completion_tokens / 1_000_000) * settings.PRICING_GROQ_LIGHT_OUTPUT
        else:
            cost_in = (prompt_tokens / 1_000_000) * settings.PRICING_GROQ_STANDARD_INPUT
            cost_out = (completion_tokens / 1_000_000) * settings.PRICING_GROQ_STANDARD_OUTPUT

        return round(cost_in + cost_out, 6)

    async def generate(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        model_tier: str = "light",
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
        timeout: Optional[float] = None,
    ) -> LLMResponse:
        """Generate response via GroqCloud API with millisecond timing and token metrics."""
        model_name = self.get_model_for_tier(model_tier)
        effective_timeout = timeout or settings.MAX_EXECUTION_TIME

        if self.mock_mode or not self.api_key:
            return await self._generate_mock(prompt, system_instruction, model_name, model_tier)

        messages = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append({"role": "user", "content": prompt})

        payload: Dict[str, Any] = {
            "model": model_name,
            "messages": messages,
            "temperature": temperature,
        }
        if max_tokens:
            payload["max_tokens"] = max_tokens

        start_time = time.perf_counter()
        retries = 3
        backoff = 0.5

        for attempt in range(1, retries + 1):
            try:
                async with httpx.AsyncClient(timeout=effective_timeout) as client:
                    resp = await client.post(
                        f"{self.BASE_URL}/chat/completions",
                        headers=self._headers,
                        json=payload,
                    )

                if resp.status_code == 200:
                    data = resp.json()
                    latency_ms = round((time.perf_counter() - start_time) * 1000, 2)

                    choice = data["choices"][0]
                    content = choice["message"].get("content", "")

                    usage = data.get("usage", {})
                    prompt_tokens = usage.get("prompt_tokens", len(prompt.split()) * 2)
                    completion_tokens = usage.get("completion_tokens", len(content.split()) * 2)
                    total_tokens = usage.get("total_tokens", prompt_tokens + completion_tokens)

                    cost_usd = self.calculate_cost(model_name, prompt_tokens, completion_tokens)

                    return LLMResponse(
                        content=content,
                        prompt_tokens=prompt_tokens,
                        completion_tokens=completion_tokens,
                        total_tokens=total_tokens,
                        latency_ms=latency_ms,
                        model_name=model_name,
                        provider_name="groq",
                        cost_usd=cost_usd,
                        finish_reason=choice.get("finish_reason", "stop"),
                        raw_metadata={
                            "attempt": attempt,
                            "provider_mode": "live_groq_lpu",
                            "tier": model_tier,
                            "groq_req_id": data.get("x_groq", {}).get("id"),
                        },
                    )

                err_text = resp.text
                logger.warning(f"Groq API returned HTTP {resp.status_code} on attempt {attempt}/{retries}: {err_text}")

                if resp.status_code in (429, 500, 503) and attempt < retries:
                    await asyncio.sleep(backoff)
                    backoff *= 2.0
                    continue

                # If auth error or unrecoverable, return fallback
                if resp.status_code in (401, 403, 404):
                    logger.warning(f"Groq client error {resp.status_code}. Falling back to autonomous engine.")
                    return await self._generate_mock(
                        prompt,
                        system_instruction,
                        model_name,
                        model_tier,
                        auth_notice=f"Groq API returned {resp.status_code}: {err_text[:100]}",
                    )

                raise ProviderException(f"Groq API request failed: {resp.status_code} - {err_text}")

            except httpx.TimeoutException:
                logger.warning(f"Groq request timed out on attempt {attempt}/{retries}")
                if attempt == retries:
                    return await self._generate_mock(
                        prompt,
                        system_instruction,
                        model_name,
                        model_tier,
                        auth_notice="Groq API connection timed out.",
                    )
            except Exception as exc:
                err_str = str(exc)
                logger.warning(f"Groq request exception on attempt {attempt}/{retries}: {err_str}")
                if attempt == retries:
                    return await self._generate_mock(
                        prompt,
                        system_instruction,
                        model_name,
                        model_tier,
                        auth_notice=f"Groq connection error: {err_str}",
                    )

        return await self._generate_mock(prompt, system_instruction, model_name, model_tier)

    async def stream(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        model_tier: str = "light",
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
    ) -> AsyncGenerator[str, None]:
        """Stream token chunks via GroqCloud SSE endpoint."""
        model_name = self.get_model_for_tier(model_tier)

        if self.mock_mode or not self.api_key:
            res = await self._generate_mock(prompt, system_instruction, model_name, model_tier)
            for word in res.content.split(" "):
                yield word + " "
                await asyncio.sleep(0.01)
            return

        messages = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append({"role": "user", "content": prompt})

        payload = {
            "model": model_name,
            "messages": messages,
            "temperature": temperature,
            "stream": True,
        }
        if max_tokens:
            payload["max_tokens"] = max_tokens

        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                async with client.stream(
                    "POST",
                    f"{self.BASE_URL}/chat/completions",
                    headers=self._headers,
                    json=payload,
                ) as response:
                    async for line in response.aiter_lines():
                        if not line or not line.startswith("data: "):
                            continue
                        data_str = line[6:].strip()
                        if data_str == "[DONE]":
                            break
                        try:
                            chunk = json.loads(data_str)
                            delta = chunk["choices"][0].get("delta", {})
                            if "content" in delta and delta["content"]:
                                yield delta["content"]
                        except Exception:
                            continue
        except Exception as exc:
            logger.warning(f"Groq streaming failed: {exc}. Yielding mock stream.")
            res = await self._generate_mock(prompt, system_instruction, model_name, model_tier)
            for word in res.content.split(" "):
                yield word + " "

    async def generate_stream(
        self,
        prompt: str,
        system_instruction: Optional[str] = None,
        model_tier: str = "light",
        temperature: float = 0.7,
        max_tokens: Optional[int] = None,
        timeout: Optional[float] = None,
        on_delta: Optional[Callable[[str], Any]] = None,
        max_retries: int = 2,
    ) -> LLMResponse:
        """Stream GroqCloud chat completions via on_delta callback with retry on pre-token transient errors."""
        model_name = self.get_model_for_tier(model_tier)
        effective_timeout = timeout or settings.MAX_EXECUTION_TIME

        if self.mock_mode or not self.api_key:
            res = await self._generate_mock(prompt, system_instruction, model_name, model_tier)
            if on_delta:
                for word in res.content.split(" "):
                    res_cb = on_delta(word + " ")
                    if asyncio.iscoroutine(res_cb):
                        await res_cb
                    await asyncio.sleep(0.01)
            return res

        messages = []
        if system_instruction:
            messages.append({"role": "system", "content": system_instruction})
        messages.append({"role": "user", "content": prompt})

        payload: Dict[str, Any] = {
            "model": model_name,
            "messages": messages,
            "temperature": temperature,
            "stream": True,
            "stream_options": {"include_usage": True},
        }
        if max_tokens:
            payload["max_tokens"] = max_tokens

        retries = max(1, max_retries)
        backoff = 0.4

        for attempt in range(1, retries + 1):
            start_time = time.perf_counter()
            chunks_text: List[str] = []
            prompt_tokens = 0
            completion_tokens = 0
            total_tokens = 0
            finish_reason = "stop"

            try:
                async with httpx.AsyncClient(timeout=effective_timeout) as client:
                    async with client.stream(
                        "POST",
                        f"{self.BASE_URL}/chat/completions",
                        headers=self._headers,
                        json=payload,
                    ) as response:
                        if response.status_code != 200:
                            err_body = (await response.aread()).decode("utf-8", errors="ignore")
                            if response.status_code in (429, 500, 502, 503) and attempt < retries:
                                logger.warning(
                                    f"Groq stream HTTP {response.status_code} on attempt {attempt}/{retries}; retrying..."
                                )
                                await asyncio.sleep(backoff)
                                backoff *= 2.0
                                continue
                            if response.status_code in (401, 403, 404):
                                mock_res = await self._generate_mock(
                                    prompt,
                                    system_instruction,
                                    model_name,
                                    model_tier,
                                    auth_notice=f"Groq API returned {response.status_code}: {err_body[:100]}",
                                )
                                if on_delta:
                                    for word in mock_res.content.split(" "):
                                        res_cb = on_delta(word + " ")
                                        if asyncio.iscoroutine(res_cb):
                                            await res_cb
                                        await asyncio.sleep(0.005)
                                return mock_res
                            raise ProviderException(f"Groq API request failed: {response.status_code} - {err_body}")

                        async for line in response.aiter_lines():
                            if not line or not line.startswith("data: "):
                                continue
                            data_str = line[6:].strip()
                            if data_str == "[DONE]":
                                break
                            try:
                                chunk = json.loads(data_str)
                            except Exception:
                                continue
                            usage = chunk.get("usage")
                            if usage:
                                prompt_tokens = usage.get("prompt_tokens", prompt_tokens)
                                completion_tokens = usage.get("completion_tokens", completion_tokens)
                                total_tokens = usage.get("total_tokens", total_tokens)
                            choices = chunk.get("choices") or []
                            if choices:
                                finish_reason = choices[0].get("finish_reason") or finish_reason
                                delta = choices[0].get("delta", {})
                                content_delta = delta.get("content")
                                if content_delta:
                                    chunks_text.append(content_delta)
                                    if on_delta:
                                        res_cb = on_delta(content_delta)
                                        if asyncio.iscoroutine(res_cb):
                                            await res_cb

                latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
                full_text = "".join(chunks_text)
                if total_tokens == 0:
                    prompt_tokens = prompt_tokens or max(1, len(prompt.split()) * 2)
                    completion_tokens = completion_tokens or max(1, len(full_text.split()) * 2)
                    total_tokens = prompt_tokens + completion_tokens
                cost_usd = self.calculate_cost(model_name, prompt_tokens, completion_tokens)
                return LLMResponse(
                    content=full_text,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_tokens=total_tokens,
                    latency_ms=latency_ms,
                    model_name=model_name,
                    provider_name="groq",
                    cost_usd=cost_usd,
                    finish_reason=finish_reason,
                    raw_metadata={"attempt": attempt, "provider_mode": "live_groq_lpu", "tier": model_tier, "streamed": True},
                )
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                if not chunks_text:
                    if attempt < retries and isinstance(exc, (httpx.TimeoutException, httpx.TransportError)):
                        logger.warning(f"Groq stream transport error on attempt {attempt}/{retries}: {exc}; retrying...")
                        await asyncio.sleep(backoff)
                        backoff *= 2.0
                        continue
                    logger.warning(f"Groq stream failed before first token ({exc}).")
                    if isinstance(exc, ProviderException):
                        raise
                    raise ProviderException(f"Groq streaming failed: {exc}") from exc
                raise

    async def health_check(self) -> Dict[str, Any]:
        """Probe GroqCloud API availability."""
        if self.mock_mode or not self.api_key:
            return {
                "status": "ready",
                "mode": "mock_offline",
                "provider": "groq",
                "models": [settings.GROQ_MODEL_LIGHT, settings.GROQ_MODEL_STANDARD],
            }

        start = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.get(f"{self.BASE_URL}/models", headers=self._headers)
            latency_ms = round((time.perf_counter() - start) * 1000, 2)
            if resp.status_code == 200:
                return {
                    "status": "connected",
                    "mode": "live_groq_lpu",
                    "provider": "groq",
                    "latency_ms": latency_ms,
                    "models": [settings.GROQ_MODEL_LIGHT, settings.GROQ_MODEL_STANDARD],
                }
            return {
                "status": "degraded",
                "mode": "live",
                "provider": "groq",
                "error": f"HTTP {resp.status_code}: {resp.text[:100]}",
            }
        except Exception as exc:
            return {
                "status": "degraded",
                "mode": "live",
                "provider": "groq",
                "error": str(exc),
            }

    async def _generate_mock(
        self,
        prompt: str,
        system_instruction: Optional[str],
        model_name: str,
        model_tier: str,
        auth_notice: Optional[str] = None,
    ) -> LLMResponse:
        """Deterministic fallback when Groq is unavailable."""
        from app.providers.gemini import gemini_provider
        return await gemini_provider._generate_mock(
            prompt=prompt,
            system_instruction=system_instruction,
            model_name=model_name,
            model_tier=model_tier,
            auth_notice=auth_notice,
        )


groq_provider = GroqProvider()
