"""Adaptive Router synthesizing dynamic execution pathways based on complexity, capabilities, and constraints."""

from typing import Any, Dict, List, Optional

from app.core.runtime_settings import runtime_settings
from app.routing.bandit_router import bandit_router, make_context_bucket
from app.routing.budget_manager import budget_manager
from app.routing.circuit_breaker import circuit_breaker
from app.routing.complexity_estimator import complexity_estimator
from app.routing.component_registry import component_registry
from app.schemas.complexity import ComplexityOutput, TaskType, UserConstraints
from app.schemas.routing import RouteDecision


class AdaptiveRouter:
    """Intelligently routes requests by determining optimal model tier, tools, and execution DAG pathway."""

    async def route(
        self,
        prompt: str,
        attachments: Optional[List[Dict[str, Any]]] = None,
        constraints: Optional[UserConstraints] = None,
        force_complexity_level: Optional[int] = None,
    ) -> RouteDecision:
        """Analyze request and generate full routing decision."""
        # 1. Estimate Complexity
        complexity: ComplexityOutput = await complexity_estimator.estimate(
            prompt=prompt,
            attachments=attachments,
            force_level=force_complexity_level,
        )

        lvl = complexity.complexity_level
        ttype = complexity.task_type

        # 2. Determine Initial Model Tier and Candidate Tools
        recommended_tools: List[str] = []
        strategy_name = "STANDARD_REASONING"
        pathway = ["INTAKE", "COMPLEXITY"]

        if lvl == 1:
            if ttype == TaskType.VISION_ANALYSIS:
                recommended_tier = "light"
                recommended_tools.append("vision_analyzer")
                strategy_name = "VISION_LIGHT_EXTRACTION"
                pathway += ["VISION_ANALYZER", "VISION_LIGHT_MODEL", "SYNTHESIS"]
            else:
                recommended_tier = "light"
                strategy_name = "LIGHTWEIGHT_FACTUAL"
                pathway += ["MODEL_INFERENCE", "SYNTHESIS"]

        elif lvl == 2:
            recommended_tier = "standard"
            if ttype == TaskType.VISION_ANALYSIS:
                recommended_tier = "light"
                recommended_tools.append("vision_analyzer")
                strategy_name = "VISION_LIGHT_EXTRACTION"
                pathway += ["VISION_ANALYZER", "VISION_LIGHT_MODEL", "SYNTHESIS"]
            elif ttype == TaskType.AUDIO_ANALYSIS:
                recommended_tier = "light"
                recommended_tools.append("audio_transcriber")
                strategy_name = "AUDIO_TRANSCRIPTION_AND_ROUTING"
                pathway += ["AUDIO_TRANSCRIBER", "TRANSCRIPT_ROUTER", "MODEL_INFERENCE", "SYNTHESIS"]
            elif ttype == TaskType.MATHEMATICAL:
                p_lower = prompt.lower()
                if "[" in prompt and any(k in p_lower for k in ("standard deviation", "variance", "std", "median")):
                    recommended_tools.append("python_sandbox")
                    strategy_name = "STATISTICAL_PYTHON_SANDBOX"
                    pathway += ["PYTHON_SANDBOX", "MODEL_EXPLANATION", "SYNTHESIS"]
                else:
                    recommended_tools.append("calculator")
                    strategy_name = "DETERMINISTIC_MATH_TOOL"
                    pathway += ["TOOL_CALCULATOR", "MODEL_EXPLANATION", "SYNTHESIS"]
            else:
                strategy_name = "STANDARD_REASONING"
                pathway += ["MODEL_INFERENCE", "SYNTHESIS"]

        elif lvl == 3:
            recommended_tier = "standard"
            if ttype == TaskType.VISION_ANALYSIS:
                recommended_tools.extend(["vision_analyzer", "verifier"])
                strategy_name = "VISION_MULTIMODAL_REASONING"
                pathway += ["VISION_ANALYZER", "MULTIMODAL_MODEL", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.AUDIO_ANALYSIS:
                recommended_tools.extend(["audio_transcriber", "verifier"])
                strategy_name = "AUDIO_TRANSCRIPTION_AND_ROUTING"
                pathway += ["AUDIO_TRANSCRIBER", "MODEL_INTERPRETATION", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.MULTIMODAL_REASONING:
                recommended_tools.extend(["vision_analyzer", "audio_transcriber", "verifier"])
                strategy_name = "OMNI_MULTIMODAL_SYNTHESIS"
                pathway += ["VISION_ANALYZER", "AUDIO_TRANSCRIBER", "MULTIMODAL_MODEL", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.DATA_ANALYSIS:
                recommended_tools.extend(["csv_analyzer", "python_sandbox", "verifier"])
                strategy_name = "TABULAR_DATA_ANALYSIS"
                pathway += ["CSV_ANALYZER", "PYTHON_SANDBOX", "MODEL_INTERPRETATION", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.DOCUMENT_RAG:
                recommended_tools.extend(["rag_retrieval", "verifier"])
                strategy_name = "DOCUMENT_GROUNDED_RAG"
                pathway += ["DOC_PARSER", "RAG_RETRIEVAL", "MODEL_SYNTHESIS", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.MATHEMATICAL:
                recommended_tools.extend(["calculator", "verifier"])
                strategy_name = "ADVANCED_MATH_VERIFICATION"
                pathway += ["TOOL_CALCULATOR", "MODEL_EXPLANATION", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.CODE_ANALYSIS:
                recommended_tools.extend(["python_sandbox"])
                strategy_name = "ISOLATED_CODE_ANALYSIS"
                pathway += ["CODE_ANALYSIS", "PYTHON_SANDBOX", "MODEL_ANALYSIS", "SYNTHESIS"]
            else:
                recommended_tools.append("verifier")
                strategy_name = "COMPLEX_REASONING_VERIFIED"
                pathway += ["MODEL_INFERENCE", "VERIFICATION", "SYNTHESIS"]

        else:  # Level 4 — Advanced / High Uncertainty
            recommended_tier = "advanced"
            strategy_name = "MULTI_STAGE_SYNTHESIS_AND_VERIFICATION"
            if ttype == TaskType.MULTIMODAL_REASONING:
                recommended_tools.extend(["vision_analyzer", "audio_transcriber", "verifier"])
                strategy_name = "OMNI_MULTIMODAL_SYNTHESIS"
                pathway += ["VISION_ANALYZER", "AUDIO_TRANSCRIBER", "ADVANCED_MODEL_REASONING", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.VISION_ANALYSIS:
                recommended_tools.extend(["vision_analyzer", "verifier"])
                strategy_name = "VISION_MULTIMODAL_REASONING"
                pathway += ["VISION_ANALYZER", "ADVANCED_MODEL_REASONING", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.CODE_ANALYSIS:
                recommended_tools.extend(["python_sandbox", "verifier"])
                pathway += ["CODE_ANALYSIS", "PYTHON_SANDBOX", "ADVANCED_MODEL_REASONING", "VERIFICATION", "SYNTHESIS"]
            elif ttype == TaskType.DATA_ANALYSIS:
                recommended_tools.extend(["csv_analyzer", "python_sandbox", "verifier"])
                pathway += ["CSV_ANALYZER", "PYTHON_SANDBOX", "ADVANCED_MODEL_REASONING", "VERIFICATION", "SYNTHESIS"]
            else:
                recommended_tools.append("verifier")
                pathway += ["ADVANCED_MODEL_REASONING", "FORMAL_VERIFICATION", "SYNTHESIS"]

        # 2b. Persistent Workspace Knowledge Base Grounding Toggle
        if constraints and constraints.use_workspace_docs:
            if "rag_retrieval" not in recommended_tools:
                recommended_tools.append("rag_retrieval")
            if "verifier" not in recommended_tools:
                recommended_tools.append("verifier")
            if recommended_tier == "light":
                recommended_tier = "standard"
            if "RAG_RETRIEVAL" not in pathway:
                pathway.insert(-1, "RAG_RETRIEVAL")
            if strategy_name in ("LIGHTWEIGHT_FACTUAL", "STANDARD_REASONING"):
                strategy_name = "DOCUMENT_GROUNDED_RAG"

        # 3. Apply Budget and Constraint Optimization
        final_tier, final_tools, constraints_applied = budget_manager.optimize_selection(
            recommended_tier=recommended_tier,
            recommended_tools=recommended_tools,
            constraints=constraints,
            budget=complexity.estimated_budget,
        )

        # 4. Resolve Model ID from Registry + Thompson Bandit Policy + Proactive Circuit Breaker
        preferred_prov = constraints_applied.get("user_preferred_provider")
        if preferred_prov:
            model_meta = component_registry.get_model_for_tier_and_provider(final_tier, preferred_prov)
        else:
            model_meta = component_registry.get_model_for_tier(final_tier)
            if runtime_settings.get().enable_bandit_routing:
                eligible_models = [
                    m for m in component_registry.list_models()
                    if m.tier == final_tier and m.enabled and m.availability == "available"
                ]
                context_bucket = make_context_bucket(lvl, ttype)
                model_meta, bandit_info = bandit_router.select_model(
                    context_bucket=context_bucket,
                    candidates=eligible_models,
                    default_model=model_meta,
                )
                if bandit_info:
                    constraints_applied["bandit_policy"] = bandit_info

        if not circuit_breaker.can_execute(model_meta.model_id):
            cb_stat = circuit_breaker.get_status(model_meta.model_id)
            bypassed_id = model_meta.model_id
            candidate = model_meta
            chosen_tier = final_tier

            if not preferred_prov:
                # Auto mode: cross-route to any healthy model at same tier first, then standard -> light (e.g. Groq LPU)
                search_tiers = [final_tier] + [t for t in ("standard", "light") if t != final_tier]
                all_models = component_registry.list_models()
                for st in search_tiers:
                    healthy_same_tier = [
                        m for m in all_models
                        if m.tier == st
                        and m.enabled
                        and m.availability == "available"
                        and m.model_id != bypassed_id
                        and circuit_breaker.can_execute(m.model_id)
                    ]
                    if healthy_same_tier:
                        candidate = healthy_same_tier[0]
                        chosen_tier = st
                        break
            else:
                fallback_tier = "standard" if final_tier == "advanced" else "light"
                candidate = component_registry.get_model_for_tier_and_provider(fallback_tier, preferred_prov)
                chosen_tier = fallback_tier
                if not circuit_breaker.can_execute(candidate.model_id):
                    chosen_tier = "light"
                    candidate = component_registry.get_model_for_tier_and_provider("light", preferred_prov)

            if candidate.model_id != bypassed_id and circuit_breaker.can_execute(candidate.model_id):
                final_tier = chosen_tier
                model_meta = candidate
                constraints_applied["circuit_breaker_bypassed"] = {
                    "model_id": bypassed_id,
                    "reason": cb_stat.get("open_reason") or "circuit OPEN",
                    "cooldown_remaining_s": cb_stat.get("cooldown_remaining_s", 0),
                }

        selected_model_id = model_meta.model_id

        # 5. Estimate Execution Latency and Cost
        latency_map = {"light": 450.0, "standard": 850.0, "advanced": 1800.0}
        model_latency = latency_map.get(final_tier, 850.0)
        tool_latency = sum(
            component_registry.get_tool(t).estimated_latency_ms
            for t in final_tools
            if component_registry.get_tool(t)
        )
        total_latency = round(model_latency + tool_latency, 1)

        # Rough cost projection
        avg_tokens = {"light": 800, "standard": 2000, "advanced": 4500}.get(final_tier, 2000)
        estimated_cost = round(
            (avg_tokens / 1_000_000) * model_meta.input_cost_per_million
            + (avg_tokens / 1_000_000) * model_meta.output_cost_per_million,
            6,
        )

        # 6. Build Human-Readable Explanation
        tools_str = ", ".join(final_tools) if final_tools else "None (direct inference)"
        constraints_str = f" Applied constraints: {constraints_applied}." if constraints_applied else ""
        reasoning = (
            f"Classified request as {ttype.value.upper()} at Complexity Level {lvl} "
            f"(score: {complexity.complexity_score:.2f}). "
            f"Selected {final_tier.upper()} model '{selected_model_id}' with computational tools: [{tools_str}]. "
            f"Strategy: {strategy_name}.{constraints_str}"
        )

        return RouteDecision(
            strategy_name=strategy_name,
            selected_model_tier=final_tier,
            selected_model_id=selected_model_id,
            selected_tools=final_tools,
            execution_pathway=pathway,
            estimated_latency_ms=total_latency,
            estimated_cost_usd=estimated_cost,
            complexity_level=lvl,
            complexity_score=complexity.complexity_score,
            reasoning=reasoning,
            budget=complexity.estimated_budget,
            constraints_applied=constraints_applied,
        )


adaptive_router = AdaptiveRouter()

