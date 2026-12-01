"""Structured Output Validity Evaluator checking JSON, Markdown table, and code syntax."""

import ast
import json
import re
from typing import Any, Dict, Optional


class FormatValidityEvaluator:
    """Evaluates whether structured outputs (JSON, tables, code) conform to syntax specifications."""

    def evaluate(self, prompt: str, answer: str) -> Dict[str, Any]:
        """Compute structured output validity score in [0.0, 1.0]."""
        if not answer or not answer.strip():
            return {
                "score": 0.0,
                "format_detected": "none",
                "is_valid": False,
                "error": "Empty answer.",
                "explanation": "No response provided to validate format.",
            }

        prompt_lower = prompt.lower()
        format_detected = "prose"
        is_valid = True
        error_msg: Optional[str] = None
        penalties = 0.0

        # 1. JSON Format Check
        if "json" in prompt_lower or "```json" in answer:
            format_detected = "json"
            # Extract JSON block
            json_str = answer.strip()
            if "```json" in answer:
                match = re.search(r"```json\s*([\s\S]*?)\s*```", answer)
                if match:
                    json_str = match.group(1).strip()
            elif "```" in answer:
                match = re.search(r"```\s*([\s\S]*?)\s*```", answer)
                if match:
                    json_str = match.group(1).strip()

            try:
                json.loads(json_str)
                is_valid = True
            except json.JSONDecodeError as err:
                is_valid = False
                error_msg = f"Invalid JSON syntax: {err}"
                penalties += 0.60

        # 2. Python Code Syntax Check
        elif "```python" in answer or ("python" in prompt_lower and "```" in answer):
            format_detected = "python_code"
            match = re.search(r"```(?:python)?\s*([\s\S]*?)\s*```", answer)
            if match:
                code_snippet = match.group(1).strip()
                try:
                    ast.parse(code_snippet)
                    is_valid = True
                except SyntaxError as err:
                    is_valid = False
                    error_msg = f"Invalid Python syntax: {err}"
                    penalties += 0.50

        # 3. Markdown Table Check
        elif "table" in prompt_lower or ("|" in answer and "-|-" in answer):
            format_detected = "markdown_table"
            lines = [l.strip() for l in answer.split("\n") if l.strip().startswith("|")]
            if len(lines) >= 2:
                # Check for delimiter line e.g. |---|---|
                has_separator = any(re.match(r"^\|(\s*:?-+:?\s*\|)+$", l) for l in lines)
                if not has_separator:
                    is_valid = False
                    error_msg = "Table missing valid markdown separator row (|---|)."
                    penalties += 0.35
            else:
                if "table" in prompt_lower:
                    is_valid = False
                    error_msg = "Markdown table requested but not properly structured."
                    penalties += 0.40

        score = round(max(0.1, 1.0 - penalties), 4)

        if is_valid and format_detected != "prose":
            explanation = f"Structured format '{format_detected}' is syntactically valid."
        elif not is_valid:
            explanation = f"Syntax error in '{format_detected}' format: {error_msg}."
        else:
            explanation = "Standard textual/prose response format validated."

        return {
            "score": score,
            "format_detected": format_detected,
            "is_valid": is_valid,
            "error": error_msg,
            "explanation": explanation,
        }


format_validity_evaluator = FormatValidityEvaluator()
