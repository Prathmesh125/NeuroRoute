"""Dynamic Escalation Controller synthesizing meaningful alternative computational pathways upon quality failure."""

from typing import Any, Dict, List, Optional
from app.core.logging import logger


TIER_PROMOTIONS = {
    "lightweight": "standard",
    "standard": "advanced",
    "advanced": "advanced",  # already at maximum model tier
}


class DynamicEscalationController:
    """Selects structurally distinct alternative pathways to recover from quality or tool failures."""

    def determine_escalation(
        self,
        current_tier: str,
        confidence_payload: Dict[str, Any],
        escalation_count: int = 0,
        current_components: Optional[List[str]] = None,
        retrieved_context: Optional[List[Dict[str, Any]]] = None,
        tool_results: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Synthesize an alternative strategy, model tier, and reflection prompt."""
        escalation_reasons = confidence_payload.get("escalation_reasons", [])
        score = confidence_payload.get("composite_score", 0.0)
        signals = confidence_payload.get("signals", {})
        components = list(current_components or [])

        # 1. Determine Model Tier Promotion
        new_tier = TIER_PROMOTIONS.get(current_tier, "standard")

        # 2. Identify Primary Escalation Driver
        strategy = "PROMOTED_MODEL_TIER"
        reflection_directives: List[str] = []
        added_tools: List[str] = []

        # Tool failure driver
        failed_tools = confidence_payload.get("evaluator_details", {}).get("tool_validity", {}).get("failed_tools", [])
        if failed_tools:
            strategy = "TOOL_FALLBACK_AND_MODEL_PROMOTION"
            if "calculator" in failed_tools:
                added_tools.append("python_sandbox")
                reflection_directives.append(
                    "CRITICAL: The previous calculator tool failed. A Python sandbox tool has been scheduled to reliably execute the computation."
                )

        # Inconsistency / Numerical contradiction driver
        contradictions = confidence_payload.get("evaluator_details", {}).get("consistency", {}).get("contradictions", [])
        if contradictions:
            strategy = "CONSISTENCY_AND_VERIFICATION_PASS"
            if "verifier" not in components:
                added_tools.append("verifier")
            reflection_directives.append(
                f"CRITICAL CORRECTION REQUIRED: Previous output had contradictions ({'; '.join(contradictions[:2])}). "
                "Ensure your revised explanation rigorously aligns with the verified tool outputs."
            )

        # Missing evidence driver
        unsupported = confidence_payload.get("evaluator_details", {}).get("evidence_support", {}).get("unsupported_claims", [])
        if unsupported and retrieved_context:
            strategy = "EVIDENCE_GROUNDED_REGENERATION"
            if "verifier" not in components:
                added_tools.append("verifier")
            reflection_directives.append(
                f"CRITICAL GROUNDING GAP: {len(unsupported)} claims were unsupported by context. "
                "You must cite specific facts from the retrieved evidence passages and eliminate ungrounded speculation."
            )

        # Truncation or incompleteness driver
        is_truncated = confidence_payload.get("evaluator_details", {}).get("completeness", {}).get("is_truncated", False)
        if is_truncated or signals.get("completeness", 1.0) < 0.6:
            strategy = "COMPLETE_SYNTHESIS_RECOVERY"
            new_tier = "advanced" if current_tier == "standard" else new_tier
            reflection_directives.append(
                "CRITICAL: Previous response was incomplete or truncated. Deliver a comprehensive, fully finished solution."
            )

        # General low confidence fallback
        if not reflection_directives:
            reflection_directives.append(
                f"Previous output scored low confidence ({score}). Provide a more thorough, rigorous, and verifiable solution."
            )

        # Assemble reflection prompt
        combined_reflection = "\n[ESCALATION DIRECTIVE - ATTEMPT " + str(escalation_count + 1) + "]\n" + "\n".join(reflection_directives)

        # Human-readable explanation
        explanation = (
            f"Escalation {escalation_count + 1}: Promoted model tier from '{current_tier}' to '{new_tier}'. "
            f"Strategy: '{strategy}'. Reasons: {'; '.join(escalation_reasons)}."
        )

        logger.info(explanation)

        return {
            "escalated": True,
            "escalation_count": escalation_count + 1,
            "previous_tier": current_tier,
            "new_tier": new_tier,
            "strategy": strategy,
            "added_tools": added_tools,
            "reflection_prompt": combined_reflection,
            "explanation": explanation,
        }


escalation_controller = DynamicEscalationController()
