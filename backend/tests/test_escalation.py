"""Automated tests for Phase 5 Confidence Scoring, Verification, and Dynamic Escalation."""

import pytest

from app.evaluation.confidence import confidence_engine
from app.evaluation.escalation import escalation_controller
from app.evaluation.evaluators import (
    completeness_evaluator,
    consistency_evaluator,
    evidence_support_evaluator,
    format_validity_evaluator,
    relevance_evaluator,
    tool_validity_evaluator,
)
from app.evaluation.guardrails import guardrails_manager
from app.orchestrator.graph_executor import graph_executor


# ------------------------------------------------------------------------------
# 1. Individual Evaluator Tests
# ------------------------------------------------------------------------------
def test_relevance_evaluator():
    """Verify relevance scoring on on-topic vs off-topic responses."""
    prompt = "Explain how backpropagation works in neural networks."
    good_answer = "Backpropagation computes gradients of the loss function with respect to weights using the chain rule to update neural network parameters."
    bad_answer = "The weather today in Paris is sunny with a high of 22 degrees."

    res_good = relevance_evaluator.evaluate(prompt, good_answer)
    res_bad = relevance_evaluator.evaluate(prompt, bad_answer)

    assert res_good["score"] >= 0.70
    assert res_bad["score"] < 0.40


def test_completeness_evaluator_and_truncation():
    """Verify completeness scoring and detection of truncated endings."""
    prompt = "Provide 3 key differences between SQL and NoSQL."
    complete_ans = "1. SQL is relational while NoSQL is non-relational.\n2. SQL uses rigid schemas whereas NoSQL is dynamic.\n3. SQL scales vertically while NoSQL scales horizontally."
    truncated_ans = "SQL is relational while NoSQL is non-relational. SQL uses rigid schemas and the res"

    res_comp = completeness_evaluator.evaluate(prompt, complete_ans)
    res_trunc = completeness_evaluator.evaluate(prompt, truncated_ans)

    assert res_comp["score"] >= 0.80
    assert res_trunc["is_truncated"] is True
    assert res_trunc["score"] < res_comp["score"]


def test_evidence_support_evaluator():
    """Verify factual grounding evaluation against retrieved context passages."""
    context = [
        {"content": "Under Section 4.2, annual security compliance audits are mandatory for all subcontractors.", "similarity_score": 0.92}
    ]
    grounded_ans = "According to Section 4.2, annual security compliance audits are mandatory for subcontractors."
    hallucinated_ans = "Subcontractors are exempted from all audits and may operate without compliance certification."

    res_grounded = evidence_support_evaluator.evaluate(grounded_ans, context)
    res_hallucinated = evidence_support_evaluator.evaluate(hallucinated_ans, context)

    assert res_grounded["is_grounded"] is True
    assert res_grounded["score"] >= 0.70
    assert res_hallucinated["score"] < 0.50


def test_tool_validity_evaluator():
    """Verify tool execution checks and output incorporation."""
    tool_success = [
        {
            "tool_id": "calculator",
            "exit_code": 0,
            "output": {"success": True, "result": 25971.2},
            "error": None,
        }
    ]
    tool_failure = [
        {
            "tool_id": "calculator",
            "exit_code": 1,
            "output": {"success": False, "result": None},
            "error": "ZeroDivisionError",
        }
    ]

    answer_using_tool = "The total compound interest accrued is ₹25,971.20 over the 3-year investment period."
    answer_ignoring_tool = "Compound interest depends on the bank's policies and rates vary."

    res_good = tool_validity_evaluator.evaluate(answer_using_tool, tool_success)
    res_ignored = tool_validity_evaluator.evaluate(answer_ignoring_tool, tool_success)
    res_failed = tool_validity_evaluator.evaluate(answer_using_tool, tool_failure)

    assert res_good["score"] == 1.0
    assert res_ignored["score"] < 1.0
    assert res_failed["score"] <= 0.50
    assert "calculator" in res_failed["failed_tools"]


