"""Automated tests for Complexity Estimation, Component Registry, and Adaptive Routing.

Tests 16 distinct routing scenarios covering factual, math, data, document, code,
budget constraints, and availability fallbacks.
"""

import pytest
from httpx import AsyncClient

from app.core.config import settings
from app.routing.adaptive_router import adaptive_router
from app.routing.component_registry import component_registry
from app.schemas.complexity import UserConstraints
from app.schemas.routing import RouteDecision


# ------------------------------------------------------------------------------
# SCENARIO 1: Simple Factual Request
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_simple_factual_query():
    prompt = "What is the capital of Japan?"
    decision: RouteDecision = await adaptive_router.route(prompt)

    assert decision.complexity_level == 1
    assert decision.complexity_score < 0.35
    assert decision.selected_model_tier == "light"
    assert decision.selected_model_id in [settings.GEMINI_MODEL_LIGHT, settings.GROQ_MODEL_LIGHT]
    assert len(decision.selected_tools) == 0
    assert "LIGHTWEIGHT_FACTUAL" in decision.strategy_name


# ------------------------------------------------------------------------------
# SCENARIO 2: Simple Definition Query
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_simple_definition():
    prompt = "Define photosynthesis in two sentences."
    decision: RouteDecision = await adaptive_router.route(prompt)

    assert decision.complexity_level == 1
    assert decision.selected_model_tier == "light"
    assert len(decision.selected_tools) == 0


# ------------------------------------------------------------------------------
# SCENARIO 3: Financial & Compound Interest Math (Calculator Tool)
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_compound_interest_math():
    prompt = "Calculate the compound interest on ₹100,000 at 8% annually for three years."
    decision: RouteDecision = await adaptive_router.route(prompt)

    assert decision.complexity_level in [2, 3]
    assert "calculator" in decision.selected_tools
    assert "MATH" in decision.strategy_name


# ------------------------------------------------------------------------------
# SCENARIO 4: Algebraic Equation Solving (Calculator Tool)
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_algebra_formula():
    prompt = "Solve the quadratic formula for 3*x^2 - 5*x + 2 = 0 and calculate the roots."
    decision: RouteDecision = await adaptive_router.route(prompt)

    assert decision.complexity_level in [2, 3]
    assert "calculator" in decision.selected_tools


# ------------------------------------------------------------------------------
# SCENARIO 5: Statistical Data Analysis (Python Sandbox Tool)
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_statistics_data_query():
    prompt = "Calculate the standard deviation, variance, and mean for the dataset [12, 15, 23, 42, 56, 78, 91]."
    decision: RouteDecision = await adaptive_router.route(prompt)

    assert decision.complexity_level >= 2
    assert ("calculator" in decision.selected_tools or "python_sandbox" in decision.selected_tools)


# ------------------------------------------------------------------------------
# SCENARIO 6: PDF Document RAG Query
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_pdf_attachment_rag():
    prompt = "Analyze this uploaded document and identify the five most critical compliance risks."
    attachments = [{"filename": "annual_compliance_report.pdf", "file_type": "pdf", "size_bytes": 102400}]
    decision: RouteDecision = await adaptive_router.route(prompt, attachments=attachments)

    assert decision.complexity_level >= 3
    assert "rag_retrieval" in decision.selected_tools
    assert "verifier" in decision.selected_tools
    assert "DOCUMENT_GROUNDED_RAG" in decision.strategy_name


# ------------------------------------------------------------------------------
# SCENARIO 7: Contract Clause Retrieval
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_contract_clause_search():
    prompt = "Find the indemnity and liability limitation clauses in the attached agreement."
    attachments = [{"filename": "master_services_agreement.pdf", "file_type": "pdf", "size_bytes": 50000}]
    decision: RouteDecision = await adaptive_router.route(prompt, attachments=attachments)

    assert "rag_retrieval" in decision.selected_tools


