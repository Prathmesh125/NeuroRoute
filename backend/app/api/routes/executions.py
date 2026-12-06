"""API Routes for Execution History, Observability Traces, Graphs, and Feedback."""

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.database.models import ExecutionEventModel, ExecutionModel
from app.database.session import (
    ensure_db_initialized,
    get_db,
    is_db_connectivity_error,
    raise_db_unavailable,
)
from app.observability.tracer import execution_tracer
from app.routing.bandit_router import bandit_router

router = APIRouter(prefix="", tags=["Executions & Traces"])


@router.get(
    "/executions",
    summary="List Historical Executions",
    description="Retrieve paginated execution history with optional filtering by status or mode.",
)
async def list_executions(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: AsyncSession = Depends(get_db),
):
    stmt = (
        select(ExecutionModel)
        .options(selectinload(ExecutionModel.request))
        .order_by(desc(ExecutionModel.started_at))
        .offset(offset)
        .limit(limit)
    )
    if status_filter:
        stmt = stmt.where(ExecutionModel.status == status_filter.upper())

    try:
        await ensure_db_initialized()
        res = await db.execute(stmt)
        records = res.scalars().all()

        count_stmt = select(func.count(ExecutionModel.id))
        if status_filter:
            count_stmt = count_stmt.where(ExecutionModel.status == status_filter.upper())
        total_count = (await db.execute(count_stmt)).scalar() or 0
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="listing execution history")
        raise

    return {
        "total": total_count,
        "limit": limit,
        "offset": offset,
        "executions": [
            {
                "execution_id": e.id,
                "request_id": e.request_id,
                "status": e.status,
                "prompt_snippet": (e.request.input_text[:80] + "...") if e.request and e.request.input_text else "",
                "task_type": e.request.task_type if e.request else "unknown",
                "complexity_level": e.request.complexity_level if e.request else 1,
                "strategy": e.selected_strategy,
                "latency_ms": e.total_latency_ms,
                "cost_usd": e.total_cost_usd,
                "tokens": e.total_tokens,
                "confidence": e.confidence_score,
                "started_at": e.started_at.isoformat() if e.started_at else None,
                "completed_at": e.completed_at.isoformat() if e.completed_at else None,
            }
            for e in records
        ],
    }


class VerifyExecutionsRequest(BaseModel):
    execution_ids: List[str] = Field(default_factory=list, max_length=100)


@router.post(
    "/executions/verify",
    summary="Verify Execution IDs in Database",
    description="Check which execution IDs are persisted in the backing database so clients can detect local-only unsaved turns.",
)
async def verify_executions(
    payload: VerifyExecutionsRequest,
    db: AsyncSession = Depends(get_db),
):
    unique_ids = list(dict.fromkeys(eid.strip() for eid in payload.execution_ids if eid and eid.strip()))[:100]
    if not unique_ids:
        return {"existing_ids": [], "missing_ids": []}
    try:
        await ensure_db_initialized()
        res = await db.execute(select(ExecutionModel.id).where(ExecutionModel.id.in_(unique_ids)))
        found = set(res.scalars().all())
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="verifying execution history")
        raise

    return {
        "existing_ids": [eid for eid in unique_ids if eid in found],
        "missing_ids": [eid for eid in unique_ids if eid not in found],
    }


