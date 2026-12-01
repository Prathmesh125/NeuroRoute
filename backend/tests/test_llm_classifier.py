"""Unit tests for LLMClassifier JSON parsing and graceful fallback handling."""

from types import SimpleNamespace

import pytest

from app.routing.llm_classifier import LLMClassifier


class _StubProvider:
    def __init__(self, content: str = "", error: Exception | None = None) -> None:
        self._content = content
        self._error = error

    async def generate(self, **kwargs):
        if self._error is not None:
            raise self._error
        return SimpleNamespace(content=self._content)


@pytest.mark.asyncio
async def test_llm_classifier_strips_markdown_fences_and_parses_json() -> None:
    """Verify LLMClassifier unwraps fenced JSON payloads cleanly."""
    payload = '```json\n{"task_type":"mathematical","complexity_level":2,"requires_tools":true,"requires_verification":false,"reason":"arithmetic calculation"}\n```'
    clf = LLMClassifier(provider=_StubProvider(content=payload))  # type: ignore[arg-type]

    result = await clf.classify("Compute 12 * 15")
    assert result is not None
    assert result["task_type"] == "mathematical"
    assert result["complexity_level"] == 2
    assert result["requires_tools"] is True


@pytest.mark.asyncio
async def test_llm_classifier_returns_none_on_invalid_json_or_error() -> None:
    """Verify LLMClassifier returns None on malformed output or upstream error."""
    bad_json_clf = LLMClassifier(provider=_StubProvider(content="not json"))  # type: ignore[arg-type]
    assert await bad_json_clf.classify("Hello") is None

    error_clf = LLMClassifier(provider=_StubProvider(error=RuntimeError("API down")))  # type: ignore[arg-type]
    assert await error_clf.classify("Hello") is None
