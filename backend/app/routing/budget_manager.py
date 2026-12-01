"""Execution Budget and Constraints Manager."""

from typing import Any, Dict, Optional, Tuple
from app.core.config import settings
from app.core.runtime_settings import runtime_settings
from app.routing.component_registry import component_registry
from app.schemas.complexity import BudgetEstimate, UserConstraints


class BudgetManager:
    """Validates and adapts execution pathways against latency, cost, and component availability."""

    def optimize_selection(
        self,
        recommended_tier: str,
        recommended_tools: list[str],
        constraints: Optional[UserConstraints],
        budget: BudgetEstimate,
    ) -> Tuple[str, list[str], Dict[str, Any]]:
        """Filter model tier and tools against user constraints and PostgreSQL-backed governance limits."""
        applied_constraints: Dict[str, Any] = {}
        active_tier = recommended_tier
        active_tools = list(recommended_tools)
        gov = runtime_settings.get()

        # 1. Check Model Availability & Fallback
        model_meta = component_registry.get_model_for_tier_exact(active_tier)
        if not model_meta or not model_meta.enabled or model_meta.availability != "available":
            # Fallback policy
            if active_tier == "light":
                active_tier = "standard"
            elif active_tier == "advanced":
                active_tier = "standard"
            else:
                active_tier = "light"
            applied_constraints["availability_fallback_tier"] = active_tier

        # 2. Check User Preferred Tier
        if constraints and constraints.preferred_tier:
            pref = constraints.preferred_tier.lower()
            if pref in ["light", "standard", "advanced"]:
                active_tier = pref
                applied_constraints["user_preferred_tier"] = pref

        # 2b. Check User Preferred Provider Target & Multimodal Provider Routing
        if constraints and constraints.preferred_provider:
            prov = constraints.preferred_provider.lower().strip()
            if prov in ["google", "groq"]:
                applied_constraints["user_preferred_provider"] = prov
                if prov == "groq" and "vision_analyzer" in active_tools:
                    applied_constraints["vision_bridged_for_groq"] = True
        elif "vision_analyzer" in active_tools:
            # Automatically ensure native multimodal provider (Google Gemini) for image inference
            applied_constraints["user_preferred_provider"] = "google"
            applied_constraints["multimodal_vision_provider"] = "google"

        # 3. Check Latency Constraints (min of user request limit and global execution timeout)
        user_lat_ms = constraints.max_latency_ms if constraints else None
        gov_lat_ms = gov.execution_timeout_sec * 1000.0
        effective_lat_ms = min(user_lat_ms, gov_lat_ms) if user_lat_ms is not None else gov_lat_ms
        if effective_lat_ms < 600 and active_tier != "light":
            active_tier = "light"
            applied_constraints["latency_forced_tier"] = "light"

        # 4. Check Cost Ceilings (min of user request limit and persisted max_cost_per_request_usd)
        user_cost_cap = constraints.max_cost_usd if constraints else None
        effective_cost_cap = (
            min(user_cost_cap, gov.max_cost_per_request_usd)
            if user_cost_cap is not None
            else gov.max_cost_per_request_usd
        )
        if user_cost_cap is not None and user_cost_cap < 0.001 and active_tier == "advanced":
            active_tier = "standard"
            applied_constraints["cost_capped_tier"] = "standard"
        elif effective_cost_cap < 0.005 and active_tier == "advanced":
            # Protect strict governance cost ceilings from high-cost advanced tier (~$0.028/4.5K tok)
            active_tier = "standard"
            applied_constraints["cost_capped_tier"] = "standard"
            applied_constraints["system_cost_ceiling_applied"] = effective_cost_cap
        if effective_cost_cap < 0.0005 and active_tier == "standard":
            active_tier = "light"
            applied_constraints["cost_capped_tier"] = "light"
            applied_constraints["system_cost_ceiling_applied"] = effective_cost_cap

        # 5. Filter Tools by Availability, Allowed list, and Persisted Max Tool Calls Cap
        available_tools = []
        for t_id in active_tools:
            tool_meta = component_registry.get_tool(t_id)
            if tool_meta and tool_meta.enabled and tool_meta.availability == "available":
                if constraints and constraints.allowed_tools is not None:
                    if t_id in constraints.allowed_tools:
                        available_tools.append(t_id)
                    else:
                        applied_constraints[f"tool_disallowed_{t_id}"] = True
                else:
                    available_tools.append(t_id)
            else:
                applied_constraints[f"tool_unavailable_{t_id}"] = True

        # 6. Check Force Verification constraint
        if constraints and constraints.force_verification:
            if "verifier" not in available_tools:
                v_meta = component_registry.get_tool("verifier")
                if v_meta and v_meta.enabled:
                    available_tools.append("verifier")
                    applied_constraints["forced_verification"] = True

        if gov.max_tool_calls is not None and len(available_tools) > gov.max_tool_calls:
            available_tools = available_tools[: gov.max_tool_calls]
            applied_constraints["tool_call_cap_applied"] = gov.max_tool_calls

        return active_tier, available_tools, applied_constraints


budget_manager = BudgetManager()