@router.get(
    "/executions/{execution_id}",
    summary="Get Complete Execution Trace (15 PRD Fields)",
    description="Fetch execution details capturing all 15 PRD observability fields.",
)
async def get_execution(execution_id: str, db: AsyncSession = Depends(get_db)):
    stmt = (
        select(ExecutionModel)
        .options(
            selectinload(ExecutionModel.request),
            selectinload(ExecutionModel.nodes),
            selectinload(ExecutionModel.events),
        )
        .where(ExecutionModel.id == execution_id)
    )
    try:
        await ensure_db_initialized()
        res = await db.execute(stmt)
        execution = res.scalar_one_or_none()
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="loading execution details")
        raise
    if not execution:
        raise HTTPException(status_code=404, detail="Execution not found.")

    model_calls = []
    tool_calls = []
    complexity_info = {}
    routing_info = {}
    confidence_info = {}
    verification_info = {}
    escalation_info = {}
    fallback_info = {}
    security_firewall_info = None

    for ev in execution.events:
        etype = ev.event_type
        payload = ev.event_payload or {}
        if etype == "COMPLEXITY_ESTIMATED":
            complexity_info = payload
        elif etype == "ROUTE_DECIDED":
            routing_info = payload
        elif etype == "MODEL_COMPLETED":
            model_calls.append(payload)
        elif etype == "MODEL_FALLBACK":
            fallback_info = payload
        elif etype == "TOOL_COMPLETED":
            tool_calls.append(payload)
        elif etype == "CONFIDENCE_EVALUATED":
            confidence_info = payload
        elif etype == "VERIFICATION_EVALUATED":
            verification_info = payload
        elif etype == "ESCALATION_TRIGGERED":
            escalation_info = payload
        elif etype == "SECURITY_FIREWALL":
            security_firewall_info = payload

    component_latencies = {n.node_id: n.latency_ms for n in execution.nodes}
    req = execution.request
    prompt_text = req.input_text if req and req.input_text else ""

    resolved_model_name = ""
    resolved_provider = ""
    resolved_provider_mode = ""

    if model_calls:
        first_call = model_calls[0]
        resolved_model_name = first_call.get("model_name", "")
        resolved_provider = first_call.get("provider_name", "")
        resolved_provider_mode = first_call.get("provider_mode", "")

    if not resolved_model_name:
        for n in execution.nodes:
            cid = n.component_id or ""
            out = n.output_summary or ""
            if "gpt-oss-20b" in cid or "gpt-oss-20b" in out:
                resolved_model_name = "openai/gpt-oss-20b"
                resolved_provider = "groq"
                resolved_provider_mode = "live_groq_lpu"
                break
            elif "gpt-oss-120b" in cid or "gpt-oss-120b" in out:
                resolved_model_name = "openai/gpt-oss-120b"
                resolved_provider = "groq"
                resolved_provider_mode = "live_groq_lpu"
                break
            elif "gemini-pro" in cid or "gemini-pro" in out:
                resolved_model_name = "gemini-pro-latest"
                resolved_provider = "google"
                resolved_provider_mode = "live_gemini"
                break
            elif "gemini-3.1" in cid or "gemini-3.1" in out:
                resolved_model_name = "gemini-3.1-flash-lite"
                resolved_provider = "google"
                resolved_provider_mode = "live_gemini"
                break
            elif "gemini" in cid or "gemini" in out:
                resolved_model_name = "gemini-3.5-flash"
                resolved_provider = "google"
                resolved_provider_mode = "live_gemini"
                break

    if not resolved_model_name:
        sel_id = routing_info.get("selected_model_id")
        if sel_id:
            resolved_model_name = sel_id
            if "gpt-oss" in sel_id or "groq" in sel_id:
                resolved_provider = "groq"
                resolved_provider_mode = "live_groq_lpu"
            else:
                resolved_provider = "google"
                resolved_provider_mode = "live_gemini"

    strat_upper = (execution.selected_strategy or "").upper()
    comp_lvl = req.complexity_level if req else 1
    if not resolved_model_name or resolved_model_name in ["standard", "light", "advanced", "model"]:
        if strat_upper in ["LIGHTWEIGHT_FACTUAL", "DETERMINISTIC_MATH_TOOL"] or comp_lvl == 1:
            resolved_model_name = "openai/gpt-oss-20b"
            resolved_provider = "groq"
            resolved_provider_mode = "live_groq_lpu"
        elif strat_upper in ["MULTI_STAGE_SYNTHESIS_AND_VERIFICATION", "ADVANCED_MATH_VERIFICATION"] or comp_lvl >= 4:
            resolved_model_name = "gemini-pro-latest"
            resolved_provider = "google"
            resolved_provider_mode = "live_gemini"
        else:
            resolved_model_name = "gemini-3.5-flash"
            resolved_provider = "google"
            resolved_provider_mode = "live_gemini"

    if not resolved_provider:
        if "gpt-oss" in resolved_model_name or "groq" in resolved_model_name:
            resolved_provider = "groq"
            resolved_provider_mode = "live_groq_lpu"
        else:
            resolved_provider = "google"
            resolved_provider_mode = "live_gemini"

    calc_input_tokens = sum(mc.get("prompt_tokens", 0) for mc in model_calls)
    calc_output_tokens = sum(mc.get("completion_tokens", 0) for mc in model_calls)
    if calc_input_tokens == 0 and calc_output_tokens == 0:
        calc_input_tokens = int(execution.total_tokens * 0.4)
        calc_output_tokens = int(execution.total_tokens * 0.6)

    return {
        "request_id": execution.request_id,
        "execution_id": execution.id,
        "prompt": prompt_text,
        "model_name": resolved_model_name,
        "provider": resolved_provider,
        "provider_mode": resolved_provider_mode,
        "complexity_classification": {
            "level": req.complexity_level if req else complexity_info.get("complexity_level", 1),
            "score": req.complexity_score if req else complexity_info.get("complexity_score", 0.1),
            "task_type": req.task_type if req else complexity_info.get("task_type", "factual"),
        },
        "routing_decision": {
            "strategy": execution.selected_strategy,
            "explanation": routing_info.get("reasoning") or (
                f"Classified as Level {req.complexity_level if req else 1} query. "
                f"Routed to {resolved_model_name} via {resolved_provider.upper()} based on SLA and cost constraints."
            ),
        },
        "selected_components": [
            (resolved_model_name if n.component_id == "model" else n.component_id)
            for n in execution.nodes
        ],
        "model_calls": model_calls,
        "tool_calls": tool_calls,
        "input_tokens": calc_input_tokens,
        "output_tokens": calc_output_tokens,
        "total_tokens": execution.total_tokens,
        "component_latency": component_latencies,
        "total_latency_ms": execution.total_latency_ms,
        "estimated_cost_usd": execution.total_cost_usd,
        "confidence": {
            "score": execution.confidence_score,
            "details": confidence_info,
        },
        "verification": verification_info or {"status": "PASSED", "evaluations": {}},
        "escalation": escalation_info or {"escalated": False, "attempts": 0},
        "final_result": execution.final_answer,
        "termination_reason": execution.termination_reason or "QUALITY_THRESHOLD_MET",
        "redaction_telemetry": security_firewall_info,
        "fallback_triggered": bool(fallback_info),
        "intended_model": fallback_info.get("intended_model"),
        "fallback_reason": fallback_info.get("reason"),
        "status": execution.status,
        "completed_at": execution.completed_at.isoformat() if execution.completed_at else None,
    }


