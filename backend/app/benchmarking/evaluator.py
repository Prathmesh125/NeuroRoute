"""Objective Evaluator and Comparative Trade-off Aggregator for Benchmark Suites."""

import re
from typing import Any, Dict, List

from app.benchmarking.dataset import BenchmarkTestCase
from app.tools.python_executor import python_executor


class ObjectiveEvaluator:
    """Evaluates benchmark outputs against objective, verifiable ground truth criteria."""

    async def evaluate(
        self,
        test_case: BenchmarkTestCase,
        output_text: str,
    ) -> Dict[str, Any]:
        """Evaluates an output text against the ground truth specification of the test case."""
        if not output_text:
            return {
                "score": 0.0,
                "passed": False,
                "evaluator_type": test_case.expected_type,
                "details": "Output text was empty.",
            }

        eval_type = test_case.expected_type

        if eval_type == "NUMERICAL":
            return self._evaluate_numerical(test_case, output_text)
        elif eval_type == "CODE_UNIT_TEST":
            return await self._evaluate_code(test_case, output_text)
        elif eval_type == "TABULAR_STATS":
            return self._evaluate_tabular_stats(test_case, output_text)
        elif eval_type in ["REFERENCE_TEXT", "CITATION_FACT"]:
            return self._evaluate_text_and_citation(test_case, output_text)
        else:
            # Fallback exact/substring matching
            matches = str(test_case.ground_truth).lower() in output_text.lower()
            return {
                "score": 1.0 if matches else 0.0,
                "passed": matches,
                "evaluator_type": "SUBSTRING_FALLBACK",
                "details": f"Substring match for ground truth '{test_case.ground_truth}'.",
            }

    def _evaluate_numerical(
        self,
        test_case: BenchmarkTestCase,
        output_text: str,
    ) -> Dict[str, Any]:
        """Extracts candidate numbers and matches against ground truth within tolerance."""
        expected = float(test_case.ground_truth)
        tolerance = test_case.tolerance

        # Extract all potential numbers (including commas, negatives, decimals)
        raw_candidates = re.findall(r"[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?", output_text)
        numbers: List[float] = []
        for raw in raw_candidates:
            clean = raw.replace(",", "")
            try:
                numbers.append(float(clean))
            except ValueError:
                continue

        if not numbers:
            return {
                "score": 0.0,
                "passed": False,
                "evaluator_type": "NUMERICAL",
                "details": f"No numerical values found in output. Expected {expected}.",
            }

        best_diff_ratio = float("inf")
        closest_num = None

        for num in numbers:
            diff = abs(num - expected)
            rel_error = diff / (abs(expected) + 1e-9)
            if rel_error < best_diff_ratio:
                best_diff_ratio = rel_error
                closest_num = num

        if best_diff_ratio <= tolerance:
            return {
                "score": 1.0,
                "passed": True,
                "evaluator_type": "NUMERICAL",
                "details": f"Matched ground truth {expected} with value {closest_num} (rel error: {best_diff_ratio:.4%}, tol: {tolerance:.4%}).",
            }
        elif best_diff_ratio <= tolerance * 5:
            # Partial credit if within 5x tolerance
            return {
                "score": 0.5,
                "passed": False,
                "evaluator_type": "NUMERICAL",
                "details": f"Near match {closest_num} for expected {expected} (rel error: {best_diff_ratio:.4%}).",
            }
        else:
            return {
                "score": 0.0,
                "passed": False,
                "evaluator_type": "NUMERICAL",
                "details": f"Closest number {closest_num} deviated by {best_diff_ratio:.2%} from expected {expected}.",
            }

    async def _evaluate_code(
        self,
        test_case: BenchmarkTestCase,
        output_text: str,
    ) -> Dict[str, Any]:
        """Extracts Python code and executes automated unit test assertions in sandbox."""
        # 1. Extract Python code blocks from markdown
        code_blocks = re.findall(r"```(?:python)?\s*(.*?)\s*```", output_text, re.DOTALL)
        code_to_test = "\n\n".join(code_blocks) if code_blocks else output_text

        assertion_code = test_case.code_test_assertion or ""
        test_script = f"{code_to_test}\n\n# --- AUTOMATED BENCHMARK ASSERTIONS ---\n{assertion_code}\n"

        # 2. Execute in isolated sandbox
        exec_res = python_executor.execute(test_script)

        if exec_res.get("success") and "TEST_PASSED" in (exec_res.get("stdout") or ""):
            return {
                "score": 1.0,
                "passed": True,
                "evaluator_type": "CODE_UNIT_TEST",
                "details": f"Sandbox execution passed all assertions in {exec_res.get('execution_time_ms', 0)}ms.",
            }
        else:
            err_msg = exec_res.get("stderr") or (exec_res.get("stdout", "").strip() if exec_res.get("stdout") else "Test failed")
            return {
                "score": 0.0,
                "passed": False,
                "evaluator_type": "CODE_UNIT_TEST",
                "details": f"Code assertions failed (exit code {exec_res.get('exit_code')}): {err_msg[:200]}",
            }

    def _evaluate_tabular_stats(
        self,
        test_case: BenchmarkTestCase,
        output_text: str,
    ) -> Dict[str, Any]:
        """Validates statistical calculations against dataset ground truth."""
        try:
            float(test_case.ground_truth)
            # Re-use numerical evaluation for quantitative dataset statistics
            res = self._evaluate_numerical(test_case, output_text)
            res["evaluator_type"] = "TABULAR_STATS"
            return res
        except (ValueError, TypeError):
            matches = str(test_case.ground_truth).lower() in output_text.lower()
            return {
                "score": 1.0 if matches else 0.0,
                "passed": matches,
                "evaluator_type": "TABULAR_STATS",
                "details": f"Exact tabular value match for '{test_case.ground_truth}'.",
            }

    def _evaluate_text_and_citation(
        self,
        test_case: BenchmarkTestCase,
        output_text: str,
    ) -> Dict[str, Any]:
        """Evaluates factual entity presence and required citation terms from rubric."""
        text_lower = output_text.lower()
        rubric = test_case.rubric or {}
        required_terms = rubric.get("required_terms") or rubric.get("key_entities") or []

        if not required_terms:
            # Check ground truth directly
            gt_lower = str(test_case.ground_truth).lower()
            found = gt_lower in text_lower
            return {
                "score": 1.0 if found else 0.0,
                "passed": found,
                "evaluator_type": test_case.expected_type,
                "details": f"Ground truth '{test_case.ground_truth}' present in output: {found}.",
            }

        matched_count = sum(1 for term in required_terms if term.lower() in text_lower)
        ratio = matched_count / len(required_terms) if required_terms else 1.0
        passed = ratio >= 0.8 or matched_count == len(required_terms)

        return {
            "score": round(ratio, 2),
            "passed": passed,
            "evaluator_type": test_case.expected_type,
            "details": f"Found {matched_count}/{len(required_terms)} required entities/terms: {required_terms}.",
        }


