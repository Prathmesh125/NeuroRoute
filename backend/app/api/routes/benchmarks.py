"""API Routes for Benchmark Execution, Dataset Inspection, and Comparative Analytics."""

import uuid
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.benchmarking.dataset import BENCHMARK_DATASET
from app.benchmarking.evaluator import objective_evaluator, tradeoff_aggregator
from app.benchmarking.runner import benchmark_runner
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
    persist_to_db: bool = Field(
        default=True,
        description="Whether to persist results to benchmark_runs and benchmark_results tables.",
    )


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
        "categories": list(set(c["category"] for c in cases)),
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

    logger.info(f"Starting Benchmark Run '{run_id}' with {len(test_cases)} test cases (fixed tier: '{body.fixed_tier}').")

    baseline_results: List[Dict[str, Any]] = []
    adaptive_results: List[Dict[str, Any]] = []
    detailed_comparisons: List[Dict[str, Any]] = []

    # 2. Execute both pipelines on identical inputs
    for tc in test_cases:
        # A. Pipeline A: Fixed Baseline
        base_res = await benchmark_runner.run_fixed_baseline(tc, fixed_tier=body.fixed_tier)
        base_eval = await objective_evaluator.evaluate(tc, base_res.get("output_text", ""))
        base_res["quality_score"] = base_eval["score"]
        base_res["evaluation"] = base_eval
        baseline_results.append(base_res)

        # B. Pipeline B: Adaptive NeuroRoute
        adapt_res = await benchmark_runner.run_adaptive_pipeline(tc)
        adapt_eval = await objective_evaluator.evaluate(tc, adapt_res.get("output_text", ""))
        adapt_res["quality_score"] = adapt_eval["score"]
        adapt_res["evaluation"] = adapt_eval
        adaptive_results.append(adapt_res)

        detailed_comparisons.append({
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
                "output_preview": base_res["output_text"][:200],
            },
            "adaptive_neuroroute": {
                "model_name": adapt_res["model_name"],
                "model_tier_used": adapt_res["model_tier_used"],
                "tools_used": adapt_res["tools_used"],
                "quality_score": adapt_eval["score"],
                "passed": adapt_eval["passed"],
                "eval_details": adapt_eval["details"],
                "cost_usd": adapt_res["cost_usd"],
                "latency_ms": adapt_res["latency_ms"],
                "tokens": adapt_res["total_tokens"],
                "confidence_score": adapt_res.get("confidence_score", 0.0),
                "escalated": adapt_res.get("escalated", False),
                "output_preview": adapt_res["output_text"][:200],
            },
        })

    completed_at = utc_now()

    # 3. Aggregate statistical trade-offs
    tradeoffs = tradeoff_aggregator.aggregate(
        baseline_results=baseline_results,
        adaptive_results=adaptive_results,
        baseline_model_tier=body.fixed_tier,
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
                baseline_configuration={"model_tier": body.fixed_tier},
                adaptive_configuration={
                    "framework": "LangGraph Dynamic Orchestrator",
                    "tools_enabled": True,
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

    adaptive_cfg: Dict[str, Any] = run.adaptive_configuration if isinstance(run.adaptive_configuration, dict) else {}
    tradeoffs = adaptive_cfg.get("trade_offs")
    detailed_comparisons = adaptive_cfg.get("detailed_results")

    # If detailed_results was not stored, reconstruct from benchmark_results
    if not detailed_comparisons:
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

        dataset_map = {tc.id: tc for tc in BENCHMARK_DATASET}
        detailed_comparisons = []
        for req_id, p in pairings.items():
            tc = dataset_map.get(req_id)
            fixed = p.get("fixed", {})
            adapt = p.get("adaptive", {})
            detailed_comparisons.append({
                "test_id": req_id,
                "category": tc.category if tc else "GENERAL",
                "prompt": tc.prompt if tc else "",
                "fixed_baseline": {
                    "model_name": run.baseline_configuration.get("model_tier", "standard"),
                    "quality_score": fixed.get("quality_score", 0.0),
                    "passed": fixed.get("success", False),
                    "eval_details": "Pass" if fixed.get("success") else "Fail",
                    "cost_usd": fixed.get("total_cost_usd", 0.0),
                    "latency_ms": fixed.get("latency_ms", 0.0),
                    "tokens": fixed.get("token_count", 0),
                    "output_preview": "",
                },
                "adaptive_neuroroute": {
                    "model_name": "Adaptive NeuroRoute",
                    "model_tier_used": "dynamic",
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
                },
            })

    return {
        "run": {
            "run_id": run.id,
            "status": run.status,
            "sample_size": len(detailed_comparisons) if detailed_comparisons else len(run.results) // 2,
            "started_at": run.started_at.isoformat() if run.started_at else None,
            "completed_at": run.completed_at.isoformat() if run.completed_at else None,
            "trade_offs": tradeoffs,
            "detailed_results": detailed_comparisons,
        }
    }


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

    return {
        "count": len(runs),
        "runs": [
            {
                "id": r.id,
                "dataset_name": r.dataset_name,
                "baseline_configuration": r.baseline_configuration,
                "adaptive_configuration": r.adaptive_configuration,
                "status": r.status,
                "started_at": r.started_at.isoformat() if r.started_at else None,
                "completed_at": r.completed_at.isoformat() if r.completed_at else None,
            }
            for r in runs
        ],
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

    # Group results by request_id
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

    return {
        "run_id": run.id,
        "dataset_name": run.dataset_name,
        "baseline_configuration": run.baseline_configuration,
        "adaptive_configuration": run.adaptive_configuration,
        "status": run.status,
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "completed_at": run.completed_at.isoformat() if run.completed_at else None,
        "total_results": len(run.results),
        "comparisons": pairings,
    }
