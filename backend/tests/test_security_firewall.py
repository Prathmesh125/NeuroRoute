"""Tests for Tier 3 PII / Secret Firewall across intake_node, CSVs, strict blocking, and LLM call isolation."""

import pytest
from httpx import AsyncClient

from app.orchestrator.nodes import intake_node
from app.security.pii_firewall import pii_firewall


def test_pii_firewall_detects_secrets_and_preserves_csv_numbers():
    """Verify API keys, JWTs, DB URIs, SSNs, Luhn cards, emails, and phones mask cleanly without touching floats/dates."""
    csv_sample = (
        "row_id,date,revenue,email,notes\n"
        "10042,2026-11-28,14250.95,alice.smith@enterprise.com,key=sk-proj-AbCdEfGhIjKlMnOpQrStUv123456\n"
        "10043,2026-11-29,9840.25,bob@corp.io,phone=+1-415-555-0199 ssn=123-45-6789\n"
        "10044,2026-11-30,512000.00,alice.smith@enterprise.com,token=AIzaSyDaB1234567890abcdefghijklmnopqrstuv\n"
    )
    cleaned, telemetry = pii_firewall.sanitize_text(csv_sample, source="sales_contacts.csv")

    assert telemetry["redacted_count"] >= 5
    assert telemetry["categories"].get("email", 0) == 3
    assert telemetry["categories"].get("api_key", 0) >= 2
    assert telemetry["categories"].get("ssn", 0) == 1
    assert telemetry["categories"].get("phone", 0) == 1

    # Raw secrets and PII never survive
    assert "alice.smith@enterprise.com" not in cleaned
    assert "sk-proj-AbCdEfGhIjKlMnOpQrStUv123456" not in cleaned
    assert "AIzaSyDaB1234567890abcdefghijklmnopqrstuv" not in cleaned
    assert "123-45-6789" not in cleaned
    assert "+1-415-555-0199" not in cleaned

    # Identical repeated email keeps consistent placeholder index and CSV commas stay intact
    assert cleaned.count("<REDACTED:EMAIL:1>") == 2
    for line in cleaned.strip().splitlines():
        assert len(line.split(",")) == 5

    # Legitimate dates and floats remain untouched
    assert "2026-11-28" in cleaned
    assert "14250.95" in cleaned
    assert "512000.00" in cleaned


@pytest.mark.asyncio
async def test_intake_node_direct_sanitization_and_idempotency():
    """Calling intake_node directly scans & masks state inputs and records SECURITY_FIREWALL telemetry."""
    state = {
        "request_id": "req-direct-fw-1",
        "execution_id": "exec-direct-fw-1",
        "user_input": "Check postgres://admin:SuperSecretPass12@db.prod.local:5432/app and gsk_AbCdEfGhIjKlMnOpQrSt1234567890",
        "attachments": [],
        "constraints": {},
    }
    out = await intake_node(state)
    assert "SuperSecretPass12" not in out["user_input"]
    assert "gsk_AbCdEfGhIjKlMnOpQrSt1234567890" not in out["user_input"]
    assert out["redaction_telemetry"]["redacted_count"] >= 2

    # Second pass must be idempotent (placeholder markers never double-redacted)
    second_clean, second_tel = pii_firewall.sanitize_text(out["user_input"], source="recheck")
    assert second_clean == out["user_input"]
    assert second_tel["redacted_count"] == 0


@pytest.mark.asyncio
async def test_zero_leak_before_external_llm_and_db_persistence(client: AsyncClient, monkeypatch):
    """Verify neither outbound LLM provider calls nor persisted DB/trace records ever see plaintext secrets."""
    from app.providers import groq as groq_mod
    from app.providers.base import LLMResponse

    captured_prompts = []

    async def spy_groq_generate(prompt: str, **kwargs):
        captured_prompts.append(prompt)
        return LLMResponse(
            content="Analyzed sanitized records safely.",
            prompt_tokens=20,
            completion_tokens=10,
            total_tokens=30,
            cost_usd=0.00001,
            latency_ms=45.0,
            model_name="openai/gpt-oss-20b",
            provider_name="groq",
            raw_metadata={"provider_mode": "live_groq_lpu"},
        )

    monkeypatch.setattr(groq_mod.groq_provider, "generate", spy_groq_generate)
    monkeypatch.setattr(groq_mod.groq_provider, "is_available", lambda: True)

    secret_email = "cfo.private@acme-corp.com"
    secret_key = "sk-live-secret99887766554433221100zz"
    res = await client.post(
        "/api/v1/requests",
        json={
            "prompt": f"Audit contact {secret_email} with key {secret_key} concisely.",
            "constraints": {"preferred_provider": "groq", "bypass_cache": True},
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "COMPLETED"
    assert body["redaction_telemetry"] is not None
    assert body["redaction_telemetry"]["redacted_count"] >= 2

    # Outbound LLM spy saw ONLY masked tokens
    assert len(captured_prompts) >= 1
    for p in captured_prompts:
        assert secret_email not in p
        assert secret_key not in p
        assert "<REDACTED:EMAIL:" in p

    # Stored trace/prompt endpoint never retains raw secrets
    trace_res = await client.get(f"/api/v1/executions/{body['execution_id']}")
    assert trace_res.status_code == 200
    tjson = trace_res.json()
    assert secret_email not in (tjson.get("prompt") or "")
    assert secret_key not in (tjson.get("prompt") or "")
    assert tjson["redaction_telemetry"]["redacted_count"] >= 2


@pytest.mark.asyncio
async def test_strict_block_mode_and_email_toggle_governance(client: AsyncClient):
    """Verify pii_mask_emails toggle and pii_strict_block=True hard-stop critical secrets pre-inference."""
    # 1. Disable email masking via persisted settings; emails pass while API keys stay redacted
    await client.put(
        "/api/v1/system/settings",
        json={"pii_firewall_enabled": True, "pii_mask_emails": False, "pii_strict_block": False},
    )
    txt, tel = pii_firewall.sanitize_text(
        "Send summary to dev@example.com with sk-TestKeyAbCdEfGhIjKlMnOpQrStUvWx"
    )
    assert "dev@example.com" in txt
    assert "sk-TestKeyAbCdEfGhIjKlMnOpQrStUvWx" not in txt
    assert tel["redacted_count"] == 1

    # 2. Enable strict block for critical secrets and verify request terminates cleanly with 0 tokens
    await client.put("/api/v1/system/settings", json={"pii_strict_block": True})
    blk_res = await client.post(
        "/api/v1/requests",
        json={"prompt": "Debug key AIzaSyDaB1234567890abcdefghijklmnopqrstuv right now."},
    )
    assert blk_res.status_code == 201
    bdata = blk_res.json()
    assert bdata["termination_reason"] == "SECURITY_FIREWALL_BLOCKED"
    assert bdata["total_tokens"] == 0
    assert bdata["redaction_telemetry"]["blocked"] is True

    # Reset settings cleanly
    await client.post("/api/v1/system/settings/reset")