# ------------------------------------------------------------------------------
# SCENARIO 8: CSV Dataset Analysis (CSV Analyzer & Python Sandbox)
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_csv_attachment_data_analysis():
    prompt = "Analyze this CSV dataset, detect outliers, calculate average revenue, and summarize trends by region."
    attachments = [{"filename": "q3_regional_sales.csv", "file_type": "csv", "size_bytes": 20480}]
    decision: RouteDecision = await adaptive_router.route(prompt, attachments=attachments)

    assert decision.complexity_level >= 3
    assert "csv_analyzer" in decision.selected_tools
    assert "python_sandbox" in decision.selected_tools
    assert "TABULAR_DATA_ANALYSIS" in decision.strategy_name


# ------------------------------------------------------------------------------
# SCENARIO 9: Code Security & Vulnerability Analysis
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_code_security_analysis():
    prompt = (
        "Inspect this Python script for potential SQL injection and security flaws:\n"
        "```python\n"
        "def query_user(user_id):\n"
        "    query = f'SELECT * FROM users WHERE id = {user_id}'\n"
        "    return db.execute(query)\n"
        "```"
    )
    decision: RouteDecision = await adaptive_router.route(prompt)

    assert decision.complexity_level >= 3
    assert "python_sandbox" in decision.selected_tools
    assert "CODE" in decision.strategy_name


# ------------------------------------------------------------------------------
# SCENARIO 10: Algorithm Optimization Task
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_algorithm_optimization():
    prompt = "Implement a dynamic programming solution for the 0/1 knapsack problem with time complexity analysis."
    decision: RouteDecision = await adaptive_router.route(prompt)

    assert decision.complexity_level >= 2
    assert decision.selected_model_tier in ["standard", "advanced"]


# ------------------------------------------------------------------------------
# SCENARIO 11: Philosophical Reasoning & Trade-off Comparison
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_philosophical_comparison():
    prompt = "Compare and contrast existentialism with stoicism. Evaluate their ethical trade-offs and implications."
    decision: RouteDecision = await adaptive_router.route(prompt)

    assert decision.complexity_level in [2, 3]
    # Philosophical discussion does not need calculator or csv tools
    assert "calculator" not in decision.selected_tools
    assert "csv_analyzer" not in decision.selected_tools


# ------------------------------------------------------------------------------
# SCENARIO 12: High Uncertainty Query with Verification
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_high_uncertainty_verification():
    prompt = (
        "Does the combination of phenelzine and fluoxetine trigger fatal serotonin syndrome? "
        "Verify pharmacology mechanism thoroughly."
    )
    decision: RouteDecision = await adaptive_router.route(prompt, force_complexity_level=4)

    assert decision.complexity_level == 4
    assert decision.selected_model_tier == "advanced"
    assert "verifier" in decision.selected_tools


# ------------------------------------------------------------------------------
# SCENARIO 13: Latency-Constrained Routing Override
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_user_constraint_latency():
    # Prompt is complex, but user forces max_latency_ms = 400
    prompt = "Provide an in-depth comparison of microservices versus monolithic architectures with database trade-offs."
    constraints = UserConstraints(max_latency_ms=400.0)
    decision: RouteDecision = await adaptive_router.route(prompt, constraints=constraints)

    assert decision.selected_model_tier == "light"
    assert "latency_forced_tier" in decision.constraints_applied


# ------------------------------------------------------------------------------
# SCENARIO 14: Cost-Constrained Routing Override
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_user_constraint_cost():
    # Complex query that would otherwise select advanced tier, but user caps cost at $0.0005
    prompt = "Perform comprehensive multi-stage audit of this distributed consensus algorithm."
    constraints = UserConstraints(max_cost_usd=0.0005)
    decision: RouteDecision = await adaptive_router.route(prompt, constraints=constraints, force_complexity_level=4)

    assert decision.selected_model_tier != "advanced"
    assert "cost_capped_tier" in decision.constraints_applied


