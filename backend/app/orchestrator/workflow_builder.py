"""Dynamic LangGraph Workflow Builder compiling request-specific execution DAGs."""

from typing import Dict, List, Literal
from langgraph.graph import END, StateGraph
from app.core.logging import logger
from app.core.runtime_settings import runtime_settings
from app.evaluation.guardrails import guardrails_manager
from app.orchestrator.nodes import (
    audio_node,
    calculator_node,
    complexity_node,
    consensus_node,
    csv_node,
    escalation_node,
    intake_node,
    model_node,
    python_node,
    retrieval_node,
    router_node,
    synthesizer_node,
    verification_node,
    vision_node,
)
from app.orchestrator.state import NeuroRouteState


def _target_inference_node(state: NeuroRouteState) -> Literal["consensus", "model"]:
    constraints = state.get("constraints") or {}
    if constraints.get("consensus_mode"):
        return "consensus"
    return "model"


def branch_after_router(
    state: NeuroRouteState,
) -> Literal["vision_analyzer", "audio_transcriber", "calculator", "python_sandbox", "csv_analyzer", "retrieval", "consensus", "model"]:
    """Conditional branching from router based on scheduled computational & multimodal tools."""
    selected = state.get("selected_components", [])
    if "vision_analyzer" in selected:
        return "vision_analyzer"
    elif "audio_transcriber" in selected:
        return "audio_transcriber"
    elif "csv_analyzer" in selected:
        return "csv_analyzer"
    elif "calculator" in selected:
        return "calculator"
    elif "python_sandbox" in selected:
        return "python_sandbox"
    elif "rag_retrieval" in selected:
        return "retrieval"
    else:
        return _target_inference_node(state)


def branch_after_vision(state: NeuroRouteState) -> Literal["audio_transcriber", "consensus", "model"]:
    """Chain audio transcription if both image and audio were supplied together."""
    selected = state.get("selected_components", [])
    if "audio_transcriber" in selected:
        return "audio_transcriber"
    return _target_inference_node(state)


def branch_after_audio(state: NeuroRouteState) -> Literal["calculator", "consensus", "model"]:
    """Route spoken math questions through deterministic AST calculator if detected in transcript."""
    selected = state.get("selected_components", [])
    if "calculator" in selected:
        return "calculator"
    return _target_inference_node(state)


def branch_after_model(state: NeuroRouteState) -> Literal["verifier", "synthesizer"]:
    """Conditional branching from model: route to verifier if scheduled, else direct to synthesis."""
    selected = state.get("selected_components", [])
    if "verifier" in selected:
        return "verifier"
    return "synthesizer"


def branch_after_verification(state: NeuroRouteState) -> Literal["escalation", "synthesizer"]:
    """Conditional branching from verifier: route to escalation if low confidence and within budget, else synthesizer."""
    if "TERMINATED" in state.get("execution_status", ""):
        return "synthesizer"

    conf_score = state.get("confidence_score", 1.0)
    esc_count = state.get("escalation_count", 0)
    gov = runtime_settings.get()

    # Enforce persisted governance guardrails & dynamic escalation cap
    guardrails = guardrails_manager.check_guardrails(state, start_wall_time=state.get("started_at_wall"))
    if gov.allow_auto_escalation and conf_score < 0.70 and esc_count < gov.max_escalations and not guardrails["is_exhausted"]:
        return "escalation"
    return "synthesizer"


class WorkflowBuilder:
    """Builds and compiles dynamic LangGraph StateGraphs."""

    def build_graph(self) -> StateGraph:
        """Construct the dynamic StateGraph with all potential computational nodes and conditional routing."""
        workflow = StateGraph(NeuroRouteState)

        # 1. Register Graph Nodes
        workflow.add_node("intake", intake_node)
        workflow.add_node("complexity", complexity_node)
        workflow.add_node("router", router_node)
        workflow.add_node("vision_analyzer", vision_node)
        workflow.add_node("audio_transcriber", audio_node)
        workflow.add_node("calculator", calculator_node)
        workflow.add_node("python_sandbox", python_node)
        workflow.add_node("csv_analyzer", csv_node)
        workflow.add_node("retrieval", retrieval_node)
        workflow.add_node("model", model_node)
        workflow.add_node("consensus", consensus_node)
        workflow.add_node("verifier", verification_node)
        workflow.add_node("escalation", escalation_node)
        workflow.add_node("synthesizer", synthesizer_node)

        # 2. Linear Intake & Routing Pipeline
        workflow.set_entry_point("intake")
        workflow.add_edge("intake", "complexity")
        workflow.add_edge("complexity", "router")

        # 3. Dynamic Conditional Branching from Router
        workflow.add_conditional_edges(
            "router",
            branch_after_router,
            {
                "vision_analyzer": "vision_analyzer",
                "audio_transcriber": "audio_transcriber",
                "calculator": "calculator",
                "python_sandbox": "python_sandbox",
                "csv_analyzer": "csv_analyzer",
                "retrieval": "retrieval",
                "consensus": "consensus",
                "model": "model",
            },
        )

        # 4. Multimodal & Computational Tools converge into Model or Consensus Node
        workflow.add_conditional_edges(
            "vision_analyzer",
            branch_after_vision,
            {
                "audio_transcriber": "audio_transcriber",
                "consensus": "consensus",
                "model": "model",
            },
        )
        workflow.add_conditional_edges(
            "audio_transcriber",
            branch_after_audio,
            {
                "calculator": "calculator",
                "consensus": "consensus",
                "model": "model",
            },
        )
        for tool_node in ("calculator", "python_sandbox", "csv_analyzer", "retrieval"):
            workflow.add_conditional_edges(
                tool_node,
                _target_inference_node,
                {"consensus": "consensus", "model": "model"},
            )

        # 5. Conditional Branching from Model/Consensus into Verification or Synthesizer
        workflow.add_conditional_edges(
            "model",
            branch_after_model,
            {
                "verifier": "verifier",
                "synthesizer": "synthesizer",
            },
        )
        workflow.add_conditional_edges(
            "consensus",
            branch_after_model,
            {
                "verifier": "verifier",
                "synthesizer": "synthesizer",
            },
        )

        # 6. Conditional Branching from Verifier into Escalation or Synthesizer
        workflow.add_conditional_edges(
            "verifier",
            branch_after_verification,
            {
                "escalation": "escalation",
                "synthesizer": "synthesizer",
            },
        )

        # 7. Dynamic Escalation Loops back to Model
        workflow.add_edge("escalation", "model")

        # 8. Synthesizer completes execution -> END
        workflow.add_edge("synthesizer", END)

        return workflow.compile()


workflow_builder = WorkflowBuilder()
compiled_workflow = workflow_builder.build_graph()
