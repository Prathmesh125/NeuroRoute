"""Tests for the OpenAI-compatible /v1/models and /v1/chat/completions gateway."""

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.orchestrator.graph_executor import graph_executor


@pytest.mark.asyncio
async def test_openai_gateway_models_and_bearer_auth(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify /v1/models lists virtual router aliases and enforces NEUROROUTE_GATEWAY_KEY."""
    monkeypatch.setattr(settings, "NEUROROUTE_GATEWAY_KEY", "secret-gw-token")

    unauth = await client.get("/v1/models")
    assert unauth.status_code == 401

    wrong = await client.get("/v1/models", headers={"Authorization": "Bearer wrong"})
    assert wrong.status_code == 401

    ok = await client.get("/v1/models", headers={"Authorization": "Bearer secret-gw-token"})
    assert ok.status_code == 200
    ids = {m["id"] for m in ok.json()["data"]}
    assert "neuroroute-auto" in ids
    assert "neuroroute-groq" in ids


@pytest.mark.asyncio
async def test_openai_gateway_chat_completions_headers_and_body(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify /v1/chat/completions formats OpenAI payload and attaches X-NeuroRoute-* headers."""
    monkeypatch.setattr(settings, "NEUROROUTE_GATEWAY_KEY", "")

    async def _fake_execute(**kwargs):
        return {
            "execution_id": "exec-gw-123",
            "complexity_level": 1,
            "complexity_score": 0.15,
            "task_type": "factual",
            "total_latency": 0.12,
            "estimated_cost": 0.00001,
            "confidence_score": 0.97,
            "cache_hit": False,
            "selected_components": ["openai/gpt-oss-20b"],
            "component_outputs": {
                "model": {"model_name": "openai/gpt-oss-20b", "provider_name": "groq"}
            },
            "token_usage": {"prompt_tokens": 12, "completion_tokens": 8, "total_tokens": 20},
            "final_answer": "Paris",
            "redaction_telemetry": {"redacted_count": 1, "categories": {"email": 1}},
        }

    monkeypatch.setattr(graph_executor, "execute", _fake_execute)

    res = await client.post(
        "/v1/chat/completions",
        json={
            "model": "neuroroute-auto",
            "messages": [{"role": "user", "content": "What is the capital of France?"}],
            "stream": False,
        },
    )
    assert res.status_code == 200
    assert res.headers["X-NeuroRoute-Model"] == "openai/gpt-oss-20b"
    assert res.headers["X-NeuroRoute-Provider"] == "groq"
    assert res.headers["X-NeuroRoute-Redacted-Count"] == "1"

    body = res.json()
    assert body["object"] == "chat.completion"
    assert body["choices"][0]["message"]["content"] == "Paris"
    assert body["usage"]["total_tokens"] == 20
    assert body["neuroroute_meta"]["execution_id"] == "exec-gw-123"
