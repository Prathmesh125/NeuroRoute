"""Unit tests for ModelCircuitBreakerRegistry state transitions and cooldown logic."""

import time

from app.routing.circuit_breaker import ModelCircuitBreakerRegistry


def test_circuit_opens_after_two_consecutive_failures() -> None:
    """Verify circuit transitions CLOSED -> OPEN on second consecutive error."""
    breaker = ModelCircuitBreakerRegistry()
    model_id = "gemini-3.6-flash"

    assert breaker.can_execute(model_id) is True

    breaker.record_failure(model_id, reason="transient timeout")
    assert breaker.get_status(model_id)["circuit_state"] == "CLOSED"
    assert breaker.can_execute(model_id) is True

    breaker.record_failure(model_id, reason="second timeout", cooldown_seconds=30.0)
    status = breaker.get_status(model_id)
    assert status["circuit_state"] == "OPEN"
    assert status["open_reason"] == "second timeout"
    assert breaker.can_execute(model_id) is False


def test_circuit_daily_quota_opens_immediately() -> None:
    """Verify daily quota exhaustion opens the circuit on the first failure."""
    breaker = ModelCircuitBreakerRegistry()
    model_id = "gemini-3.5-flash"

    status = breaker.record_failure(
        model_id,
        reason="429 daily RPD limit",
        is_daily_quota=True,
        cooldown_seconds=120.0,
    )
    assert status["circuit_state"] == "OPEN"
    assert breaker.can_execute(model_id) is False


def test_circuit_half_open_probe_and_recovery() -> None:
    """Verify elapsed cooldown transitions OPEN -> HALF_OPEN -> CLOSED on success."""
    breaker = ModelCircuitBreakerRegistry()
    model_id = "openai/gpt-oss-120b"

    breaker.record_failure(model_id, reason="err1")
    breaker.record_failure(model_id, reason="err2", cooldown_seconds=0.01)
    assert breaker.get_status(model_id)["circuit_state"] == "OPEN"

    time.sleep(0.02)
    assert breaker.can_execute(model_id) is True
    assert breaker.get_status(model_id)["circuit_state"] == "HALF_OPEN"

    breaker.record_success(model_id, latency_ms=145.0)
    recovered = breaker.get_status(model_id)
    assert recovered["circuit_state"] == "CLOSED"
    assert recovered["open_reason"] is None
    assert recovered["p95_latency_ms"] == 145.0


def test_circuit_manual_reset() -> None:
    """Verify manual single-model and global reset restore CLOSED state."""
    breaker = ModelCircuitBreakerRegistry()
    breaker.record_failure("m1", reason="rpd", is_daily_quota=True)
    breaker.record_failure("m2", reason="rpd", is_daily_quota=True)

    breaker.reset("m1")
    assert breaker.can_execute("m1") is True
    assert breaker.can_execute("m2") is False

    breaker.reset()
    assert breaker.can_execute("m2") is True


def test_circuit_provider_geo_block_trips_all_sibling_models() -> None:
    """Verify 400 FAILED_PRECONDITION immediately opens all sibling Gemini model circuits."""
    breaker = ModelCircuitBreakerRegistry()
    models = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.6-flash"]

    breaker.record_provider_geo_block(
        models,
        reason="400 FAILED_PRECONDITION: User location is not supported",
        cooldown_seconds=900.0,
    )

    for m in models:
        st = breaker.get_status(m)
        assert st["circuit_state"] == "OPEN"
        assert "FAILED_PRECONDITION" in (st["open_reason"] or "")
        assert breaker.can_execute(m) is False