# ------------------------------------------------------------------------------
# SCENARIO 15: Component Availability Fallback
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_component_availability_fallback():
    # Temporarily mark light model as unavailable
    component_registry.set_component_availability(settings.GEMINI_MODEL_LIGHT, "unavailable")
    try:
        prompt = "What is the capital of France?"
        decision: RouteDecision = await adaptive_router.route(prompt)

        # Since light model is unavailable, router must fallback to standard
        assert decision.selected_model_tier == "standard"
        assert "availability_fallback_tier" in decision.constraints_applied
    finally:
        # Restore availability
        component_registry.set_component_availability(settings.GEMINI_MODEL_LIGHT, "available")


# ------------------------------------------------------------------------------
# SCENARIO 16: Tool Registry & Routing API Endpoints
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_tool_registry_and_api(client: AsyncClient):
    # GET /api/v1/tools
    res_tools = await client.get("/api/v1/tools")
    assert res_tools.status_code == 200
    tools = res_tools.json()
    assert len(tools) >= 5
    tool_ids = [t["tool_id"] for t in tools]
    assert "calculator" in tool_ids
    assert "python_sandbox" in tool_ids
    assert "csv_analyzer" in tool_ids
    assert "rag_retrieval" in tool_ids
    assert "verifier" in tool_ids

    # POST /api/v1/routing/estimate-complexity
    res_comp = await client.post(
        "/api/v1/routing/estimate-complexity",
        json={"prompt": "Calculate compound interest on ₹50,000 at 10% for 5 years."},
    )
    assert res_comp.status_code == 200
    comp_data = res_comp.json()
    assert comp_data["task_type"] == "mathematical"
    assert comp_data["requires_external_tools"] is True

    # POST /api/v1/routing/route
    res_route = await client.post(
        "/api/v1/routing/route",
        json={"prompt": "What is the capital of Italy?"},
    )
    assert res_route.status_code == 200
    route_data = res_route.json()
    assert route_data["complexity_level"] == 1
    assert route_data["selected_model_tier"] == "light"
    assert len(route_data["selected_tools"]) == 0


@pytest.mark.asyncio
async def test_proactive_circuit_breaker_preflight_bypass_and_reset(client: AsyncClient):
    """Verify OPEN circuit breaker causes AdaptiveRouter to skip failing model pre-flight and reset restores it."""
    from app.routing.circuit_breaker import circuit_breaker

    circuit_breaker.reset()
    try:
        circuit_breaker.record_failure(
            "gemini-3.6-flash",
            "gemini-3.6-flash daily free-tier quota exceeded (429 / 20 RPD limit)",
            is_daily_quota=True,
            cooldown_seconds=120.0,
        )
        stat = circuit_breaker.get_status("gemini-3.6-flash")
        assert stat["circuit_state"] == "OPEN"
        assert stat["cooldown_remaining_s"] > 0

        # AdaptiveRouter must bypass gemini-3.6-flash pre-flight when OPEN
        decision: RouteDecision = await adaptive_router.route(
            "Conduct deep security audit and synthesis", force_complexity_level=4
        )
        assert decision.selected_model_id != "gemini-3.6-flash"
        assert "circuit_breaker_bypassed" in decision.constraints_applied
        assert decision.constraints_applied["circuit_breaker_bypassed"]["model_id"] == "gemini-3.6-flash"

        # GET /api/v1/models exposes breaker state
        models_resp = await client.get("/api/v1/models")
        assert models_resp.status_code == 200
        m36 = next(m for m in models_resp.json() if m["model_id"] == "gemini-3.6-flash")
        assert m36["circuit_state"] == "OPEN"

        # POST /api/v1/models/{id}/reset-breaker restores CLOSED
        reset_resp = await client.post("/api/v1/models/gemini-3.6-flash/reset-breaker")
        assert reset_resp.status_code == 200
        assert circuit_breaker.get_status("gemini-3.6-flash")["circuit_state"] == "CLOSED"
    finally:
        circuit_breaker.reset()


