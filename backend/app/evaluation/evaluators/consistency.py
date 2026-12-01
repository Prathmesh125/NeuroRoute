"""Consistency Evaluator checking cross-output harmony and absence of internal contradictions."""

import re
from typing import Any, Dict, List, Optional


class ConsistencyEvaluator:
    """Evaluates whether the response is internally consistent and aligns with tool computations."""

    def evaluate(
        self,
        answer: str,
        tool_results: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Compute consistency score in [0.0, 1.0]."""
        if not answer or not answer.strip():
            return {
                "score": 0.0,
                "contradictions": ["Empty answer cannot be evaluated for consistency."],
                "explanation": "No response provided.",
            }

        answer_lower = answer.lower()
        contradictions: List[str] = []
        penalties = 0.0

        # 1. Contradiction between tool calculation and answer claims
        if tool_results:
            for tool in tool_results:
                out = tool.get("output", {})
                if isinstance(out, dict) and "result" in out and out["result"] is not None:
                    res_num = out["result"]
                    if isinstance(res_num, (int, float)):
                        # Look for potential conflicting numbers in the answer
                        # e.g., if calculator says 25971.2, but text says 40000 or 150000
                        num_tokens = re.findall(r"\b\d+(?:\.\d+)?\b", answer)
                        # Check if true answer is within reasonable proximity or present
                        res_str = str(round(res_num, 2))
                        base_int = str(int(res_num))
                        if base_int not in answer and res_str not in answer:
                            # If numbers exist in answer but none match the tool's calculation
                            if len(num_tokens) > 2:
                                contradictions.append(
                                    f"Tool calculated {res_num}, but answer mentions conflicting values ({', '.join(num_tokens[:3])})."
                                )
                                penalties += 0.35

        # 2. Linguistic self-contradiction patterns
        # e.g. "is possible ... however it is impossible"
        conflict_pairs = [
            (r"\bis possible\b", r"\bis impossible\b"),
            (r"\bis true\b", r"\bis false\b"),
            (r"\bincreased by\b", r"\bdecreased by\b"),
            (r"\bguaranteed\b", r"\bcannot be guaranteed\b"),
        ]
        for pat_a, pat_b in conflict_pairs:
            if re.search(pat_a, answer_lower) and re.search(pat_b, answer_lower):
                contradictions.append(f"Opposing assertions detected ('{pat_a}' and '{pat_b}').")
                penalties += 0.30

        score = round(max(0.1, 1.0 - penalties), 4)

        if not contradictions:
            explanation = "High consistency: no contradictory statements or numerical mismatches detected."
        else:
            explanation = f"Inconsistencies detected: {'; '.join(contradictions)}."

        return {
            "score": score,
            "contradictions": contradictions,
            "explanation": explanation,
        }


consistency_evaluator = ConsistencyEvaluator()
