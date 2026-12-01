"""Completeness Evaluator checking prompt constraint coverage and truncation detection."""

import re
from typing import Any, Dict, List


class CompletenessEvaluator:
    """Evaluates whether all parts of the user request were addressed and checks for abrupt truncation."""

    def evaluate(self, prompt: str, answer: str) -> Dict[str, Any]:
        """Compute completeness score in [0.0, 1.0]."""
        if not answer or not answer.strip():
            return {
                "score": 0.0,
                "missing_facets": ["Entire response missing"],
                "is_truncated": False,
                "explanation": "No response provided.",
            }

        answer_clean = answer.strip()
        missing_facets: List[str] = []
        penalties = 0.0

        # 1. Truncation detection: checks trailing unfinished sentences
        is_truncated = False
        last_char = answer_clean[-1]
        valid_endings = {".", "!", "?", "\"", "'", "}", "]", ")", "`", "—", ";"}
        if last_char not in valid_endings and not answer_clean.endswith("```"):
            is_truncated = True
            penalties += 0.35
            missing_facets.append("Response appears abruptly truncated at the end.")

        # 2. Check for multi-question indicators in prompt: "1.", "2.", "and also", "compare X and Y"
        prompt_lower = prompt.lower()
        if "compare" in prompt_lower and ("difference" in prompt_lower or "versus" in prompt_lower or "vs" in prompt_lower):
            if "vs" not in answer_clean.lower() and "contrast" not in answer_clean.lower() and "difference" not in answer_clean.lower() and "while" not in answer_clean.lower():
                penalties += 0.25
                missing_facets.append("Comparative analysis requested but not explicitly contrasted in response.")

        # 3. Check for requested steps: "step-by-step" or "steps"
        if "step by step" in prompt_lower or "steps" in prompt_lower:
            has_steps = bool(re.search(r"(step \d|\d+\.|\bfirst\b|\bsecond\b)", answer_clean, re.IGNORECASE))
            if not has_steps:
                penalties += 0.20
                missing_facets.append("Step-by-step structure requested but numbered steps omitted.")

        # 4. Check for code request: "code", "python", "script", "function"
        if ("code" in prompt_lower or "python" in prompt_lower or "script" in prompt_lower) and "```" not in answer_clean:
            if "write a" in prompt_lower or "implement" in prompt_lower:
                penalties += 0.30
                missing_facets.append("Code implementation requested but no code block returned.")

        # Score calculation
        base_score = max(0.2, 1.0 - penalties)
        score = round(min(1.0, base_score), 4)

        if score >= 0.85:
            explanation = "Complete response: addressed primary requirements with complete sentence termination."
        elif score >= 0.65:
            explanation = f"Partially complete: minor gaps identified: {'; '.join(missing_facets)}."
        else:
            explanation = f"Incomplete response: significant omissions or truncation: {'; '.join(missing_facets)}."

        return {
            "score": score,
            "missing_facets": missing_facets,
            "is_truncated": is_truncated,
            "explanation": explanation,
        }


completeness_evaluator = CompletenessEvaluator()
