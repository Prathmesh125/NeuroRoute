"""API Routes for Benchmark Execution, Dataset Inspection, and Comparative Analytics."""

import asyncio
import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.benchmarking.dataset import BENCHMARK_DATASET, BenchmarkTestCase
from app.benchmarking.evaluator import objective_evaluator, tradeoff_aggregator
from app.benchmarking.runner import benchmark_runner, resolve_baseline_profile
from app.core.config import settings
from app.core.logging import logger
from app.database.models import BenchmarkResultModel, BenchmarkRunModel, utc_now
from app.database.session import (
    ensure_db_initialized,
    get_db,
    is_db_connectivity_error,
    raise_db_unavailable,
)

router = APIRouter(prefix="/benchmarks", tags=["Benchmarking Engine"])


class RunBenchmarkRequest(BaseModel):
    test_ids: Optional[List[str]] = Field(
        default=None,
        description="Optional list of test case IDs to run. If omitted, runs entire benchmark suite.",
    )
    fixed_tier: str = Field(
        default="standard",
        description="Fixed model tier for Pipeline A (e.g., standard, fast, heavy).",
    )
    bypass_cache: bool = Field(
        default=True,
        description="Bypass semantic KV-cache during Adaptive evaluation for pure routing telemetry.",
    )
    persist_to_db: bool = Field(
        default=True,
        description="Whether to persist results to benchmark_runs and benchmark_results tables.",
    )


def _get_baseline_options() -> List[Dict[str, Any]]:
    """Build synchronized Pipeline A baseline model options from active runtime config."""
    specs = [
        ("standard", "Gemini 3.5 Flash (Standard)", settings.PRICING_GEMINI_STANDARD_INPUT, settings.PRICING_GEMINI_STANDARD_OUTPUT),
        ("heavy", "Gemini 3.6 Flash (Frontier)", settings.PRICING_GEMINI_ADVANCED_INPUT, settings.PRICING_GEMINI_ADVANCED_OUTPUT),
        ("fast", "Gemini 3.5 Flash-Lite (Fast)", settings.PRICING_GEMINI_LIGHT_INPUT, settings.PRICING_GEMINI_LIGHT_OUTPUT),
    ]
    options: List[Dict[str, Any]] = []
    for tier_val, display_name, in_rate, out_rate in specs:
        resolved = resolve_baseline_profile(tier_val)
        options.append({
            "tier_value": tier_val,
            "provider_tier": resolved["provider_tier"],
            "model_id": resolved["model_id"],
            "display_name": display_name,
            "label": f"Fixed: {display_name}",
            "input_cost_per_million": in_rate,
            "output_cost_per_million": out_rate,
        })
    return options