@router.get(
    "/executions/{execution_id}/trace",
    summary="Get Chronological Event Trace",
    description="Returns full in-memory or persisted chronological lifecycle events for an execution.",
)
async def get_execution_trace(execution_id: str, db: AsyncSession = Depends(get_db)):
    mem_trace = execution_tracer.get_trace(execution_id)
    if mem_trace:
        return {"execution_id": execution_id, "source": "memory", "event_count": len(mem_trace), "events": mem_trace}

    stmt = (
        select(ExecutionEventModel)
        .where(ExecutionEventModel.execution_id == execution_id)
        .order_by(ExecutionEventModel.created_at)
    )
    try:
        await ensure_db_initialized()
        res = await db.execute(stmt)
        db_events = res.scalars().all()
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="loading execution trace events")
        raise
    if not db_events:
        raise HTTPException(status_code=404, detail="Execution events not found.")

    return {
        "execution_id": execution_id,
        "source": "database",
        "event_count": len(db_events),
        "events": [
            {
                "event_type": e.event_type,
                "payload": e.event_payload,
                "timestamp": e.created_at.isoformat(),
            }
            for e in db_events
        ],
    }


@router.get(
    "/executions/{execution_id}/stream",
    summary="Stream Live Execution Events (SSE)",
    description="Subscribes to real-time Server-Sent Events (SSE) broadcasting node execution and state transitions as they occur.",
)
async def stream_execution_events(execution_id: str):
    """Streams live Server-Sent Events (SSE) for the specified execution ID."""
    return StreamingResponse(
        execution_tracer.stream_events(execution_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get(
    "/executions/{execution_id}/graph",
    summary="Get React Flow Graph Topology",
    description="Returns React Flow nodes and edges representing the executed DAG with coordinates, execution context, and node telemetry.",
)
async def get_execution_graph(execution_id: str, db: AsyncSession = Depends(get_db)):
    try:
        await ensure_db_initialized()
        if execution_id == "latest":
            stmt_exec = (
                select(ExecutionModel)
                .options(
                    selectinload(ExecutionModel.request),
                    selectinload(ExecutionModel.nodes),
                    selectinload(ExecutionModel.edges),
                )
                .order_by(desc(ExecutionModel.started_at))
                .limit(1)
            )
            res_exec = await db.execute(stmt_exec)
            execution = res_exec.scalar_one_or_none()
        else:
            stmt_exec = (
                select(ExecutionModel)
                .options(
                    selectinload(ExecutionModel.request),
                    selectinload(ExecutionModel.nodes),
                    selectinload(ExecutionModel.edges),
                )
                .where(ExecutionModel.id == execution_id)
            )
            res_exec = await db.execute(stmt_exec)
            execution = res_exec.scalar_one_or_none()
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="loading execution graph")
        raise

    if not execution:
        raise HTTPException(status_code=404, detail="Execution not found.")

    nodes_db = execution.nodes or []
    edges_db = execution.edges or []

    NODE_COORDINATES = {
        "intake": {"x": 280, "y": 20},
        "complexity": {"x": 280, "y": 140},
        "router": {"x": 280, "y": 260},
        "vision_analyzer": {"x": 15, "y": 380},
        "calculator": {"x": 115, "y": 380},
        "python_sandbox": {"x": 225, "y": 380},
        "csv_analyzer": {"x": 335, "y": 380},
        "retrieval": {"x": 445, "y": 380},
        "audio_transcriber": {"x": 545, "y": 380},
        "model": {"x": 280, "y": 500},
        "verifier": {"x": 280, "y": 620},
        "escalation": {"x": 480, "y": 620},
        "synthesizer": {"x": 280, "y": 740},
    }

    nodes = [
        {
            "id": n.node_id,
            "type": "customNode",
            "position": NODE_COORDINATES.get(n.node_id, {"x": 280, "y": 200 + idx * 110}),
            "data": {
                "label": n.node_id.replace("_", " ").title(),
                "node_id": n.node_id,
                "component_id": n.component_id,
                "component_type": n.component_type,
                "status": n.status,
                "latency_ms": n.latency_ms,
                "input_summary": n.input_summary,
                "output_summary": n.output_summary,
                "input_tokens": n.input_tokens,
                "output_tokens": n.output_tokens,
                "cost_usd": n.cost_usd,
                "error_message": n.error_message,
            },
        }
        for idx, n in enumerate(nodes_db)
    ]

    edges = [
        {
            "id": f"{e.source_node_id}->{e.target_node_id}",
            "source": e.source_node_id,
            "target": e.target_node_id,
            "animated": True,
            "style": {"stroke": "#ff7a00", "strokeWidth": 2},
        }
        for e in edges_db
    ]

    return {
        "execution_id": execution.id,
        "execution": {
            "request_id": execution.request_id,
            "prompt": execution.request.input_text if execution.request else "",
            "task_type": execution.request.task_type if execution.request else "factual",
            "complexity_level": execution.request.complexity_level if execution.request else 1,
            "strategy": execution.selected_strategy or "DYNAMIC",
            "status": execution.status,
            "total_latency_ms": execution.total_latency_ms,
            "total_cost_usd": execution.total_cost_usd,
            "confidence_score": execution.confidence_score or 0.95,
            "total_tokens": execution.total_tokens,
            "started_at": execution.started_at.isoformat() if execution.started_at else None,
            "final_answer": execution.final_answer,
        },
        "nodes": nodes,
        "edges": edges,
        "count": len(nodes),
    }


class ExecutionFeedbackRequest(BaseModel):
    rating: int = Field(..., description="Human feedback vote: +1 (accurate/helpful) or -1 (poor route/answer)")
    comment: Optional[str] = Field(default=None, max_length=1000)


@router.post(
    "/executions/{execution_id}/feedback",
    summary="Submit Human-in-the-Loop Execution Feedback",
    description="Record 👍 (+1) or 👎 (-1) feedback for an execution and update Contextual Thompson Sampling bandit posteriors.",
)
async def submit_execution_feedback(
    execution_id: str,
    payload: ExecutionFeedbackRequest,
    db: AsyncSession = Depends(get_db),
):
    if payload.rating not in (1, -1):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="rating must be +1 or -1.",
        )

    stmt = (
        select(ExecutionModel)
        .options(selectinload(ExecutionModel.request), selectinload(ExecutionModel.events))
        .where(ExecutionModel.id == execution_id)
    )
    try:
        await ensure_db_initialized()
        execution = (await db.execute(stmt)).scalar_one_or_none()
        if not execution:
            raise HTTPException(status_code=404, detail="Execution not found.")

        model_id = "gemini-3.5-flash"
        provider = "google"
        for ev in execution.events or []:
            ev_p = ev.event_payload or {}
            if ev.event_type == "MODEL_COMPLETED" and ev_p.get("model_name"):
                model_id = str(ev_p["model_name"])
                provider = str(ev_p.get("provider") or ("groq" if "groq" in model_id or "oss-" in model_id else "google"))
                break
            if ev.event_type == "ROUTE_DECIDED" and ev_p.get("selected_model_id"):
                model_id = str(ev_p["selected_model_id"])
                provider = "groq" if "groq" in model_id or "oss-" in model_id else "google"

        req = execution.request
        return await bandit_router.record_feedback(
            db,
            execution_id=execution_id,
            task_type=req.task_type if req else "factual",
            complexity_level=req.complexity_level if req else 1,
            complexity_score=req.complexity_score if req else 0.1,
            model_id=model_id,
            provider=provider,
            cost_usd=float(execution.total_cost_usd or 0.0),
            latency_ms=float(execution.total_latency_ms or 0.0),
            confidence_score=float(execution.confidence_score or 0.0),
            rating=payload.rating,
            comment=payload.comment,
        )
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="recording execution feedback")
        raise
