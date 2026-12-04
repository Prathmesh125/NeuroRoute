"""Tests for Benchmark Dataset, Objective Evaluator, Pipeline Runner, and API Endpoints."""

import pytest
from httpx import AsyncClient

from app.benchmarking.dataset import BENCHMARK_DATASET, BenchmarkTestCase
from app.benchmarking.evaluator import objective_evaluator, tradeoff_aggregator
from app.benchmarking.runner import benchmark_runner


def test_benchmark_dataset_integrity():
    """Verify benchmark dataset covers all required categories with complete metadata."""
    assert len(BENCHMARK_DATASET) >= 10
    categories = set(tc.category for tc in BENCHMARK_DATASET)
    required_categories = {
        "FACTUAL",
        "MATHEMATICAL",
        "CODE",
        "CSV_ANALYSIS",
        "DOCUMENT_RAG",
        "MULTI_STEP_REASONING",
    }
    assert required_categories.issubset(categories)

    for tc in BENCHMARK_DATASET:
        assert tc.id
        assert tc.prompt
        assert tc.expected_type in ["NUMERICAL", "CODE_UNIT_TEST", "TABULAR_STATS", "CITATION_FACT", "REFERENCE_TEXT"]
        assert tc.ground_truth is not None


@pytest.mark.asyncio
async def test_objective_evaluator_numerical():
    """Verify numerical evaluator respects tolerances and parses currencies/commas."""
    tc = BenchmarkTestCase(
        id="test-num",
        category="MATHEMATICAL",
        prompt="Sample math prompt",
        expected_type="NUMERICAL",
        ground_truth=25971.20,
        tolerance=0.005,
    )

    # Exact match
    res1 = await objective_evaluator.evaluate(tc, "The total interest is 25971.20.")
    assert res1["score"] == 1.0
    assert res1["passed"] is True

    # Formatted with currency and commas
    res2 = await objective_evaluator.evaluate(tc, "Final calculated amount: ₹25,971.20")
    assert res2["score"] == 1.0
    assert res2["passed"] is True

    # Within tolerance (0.1% off)
    res3 = await objective_evaluator.evaluate(tc, "The answer is approximately 25990.00.")
    assert res3["score"] == 1.0
    assert res3["passed"] is True

    # Complete mismatch
    res4 = await objective_evaluator.evaluate(tc, "The value is 12000.")
    assert res4["score"] == 0.0
    assert res4["passed"] is False


@pytest.mark.asyncio
async def test_objective_evaluator_code():
    """Verify code evaluator executes Python code against unit test assertions in sandbox."""
    tc = BenchmarkTestCase(
        id="test-code",
        category="CODE",
        prompt="Write a function `fibonacci(n)`",
        expected_type="CODE_UNIT_TEST",
        ground_truth="fibonacci",
        code_test_assertion="assert fibonacci(0) == 0\nassert fibonacci(7) == 13\nprint('TEST_PASSED')",
    )

    # Valid solution in markdown code block
    good_code = "```python\ndef fibonacci(n):\n    if n <= 1:\n        return n\n    a, b = 0, 1\n    for _ in range(n - 1):\n        a, b = b, a + b\n    return b\n```"
    res1 = await objective_evaluator.evaluate(tc, good_code)
    assert res1["score"] == 1.0
    assert res1["passed"] is True
    assert "passed all assertions" in res1["details"]

    # Incorrect logic failing assertions
    bad_code = "```python\ndef fibonacci(n):\n    return n * 2\n```"
    res2 = await objective_evaluator.evaluate(tc, bad_code)
    assert res2["score"] == 0.0
    assert res2["passed"] is False

    # Code with syntax error
    syntax_error_code = "```python\ndef fibonacci(n)\n    return 0\n```"
    res3 = await objective_evaluator.evaluate(tc, syntax_error_code)
    assert res3["score"] == 0.0
    assert res3["passed"] is False