def _reconstruct_detailed_comparisons(run: BenchmarkRunModel) -> List[Dict[str, Any]]:
    """Reconstruct detailed comparisons from BenchmarkResultModel rows if legacy run omitted inline results."""
    pairings: Dict[str, Dict[str, Any]] = {}
    for r in run.results:
        req_id = r.request_id
        if req_id not in pairings:
            pairings[req_id] = {}
        pairings[req_id][r.pipeline_type] = {
            "quality_score": r.quality_score,
            "latency_ms": r.latency_ms,
            "total_cost_usd": r.total_cost_usd,
            "token_count": r.token_count,
            "success": r.success,
        }

    base_cfg = run.baseline_configuration if isinstance(run.baseline_configuration, dict) else {}
    tier = base_cfg.get("model_tier", "standard")
    resolved_model = base_cfg.get("model_name") or resolve_baseline_profile(tier)["model_id"]
    dataset_map = {tc.id: tc for tc in BENCHMARK_DATASET}

    reconstructed: List[Dict[str, Any]] = []
    for req_id, p in pairings.items():
        tc = dataset_map.get(req_id)
        fixed = p.get("fixed", {})
        adapt = p.get("adaptive", {})
        reconstructed.append({
            "test_id": req_id,
            "category": tc.category if tc else "GENERAL",
            "prompt": tc.prompt if tc else "",
            "fixed_baseline": {
                "model_name": resolved_model,
                "quality_score": fixed.get("quality_score", 0.0),
                "passed": fixed.get("success", False),
                "eval_details": "Pass" if fixed.get("success") else "Fail",
                "cost_usd": fixed.get("total_cost_usd", 0.0),
                "latency_ms": fixed.get("latency_ms", 0.0),
                "tokens": fixed.get("token_count", 0),
                "output_preview": "",
                "output_full": "",
            },
            "adaptive_neuroroute": {
                "execution_id": None,
                "model_name": "Adaptive NeuroRoute",
                "model_tier_used": "dynamic",
                "routing_strategy": "DYNAMIC_ROUTED",
                "tools_used": [],
                "quality_score": adapt.get("quality_score", 0.0),
                "passed": adapt.get("success", False),
                "eval_details": "Pass" if adapt.get("success") else "Fail",
                "cost_usd": adapt.get("total_cost_usd", 0.0),
                "latency_ms": adapt.get("latency_ms", 0.0),
                "tokens": adapt.get("token_count", 0),
                "confidence_score": 0.95,
                "escalated": False,
                "output_preview": "",
                "output_full": "",
            },
        })
    return reconstructed


def _serialize_benchmark_run(run: BenchmarkRunModel) -> Dict[str, Any]:
    """Serialize BenchmarkRunModel into the unified BenchmarkComparison contract."""
    adaptive_cfg: Dict[str, Any] = run.adaptive_configuration if isinstance(run.adaptive_configuration, dict) else {}
    base_cfg: Dict[str, Any] = run.baseline_configuration if isinstance(run.baseline_configuration, dict) else {}
    tradeoffs = adaptive_cfg.get("trade_offs") or {}
    detailed_comparisons = adaptive_cfg.get("detailed_results") or _reconstruct_detailed_comparisons(run)

    # Backfill resolved baseline model metadata cleanly on legacy stored runs
    tier = base_cfg.get("model_tier") or tradeoffs.get("baseline_model_tier") or "standard"
    resolved_model = base_cfg.get("model_name") or tradeoffs.get("baseline_model_name") or resolve_baseline_profile(tier)["model_id"]
    if isinstance(tradeoffs, dict) and not tradeoffs.get("baseline_model_name"):
        tradeoffs = {**tradeoffs, "baseline_model_name": resolved_model}

    return {
        "run_id": run.id,
        "status": run.status,
        "sample_size": len(detailed_comparisons) if detailed_comparisons else len(run.results) // 2,
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "completed_at": run.completed_at.isoformat() if run.completed_at else None,
        "baseline_model_tier": tier,
        "baseline_model_name": resolved_model,
        "trade_offs": tradeoffs,
        "detailed_results": detailed_comparisons,
    }


class BenchmarkSummaryResponse(BaseModel):
    run_id: str
    status: str
    sample_size: int
    started_at: str
    completed_at: Optional[str]
    trade_offs: Dict[str, Any]
    detailed_results: Optional[List[Dict[str, Any]]] = None


@router.get(
    "/dataset",
    summary="List Benchmark Dataset Test Cases",
    description="Inspect all standardized test cases across Factual, Math, Code, CSV, RAG, and Multi-Step categories.",
)
async def get_benchmark_dataset():
    cases = []
    for tc in BENCHMARK_DATASET:
        cases.append({
            "id": tc.id,
            "category": tc.category,
            "prompt": tc.prompt,
            "expected_type": tc.expected_type,
            "ground_truth": tc.ground_truth,
            "tolerance": tc.tolerance,
            "has_attachments": bool(tc.attachments),
            "rubric": tc.rubric,
        })
    return {
        "dataset_name": "NeuroRoute Standard Multi-Category Benchmark v1",
        "total_test_cases": len(cases),
        "categories": list(dict.fromkeys(c["category"] for c in cases)),
        "baseline_options": _get_baseline_options(),
        "test_cases": cases,
    }


