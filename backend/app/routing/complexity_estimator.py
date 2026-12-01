"""Complexity Estimation Engine synthesizing deterministic heuristics and LLM fallback."""

from typing import Any, Dict, List, Optional
from app.core.logging import logger
from app.routing.heuristics import analyze_heuristics
from app.routing.llm_classifier import LLMClassifier
from app.schemas.complexity import BudgetEstimate, ComplexityOutput, TaskType


class ComplexityEstimator:
    """Evaluates incoming prompt and attachments to determine task complexity and execution budget."""

    def __init__(self, classifier: Optional[LLMClassifier] = None):
        self.classifier = classifier or LLMClassifier()

    async def estimate(
        self,
        prompt: str,
        attachments: Optional[List[Dict[str, Any]]] = None,
        force_level: Optional[int] = None,
    ) -> ComplexityOutput:
        """Analyze request and return calibrated ComplexityOutput."""
        # 1. Deterministic Heuristic Extraction
        heuristics = analyze_heuristics(prompt, attachments)
        math_s = heuristics["math_score"]
        code_s = heuristics["code_score"]
        tab_s = heuristics["tabular_score"]
        doc_s = heuristics["doc_score"]
        reas_s = heuristics["reasoning_score"]
        vis_s = heuristics.get("vision_score", 0.0)
        vis_comp = heuristics.get("vision_complexity", 0.0)
        aud_s = heuristics.get("audio_score", 0.0)
        aud_comp = heuristics.get("audio_complexity", 0.0)
        len_s = heuristics["length_score"]

        # 2. Determine Primary Task Taxonomy
        task_type = TaskType.FACTUAL
        requires_retrieval = False
        requires_vision = vis_s >= 0.5
        requires_audio = aud_s >= 0.5
        requires_code_execution = False
        requires_external_tools = False
        requires_verification = False

        if requires_vision and requires_audio:
            task_type = TaskType.MULTIMODAL_REASONING
            requires_external_tools = True
            requires_verification = True
        elif tab_s >= 0.5:
            task_type = TaskType.DATA_ANALYSIS
            requires_code_execution = True
            requires_external_tools = True
            requires_verification = True
        elif doc_s >= 0.5:
            task_type = TaskType.DOCUMENT_RAG
            requires_retrieval = True
            requires_verification = True
        elif requires_vision:
            task_type = TaskType.VISION_ANALYSIS
            requires_external_tools = True
            requires_verification = vis_comp >= 0.70 or code_s >= 0.4 or math_s >= 0.35
        elif requires_audio:
            task_type = TaskType.AUDIO_ANALYSIS
            requires_external_tools = True
            requires_verification = aud_comp >= 0.70
        elif code_s >= 0.4:
            task_type = TaskType.CODE_ANALYSIS
            requires_code_execution = True
            requires_verification = code_s >= 0.6
        elif math_s >= 0.35:
            task_type = TaskType.MATHEMATICAL
            requires_external_tools = True
            requires_verification = math_s >= 0.6
        elif reas_s >= 0.5:
            task_type = TaskType.REASONING
            requires_verification = reas_s >= 0.75
        elif len_s > 0.6 or reas_s > 0.3:
            task_type = TaskType.REASONING

        # 3. Compute Continuous Complexity Score C in [0.0, 1.0]
        # Weighted combination of maximal task signal + general complexity factors
        max_task_signal = max(math_s, code_s, tab_s, doc_s, vis_comp if requires_vision else 0.0, aud_comp if requires_audio else 0.0)
        base_score = (
            (0.50 * max_task_signal)
            + (0.35 * reas_s)
            + (0.15 * len_s)
        )

        # Domain floors based on PRD Section FR-02 taxonomy
        if requires_vision and requires_audio:
            base_score = max(0.86, base_score)
        elif tab_s >= 0.5 or doc_s >= 0.5:
            # Data analysis and Document RAG are inherently Level 3+
            base_score = max(0.72, base_score)
        elif requires_vision:
            # Complex vision (charts/diagrams/high-res) >= 0.70; simple OCR/light photo ~0.30-0.48
            base_score = max(vis_comp, base_score)
        elif requires_audio:
            base_score = max(0.45, base_score)
        elif code_s >= 0.4:
            # Complex coding and security analysis is Level 3+
            base_score = max(0.68, base_score)
        elif math_s >= 0.35:
            # Mathematical operations requiring computation are Level 2+
            base_score = max(0.48, base_score)
        elif reas_s >= 0.3:
            # Comparative or analytical reasoning is Level 2+
            base_score = max(0.45, base_score)

        complexity_score = min(1.0, max(0.08, round(base_score, 3)))

        # 4. Check for Boundary Region and optional LLM refinement
        is_boundary = (0.31 <= complexity_score <= 0.38) or (0.61 <= complexity_score <= 0.68)
        if is_boundary and not (tab_s >= 0.5 or doc_s >= 0.5 or requires_vision or requires_audio):
            llm_result = await self.classifier.classify(prompt, f"Heuristic score: {complexity_score}")
            if llm_result:
                llm_lvl = llm_result.get("complexity_level")
                if llm_lvl == 1:
                    complexity_score = min(0.30, complexity_score)
                elif llm_lvl == 2:
                    complexity_score = max(0.40, min(0.60, complexity_score))
                elif llm_lvl == 3:
                    complexity_score = max(0.70, min(0.80, complexity_score))
                elif llm_lvl == 4:
                    complexity_score = max(0.88, complexity_score)

        # 5. Determine Complexity Level (1 to 4)
        if force_level in [1, 2, 3, 4]:
            complexity_level = force_level
            # Calibrate score to match forced level
            level_bounds = {1: 0.20, 2: 0.50, 3: 0.75, 4: 0.92}
            complexity_score = level_bounds[force_level]
        elif complexity_score < 0.35:
            complexity_level = 1
        elif complexity_score < 0.65:
            complexity_level = 2
        elif complexity_score < 0.85:
            complexity_level = 3
        else:
            complexity_level = 4
            task_type = TaskType.HIGH_UNCERTAINTY if task_type == TaskType.REASONING else task_type
            requires_verification = True

        # 6. Execution Budget Mapping
        if complexity_level == 1:
            budget = BudgetEstimate(max_steps=2, max_model_calls=1, max_tokens=4000, cost_ceiling_usd=0.005)
            reason = f"Simple factual request ({task_type.value}). Lightweight execution pathway without external tools."
        elif complexity_level == 2:
            budget = BudgetEstimate(max_steps=4, max_model_calls=2, max_tokens=8000, cost_ceiling_usd=0.02)
            reason = f"Moderate reasoning query ({task_type.value}). Balanced model tier allocated."
        elif complexity_level == 3:
            budget = BudgetEstimate(max_steps=7, max_model_calls=3, max_tokens=14000, cost_ceiling_usd=0.08)
            reason = f"Complex request ({task_type.value}). Allocated model plus tool execution and verification."
        else:
            budget = BudgetEstimate(max_steps=10, max_model_calls=5, max_tokens=25000, cost_ceiling_usd=0.20)
            reason = f"Advanced high-uncertainty task ({task_type.value}). Multi-stage reasoning, advanced model tier, and verification required."

        return ComplexityOutput(
            complexity_level=complexity_level,
            complexity_score=complexity_score,
            task_type=task_type,
            requires_retrieval=requires_retrieval,
            requires_vision=requires_vision,
            requires_audio=requires_audio,
            requires_code_execution=requires_code_execution,
            requires_external_tools=requires_external_tools,
            requires_verification=requires_verification,
            estimated_budget=budget,
            reason=reason,
            heuristic_signals={
                k: float(v)
                for k, v in heuristics.items()
                if isinstance(v, (int, float))
            },
        )


complexity_estimator = ComplexityEstimator()
