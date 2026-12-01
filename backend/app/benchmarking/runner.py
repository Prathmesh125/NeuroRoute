"""Dual-Pipeline Benchmark Runner comparing Fixed Baseline against Adaptive NeuroRoute."""

import time
from typing import Any, Dict, List, Optional
from app.benchmarking.dataset import BenchmarkTestCase
from app.core.logging import logger
from app.orchestrator.graph_executor import graph_executor
from app.providers.gemini import GeminiProvider

gemini_provider = GeminiProvider()


class BenchmarkPipelineRunner:
    """Executes benchmark test cases through Pipeline A (Fixed) and Pipeline B (Adaptive)."""

    async def run_fixed_baseline(
        self,
        test_case: BenchmarkTestCase,
        fixed_tier: str = "standard",
    ) -> Dict[str, Any]:
        """Pipeline A: Monolithic static pipeline using single fixed model tier without dynamic tools."""
        start_time = time.perf_counter()

        # Build prompt including attachments as raw plain text
        prompt = test_case.prompt
        if test_case.attachments:
            att_texts = [f"File: {a.get('filename')}\n{a.get('content')}" for a in test_case.attachments if a.get("content")]
            if att_texts:
                prompt += "\n\nAttached Data:\n" + "\n".join(att_texts)

        try:
            res = await gemini_provider.generate(
                prompt=prompt,
                model_tier=fixed_tier,
            )
            wall_time_ms = round((time.perf_counter() - start_time) * 1000, 2)

            return {
                "pipeline_type": "fixed_baseline",
                "test_id": test_case.id,
                "category": test_case.category,
                "model_tier_used": fixed_tier,
                "model_name": res.model_name,
                "tools_used": [],
                "output_text": res.content,
                "latency_ms": wall_time_ms,
                "prompt_tokens": res.prompt_tokens,
                "completion_tokens": res.completion_tokens,
                "total_tokens": res.total_tokens,
                "cost_usd": res.cost_usd,
                "escalated": False,
                "success": True,
                "error": None,
            }
        except Exception as exc:
            wall_time_ms = round((time.perf_counter() - start_time) * 1000, 2)
            logger.error(f"Fixed baseline error on '{test_case.id}': {exc}")
            return {
                "pipeline_type": "fixed_baseline",
                "test_id": test_case.id,
                "category": test_case.category,
                "model_tier_used": fixed_tier,
                "model_name": "error",
                "tools_used": [],
                "output_text": f"Error: {str(exc)}",
                "latency_ms": wall_time_ms,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "cost_usd": 0.0,
                "escalated": False,
                "success": False,
                "error": str(exc),
            }

    async def run_adaptive_pipeline(
        self,
        test_case: BenchmarkTestCase,
    ) -> Dict[str, Any]:
        """Pipeline B: NeuroRoute adaptive pipeline with dynamic routing, tool execution, and verification."""
        start_time = time.perf_counter()

        try:
            state = await graph_executor.execute(
                prompt=test_case.prompt,
                attachments=test_case.attachments or [],
            )
            wall_time_ms = round((time.perf_counter() - start_time) * 1000, 2)

            tool_ids = [t["tool_id"] for t in state.get("tool_results", [])]
            tokens = state.get("token_usage", {})
            model_info = state.get("component_outputs", {}).get("model", {})
            router_info = state.get("component_outputs", {}).get("router", {})

            return {
                "pipeline_type": "adaptive_neuroroute",
                "test_id": test_case.id,
                "category": test_case.category,
                "complexity_level": state.get("complexity_level", 1),
                "model_tier_used": router_info.get("selected_model_tier", "standard"),
                "model_name": model_info.get("model_name", "Adaptive Gemini"),
                "tools_used": tool_ids,
                "output_text": state.get("final_answer", ""),
                "latency_ms": wall_time_ms,
                "prompt_tokens": tokens.get("prompt_tokens", 0),
                "completion_tokens": tokens.get("completion_tokens", 0),
                "total_tokens": tokens.get("total_tokens", 0),
                "cost_usd": state.get("estimated_cost", 0.0),
                "confidence_score": state.get("confidence_score", 0.95),
                "escalated": state.get("escalation_count", 0) > 0,
                "escalation_count": state.get("escalation_count", 0),
                "success": state.get("execution_status") == "COMPLETED",
                "error": state.get("termination_reason") if state.get("execution_status") == "FAILED" else None,
            }
        except Exception as exc:
            wall_time_ms = round((time.perf_counter() - start_time) * 1000, 2)
            logger.error(f"Adaptive pipeline error on '{test_case.id}': {exc}")
            return {
                "pipeline_type": "adaptive_neuroroute",
                "test_id": test_case.id,
                "category": test_case.category,
                "complexity_level": 1,
                "model_tier_used": "unknown",
                "model_name": "error",
                "tools_used": [],
                "output_text": f"Error: {str(exc)}",
                "latency_ms": wall_time_ms,
                "prompt_tokens": 0,
                "completion_tokens": 0,
                "total_tokens": 0,
                "cost_usd": 0.0,
                "confidence_score": 0.0,
                "escalated": False,
                "escalation_count": 0,
                "success": False,
                "error": str(exc),
            }


benchmark_runner = BenchmarkPipelineRunner()