@router.post(
    "/run",
    summary="Run Comparative Dual-Pipeline Benchmark",
    description="Executes identical test cases through Pipeline A (Fixed Baseline) and Pipeline B (Adaptive NeuroRoute), objectively scores outputs, and returns comparative trade-offs.",
)
async def run_benchmark(
    body: RunBenchmarkRequest,
    db: AsyncSession = Depends(get_db),
):
    # 1. Filter test cases
    if body.test_ids:
        test_cases = [tc for tc in BENCHMARK_DATASET if tc.id in body.test_ids]
        if not test_cases:
            raise HTTPException(
                status_code=400,
                detail=f"None of the provided test_ids matched. Available: {[t.id for t in BENCHMARK_DATASET]}",
            )
    else:
        test_cases = BENCHMARK_DATASET

    run_id = str(uuid.uuid4())
    started_at = utc_now()

    baseline_profile = resolve_baseline_profile(body.fixed_tier)
    logger.info(
        f"Starting Benchmark Run '{run_id}' with {len(test_cases)} test cases "
        f"(fixed tier: '{body.fixed_tier}' -> '{baseline_profile['model_id']}')."
    )

    sem = asyncio.Semaphore(3)

    async def _evaluate_case(tc: BenchmarkTestCase) -> Dict[str, Any]:
        async with sem:
            base_res, adapt_res = await asyncio.gather(
                benchmark_runner.run_fixed_baseline(tc, fixed_tier=body.fixed_tier),
                benchmark_runner.run_adaptive_pipeline(tc, bypass_cache=body.bypass_cache),
            )
            base_eval, adapt_eval = await asyncio.gather(
                objective_evaluator.evaluate(tc, base_res.get("output_text", "")),
                objective_evaluator.evaluate(tc, adapt_res.get("output_text", "")),
            )
            base_res["quality_score"] = base_eval["score"]
            base_res["evaluation"] = base_eval
            adapt_res["quality_score"] = adapt_eval["score"]
            adapt_res["evaluation"] = adapt_eval

            comparison = {
                "test_id": tc.id,
                "category": tc.category,
                "prompt": tc.prompt,
                "fixed_baseline": {
                    "model_name": base_res["model_name"],
                    "quality_score": base_eval["score"],
                    "passed": base_eval["passed"],
                    "eval_details": base_eval["details"],
                    "cost_usd": base_res["cost_usd"],
                    "latency_ms": base_res["latency_ms"],
                    "tokens": base_res["total_tokens"],
                    "output_preview": base_res["output_text"][:220],
                    "output_full": base_res["output_text"][:4000],
                },
                "adaptive_neuroroute": {
                    "execution_id": adapt_res.get("execution_id"),
                    "model_name": adapt_res["model_name"],
                    "model_tier_used": adapt_res["model_tier_used"],
                    "routing_strategy": adapt_res.get("routing_strategy", "DYNAMIC_ROUTED"),
                    "tools_used": adapt_res["tools_used"],
                    "quality_score": adapt_eval["score"],
                    "passed": adapt_eval["passed"],
                    "eval_details": adapt_eval["details"],
                    "cost_usd": adapt_res["cost_usd"],
                    "latency_ms": adapt_res["latency_ms"],
                    "tokens": adapt_res["total_tokens"],
                    "confidence_score": adapt_res.get("confidence_score", 0.0),
                    "escalated": adapt_res.get("escalated", False),
                    "output_preview": adapt_res["output_text"][:220],
                    "output_full": adapt_res["output_text"][:4000],
                },
            }
            return {
                "baseline": base_res,
                "adaptive": adapt_res,
                "comparison": comparison,
            }

    # 2. Execute both pipelines in bounded concurrency preserving deterministic case order
    case_outcomes = await asyncio.gather(*(_evaluate_case(tc) for tc in test_cases))
    baseline_results = [o["baseline"] for o in case_outcomes]
    adaptive_results = [o["adaptive"] for o in case_outcomes]
    detailed_comparisons = [o["comparison"] for o in case_outcomes]

    completed_at = utc_now()

    # 3. Aggregate statistical trade-offs
    tradeoffs = tradeoff_aggregator.aggregate(
        baseline_results=baseline_results,
        adaptive_results=adaptive_results,
        baseline_model_tier=body.fixed_tier,
        baseline_model_name=baseline_profile["model_id"],
    )

    # 4. Optional Database Persistence
    persisted = True
    persistence_error: Optional[str] = None
    if body.persist_to_db:
        try:
            await ensure_db_initialized()
            run_record = BenchmarkRunModel(
                id=run_id,
                dataset_name="standard_multi_category_v1",
                baseline_configuration={
                    "model_tier": body.fixed_tier,
                    "provider_tier": baseline_profile["provider_tier"],
                    "model_name": baseline_profile["model_id"],
                },
                adaptive_configuration={
                    "framework": "LangGraph Dynamic Orchestrator",
                    "tools_enabled": True,
                    "bypass_cache": body.bypass_cache,
                    "trade_offs": tradeoffs,
                    "detailed_results": detailed_comparisons,
                },
                started_at=started_at,
                completed_at=completed_at,
                status="COMPLETED",
            )
            db.add(run_record)

            for tc, b_res, a_res in zip(test_cases, baseline_results, adaptive_results):
                # Fixed baseline record
                db.add(BenchmarkResultModel(
                    id=str(uuid.uuid4()),
                    benchmark_run_id=run_id,
                    request_id=tc.id,
                    pipeline_type="fixed",
                    quality_score=b_res.get("quality_score", 0.0),
                    latency_ms=b_res.get("latency_ms", 0.0),
                    total_cost_usd=b_res.get("cost_usd", 0.0),
                    token_count=b_res.get("total_tokens", 0),
                    success=b_res.get("evaluation", {}).get("passed", False),
                ))
                # Adaptive record
                db.add(BenchmarkResultModel(
                    id=str(uuid.uuid4()),
                    benchmark_run_id=run_id,
                    request_id=tc.id,
                    pipeline_type="adaptive",
                    quality_score=a_res.get("quality_score", 0.0),
                    latency_ms=a_res.get("latency_ms", 0.0),
                    total_cost_usd=a_res.get("cost_usd", 0.0),
                    token_count=a_res.get("total_tokens", 0),
                    success=a_res.get("evaluation", {}).get("passed", False),
                ))

            await db.commit()
            logger.info(f"Persisted benchmark run '{run_id}' with {len(test_cases) * 2} results.")
        except Exception as exc:
            try:
                await db.rollback()
            except Exception:
                pass
            persisted = False
            persistence_error = str(exc)[:300]
            logger.error(f"Failed to persist benchmark run to database: {exc}", exc_info=True)

    return {
        "run_id": run_id,
        "status": "COMPLETED",
        "sample_size": len(test_cases),
        "started_at": started_at.isoformat(),
        "completed_at": completed_at.isoformat(),
        "baseline_model_tier": body.fixed_tier,
        "baseline_model_name": baseline_profile["model_id"],
        "trade_offs": tradeoffs,
        "detailed_results": detailed_comparisons,
        "persisted": persisted,
        "persistence_error": persistence_error,
    }