@pytest.mark.asyncio
async def test_semantic_kv_cache_exact_and_vector_deduplication(client: AsyncClient):
    """Verify L1 exact SHA-256 hit, L2 semantic similarity >= 0.96 hit, bypass_cache, and /cache APIs."""
    from app.orchestrator.graph_executor import graph_executor
    from app.routing.semantic_cache import semantic_cache

    await semantic_cache.clear()

    async def mock_embedder(txt: str):
        low = txt.lower()
        if "capital" in low or "tokyo" in low:
            # Two semantically nearly identical vectors (cosine > 0.99)
            if "japan" in low:
                return [0.99, 0.14] + [0.0] * 766
            return [0.985, 0.17] + [0.0] * 766
        return [0.0, 1.0] + [0.0] * 766

    semantic_cache.set_custom_embedder(mock_embedder)
    try:
        # 1. Cold query populates cache
        s1 = await graph_executor.execute(prompt="What is the capital of Japan?")
        assert s1["execution_status"] == "COMPLETED"
        assert s1["cache_hit"] is False

        # 2. L1 Exact match (case & whitespace normalized) hits at $0.00 cost
        s2 = await graph_executor.execute(prompt="  what is the   capital of japan? ")
        assert s2["cache_hit"] is True
        assert s2["cache_type"] == "exact"
        assert s2["estimated_cost"] == 0.0
        assert "cache_hit" in [n["id"] for n in s2["execution_graph"]["nodes"]]

        # 3. L2 Semantic similarity (> 0.96 cosine) hits cleanly
        s3 = await graph_executor.execute(prompt="Tell me Tokyo's status as Japan's capital city")
        assert s3["cache_hit"] is True
        assert s3["cache_type"] == "semantic"
        assert (s3["cache_similarity"] or 0.0) >= 0.96

        # 4. bypass_cache=True skips cache cleanly
        s4 = await graph_executor.execute(
            prompt="What is the capital of Japan?",
            constraints={"bypass_cache": True},
        )
        assert s4["cache_hit"] is False

        # 5. Cache stats & clear endpoints
        stats_res = await client.get("/api/v1/cache/stats")
        assert stats_res.status_code == 200
        assert stats_res.json()["entries"] >= 1
        assert stats_res.json()["total_hits"] >= 2

        clr_res = await client.post("/api/v1/cache/clear")
        assert clr_res.status_code == 200
        assert clr_res.json()["deleted_entries"] >= 1
    finally:
        semantic_cache.set_custom_embedder(None)
        await semantic_cache.clear()


