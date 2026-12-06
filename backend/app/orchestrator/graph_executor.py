"""Graph Executor running compiled LangGraph workflows, persisting traces, and generating React Flow JSON."""

import asyncio
import time
import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.core.runtime_settings import runtime_settings
from app.database.models import utc_now
from app.observability.persistence import persist_execution_trace
from app.observability.tracer import execution_tracer
from app.orchestrator.memory_manager import memory_manager
from app.orchestrator.state import NeuroRouteState
from app.orchestrator.workflow_builder import compiled_workflow
from app.routing.semantic_cache import semantic_cache
from app.security.pii_firewall import pii_firewall

def _rehydrate_partial_trace(
    initial_state: NeuroRouteState,
    execution_id: str,
    total_duration_ms: float,
) -> None:
    """Recover complexity/router/tool telemetry recorded before a node exception."""
    from app.observability.tracer import execution_tracer

    trace_events = execution_tracer.get_trace(execution_id)
    comp_outputs = dict(initial_state.get("component_outputs") or {})
    tool_results = list(initial_state.get("tool_results") or [])
    seen_tools = {t.get("tool_id") for t in tool_results if isinstance(t, dict)}

    for evt in trace_events:
        etype = evt.get("event_type")
        payload = evt.get("payload") or {}
        if etype == "COMPLEXITY_ESTIMATED":
            if payload.get("task_type"):
                initial_state["task_type"] = payload["task_type"]
            if payload.get("level") is not None:
                initial_state["complexity_level"] = int(payload["level"])
            if payload.get("score") is not None:
                initial_state["complexity_score"] = float(payload["score"])
        elif etype == "ROUTE_DECIDED":
            comp_outputs["router"] = dict(payload)
            sel_comps = []
            if payload.get("selected_model_id"):
                sel_comps.append(payload["selected_model_id"])
            for t in payload.get("selected_tools") or []:
                if t not in sel_comps:
                    sel_comps.append(t)
            if sel_comps:
                initial_state["selected_components"] = sel_comps
        elif etype == "TOOL_COMPLETED" and isinstance(payload, dict):
            tid = payload.get("tool_id")
            if tid and tid not in seen_tools:
                seen_tools.add(tid)
                tool_results.append(payload)

    initial_state["component_outputs"] = comp_outputs
    initial_state["tool_results"] = tool_results
    initial_state["confidence_score"] = 0.0
    initial_state["total_latency"] = round(total_duration_ms / 1000.0, 3)


NODE_COORDINATES = {
    "intake": {"x": 250, "y": 0},
    "cache_hit": {"x": 250, "y": 140},
    "complexity": {"x": 250, "y": 80},
    "router": {"x": 250, "y": 160},
    "vision_analyzer": {"x": 20, "y": 240},
    "calculator": {"x": 120, "y": 240},
    "python_sandbox": {"x": 220, "y": 240},
    "csv_analyzer": {"x": 320, "y": 240},
    "retrieval": {"x": 420, "y": 240},
    "audio_transcriber": {"x": 520, "y": 240},
    "model": {"x": 250, "y": 330},
    "verifier": {"x": 250, "y": 420},
    "escalation": {"x": 400, "y": 420},
    "synthesizer": {"x": 250, "y": 510},
}