@pytest.mark.asyncio
async def test_objective_evaluator_text_and_citation():
    """Verify text overlap and citation rubric checks."""
    tc = BenchmarkTestCase(
        id="test-rag",
        category="DOCUMENT_RAG",
        prompt="Penalty question",
        expected_type="CITATION_FACT",
        ground_truth="Immediate termination and $50,000 fine",
        rubric={"required_terms": ["immediate termination", "50,000"]},
    )

    res1 = await objective_evaluator.evaluate(tc, "The policy enforces immediate termination of contract and a $50,000 fine.")
    assert res1["score"] == 1.0
    assert res1["passed"] is True

    res2 = await objective_evaluator.evaluate(tc, "Only a written warning is issued.")
    assert res2["score"] == 0.0
    assert res2["passed"] is False


def test_comparative_tradeoff_aggregator():
    """Verify statistical trade-off calculation (cost savings, speedup, quality parity)."""
    baseline_results = [
        {"test_id": "t1", "category": "FACTUAL", "quality_score": 1.0, "cost_usd": 0.0010, "latency_ms": 500.0, "total_tokens": 500, "evaluation": {"passed": True}},
        {"test_id": "t2", "category": "MATHEMATICAL", "quality_score": 0.5, "cost_usd": 0.0010, "latency_ms": 600.0, "total_tokens": 600, "evaluation": {"passed": False}},
    ]
    adaptive_results = [
        {"test_id": "t1", "category": "FACTUAL", "quality_score": 1.0, "cost_usd": 0.0001, "latency_ms": 150.0, "total_tokens": 100, "escalated": False, "evaluation": {"passed": True}},
        {"test_id": "t2", "category": "MATHEMATICAL", "quality_score": 1.0, "cost_usd": 0.0003, "latency_ms": 200.0, "total_tokens": 200, "escalated": True, "evaluation": {"passed": True}},
    ]

    tradeoffs = tradeoff_aggregator.aggregate(baseline_results, adaptive_results, baseline_model_tier="standard")

    assert tradeoffs["sample_size"] == 2
    metrics = tradeoffs["aggregate_metrics"]
    assert metrics["quality"]["baseline_avg"] == 0.75
    assert metrics["quality"]["adaptive_avg"] == 1.0
    assert metrics["quality"]["quality_parity_pct"] > 100.0

    # Cost savings should be significant ((0.001 - 0.0002) / 0.001 = 80%)
    assert metrics["cost"]["cost_savings_pct"] >= 75.0
    assert metrics["latency"]["speedup_pct"] >= 60.0
    assert metrics["reliability"]["escalation_rate"] == 50.0
    assert "No simulated or fabricated data" in tradeoffs["disclosure"]


@pytest.mark.asyncio
async def test_benchmark_pipeline_runner():
    """Verify dual pipelines execute test case cleanly without errors."""
    tc = BENCHMARK_DATASET[0]  # fact-01: Tokyo

    # Pipeline A
    fixed_res = await benchmark_runner.run_fixed_baseline(tc, fixed_tier="standard")
    assert fixed_res["pipeline_type"] == "fixed_baseline"
    assert fixed_res["success"] is True
    assert fixed_res["cost_usd"] > 0
    assert "Tokyo" in fixed_res["output_text"]

    # Pipeline B
    adapt_res = await benchmark_runner.run_adaptive_pipeline(tc)
    assert adapt_res["pipeline_type"] == "adaptive_neuroroute"
    assert adapt_res["success"] is True
    assert "Tokyo" in adapt_res["output_text"]


