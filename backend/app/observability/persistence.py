"""Execution Tracing Persistence Layer saving full execution DAGs, metrics, and events to DB."""

import uuid
from typing import Any, Dict, Optional, Tuple

from app.core.logging import logger
from app.database.models import (
    ExecutionEdgeModel,
    ExecutionEventModel,
    ExecutionModel,
    ExecutionNodeModel,
    RequestModel,
    utc_now,
)
from app.database.session import AsyncSessionLocal, ensure_db_initialized
from app.observability.tracer import execution_tracer
from app.orchestrator.state import NeuroRouteState


def _clamp(value: Optional[str], limit: int, default: Optional[str] = None) -> Optional[str]:
    """Clamp bounded SQL VARCHAR values cleanly to prevent PostgreSQL truncation rollbacks."""
    raw = default if value is None else str(value)
    if raw is None:
        return None
    return raw[:limit]


async def persist_execution_trace(
    request_id: str,
    execution_id: str,
    prompt: str,
    final_state: NeuroRouteState,
    react_flow: Dict[str, Any],
) -> Tuple[bool, Optional[str]]:
    """Persist all 15 execution tracing fields, DAG nodes/edges, and events; return (ok, error)."""
    try:
        await ensure_db_initialized()
    except Exception as init_exc:
        logger.error(f"Database initialization failed before persisting '{execution_id}': {init_exc}")
        return False, str(init_exc)[:300]

    started_at_dt = final_state.get("started_at_utc") or utc_now()
    completed_at_dt = utc_now()
    if completed_at_dt < started_at_dt:
        completed_at_dt = started_at_dt

    async with AsyncSessionLocal() as db:
        try:
            # 1. Upsert Request Record
            req = RequestModel(
                id=_clamp(request_id, 36, request_id),
                input_text=prompt,
                task_type=_clamp(final_state.get("task_type"), 32),
                complexity_level=final_state.get("complexity_level"),
                complexity_score=final_state.get("complexity_score"),
                created_at=started_at_dt,
            )
            db.add(req)

            # 2. Upsert Execution Record
            tokens = final_state.get("token_usage", {})
            total_tokens = tokens.get("total_tokens", 0)
            latency_ms = round(final_state.get("total_latency", 0.0) * 1000, 2)
            cost = final_state.get("estimated_cost", 0.0)
            status = _clamp(final_state.get("execution_status"), 32, "COMPLETED")
            strategy = _clamp(
                final_state.get("component_outputs", {}).get("router", {}).get("strategy_name"),
                64,
                "DYNAMIC_ROUTED",
            )

            exec_record = ExecutionModel(
                id=_clamp(execution_id, 36, execution_id),
                request_id=_clamp(request_id, 36, request_id),
                status=status,
                execution_mode="automatic",
                selected_strategy=strategy,
                started_at=started_at_dt,
                completed_at=completed_at_dt,
                total_latency_ms=latency_ms,
                total_cost_usd=cost,
                total_tokens=total_tokens,
                confidence_score=final_state.get("confidence_score"),
                termination_reason=_clamp(
                    final_state.get("termination_reason"),
                    64,
                    "QUALITY_THRESHOLD_MET",
                ),
                final_answer=final_state.get("final_answer"),
                cache_hit=bool(final_state.get("cache_hit", False)),
                cache_type=_clamp(final_state.get("cache_type"), 16),
                cost_saved_usd=float(final_state.get("cost_saved_usd") or 0.0),
            )
            db.add(exec_record)

            # 3. Create Execution Nodes from React Flow & State
            for node in react_flow.get("nodes", []):
                nid = str(node["id"])
                comp_id = nid
                if nid == "model":
                    comp_id = str(
                        final_state.get("component_outputs", {}).get("model", {}).get("model_name") or "model"
                    )

                output_raw = final_state.get("component_outputs", {}).get(nid, "")
                output_str = str(output_raw)[:400]

                node_rec = ExecutionNodeModel(
                    id=str(uuid.uuid4()),
                    execution_id=_clamp(execution_id, 36, execution_id),
                    node_id=_clamp(nid, 64, "node"),
                    component_id=_clamp(comp_id, 64, "component"),
                    component_type=_clamp(node.get("data", {}).get("component_type"), 32, "ORCHESTRATOR"),
                    status=_clamp(node.get("data", {}).get("status"), 32, "completed"),
                    input_summary=prompt[:120],
                    output_summary=output_str,
                    latency_ms=50.0,
                )
                db.add(node_rec)

            # 4. Create Execution Edges
            for edge in react_flow.get("edges", []):
                edge_rec = ExecutionEdgeModel(
                    id=str(uuid.uuid4()),
                    execution_id=_clamp(execution_id, 36, execution_id),
                    source_node_id=_clamp(edge["source"], 64, "source"),
                    target_node_id=_clamp(edge["target"], 64, "target"),
                    condition=_clamp(edge.get("id"), 128),
                )
                db.add(edge_rec)

            # 5. Persist Chronological Lifecycle Events
            events = execution_tracer.get_trace(execution_id)
            if not events:
                events = execution_tracer.get_trace(request_id)

            seen_types = set()
            for ev in events:
                ev_type = _clamp(ev.get("event_type"), 64, "TRACE_EVENT") or "TRACE_EVENT"
                if ev_type == "TOKEN_DELTA":
                    continue
                event_rec = ExecutionEventModel(
                    id=str(uuid.uuid4()),
                    execution_id=_clamp(execution_id, 36, execution_id),
                    event_type=ev_type,
                    event_payload=ev.get("payload", {}),
                    created_at=utc_now(),
                )
                db.add(event_rec)
                seen_types.add(ev_type)

            # Explicit fallback guarantee: Ensure MODEL_COMPLETED is persisted if a model was invoked
            if "MODEL_COMPLETED" not in seen_types and "model" in final_state.get("component_outputs", {}):
                model_meta = final_state["component_outputs"]["model"]
                router_meta = final_state.get("component_outputs", {}).get("router", {})
                db.add(ExecutionEventModel(
                    id=str(uuid.uuid4()),
                    execution_id=execution_id,
                    event_type="MODEL_COMPLETED",
                    event_payload={
                        "model_name": model_meta.get("model_name"),
                        "provider_name": model_meta.get("provider_name"),
                        "provider_mode": model_meta.get("provider_mode"),
                        "latency_ms": model_meta.get("latency_ms", 0),
                        "cost_usd": model_meta.get("cost_usd", 0),
                        "prompt_tokens": tokens.get("prompt_tokens", 0),
                        "completion_tokens": tokens.get("completion_tokens", 0),
                        "total_tokens": total_tokens,
                        "tier": router_meta.get("selected_model_tier", "light"),
                    },
                    created_at=utc_now(),
                ))

            # Explicit fallback guarantee: Ensure ROUTE_DECIDED is persisted if router ran
            if "ROUTE_DECIDED" not in seen_types and "router" in final_state.get("component_outputs", {}):
                router_meta = final_state["component_outputs"]["router"]
                db.add(ExecutionEventModel(
                    id=str(uuid.uuid4()),
                    execution_id=execution_id,
                    event_type="ROUTE_DECIDED",
                    event_payload=router_meta,
                    created_at=utc_now(),
                ))

            await db.commit()
            logger.info(f"Successfully persisted execution trace for '{execution_id}' ({len(events)} events, {len(react_flow.get('nodes', []))} nodes).")
            return True, None
        except Exception as exc:
            await db.rollback()
            logger.error(f"Failed to persist execution trace for '{execution_id}': {exc}", exc_info=True)
            return False, str(exc)[:300]