class GraphExecutor:
    """Executes dynamic LangGraph workflows, records metrics, and serializes React Flow DAGs."""

    async def execute(
        self,
        prompt: str,
        attachments: Optional[List[Dict[str, Any]]] = None,
        constraints: Optional[Dict[str, Any]] = None,
        db_session: Optional[AsyncSession] = None,
        execution_id: Optional[str] = None,
        stream_tokens: bool = False,
        session_id: Optional[str] = None,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
    ) -> NeuroRouteState:
        """Execute request through compiled LangGraph and persist trace."""
        request_id = str(uuid.uuid4())
        execution_id = execution_id or str(uuid.uuid4())
        start_wall_time = time.perf_counter()
        started_at_utc = utc_now()

        # 0. Zero-Leak Pre-Sanitization (before memory compaction, logging, embedding, or LLM calls)
        fw_out = pii_firewall.sanitize_execution_inputs(
            prompt=prompt,
            attachments=attachments,
            conversation_history=conversation_history,
        )
        clean_prompt = fw_out["prompt"]
        clean_attachments = fw_out["attachments"]
        clean_history = fw_out["conversation_history"]
        fw_telemetry = fw_out["telemetry"]

        # Load multi-turn memory context (& compact if window exceeds token ceiling)
        mem_info = await memory_manager.build_context(
            session_id=session_id,
            inline_history=clean_history,
        )
        clean_memory = mem_info.get("memory_context") or None
        if clean_memory:
            clean_memory, _ = pii_firewall.sanitize_text(clean_memory, source="session_memory")

        initial_state: NeuroRouteState = {
            "request_id": request_id,
            "execution_id": execution_id,
            "user_input": clean_prompt,
            "attachments": clean_attachments,
            "constraints": constraints or {},
            "task_type": "unknown",
            "complexity_level": 1,
            "complexity_score": 0.0,
            "execution_budget": {},
            "selected_components": [],
            "execution_graph": {},
            "current_node": None,
            "component_outputs": {},
            "tool_results": [],
            "retrieved_context": [],
            "media_context": {},
            "verification_results": None,
            "confidence_score": 0.95,
            "escalation_count": 0,
            "token_usage": {"prompt_tokens": 0, "completion_tokens": 0, "total_tokens": 0},
            "estimated_cost": 0.0,
            "total_latency": 0.0,
            "execution_status": "PENDING",
            "final_answer": None,
            "termination_reason": None,
            "provider_mode": "live",
            "auth_notice": None,
            "fallback_triggered": False,
            "intended_model": None,
            "fallback_reason": None,
            "stream_tokens": stream_tokens,
            "session_id": session_id,
            "conversation_history": clean_history,
            "memory_context": clean_memory,
            "memory_turn_count": mem_info.get("turn_count", 0),
            "memory_compacted": mem_info.get("memory_compacted", False),
            "cache_hit": False,
            "cache_type": None,
            "cache_similarity": None,
            "cost_saved_usd": 0.0,
            "consensus_result": None,
            "started_at_wall": start_wall_time,
            "started_at_utc": started_at_utc,
            "redaction_telemetry": fw_telemetry,
            "persisted": True,
            "persistence_error": None,
        }

        # 1. Record Execution Started (with redacted prompt only)
        execution_tracer.record_event(
            execution_id=execution_id,
            event_type="EXECUTION_STARTED",
            payload={"request_id": request_id, "prompt": clean_prompt, "session_id": session_id},
        )
        if mem_info.get("memory_compacted"):
            execution_tracer.record_event(
                execution_id=execution_id,
                event_type="MEMORY_COMPACTED",
                payload={"session_id": session_id, "turn_count": mem_info.get("turn_count", 0)},
            )

        # 1a. Strict Security Firewall Policy Block Check (when pii_strict_block=True)
        if fw_telemetry.get("blocked"):
            execution_tracer.record_event(
                execution_id=execution_id,
                event_type="SECURITY_FIREWALL",
                payload=fw_telemetry,
            )
            cats = ", ".join(sorted(fw_telemetry.get("categories", {}).keys()))
            final_state = dict(initial_state)
            final_state.update({
                "selected_components": ["pii_firewall"],
                "component_outputs": {"security_firewall": fw_telemetry},
                "execution_status": "TERMINATED_SECURITY",
                "termination_reason": "SECURITY_FIREWALL_BLOCKED",
                "provider_mode": "security_firewall",
                "confidence_score": 1.0,
                "total_latency": round(time.perf_counter() - start_wall_time, 3),
                "final_answer": (
                    f"Request blocked by Security Firewall Policy (`pii_strict_block=true`): "
                    f"detected sensitive credentials ({cats}) before any external API call."
                ),
            })
            react_flow_graph = self.generate_react_flow_graph(final_state)
            final_state["execution_graph"] = react_flow_graph
            persisted, persistence_err = await persist_execution_trace(
                request_id=request_id,
                execution_id=execution_id,
                prompt=clean_prompt,
                final_state=final_state,
                react_flow=react_flow_graph,
            )
            final_state["persisted"] = persisted
            final_state["persistence_error"] = persistence_err
            execution_tracer.record_event(
                execution_id=execution_id,
                event_type="EXECUTION_COMPLETED",
                payload={
                    "status": "TERMINATED_SECURITY",
                    "termination_reason": "SECURITY_FIREWALL_BLOCKED",
                    "redacted_count": fw_telemetry.get("redacted_count", 0),
                    "persisted": persisted,
                    "persistence_error": persistence_err,
                },
            )
            return final_state

        # 1b. Two-Stage Semantic KV-Cache Lookup (Exact Hash <2ms + pgvector Cosine >= 0.96)
        base_scope = str((constraints or {}).get("preferred_provider") or "auto").lower()
        provider_scope = f"{base_scope}::consensus" if (constraints or {}).get("consensus_mode") else base_scope
        bypass_cache = bool((constraints or {}).get("bypass_cache"))
        use_ws_kb = bool((constraints or {}).get("use_workspace_docs"))
        has_redactions = bool(fw_telemetry.get("redacted_count", 0) > 0)
        cache_res = await semantic_cache.lookup(
            prompt=clean_prompt,
            provider_scope=provider_scope,
            has_attachments=bool(clean_attachments) or use_ws_kb or has_redactions,
            has_prior_turns=bool(mem_info.get("has_prior_turns")),
            bypass_cache=bypass_cache,
        )

        if cache_res.get("hit"):
            cached_answer = cache_res["cached_answer"]
            execution_tracer.record_event(
                execution_id=execution_id,
                event_type="CACHE_HIT",
                payload={
                    "cache_type": cache_res["cache_type"],
                    "similarity": cache_res["similarity"],
                    "model_used": cache_res["model_used"],
                    "cost_saved_usd": cache_res["cost_saved_usd"],
                },
            )
            if stream_tokens and cached_answer:
                execution_tracer.record_event(
                    execution_id=execution_id,
                    event_type="TOKEN_DELTA",
                    payload={"delta": cached_answer},
                )
            total_duration_ms = round((time.perf_counter() - start_wall_time) * 1000, 2)
            final_state = dict(initial_state)
            final_state.update({
                "task_type": cache_res.get("task_type", "factual"),
                "complexity_level": cache_res.get("complexity_level", 1),
                "complexity_score": cache_res.get("complexity_score", 0.1),
                "selected_components": ["semantic_cache", cache_res["model_used"]],
                "component_outputs": {
                    "router": {
                        "strategy_name": "SEMANTIC_KV_CACHE",
                        "selected_model_id": cache_res["model_used"],
                    },
                    "cache_hit": cache_res,
                },
                "confidence_score": cache_res.get("confidence_score", 0.95),
                "estimated_cost": 0.0,
                "total_latency": round(total_duration_ms / 1000.0, 3),
                "execution_status": "COMPLETED",
                "final_answer": cached_answer,
                "termination_reason": "SEMANTIC_CACHE_HIT",
                "provider_mode": "semantic_cache",
                "cache_hit": True,
                "cache_type": cache_res["cache_type"],
                "cache_similarity": cache_res["similarity"],
                "cost_saved_usd": cache_res["cost_saved_usd"],
            })
        else:
            # 2. Execute LangGraph Async bounded by persisted execution_timeout_sec
            try:
                exec_timeout_sec = max(2.0, float(runtime_settings.get().execution_timeout_sec or 60.0))
                final_state = await asyncio.wait_for(
                    compiled_workflow.ainvoke(initial_state),
                    timeout=exec_timeout_sec,
                )
                total_duration_ms = round((time.perf_counter() - start_wall_time) * 1000, 2)
                final_state["total_latency"] = round(total_duration_ms / 1000.0, 3)
                if "TERMINATED" not in final_state.get("execution_status", ""):
                    final_state["execution_status"] = "COMPLETED"
            except asyncio.TimeoutError:
                total_duration_ms = round((time.perf_counter() - start_wall_time) * 1000, 2)
                _rehydrate_partial_trace(initial_state, execution_id, total_duration_ms)
                initial_state["execution_status"] = "TERMINATED_BUDGET"
                initial_state["termination_reason"] = "GUARDRAIL_MAX_EXECUTION_TIME"
                initial_state["provider_mode"] = "error"
                initial_state["final_answer"] = (
                    f"Execution halted safely: configured wall-clock timeout ({runtime_settings.get().execution_timeout_sec}s) exceeded."
                )
                final_state = initial_state
            except asyncio.CancelledError:
                logger.info(f"[{execution_id}] Execution task cancelled by client disconnect.")
                execution_tracer.record_event(
                    execution_id=execution_id,
                    event_type="EXECUTION_CANCELLED",
                    payload={"reason": "USER_ABORTED"},
                )
                raise
            except Exception as exc:
                logger.error(f"LangGraph execution error: {exc}", exc_info=True)
                total_duration_ms = round((time.perf_counter() - start_wall_time) * 1000, 2)
                _rehydrate_partial_trace(initial_state, execution_id, total_duration_ms)
                initial_state["execution_status"] = "FAILED"
                initial_state["termination_reason"] = f"EXECUTION_ERROR: {str(exc)}"
                initial_state["provider_mode"] = "error"
                initial_state["final_answer"] = f"Execution failed: {str(exc)}"
                final_state = initial_state

        final_state["execution_id"] = execution_id

        # 3. Build React Flow Graph Representation
        react_flow_graph = self.generate_react_flow_graph(final_state)
        final_state["execution_graph"] = react_flow_graph

        # 4. Persist Trace, Session Memory, and Write-Back to Semantic KV-Cache BEFORE emitting EXECUTION_COMPLETED
        persisted = False
        persistence_err: Optional[str] = None
        try:
            persisted, persistence_err = await persist_execution_trace(
                request_id=request_id,
                execution_id=execution_id,
                prompt=clean_prompt,
                final_state=final_state,
                react_flow=react_flow_graph,
            )
            final_state["persisted"] = persisted
            final_state["persistence_error"] = persistence_err

            if persisted:
                notice_str = str(final_state.get("auth_notice") or "")
                has_upstream_err_notice = (
                    "FAILED_PRECONDITION" in notice_str
                    or "location is not supported" in notice_str.lower()
                    or "401" in notice_str
                )
                if (
                    not final_state.get("cache_hit")
                    and final_state.get("execution_status") == "COMPLETED"
                    and not has_upstream_err_notice
                ):
                    model_meta = final_state.get("component_outputs", {}).get("model", {})
                    router_meta = final_state.get("component_outputs", {}).get("router", {})
                    await semantic_cache.store(
                        prompt=clean_prompt,
                        provider_scope=provider_scope,
                        model_used=model_meta.get("model_name") or "unknown",
                        strategy_name=router_meta.get("strategy_name") or "DYNAMIC_ROUTED",
                        task_type=final_state.get("task_type") or "factual",
                        complexity_level=int(final_state.get("complexity_level") or 1),
                        complexity_score=float(final_state.get("complexity_score") or 0.1),
                        confidence_score=float(final_state.get("confidence_score") or 0.0),
                        cached_answer=final_state.get("final_answer") or "",
                        estimated_cost_usd=float(final_state.get("estimated_cost") or 0.0),
                        has_attachments=bool(clean_attachments) or use_ws_kb or has_redactions,
                        has_prior_turns=bool(mem_info.get("has_prior_turns")),
                        fallback_triggered=bool(final_state.get("fallback_triggered")),
                    )
                if session_id:
                    new_turn_count = await memory_manager.save_turn(
                        session_id=session_id,
                        execution_id=execution_id,
                        user_prompt=clean_prompt,
                        final_state=final_state,
                    )
                    if new_turn_count:
                        final_state["memory_turn_count"] = new_turn_count
        except Exception as db_exc:
            logger.warning(f"Database trace persistence error: {db_exc}")
            final_state["persisted"] = False
            if not final_state.get("persistence_error"):
                final_state["persistence_error"] = str(db_exc)[:300]

        # 5. Record Final Execution Event AFTER DB commit so subscribers always read committed rows
        execution_tracer.record_event(
            execution_id=execution_id,
            event_type="EXECUTION_COMPLETED" if final_state.get("execution_status") == "COMPLETED" else "EXECUTION_FAILED",
            payload={
                "status": final_state.get("execution_status"),
                "confidence_score": final_state.get("confidence_score"),
                "total_latency_ms": round(final_state.get("total_latency", 0.0) * 1000, 2),
                "total_tokens": final_state.get("token_usage", {}).get("total_tokens", 0),
                "cost_usd": final_state.get("estimated_cost", 0.0),
                "cache_hit": bool(final_state.get("cache_hit", False)),
                "persisted": bool(final_state.get("persisted", False)),
                "persistence_error": final_state.get("persistence_error"),
            },
        )

        return final_state

    def generate_react_flow_graph(self, state: NeuroRouteState) -> Dict[str, Any]:
        """Convert state into React Flow nodes and edges."""
        if state.get("cache_hit"):
            cache_type = (state.get("cache_type") or "exact").upper()
            sim = state.get("cache_similarity") or 1.0
            nodes = [
                {
                    "id": "intake",
                    "type": "customNode",
                    "position": NODE_COORDINATES["intake"],
                    "data": {"label": "Request Intake", "status": "completed", "component_type": "ORCHESTRATOR"},
                },
                {
                    "id": "cache_hit",
                    "type": "customNode",
                    "position": NODE_COORDINATES["cache_hit"],
                    "data": {
                        "label": f"Semantic KV-Cache ({cache_type} · {sim:.2f})",
                        "status": "completed",
                        "component_type": "CACHE",
                    },
                },
                {
                    "id": "synthesizer",
                    "type": "customNode",
                    "position": {"x": 250, "y": 280},
                    "data": {"label": "Response Synthesizer ($0.00)", "status": "completed", "component_type": "ORCHESTRATOR"},
                },
            ]
            edges = [
                {"id": "e_intake_cache", "source": "intake", "target": "cache_hit", "animated": True},
                {"id": "e_cache_synth", "source": "cache_hit", "target": "synthesizer", "animated": True},
            ]
            return {"nodes": nodes, "edges": edges}

        selected_tools = state.get("tool_results", [])
        tool_ids = [t["tool_id"] for t in selected_tools]
        has_retrieval = len(state.get("retrieved_context", [])) > 0
        if has_retrieval and "retrieval" not in tool_ids:
            tool_ids.append("retrieval")
        has_verification = state.get("verification_results") is not None

        # Build list of visited nodes
        visited_nodes = ["intake", "complexity", "router"]
        for tid in tool_ids:
            if tid in NODE_COORDINATES and tid not in visited_nodes:
                visited_nodes.append(tid)

        visited_nodes.append("model")
        if has_verification:
            visited_nodes.append("verifier")
        if state.get("escalation_count", 0) > 0:
            visited_nodes.append("escalation")
        visited_nodes.append("synthesizer")

        # Create React Flow Node objects
        nodes = []
        consensus_info = state.get("consensus_result") or {}
        for nid in visited_nodes:
            pos = NODE_COORDINATES.get(nid, {"x": 250, "y": len(nodes) * 80})
            model_label = (
                f"Consensus Swarm ({round((consensus_info.get('agreement_score') or 0.9) * 100)}% Agree)"
                if consensus_info.get("active")
                else f"Model: {state.get('component_outputs', {}).get('model', {}).get('model_name') or state.get('component_outputs', {}).get('router', {}).get('selected_model_id') or 'Provider Error'}"
            )
            label_map = {
                "intake": "Request Intake",
                "complexity": f"Complexity: Level {state.get('complexity_level', 1)}",
                "router": "Adaptive Router",
                "vision_analyzer": "Vision Analyzer",
                "audio_transcriber": "Audio Transcriber",
                "calculator": "Calculator Tool",
                "python_sandbox": "Python Sandbox",
                "csv_analyzer": "CSV Analyzer",
                "retrieval": "Document RAG",
                "model": model_label,
                "verifier": f"Verifier (Confidence: {state.get('confidence_score', 0.0)})",
                "escalation": f"Escalator (Attempts: {state.get('escalation_count', 1)})",
                "synthesizer": "Response Synthesizer",
            }

            comp_type = (
                "TOOL"
                if nid in ["vision_analyzer", "audio_transcriber", "calculator", "python_sandbox", "csv_analyzer", "retrieval"]
                else ("CONSENSUS" if nid == "model" and consensus_info.get("active") else "MODEL" if nid == "model" else "ORCHESTRATOR")
            )
            exec_status = state.get("execution_status")
            node_status = (
                "completed"
                if exec_status == "COMPLETED"
                else ("failed" if exec_status == "FAILED" or (exec_status and "TERMINATED" in exec_status) else "running")
            )
            nodes.append({
                "id": nid,
                "type": "customNode",
                "position": pos,
                "data": {
                    "label": label_map.get(nid, nid),
                    "status": node_status,
                    "component_type": comp_type,
                },
            })

        # Create React Flow Edges
        edges = [
            {"id": "e_intake_comp", "source": "intake", "target": "complexity", "animated": True},
            {"id": "e_comp_router", "source": "complexity", "target": "router", "animated": True},
        ]

        # Edges from router to tools or direct to model
        if tool_ids:
            for tid in tool_ids:
                edges.append({"id": f"e_router_{tid}", "source": "router", "target": tid, "animated": True})
                edges.append({"id": f"e_{tid}_model", "source": tid, "target": "model", "animated": True})
        else:
            edges.append({"id": "e_router_model", "source": "router", "target": "model", "animated": True})

        if has_verification:
            edges.append({"id": "e_model_verifier", "source": "model", "target": "verifier", "animated": True})
            if state.get("escalation_count", 0) > 0:
                edges.append({"id": "e_verifier_esc", "source": "verifier", "target": "escalation", "animated": True})
                edges.append({"id": "e_esc_model", "source": "escalation", "target": "model", "animated": True})
            edges.append({"id": "e_verifier_synth", "source": "verifier", "target": "synthesizer", "animated": True})
        else:
            edges.append({"id": "e_model_synth", "source": "model", "target": "synthesizer", "animated": True})

        return {"nodes": nodes, "edges": edges}


graph_executor = GraphExecutor()