def test_format_validity_evaluator():
    """Verify JSON, Python code, and Markdown table syntax checks."""
    # JSON validation
    res_valid_json = format_validity_evaluator.evaluate("Return JSON", '{"status": "ok", "count": 10}')
    res_invalid_json = format_validity_evaluator.evaluate("Return JSON", '{"status": "ok", count: 10}')  # invalid unquoted key

    assert res_valid_json["is_valid"] is True
    assert res_valid_json["score"] >= 0.90
    assert res_invalid_json["is_valid"] is False
    assert res_invalid_json["score"] < 0.60

    # Markdown table validation
    valid_table = "| Name | Role |\n|---|---|\n| Alice | Admin |\n| Bob | User |"
    res_table = format_validity_evaluator.evaluate("Return table", valid_table)
    assert res_table["is_valid"] is True


def test_consistency_evaluator():
    """Verify detection of numerical mismatches and self-contradictions."""
    tool_results = [
        {"tool_id": "calculator", "output": {"result": 125971.2}}
    ]

    consistent_ans = "The calculated total is 125971.2, reflecting 8% compounding over 3 years."
    contradictory_ans = "The calculated total is 450000. It is possible to withdraw early, however it is impossible to withdraw early."

    res_consistent = consistency_evaluator.evaluate(consistent_ans, tool_results)
    res_contradictory = consistency_evaluator.evaluate(contradictory_ans, tool_results)

    assert res_consistent["score"] == 1.0
    assert len(res_consistent["contradictions"]) == 0

    assert res_contradictory["score"] <= 0.70
    assert len(res_contradictory["contradictions"]) >= 1


# ------------------------------------------------------------------------------
# 2. Composite Confidence Engine Tests
# ------------------------------------------------------------------------------
def test_composite_confidence_high_score():
    """Verify high confidence categorization on grounded, valid responses."""
    prompt = "Calculate compound interest on ₹100,000 at 8% for 3 years."
    answer = "The calculated compound interest is ₹25,971.20, matching the exact formula calculation."
    tool_results = [
        {"tool_id": "calculator", "exit_code": 0, "output": {"success": True, "result": 25971.2}}
    ]

    res = confidence_engine.evaluate(
        prompt=prompt,
        answer=answer,
        task_type="MATHEMATICAL",
        tool_results=tool_results,
    )

    assert res["composite_score"] >= 0.85
    assert res["confidence_category"] == "HIGH"
    assert res["escalation_decision"] == "ACCEPT"


def test_composite_confidence_low_score_triggers_escalation():
    """Verify low composite score triggers ESCALATE decision."""
    prompt = "Summarize compliance requirements for subcontractors."
    bad_answer = "Subcontractors need to follow guidelines and stuff like that."

    res = confidence_engine.evaluate(
        prompt=prompt,
        answer=bad_answer,
        task_type="DOCUMENT_RAG",
        retrieved_context=[{"content": "Section 4.1: Mandatory ISO 27001 certification and annual security audits."}],
    )

    assert res["composite_score"] < 0.70
    assert res["confidence_category"] == "LOW"
    assert res["escalation_decision"] == "ESCALATE"
    assert len(res["escalation_reasons"]) > 0


# ------------------------------------------------------------------------------
# 3. Dynamic Escalation Controller Tests
# ------------------------------------------------------------------------------
def test_escalation_controller_tier_promotion():
    """Verify tier promotions: lightweight -> standard -> advanced."""
    conf_payload = {
        "composite_score": 0.55,
        "escalation_reasons": ["Low confidence"],
        "evaluator_details": {
            "tool_validity": {"failed_tools": []},
            "consistency": {"contradictions": []},
            "evidence_support": {"unsupported_claims": []},
            "completeness": {"is_truncated": False},
        },
    }

    # Lightweight promotes to standard
    esc1 = escalation_controller.determine_escalation(current_tier="lightweight", confidence_payload=conf_payload, escalation_count=0)
    assert esc1["new_tier"] == "standard"
    assert esc1["escalation_count"] == 1
    assert "PROMOTED_MODEL_TIER" in esc1["strategy"]

    # Standard promotes to advanced
    esc2 = escalation_controller.determine_escalation(current_tier="standard", confidence_payload=conf_payload, escalation_count=1)
    assert esc2["new_tier"] == "advanced"
    assert esc2["escalation_count"] == 2