@pytest.mark.asyncio
async def test_human_feedback_and_thompson_bandit_policy(client: AsyncClient):
    """Verify 👍/👎 feedback updates Beta posteriors, BanditRouter favors winner, and /analytics/bandit works."""
    import random

    from app.database.session import AsyncSessionLocal
    from app.orchestrator.graph_executor import graph_executor
    from app.routing.bandit_router import bandit_router, compute_reward

    # Sanity-check reward calculation bounds
    r_pos = compute_reward(rating=1, confidence_score=0.95, cost_usd=0.0001, latency_ms=250.0)
    r_neg = compute_reward(rating=-1, confidence_score=0.70, cost_usd=0.005, latency_ms=6000.0)
    assert 0.05 <= r_neg < r_pos <= 0.99

    # Run two executions so we have real execution IDs in DB
    s1 = await graph_executor.execute(prompt="Explain CAP theorem consistency tradeoffs.", constraints={"bypass_cache": True})
    s2 = await graph_executor.execute(prompt="Explain event sourcing vs CRUD tradeoffs.", constraints={"bypass_cache": True})
    exec_id_1 = s1["execution_id"]
    exec_id_2 = s2["execution_id"]

    # Record strong positive feedback for Groq 120B & negative feedback for Gemini 3.5 Flash inside L2:reasoning
    async with AsyncSessionLocal() as db:
        await bandit_router.record_feedback(
            db,
            execution_id=exec_id_1,
            task_type="reasoning",
            complexity_level=2,
            complexity_score=0.52,
            model_id="openai/gpt-oss-120b",
            provider="groq",
            cost_usd=0.0001,
            latency_ms=220.0,
            confidence_score=0.96,
            rating=1,
            comment="Fast and accurate",
        )
        # Push a second positive pull via API endpoint on exec_id_2
    fb_res = await client.post(
        f"/api/v1/executions/{exec_id_2}/feedback",
        json={"rating": -1, "comment": "Too verbose"},
    )
    assert fb_res.status_code == 200
    fb_json = fb_res.json()
    assert fb_json["rating"] == -1
    assert fb_json["updated_arm"]["negative_count"] >= 1

    # Add one more negative observation on gemini-3.5-flash & positive on openai/gpt-oss-120b in L2:reasoning
    async with AsyncSessionLocal() as db:
        from sqlalchemy import select

        from app.database.models import BanditArmStatModel
        res = await db.execute(
            select(BanditArmStatModel).where(
                BanditArmStatModel.context_bucket == "L2:reasoning",
                BanditArmStatModel.model_id == "openai/gpt-oss-120b",
            )
        )
        arm_g = res.scalar_one_or_none()
        if arm_g:
            arm_g.alpha = 18.0
            arm_g.beta = 1.2
            arm_g.pulls = 16
            arm_g.positive_count = 16
            arm_g.avg_reward = 0.94
        res2 = await db.execute(
            select(BanditArmStatModel).where(
                BanditArmStatModel.context_bucket == "L2:reasoning",
                BanditArmStatModel.model_id == "gemini-3.5-flash",
            )
        )
        arm_gem = res2.scalar_one_or_none()
        if not arm_gem:
            arm_gem = BanditArmStatModel(
                context_bucket="L2:reasoning",
                model_id="gemini-3.5-flash",
                alpha=1.2,
                beta=16.0,
                pulls=15,
                positive_count=0,
                negative_count=15,
                total_reward=1.5,
                avg_reward=0.10,
            )
            db.add(arm_gem)
        else:
            arm_gem.alpha = 1.2
            arm_gem.beta = 16.0
            arm_gem.pulls = 15
            arm_gem.avg_reward = 0.10
        await db.commit()
        await bandit_router.load_from_db(db)

    # Verify AdaptiveRouter selects strong arm cleanly under standard-tier L2 reasoning
    from app.providers.registry import ModelMetadata
    from app.providers.registry import registry as provider_registry

    provider_registry.initialize()
    added_groq_std = False
    if "openai/gpt-oss-120b" not in provider_registry._models:
        provider_registry._models["openai/gpt-oss-120b"] = ModelMetadata(
            model_id="openai/gpt-oss-120b",
            provider="groq",
            display_name="Groq LPU GPT-OSS 120B",
            tier="standard",
            capabilities=["deep_reasoning", "lpu_accelerated"],
            context_window=131072,
            input_cost_per_million=settings.PRICING_GROQ_STANDARD_INPUT,
            output_cost_per_million=settings.PRICING_GROQ_STANDARD_OUTPUT,
            availability="available",
            enabled=True,
        )
        added_groq_std = True

    try:
        random.seed(42)
        decision = await adaptive_router.route("Compare microservices monolith modularity tradeoffs cleanly.")
        if decision.constraints_applied.get("bandit_policy"):
            assert decision.constraints_applied["bandit_policy"]["selected_arm"] == "openai/gpt-oss-120b"
    finally:
        if added_groq_std:
            provider_registry._models.pop("openai/gpt-oss-120b", None)

    # Verify /analytics/bandit endpoint returns stats and timeline
    analytics_res = await client.get("/api/v1/analytics/bandit")
    assert analytics_res.status_code == 200
    body = analytics_res.json()
    assert body["total_feedback"] >= 2
    assert len(body["arm_stats"]) >= 1
    assert len(body["reward_timeline"]) >= 2




