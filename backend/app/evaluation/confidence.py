"""Composite Confidence Engine calculating multi-signal quality scores and escalation decisions."""

import time
from typing import Any, Dict, List, Optional
from app.evaluation.evaluators import (
    completeness_evaluator,
    consistency_evaluator,
    evidence_support_evaluator,
    format_validity_evaluator,
    relevance_evaluator,
    tool_validity_evaluator,
)


# Task-calibrated weights ensuring domain-specific evaluation precision
TASK_WEIGHT_MATRICES = {
    "MATHEMATICAL": {
        "tool_validity": 0.30,
        "consistency": 0.25,
        "completeness": 0.20,
        "relevance": 0.15,
        "format_validity": 0.05,
        "evidence_support": 0.05,
    },
    "CODE_ANALYSIS": {
        "tool_validity": 0.30,
        "format_validity": 0.25,
        "relevance": 0.20,
        "completeness": 0.15,
        "consistency": 0.10,
        "evidence_support": 0.00,
    },
    "DOCUMENT_RAG": {
        "evidence_support": 0.35,
        "relevance": 0.25,
        "completeness": 0.20,
        "consistency": 0.10,
        "tool_validity": 0.05,
        "format_validity": 0.05,
    },
    "DATA_ANALYSIS": {
        "tool_validity": 0.30,
        "consistency": 0.25,
        "evidence_support": 0.15,
        "completeness": 0.15,
        "relevance": 0.10,
        "format_validity": 0.05,
    },
    "DEFAULT": {
        "relevance": 0.35,
        "completeness": 0.25,
        "consistency": 0.20,
        "evidence_support": 0.10,
        "tool_validity": 0.05,
        "format_validity": 0.05,
    },
}


class CompositeConfidenceEngine:
    """Combines 6 independent evaluator signals into a calibrated composite confidence score."""

    def evaluate(
        self,
        prompt: str,
        answer: str,
        task_type: Optional[str] = None,
        retrieved_context: Optional[List[Dict[str, Any]]] = None,
        tool_results: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Compute composite score, signal breakdown, category, and escalation recommendation."""
        start_time = time.perf_counter()

        # 1. Run all 6 independent evaluators
        rel_res = relevance_evaluator.evaluate(prompt, answer)
        comp_res = completeness_evaluator.evaluate(prompt, answer)
        evid_res = evidence_support_evaluator.evaluate(answer, retrieved_context)
        tool_res = tool_validity_evaluator.evaluate(answer, tool_results)
        fmt_res = format_validity_evaluator.evaluate(prompt, answer)
        cons_res = consistency_evaluator.evaluate(answer, tool_results)

        signals = {
            "relevance": rel_res["score"],
            "completeness": comp_res["score"],
            "evidence_support": evid_res["score"],
            "tool_validity": tool_res["score"],
            "format_validity": fmt_res["score"],
            "consistency": cons_res["score"],
        }

        # 2. Select appropriate weights
        task_key = str(task_type).upper() if task_type else "DEFAULT"
        weights = TASK_WEIGHT_MATRICES.get(task_key, TASK_WEIGHT_MATRICES["DEFAULT"])

        # 3. Calculate weighted composite score S_conf in [0.0, 1.0]
        composite_score = sum(signals[sig] * weights[sig] for sig in signals)
        composite_score = round(min(1.0, max(0.0, composite_score)), 4)

        # 4. Classify confidence category
        if composite_score >= 0.85:
            category = "HIGH"
        elif composite_score >= 0.70:
            category = "MODERATE"
        else:
            category = "LOW"

        # 5. Determine Escalation Decision
        # Triggers: overall low confidence, tool execution failure, severe contradiction, or truncation
        has_failed_tools = bool(tool_res.get("failed_tools"))
        has_contradictions = bool(cons_res.get("contradictions"))
        is_truncated = comp_res.get("is_truncated", False)

        should_escalate = False
        escalation_reasons: List[str] = []

        if composite_score < 0.70:
            should_escalate = True
            escalation_reasons.append(f"Composite confidence ({composite_score}) below acceptable quality floor (0.70).")
        if has_failed_tools:
            should_escalate = True
            escalation_reasons.append(f"Tool execution failed for: {', '.join(tool_res['failed_tools'])}.")
        if has_contradictions:
            should_escalate = True
            escalation_reasons.append("Logical contradiction detected between output and tool computations.")
        if is_truncated:
            should_escalate = True
            escalation_reasons.append("Abrupt response truncation detected.")

        escalation_decision = "ESCALATE" if should_escalate else "ACCEPT"

        # 6. Compose human-readable explanation
        explanations = [
            f"Composite confidence {composite_score} ({category}).",
            rel_res["explanation"],
            comp_res["explanation"],
        ]
        if retrieved_context:
            explanations.append(evid_res["explanation"])
        if tool_results:
            explanations.append(tool_res["explanation"])
            explanations.append(cons_res["explanation"])

        latency_ms = round((time.perf_counter() - start_time) * 1000, 2)

        return {
            "composite_score": composite_score,
            "confidence_category": category,
            "escalation_decision": escalation_decision,
            "escalation_reasons": escalation_reasons,
            "signals": signals,
            "weights_used": weights,
            "evaluator_details": {
                "relevance": rel_res,
                "completeness": comp_res,
                "evidence_support": evid_res,
                "tool_validity": tool_res,
                "format_validity": fmt_res,
                "consistency": cons_res,
            },
            "explanation": " ".join(explanations),
            "execution_time_ms": latency_ms,
        }


confidence_engine = CompositeConfidenceEngine()