def test_escalation_controller_tool_failure_recovery():
    """Verify tool failure triggers alternative tool (python_sandbox) scheduling."""
    conf_payload = {
        "composite_score": 0.40,
        "escalation_reasons": ["Tool execution failed"],
        "evaluator_details": {
            "tool_validity": {"failed_tools": ["calculator"]},
            "consistency": {"contradictions": []},
            "evidence_support": {"unsupported_claims": []},
            "completeness": {"is_truncated": False},
        },
    }

    esc = escalation_controller.determine_escalation(current_tier="standard", confidence_payload=conf_payload)
    assert "python_sandbox" in esc["added_tools"]
    assert "TOOL_FALLBACK" in esc["strategy"]
    assert "calculator" in esc["reflection_prompt"].lower()
    assert "failed" in esc["reflection_prompt"].lower()


# ------------------------------------------------------------------------------
# 4. Budget Guardrails & Safe Termination Tests
# ------------------------------------------------------------------------------
def test_guardrails_budget_ceilings():
    """Verify guardrails detect when escalations, tokens, or cost ceilings are reached."""
    # Escalation ceiling
    state_max_esc = {"escalation_count": 2, "token_usage": {"total_tokens": 500}, "accumulated_cost": 0.01}
    chk1 = guardrails_manager.check_guardrails(state_max_esc)
    assert chk1["is_exhausted"] is True
    assert chk1["breached_limit"] == "MAX_ESCALATIONS"

    # Token budget ceiling
    state_max_tokens = {"escalation_count": 0, "token_usage": {"total_tokens": 35000}, "accumulated_cost": 0.05}
    chk2 = guardrails_manager.check_guardrails(state_max_tokens)
    assert chk2["is_exhausted"] is True
    assert chk2["breached_limit"] == "MAX_TOKEN_BUDGET"

    # Cost ceiling
    state_max_cost = {"escalation_count": 0, "token_usage": {"total_tokens": 1000}, "accumulated_cost": 0.55}
    chk3 = guardrails_manager.check_guardrails(state_max_cost)
    assert chk3["is_exhausted"] is True
    assert chk3["breached_limit"] == "MAX_REQUEST_COST"


def test_guardrails_safe_termination_payload():
    """Verify safe termination payload formats partial results transparently."""
    mock_state = {
        "request_id": "test-req-123",
        "final_answer": "Partial computation completed up to Step 2.",
    }
    guardrail_check = {
        "is_exhausted": True,
        "breached_limit": "MAX_ESCALATIONS",
        "explanation": "Maximum allowed escalation attempts (2) reached.",
    }

    term_payload = guardrails_manager.create_safe_termination_payload(mock_state, guardrail_check)
    assert term_payload["execution_status"] == "TERMINATED_BUDGET_EXHAUSTED"
    assert "SAFE_TERMINATION_MAX_ESCALATIONS" in term_payload["termination_reason"]
    assert "SAFE TERMINATION NOTICE" in term_payload["final_answer"]
    assert "Partial computation completed" in term_payload["final_answer"]


# ------------------------------------------------------------------------------
# 5. End-to-End LangGraph Escalation Integration Tests
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_e2e_successful_model_execution_with_confidence():
    """Verify end-to-end execution generates real confidence evaluation and terminates with COMPLETED."""
    prompt = "Explain why gradient descent is widely used in deep learning."
    state = await graph_executor.execute(prompt=prompt)

    assert state["execution_status"] == "COMPLETED"
    assert state.get("confidence_score") is not None
    assert state["confidence_score"] > 0.0
    assert state.get("verification_results") is not None
    assert "composite_score" in state["verification_results"]


