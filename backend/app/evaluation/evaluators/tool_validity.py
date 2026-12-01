"""Tool Execution Validity Evaluator checking tool status, exit codes, and output utilization."""

import re
from typing import Any, Dict, List, Optional


class ToolValidityEvaluator:
    """Evaluates whether tool executions succeeded and were properly incorporated into the answer."""

    def evaluate(
        self,
        answer: str,
        tool_results: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Compute tool validity score in [0.0, 1.0]."""
        # If no tools were scheduled or executed, return neutral 1.0
        if not tool_results:
            return {
                "score": 1.0,
                "tools_evaluated": 0,
                "failed_tools": [],
                "unutilized_tools": [],
                "explanation": "No tools were scheduled or required for this pathway.",
            }

        total_tools = len(tool_results)
        failed_tools: List[str] = []
        unutilized_tools: List[str] = []
        penalties = 0.0

        # Normalize answer to remove commas and currency symbols for numeric comparison
        normalized_answer = re.sub(r"[₹\$€£¥,]", "", answer)

        for tool in tool_results:
            tid = tool.get("tool_id", "unknown_tool")
            out = tool.get("output", {})
            exit_code = tool.get("exit_code", 0)
            has_error = bool(tool.get("error"))

            # 1. Execution Success Check
            is_success = False
            if isinstance(out, dict):
                is_success = out.get("success", exit_code == 0 and not has_error)
            else:
                is_success = exit_code == 0 and not has_error

            if not is_success:
                failed_tools.append(tid)
                penalties += 0.50
                continue

            # 2. Output Utilization Check (did the model incorporate the calculation or result?)
            if isinstance(out, dict):
                # Calculator numeric result
                res_val = out.get("result")
                if res_val is not None:
                    res_str = str(res_val)
                    base_str = res_str.split(".")[0]
                    if (
                        res_str not in answer
                        and base_str not in answer
                        and res_str not in normalized_answer
                        and base_str not in normalized_answer
                    ):
                        unutilized_tools.append(f"{tid}: computed {res_val} not referenced in answer")
                        penalties += 0.20

                # Python stdout
                stdout = out.get("stdout")
                if stdout and len(stdout) > 3:
                    # Check if at least some token from stdout appears in answer
                    stdout_tokens = [tok for tok in stdout.split() if len(tok) >= 3]
                    if stdout_tokens and not any(tok.lower() in answer.lower() for tok in stdout_tokens[:5]):
                        unutilized_tools.append(f"{tid}: stdout not clearly referenced")
                        penalties += 0.15

        base_score = max(0.1, 1.0 - penalties)
        score = round(min(1.0, base_score), 4)

        if not failed_tools and not unutilized_tools:
            explanation = f"All {total_tools} tools executed successfully (exit 0) and results were integrated."
        elif failed_tools:
            explanation = f"Tool failure detected: {', '.join(failed_tools)} failed execution."
        else:
            explanation = f"Tools succeeded but some outputs were omitted from final text: {'; '.join(unutilized_tools)}."

        return {
            "score": score,
            "tools_evaluated": total_tools,
            "failed_tools": failed_tools,
            "unutilized_tools": unutilized_tools,
            "explanation": explanation,
        }


tool_validity_evaluator = ToolValidityEvaluator()