@router.get(
    "/latest",
    summary="Get Most Recent Completed Benchmark Run",
    description="Fetch the latest completed benchmark run with aggregate trade-offs and per-test side-by-side results.",
)
async def get_latest_benchmark_run(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    """Return the most recently completed comparative benchmark run."""
    stmt = (
        select(BenchmarkRunModel)
        .options(selectinload(BenchmarkRunModel.results))
        .where(BenchmarkRunModel.status == "COMPLETED")
        .order_by(desc(BenchmarkRunModel.started_at))
        .limit(1)
    )
    try:
        await ensure_db_initialized()
        res = await db.execute(stmt)
        run = res.scalar_one_or_none()
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="loading latest benchmark run")
        raise
    if not run:
        return {"run": None}

    return {"run": _serialize_benchmark_run(run)}


@router.get(
    "/runs",
    summary="List Historical Benchmark Runs",
    description="Retrieve list of past benchmark runs with configurations and completion status.",
)
async def list_benchmark_runs(
    limit: int = Query(default=10, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(BenchmarkRunModel)
        .options(selectinload(BenchmarkRunModel.results))
        .order_by(desc(BenchmarkRunModel.started_at))
        .limit(limit)
    )
    try:
        await ensure_db_initialized()
        res = await db.execute(stmt)
        runs = res.scalars().all()
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="listing benchmark runs")
        raise

    summaries = []
    for r in runs:
        base_cfg = r.baseline_configuration if isinstance(r.baseline_configuration, dict) else {}
        adapt_cfg = r.adaptive_configuration if isinstance(r.adaptive_configuration, dict) else {}
        trade = adapt_cfg.get("trade_offs") or {}
        agg = trade.get("aggregate_metrics") or {}
        tier = base_cfg.get("model_tier") or trade.get("baseline_model_tier") or "standard"
        model_name = base_cfg.get("model_name") or trade.get("baseline_model_name") or resolve_baseline_profile(tier)["model_id"]
        detailed = adapt_cfg.get("detailed_results") or []
        sample_size = int(trade.get("sample_size") or len(detailed) or (len(r.results) // 2))
        summaries.append({
            "id": r.id,
            "run_id": r.id,
            "dataset_name": r.dataset_name,
            "sample_size": sample_size,
            "baseline_tier": tier,
            "baseline_model_name": model_name,
            "quality_parity_pct": agg.get("quality", {}).get("quality_parity_pct"),
            "cost_savings_pct": agg.get("cost", {}).get("cost_savings_pct"),
            "speedup_pct": agg.get("latency", {}).get("speedup_pct"),
            "baseline_configuration": base_cfg,
            "status": r.status,
            "started_at": r.started_at.isoformat() if r.started_at else None,
            "completed_at": r.completed_at.isoformat() if r.completed_at else None,
        })

    return {
        "count": len(summaries),
        "runs": summaries,
    }


@router.get(
    "/runs/{run_id}",
    summary="Get Benchmark Run Details",
    description="Fetch a specific benchmark run with all per-test-case comparative results.",
)
async def get_benchmark_run(
    run_id: str,
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(BenchmarkRunModel)
        .options(selectinload(BenchmarkRunModel.results))
        .where(BenchmarkRunModel.id == run_id)
    )
    try:
        await ensure_db_initialized()
        res = await db.execute(stmt)
        run = res.scalar_one_or_none()
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="loading benchmark run details")
        raise
    if not run:
        raise HTTPException(status_code=404, detail="Benchmark run not found.")

    # Group results by request_id for backward compatibility
    pairings: Dict[str, Dict[str, Any]] = {}
    for r in run.results:
        req_id = r.request_id
        if req_id not in pairings:
            pairings[req_id] = {}
        pairings[req_id][r.pipeline_type] = {
            "quality_score": r.quality_score,
            "latency_ms": r.latency_ms,
            "total_cost_usd": r.total_cost_usd,
            "token_count": r.token_count,
            "success": r.success,
        }

    serialized = _serialize_benchmark_run(run)
    return {
        **serialized,
        "dataset_name": run.dataset_name,
        "baseline_configuration": run.baseline_configuration,
        "total_results": len(run.results),
        "comparisons": pairings,
    }