# ------------------------------------------------------------------------------
# 6. Tier-Ordered Gemini Failover & Resilience Regression Tests
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_gemini_stepdown_advanced_to_standard_on_timeout(monkeypatch):
    """Advanced (3.6) SLA timeout must step down one tier to standard (3.5) rather than cliff-dropping to light."""
    from app.core.exceptions import ProviderException
    from app.orchestrator import nodes
    from app.providers.base import LLMResponse

    attempted_calls = []

    async def fake_generate(prompt, system_instruction=None, model_tier="standard", **kwargs):
        attempted_calls.append((model_tier, kwargs.get("thinking_budget"), kwargs.get("timeout")))
        if model_tier == "advanced":
            raise ProviderException("Gemini call timed out after 40.0 seconds.")
        return LLMResponse(
            content="Standard tier stepped down cleanly.",
            prompt_tokens=10,
            completion_tokens=12,
            total_tokens=22,
            latency_ms=420.0,
            model_name="gemini-3.5-flash",
            provider_name="google",
            cost_usd=0.0001,
            raw_metadata={"provider_mode": "live_gemini"},
        )

    monkeypatch.setattr(nodes.gemini_provider, "generate", fake_generate)

    out = await nodes._execute_gemini_with_stepdown(
        prompt="Cross-reference diagram and audio",
        system_instruction="Be concise",
        start_tier="advanced",
        media_parts=[{"bytes": b"123", "mime_type": "image/png"}],
    )

    assert [c[0] for c in attempted_calls] == ["advanced", "standard"]
    assert attempted_calls[0][1] == 1024  # Bounded thinking on advanced tier
    assert attempted_calls[1][1] == 0     # Unblocked fast thinking=0 on standard stepdown
    assert out["fallback_triggered"] is True
    assert out["intended_model"] == "gemini-3.6-flash"
    assert out["response"].model_name == "gemini-3.5-flash"
    assert "exceeded SLA timeout" in out["fallback_reason"]


@pytest.mark.asyncio
async def test_gemini_stepdown_advanced_to_standard_on_429_daily_quota(monkeypatch):
    """Free-tier 429 daily quota exhaustion must fail fast to standard (3.5-flash) with concise diagnostic reason."""
    from app.core.exceptions import ProviderException
    from app.orchestrator import nodes
    from app.providers.base import LLMResponse

    tiers = []

    async def fake_generate(prompt, system_instruction=None, model_tier="standard", **kwargs):
        tiers.append(model_tier)
        if model_tier == "advanced":
            raise ProviderException("Gemini provider failure: 429 RESOURCE_EXHAUSTED GenerateRequestsPerDayPerProjectPerModel-FreeTier limit: 20")
        return LLMResponse(
            content="Recovered on 3.5 flash.",
            prompt_tokens=8,
            completion_tokens=8,
            total_tokens=16,
            latency_ms=310.0,
            model_name="gemini-3.5-flash",
            provider_name="google",
            cost_usd=0.0001,
            raw_metadata={"provider_mode": "live_gemini"},
        )

    monkeypatch.setattr(nodes.gemini_provider, "generate", fake_generate)

    out = await nodes._execute_gemini_with_stepdown(
        prompt="Complex financial chart analysis",
        system_instruction="Be concise",
        start_tier="advanced",
        media_parts=[{"bytes": b"123", "mime_type": "image/png"}],
    )

    assert tiers == ["advanced", "standard"]
    assert out["fallback_triggered"] is True
    assert out["intended_model"] == "gemini-3.6-flash"
    assert out["response"].model_name == "gemini-3.5-flash"
    assert "20 RPD" in out["fallback_reason"]


@pytest.mark.asyncio
async def test_gemini_stepdown_reaches_light_only_if_standard_also_fails(monkeypatch):
    """Only when both advanced and standard fail should multimodal requests step down to light (3.5-flash-lite)."""
    from app.core.exceptions import ProviderException
    from app.orchestrator import nodes
    from app.providers.base import LLMResponse

    tiers = []

    async def fake_generate(prompt, system_instruction=None, model_tier="standard", **kwargs):
        tiers.append(model_tier)
        if model_tier in ("advanced", "standard"):
            raise ProviderException(f"{model_tier} unavailable")
        return LLMResponse(
            content="Emergency light recovery.",
            prompt_tokens=5,
            completion_tokens=6,
            total_tokens=11,
            latency_ms=150.0,
            model_name="gemini-3.5-flash-lite",
            provider_name="google",
            cost_usd=0.00002,
            raw_metadata={"provider_mode": "live_gemini"},
        )

    monkeypatch.setattr(nodes.gemini_provider, "generate", fake_generate)

    out = await nodes._execute_gemini_with_stepdown(
        prompt="Visual diagram analysis",
        system_instruction="Be concise",
        start_tier="advanced",
        media_parts=[{"bytes": b"123", "mime_type": "image/png"}],
    )

    assert tiers == ["advanced", "standard", "light"]
    assert out["fallback_triggered"] is True
    assert out["intended_model"] == "gemini-3.6-flash"
    assert out["response"].model_name == "gemini-3.5-flash-lite"


