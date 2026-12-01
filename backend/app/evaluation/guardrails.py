"""Budget Guardrails and Safe Termination Manager enforcing strict execution limits."""

import time
from typing import Any, Dict, Optional
from app.core.config import settings
from app.core.logging import logger
from app.core.runtime_settings import runtime_settings
from app.orchestrator.state import NeuroRouteState


class BudgetGuardrailsManager:
    """Enforces maximum thresholds on escalations, model calls, latency, tokens, and cost."""

    def __init__(
        self,
        max_escalations: Optional[int] = None,
        max_model_calls: Optional[int] = None,
        max_execution_time: Optional[float] = None,
        max_token_budget: Optional[int] = None,
        max_request_cost: Optional[float] = None,
    ):
        self._override_escalations = max_escalations
        self._override_model_calls = max_model_calls
        self._override_execution_time = max_execution_time
        self._override_token_budget = max_token_budget
        self._override_request_cost = max_request_cost

    def _limits(self) -> Dict[str, Any]:
        gov = runtime_settings.get()
        return {
            "max_escalations": self._override_escalations if self._override_escalations is not None else gov.max_escalations,
            "max_model_calls": self._override_model_calls if self._override_model_calls is not None else gov.max_model_calls,
            "max_execution_time": self._override_execution_time if self._override_execution_time is not None else gov.execution_timeout_sec,
            "max_token_budget": self._override_token_budget if self._override_token_budget is not None else gov.token_ceiling,
            "max_request_cost": self._override_request_cost if self._override_request_cost is not None else gov.max_cost_per_request_usd,
            "allow_auto_escalation": gov.allow_auto_escalation,
        }

    @property
    def max_escalations(self) -> int:
        return self._limits()["max_escalations"]

    @property
    def max_model_calls(self) -> int:
        return self._limits()["max_model_calls"]

    @property
    def max_execution_time(self) -> float:
        return self._limits()["max_execution_time"]

    @property
    def max_token_budget(self) -> int:
        return self._limits()["max_token_budget"]

    @property
    def max_request_cost(self) -> float:
        return self._limits()["max_request_cost"]

    def check_guardrails(
        self,
        state: NeuroRouteState,
        start_wall_time: Optional[float] = None,
    ) -> Dict[str, Any]:
        """Check all five guardrails against current execution metrics."""
        limits = self._limits()
        escalations = state.get("escalation_count", 0)
        tokens = state.get("token_usage", {}).get("total_tokens", 0)
        cost = float(state.get("accumulated_cost", state.get("estimated_cost", 0.0)) or 0.0)

        # Estimate model call count from execution history or component outputs
        model_calls = 1 + escalations
        if "model_history" in state:
            model_calls = len(state["model_history"])

        # Elapsed execution time
        wall_ref = start_wall_time or state.get("started_at_wall")
        elapsed_sec = (time.perf_counter() - float(wall_ref)) if wall_ref else 0.0

        # 1. Escalation Limit Check
        max_esc = limits["max_escalations"] if limits["allow_auto_escalation"] else 0
        if escalations >= max_esc:
            return {
                "is_exhausted": True,
                "breached_limit": "MAX_ESCALATIONS",
                "limit_value": max_esc,
                "current_value": escalations,
                "explanation": f"Maximum allowed escalation attempts ({max_esc}) reached.",
            }

        # 2. Model Calls Limit Check
        max_mc = limits["max_model_calls"]
        if model_calls >= max_mc:
            return {
                "is_exhausted": True,
                "breached_limit": "MAX_MODEL_CALLS",
                "limit_value": max_mc,
                "current_value": model_calls,
                "explanation": f"Maximum allowed model invocations ({max_mc}) reached.",
            }

        # 3. Execution Time Limit Check
        max_time = limits["max_execution_time"]
        if elapsed_sec >= max_time:
            return {
                "is_exhausted": True,
                "breached_limit": "MAX_EXECUTION_TIME",
                "limit_value": max_time,
                "current_value": round(elapsed_sec, 2),
                "explanation": f"Execution wall-clock timeout ({max_time}s) exceeded.",
            }

        # 4. Token Budget Check
        max_tok = limits["max_token_budget"]
        if tokens >= max_tok:
            return {
                "is_exhausted": True,
                "breached_limit": "MAX_TOKEN_BUDGET",
                "limit_value": max_tok,
                "current_value": tokens,
                "explanation": f"Maximum token budget ({max_tok} tokens) exhausted.",
            }

        # 5. Financial Cost Ceiling Check
        max_cost = limits["max_request_cost"]
        if cost >= max_cost:
            return {
                "is_exhausted": True,
                "breached_limit": "MAX_REQUEST_COST",
                "limit_value": max_cost,
                "current_value": round(cost, 4),
                "explanation": f"Configured monetary ceiling (${max_cost:.4f}) exceeded.",
            }

        return {
            "is_exhausted": False,
            "breached_limit": None,
            "limit_value": None,
            "current_value": None,
            "explanation": "All execution metrics remain within safety thresholds.",
        }

    def create_safe_termination_payload(
        self,
        state: NeuroRouteState,
        guardrail_check: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Construct transparent partial result payload when execution limits are hit."""
        breach = guardrail_check.get("breached_limit", "BUDGET_EXHAUSTED")
        explanation = guardrail_check.get("explanation", "Execution safety ceiling reached.")

        candidate = state.get("final_answer") or state.get("raw_model_response") or "Partial computation completed."
        notice = (
            f"\n\n[NEUROROUTE SAFE TERMINATION NOTICE]\n"
            f"Execution halted safely: {explanation} "
            f"Returning verified partial candidate response."
        )

        logger.warning(f"Safe termination triggered for request {state.get('request_id')}: {explanation}")

        return {
            "execution_status": "TERMINATED_BUDGET_EXHAUSTED" if breach != "MAX_EXECUTION_TIME" else "TERMINATED_TIMEOUT",
            "termination_reason": f"SAFE_TERMINATION_{breach}",
            "final_answer": candidate + notice,
        }


guardrails_manager = BudgetGuardrailsManager()