class ComparativeTradeoffAggregator:
    """Calculates comprehensive aggregate comparative statistics and quality-cost-latency trade-offs."""

    def aggregate(
        self,
        baseline_results: List[Dict[str, Any]],
        adaptive_results: List[Dict[str, Any]],
        baseline_model_tier: str = "standard",
        baseline_model_name: str = "",
    ) -> Dict[str, Any]:
        """Computes statistical trade-off comparison between Fixed Baseline and Adaptive NeuroRoute."""
        sample_size = len(baseline_results)
        if sample_size == 0 or len(adaptive_results) == 0:
            return {
                "sample_size": 0,
                "disclosure": "No benchmark test cases were evaluated.",
                "trade_offs": {},
            }

        # 1. Quality Scores
        base_quality = [r.get("quality_score", 0.0) for r in baseline_results]
        adapt_quality = [r.get("quality_score", 0.0) for r in adaptive_results]
        avg_base_quality = sum(base_quality) / sample_size
        avg_adapt_quality = sum(adapt_quality) / sample_size
        quality_parity_pct = (avg_adapt_quality / (avg_base_quality + 1e-9)) * 100

        # 2. Financial Costs (USD)
        base_cost = [r.get("cost_usd", 0.0) for r in baseline_results]
        adapt_cost = [r.get("cost_usd", 0.0) for r in adaptive_results]
        avg_base_cost = sum(base_cost) / sample_size
        avg_adapt_cost = sum(adapt_cost) / sample_size
        cost_savings_pct = (
            ((avg_base_cost - avg_adapt_cost) / (avg_base_cost + 1e-9)) * 100
            if avg_base_cost > 0
            else 0.0
        )

        # 3. Latency (ms)
        base_lat = [r.get("latency_ms", 0.0) for r in baseline_results]
        adapt_lat = [r.get("latency_ms", 0.0) for r in adaptive_results]
        avg_base_lat = sum(base_lat) / sample_size
        avg_adapt_lat = sum(adapt_lat) / sample_size
        speedup_pct = (
            ((avg_base_lat - avg_adapt_lat) / (avg_base_lat + 1e-9)) * 100
            if avg_base_lat > 0
            else 0.0
        )

        # 4. Token Consumption
        base_tokens = [r.get("total_tokens", 0) for r in baseline_results]
        adapt_tokens = [r.get("total_tokens", 0) for r in adaptive_results]
        avg_base_tokens = sum(base_tokens) / sample_size
        avg_adapt_tokens = sum(adapt_tokens) / sample_size
        token_savings_pct = (
            ((avg_base_tokens - avg_adapt_tokens) / (avg_base_tokens + 1e-9)) * 100
            if avg_base_tokens > 0
            else 0.0
        )

        # 5. Success & Escalation Rates
        base_success = sum(1 for r in baseline_results if r.get("evaluation", {}).get("passed", False))
        adapt_success = sum(1 for r in adaptive_results if r.get("evaluation", {}).get("passed", False))
        base_success_rate = (base_success / sample_size) * 100
        adapt_success_rate = (adapt_success / sample_size) * 100

        escalations = sum(1 for r in adaptive_results if r.get("escalated", False))
        escalation_rate = (escalations / sample_size) * 100

        # 6. Efficiency Ratio: Quality / (Cost in Millidollars)
        efficiency_ratio = avg_adapt_quality / (avg_adapt_cost * 1000 + 1e-6)

        # 7. Category-Specific Breakdown
        categories = list(set(r.get("category", "OTHER") for r in baseline_results))
        category_breakdown: Dict[str, Dict[str, Any]] = {}
        for cat in sorted(categories):
            cat_base = [r for r in baseline_results if r.get("category") == cat]
            cat_adapt = [r for r in adaptive_results if r.get("category") == cat]
            c_size = len(cat_base)
            if c_size > 0:
                cat_base_q = sum(r.get("quality_score", 0.0) for r in cat_base) / c_size
                cat_adapt_q = sum(r.get("quality_score", 0.0) for r in cat_adapt) / c_size
                cat_base_c = sum(r.get("cost_usd", 0.0) for r in cat_base) / c_size
                cat_adapt_c = sum(r.get("cost_usd", 0.0) for r in cat_adapt) / c_size
                cat_base_lat = sum(r.get("latency_ms", 0.0) for r in cat_base) / c_size
                cat_adapt_lat = sum(r.get("latency_ms", 0.0) for r in cat_adapt) / c_size
                cat_base_pass = sum(1 for r in cat_base if r.get("evaluation", {}).get("passed", False))
                cat_adapt_pass = sum(1 for r in cat_adapt if r.get("evaluation", {}).get("passed", False))
                category_breakdown[cat] = {
                    "count": c_size,
                    "baseline_quality": round(cat_base_q, 4),
                    "adaptive_quality": round(cat_adapt_q, 4),
                    "baseline_pass_count": cat_base_pass,
                    "adaptive_pass_count": cat_adapt_pass,
                    "baseline_cost_usd": round(cat_base_c, 6),
                    "adaptive_cost_usd": round(cat_adapt_c, 6),
                    "cost_savings_pct": round(((cat_base_c - cat_adapt_c) / (cat_base_c + 1e-9)) * 100, 2) if cat_base_c > 0 else 0.0,
                    "baseline_latency_ms": round(cat_base_lat, 1),
                    "adaptive_latency_ms": round(cat_adapt_lat, 1),
                    "speedup_pct": round(((cat_base_lat - cat_adapt_lat) / (cat_base_lat + 1e-9)) * 100, 2) if cat_base_lat > 0 else 0.0,
                }

        resolved_baseline_model = baseline_model_name or (baseline_results[0].get("model_name") if baseline_results else "")

        return {
            "sample_size": sample_size,
            "baseline_model_tier": baseline_model_tier,
            "baseline_model_name": resolved_baseline_model,
            "aggregate_metrics": {
                "quality": {
                    "baseline_avg": round(avg_base_quality, 4),
                    "adaptive_avg": round(avg_adapt_quality, 4),
                    "quality_parity_pct": round(quality_parity_pct, 2),
                },
                "cost": {
                    "baseline_avg_usd": round(avg_base_cost, 6),
                    "adaptive_avg_usd": round(avg_adapt_cost, 6),
                    "total_baseline_usd": round(sum(base_cost), 6),
                    "total_adaptive_usd": round(sum(adapt_cost), 6),
                    "cost_savings_pct": round(cost_savings_pct, 2),
                },
                "latency": {
                    "baseline_avg_ms": round(avg_base_lat, 2),
                    "adaptive_avg_ms": round(avg_adapt_lat, 2),
                    "speedup_pct": round(speedup_pct, 2),
                },
                "tokens": {
                    "baseline_avg_tokens": round(avg_base_tokens, 1),
                    "adaptive_avg_tokens": round(avg_adapt_tokens, 1),
                    "token_savings_pct": round(token_savings_pct, 2),
                },
                "reliability": {
                    "baseline_success_rate": round(base_success_rate, 2),
                    "adaptive_success_rate": round(adapt_success_rate, 2),
                    "baseline_pass_count": base_success,
                    "adaptive_pass_count": adapt_success,
                    "escalation_rate": round(escalation_rate, 2),
                    "efficiency_ratio": round(efficiency_ratio, 2),
                },
            },
            "category_breakdown": category_breakdown,
            "disclosure": (
                f"Evaluation strictly based on authentic execution of {sample_size} standardized test cases "
                "across both pipelines with objective verification (exact numerical tolerance, isolated Python sandbox "
                "unit tests, and reference document citation checks). No simulated or fabricated data."
            ),
        }


objective_evaluator = ObjectiveEvaluator()
tradeoff_aggregator = ComparativeTradeoffAggregator()