@pytest.mark.asyncio
async def test_benchmark_api_endpoints(client: AsyncClient):
    """Test REST API endpoints for dataset inspection and dual-pipeline execution."""
    # 1. Dataset endpoint
    ds_resp = await client.get("/api/v1/benchmarks/dataset")
    assert ds_resp.status_code == 200
    ds_data = ds_resp.json()
    assert ds_data["total_test_cases"] >= 10
    assert "FACTUAL" in ds_data["categories"]
    assert "baseline_options" in ds_data
    assert len(ds_data["baseline_options"]) >= 3
    for opt in ds_data["baseline_options"]:
        assert "2.5" not in opt["label"]
        assert "2.5" not in opt["model_id"]

    # 2. Run benchmark on subset of 2 test cases
    run_payload = {
        "test_ids": ["fact-01", "math-01"],
        "fixed_tier": "standard",
        "persist_to_db": True,
    }
    run_resp = await client.post("/api/v1/benchmarks/run", json=run_payload)
    assert run_resp.status_code == 200
    run_data = run_resp.json()
    assert run_data["status"] == "COMPLETED"
    assert run_data["sample_size"] == 2
    assert "trade_offs" in run_data
    assert "baseline_model_name" in run_data
    assert len(run_data["detailed_results"]) == 2

    run_id = run_data["run_id"]

    # 3. List historical runs
    list_resp = await client.get("/api/v1/benchmarks/runs")
    assert list_resp.status_code == 200
    list_data = list_resp.json()
    assert list_data["count"] >= 1

    # 4. Get specific run details
    get_resp = await client.get(f"/api/v1/benchmarks/runs/{run_id}")
    assert get_resp.status_code == 200
    get_data = get_resp.json()
    assert get_data["run_id"] == run_id
    assert "detailed_results" in get_data
    assert "trade_offs" in get_data
    assert "baseline_model_name" in get_data
    assert "fact-01" in get_data["comparisons"]
    assert "fixed" in get_data["comparisons"]["fact-01"]
    assert "adaptive" in get_data["comparisons"]["fact-01"]


def test_gemini_tier_and_baseline_profile_sync():
    """Verify fast/standard/heavy aliases resolve cleanly to Gemini 3.5/3.6 models."""
    from app.core.config import settings
    from app.providers.gemini import GeminiProvider
    from app.benchmarking.runner import resolve_baseline_profile

    provider = GeminiProvider()
    assert provider.get_model_for_tier("fast") == settings.GEMINI_MODEL_LIGHT
    assert provider.get_model_for_tier("light") == settings.GEMINI_MODEL_LIGHT
    assert provider.get_model_for_tier("standard") == settings.GEMINI_MODEL_STANDARD
    assert provider.get_model_for_tier("heavy") == settings.GEMINI_MODEL_ADVANCED
    assert provider.get_model_for_tier("advanced") == settings.GEMINI_MODEL_ADVANCED

    assert resolve_baseline_profile("fast")["model_id"] == settings.GEMINI_MODEL_LIGHT
    assert resolve_baseline_profile("standard")["model_id"] == settings.GEMINI_MODEL_STANDARD
    assert resolve_baseline_profile("heavy")["model_id"] == settings.GEMINI_MODEL_ADVANCED


@pytest.mark.asyncio
async def test_math_natural_expression_and_python_code_skip():
    """Verify natural language math phrases evaluate accurately and code-writing prompts skip dummy scripts."""
    from app.orchestrator.nodes import _extract_natural_math_expression, python_node
    from app.tools.calculator import calculator_tool

    expr = _extract_natural_math_expression("Calculate the square root of 50176 plus 2 to the power of 8.")
    assert expr is not None
    calc_result = calculator_tool.evaluate(expr)
    assert calc_result.get("success") is True
    assert calc_result.get("result") == 480.0

    # Single bare literal should not be treated as a calculation expression
    assert _extract_natural_math_expression("What does section 50176 specify?") is None

    # Code-authoring prompts without executable data lists should record TOOL_SKIPPED, not run dummy stats
    code_state = {
        "request_id": "test-code-skip-01",
        "user_input": "Write a Python function `fibonacci(n)` that computes the nth Fibonacci number using dynamic programming.",
        "tool_results": [],
        "events": [],
    }
    updated = await python_node(code_state)
    assert updated["tool_results"] == []