@pytest.mark.asyncio
async def test_level4_multi_agent_consensus_debate_and_arbiter(client):
    """Verify consensus_mode fans out to Gemini + Groq parallel workers, scores agreement, and records DAG node."""
    res = await client.post(
        "/api/v1/requests",
        json={
            "prompt": "Perform a security audit of JWT vs opaque session tokens for enterprise APIs.",
            "constraints": {"consensus_mode": True, "bypass_cache": True},
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["status"] == "COMPLETED"
    assert data["consensus_result"] is not None
    assert data["consensus_result"]["active"] is True
    assert 0.0 <= data["consensus_result"]["agreement_score"] <= 1.0
    assert len(data["consensus_result"]["candidates"]) >= 1
    assert any(n["data"]["component_type"] == "CONSENSUS" for n in data["execution_graph"]["nodes"])


@pytest.mark.asyncio
async def test_editable_settings_persistence_and_guardrail_enforcement(client):
    """Verify /system/settings DB persistence, reload, budget_manager capping, guardrails, and reset."""
    from app.core.runtime_settings import runtime_settings
    from app.database.session import AsyncSessionLocal
    from app.routing.adaptive_router import adaptive_router

    # 1. Read defaults cleanly
    r0 = await client.get("/api/v1/system/settings")
    assert r0.status_code == 200
    assert r0.json()["pii_firewall_enabled"] is True

    # 2. Persist stricter budget limits & policy toggles
    put_res = await client.put(
        "/api/v1/system/settings",
        json={
            "max_cost_per_request_usd": 0.0004,
            "max_escalations": 0,
            "allow_auto_escalation": False,
            "token_ceiling": 512,
            "max_tool_calls": 1,
            "enable_semantic_cache": False,
        },
    )
    assert put_res.status_code == 200
    updated = put_res.json()
    assert updated["max_cost_per_request_usd"] == 0.0004
    assert updated["allow_auto_escalation"] is False
    assert updated["max_tool_calls"] == 1

    # Simulate cold reload from DB
    runtime_settings.reset()
    async with AsyncSessionLocal() as db:
        loaded = await runtime_settings.load_from_db(db)
    assert loaded.max_cost_per_request_usd == 0.0004
    assert loaded.token_ceiling == 512
    assert loaded.enable_semantic_cache is False

    # 3. Verify /system/status reflects persisted guardrails & toggles
    st_res = await client.get("/api/v1/system/status")
    assert st_res.status_code == 200
    assert st_res.json()["guardrails"]["token_ceiling"] == 512
    assert st_res.json()["governance_toggles"]["enable_semantic_cache"] is False

    # 4. Verify adaptive_router / budget_manager steps down advanced tier & caps tools
    decision = await adaptive_router.route(
        "Design a globally distributed multi-region zero-trust security architecture with full verification.",
        force_complexity_level=4,
    )
    assert decision.selected_model_tier == "light"
    assert len(decision.selected_tools) <= 1
    assert decision.constraints_applied.get("system_cost_ceiling_applied") == 0.0004

    # 5. Verify guardrails_manager picks up runtime allow_auto_escalation=False, token_ceiling & estimated_cost
    chk_esc = guardrails_manager.check_guardrails(
        {"escalation_count": 0, "token_usage": {"total_tokens": 100}, "estimated_cost": 0.0001}
    )
    assert chk_esc["is_exhausted"] is True
    assert chk_esc["breached_limit"] == "MAX_ESCALATIONS"

    await client.put(
        "/api/v1/system/settings",
        json={"allow_auto_escalation": True, "max_escalations": 2},
    )

    chk_tok = guardrails_manager.check_guardrails(
        {"escalation_count": 0, "token_usage": {"total_tokens": 600}, "estimated_cost": 0.0001}
    )
    assert chk_tok["is_exhausted"] is True
    assert chk_tok["breached_limit"] == "MAX_TOKEN_BUDGET"

    chk_cost = guardrails_manager.check_guardrails(
        {"escalation_count": 0, "token_usage": {"total_tokens": 100}, "estimated_cost": 0.001}
    )
    assert chk_cost["is_exhausted"] is True
    assert chk_cost["breached_limit"] == "MAX_REQUEST_COST"

    # 6. Reset defaults cleanly
    rst_res = await client.post("/api/v1/system/settings/reset")
    assert rst_res.status_code == 200
    assert rst_res.json()["max_cost_per_request_usd"] == 0.50
    assert rst_res.json()["enable_semantic_cache"] is True


@pytest.mark.asyncio
async def test_auto_mode_fails_over_to_groq_on_gemini_geo_block(monkeypatch):
    """Verify 400 FAILED_PRECONDITION aborts sibling Gemini retries, opens all Gemini circuits, and succeeds via Groq."""
    from app.core.config import settings
    from app.core.exceptions import ProviderException
    from app.orchestrator import nodes
    from app.providers.base import LLMResponse
    from app.routing.circuit_breaker import circuit_breaker

    circuit_breaker.reset()
    gem_calls = []

    async def fake_gem_fail(prompt, system_instruction=None, model_tier="light", **kwargs):
        gem_calls.append(model_tier)
        raise ProviderException(
            "Gemini provider failure: 400 FAILED_PRECONDITION. "
            "{'error': {'code': 400, 'message': 'User location is not supported for the API use.', 'status': 'FAILED_PRECONDITION'}}"
        )

    async def fake_groq_ok(prompt, system_instruction=None, model_tier="standard", **kwargs):
        return LLMResponse(
            content="Tokyo is the capital city of Japan.",
            prompt_tokens=12,
            completion_tokens=8,
            total_tokens=20,
            latency_ms=135.0,
            model_name="openai/gpt-oss-120b",
            provider_name="groq",
            cost_usd=0.00001,
            raw_metadata={"provider_mode": "live_groq_lpu"},
        )

    monkeypatch.setattr(nodes.gemini_provider, "generate", fake_gem_fail)
    monkeypatch.setattr(nodes.groq_provider, "is_available", lambda: True)
    monkeypatch.setattr(nodes.groq_provider, "generate", fake_groq_ok)

    try:
        out = await nodes._execute_gemini_with_stepdown(
            prompt="What is the capital city of Japan?",
            system_instruction="Be concise",
            start_tier="light",
            allow_groq_fallback=True,
            skip_open_circuits=True,
        )
        assert out["response"].provider_name == "groq"
        assert "Tokyo" in out["response"].content
        assert out["fallback_triggered"] is True
        assert "FAILED_PRECONDITION" in (out["fallback_reason"] or "")
        assert gem_calls == ["light"]
        assert circuit_breaker.can_execute(settings.GEMINI_MODEL_LIGHT) is False
        assert circuit_breaker.can_execute(settings.GEMINI_MODEL_STANDARD) is False
        assert circuit_breaker.can_execute(settings.GEMINI_MODEL_ADVANCED) is False
    finally:
        circuit_breaker.reset()


@pytest.mark.asyncio
async def test_google_lock_geo_block_returns_actionable_notice_instead_of_crash(monkeypatch):
    """Verify strict google preference surfaces actionable Oregon/Ohio region notice instead of raising raw 400 JSON."""
    from app.core.exceptions import ProviderException
    from app.orchestrator import nodes
    from app.routing.circuit_breaker import circuit_breaker

    circuit_breaker.reset()

    async def fake_gem_fail(prompt, system_instruction=None, model_tier="light", **kwargs):
        raise ProviderException(
            "Gemini provider failure: 400 FAILED_PRECONDITION. "
            "{'error': {'code': 400, 'message': 'User location is not supported for the API use.', 'status': 'FAILED_PRECONDITION'}}"
        )

    monkeypatch.setattr(nodes.gemini_provider, "generate", fake_gem_fail)

    try:
        out = await nodes._execute_gemini_with_stepdown(
            prompt="What is the capital city of Japan?",
            system_instruction="Be concise",
            start_tier="light",
            allow_groq_fallback=False,
            graceful_autonomous_on_geo_or_auth=True,
        )
        assert out["fallback_triggered"] is True
        assert out["response"].raw_metadata.get("provider_mode") == "autonomous_fallback"
        notice = out["response"].raw_metadata.get("auth_notice") or ""
        assert "Oregon" in notice
        assert "FAILED_PRECONDITION" in notice
    finally:
        circuit_breaker.reset()


@pytest.mark.asyncio
async def test_graph_executor_preserves_partial_trace_and_zero_confidence_on_failure(monkeypatch):
    """Verify unhandled node failures do not report 95% confidence, 0ms latency, or task_type='unknown'."""
    from app.core.exceptions import ProviderException
    from app.orchestrator.graph_executor import graph_executor

    # Patch compiled workflow inside graph_executor cleanly by simulating failure after complexity + router nodes
    async def fake_ainvoke(initial_state):
        from app.observability.tracer import execution_tracer

        eid = initial_state["execution_id"]
        execution_tracer.record_event(
            execution_id=eid,
            event_type="COMPLEXITY_ESTIMATED",
            payload={"level": 1, "score": 0.12, "task_type": "factual"},
        )
        execution_tracer.record_event(
            execution_id=eid,
            event_type="ROUTE_DECIDED",
            payload={
                "selected_model_tier": "light",
                "selected_model_id": "gemini-3.5-flash-lite",
                "selected_tools": [],
                "strategy_name": "LIGHTWEIGHT_FACTUAL",
                "reasoning": "Test trace",
            },
        )
        raise ProviderException("Simulated total provider outage")

    from app.orchestrator import graph_executor as ge_mod

    monkeypatch.setattr(ge_mod.compiled_workflow, "ainvoke", fake_ainvoke)

    state = await graph_executor.execute(
        prompt="What is the capital city of Japan?",
        constraints={"bypass_cache": True},
    )
    assert state["execution_status"] == "FAILED"
    assert state["confidence_score"] == 0.0
    assert state["task_type"] == "factual"
    assert state["complexity_score"] == 0.12
    assert "gemini-3.5-flash-lite" in state["selected_components"]
    assert state["provider_mode"] == "error"
    assert state["total_latency"] >= 0.0
    assert any(n["data"]["status"] == "failed" for n in state["execution_graph"]["nodes"])


@pytest.mark.asyncio
async def test_geo_block_skips_embedding_and_get_execution_exposes_model_fallback(client, monkeypatch):
    """Verify geo-blocked circuit skips semantic embedding calls and /executions/{id} returns MODEL_FALLBACK metadata."""
    from app.core.config import settings
    from app.core.exceptions import ProviderException
    from app.orchestrator import nodes
    from app.providers.base import LLMResponse
    from app.routing.circuit_breaker import circuit_breaker
    from app.routing.semantic_cache import semantic_cache

    circuit_breaker.reset()
    try:
        circuit_breaker.record_provider_geo_block(
            (settings.GEMINI_MODEL_LIGHT,),
            reason="gemini-3.5-flash-lite geo-blocked (400 FAILED_PRECONDITION)",
        )
        # Should short-circuit cleanly without network call when geo-blocked
        assert await semantic_cache.embed_text("What is Tokyo?") is None
    finally:
        circuit_breaker.reset()

    async def fake_gem_fail(*args, **kwargs):
        raise ProviderException("Gemini provider failure: 400 FAILED_PRECONDITION. User location is not supported.")

    async def fake_groq_ok(*args, **kwargs):
        return LLMResponse(
            content="Mumbai is a city in India (state capital of Maharashtra).",
            prompt_tokens=15,
            completion_tokens=12,
            total_tokens=27,
            latency_ms=140.0,
            model_name="openai/gpt-oss-120b",
            provider_name="groq",
            cost_usd=0.00001,
            raw_metadata={"provider_mode": "live_groq_lpu"},
        )

    monkeypatch.setattr(nodes.gemini_provider, "generate", fake_gem_fail)
    monkeypatch.setattr(nodes.groq_provider, "is_available", lambda: True)
    monkeypatch.setattr(nodes.groq_provider, "generate", fake_groq_ok)

    try:
        req_res = await client.post(
            "/api/v1/requests",
            json={
                "prompt": "Compare active-active versus active-passive PostgreSQL multi-region failover trade-offs.",
                "constraints": {"bypass_cache": True},
            },
        )
        assert req_res.status_code == 200 or req_res.status_code == 201
        eid = req_res.json()["execution_id"]

        trace_res = await client.get(f"/api/v1/executions/{eid}")
        assert trace_res.status_code == 200
        trace_data = trace_res.json()
        assert trace_data["fallback_triggered"] is True
        assert trace_data["intended_model"]
        assert "FAILED_PRECONDITION" in (trace_data["fallback_reason"] or "")
    finally:
        circuit_breaker.reset()


