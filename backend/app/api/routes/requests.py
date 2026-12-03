"""API Routes for Request Intake and Real-Time Inference Streaming."""

import asyncio
import json
import uuid
from typing import Any, Dict, List, Mapping, Optional

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import get_db
from app.observability.tracer import execution_tracer
from app.orchestrator.graph_executor import graph_executor

router = APIRouter(prefix="", tags=["Inference & Requests"])


class CreateInferenceRequest(BaseModel):
    """Payload schema for submitting a synchronous or streamed inference request."""

    prompt: str = Field(..., description="User prompt or instructions")
    attachments: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    constraints: Optional[Dict[str, Any]] = None
    session_id: Optional[str] = None
    conversation_history: Optional[List[Dict[str, Any]]] = None


class ExecutionResponse(BaseModel):
    """Structured inference response including DAG topology and telemetry."""

    request_id: str
    execution_id: str
    status: str
    task_type: str
    complexity_level: int
    complexity_score: float
    selected_components: List[str]
    total_latency: float
    total_tokens: int
    estimated_cost: float
    confidence_score: float
    final_answer: Optional[str]
    termination_reason: Optional[str]
    execution_graph: Dict[str, Any]
    provider_mode: Optional[str] = "live"
    auth_notice: Optional[str] = None
    fallback_triggered: bool = False
    intended_model: Optional[str] = None
    fallback_reason: Optional[str] = None
    session_id: Optional[str] = None
    memory_turn_count: int = 0
    memory_compacted: bool = False
    cache_hit: bool = False
    cache_type: Optional[str] = None
    cache_similarity: Optional[float] = None
    cost_saved_usd: float = 0.0
    consensus_result: Optional[Dict[str, Any]] = None
    redaction_telemetry: Optional[Dict[str, Any]] = None
    persisted: bool = True
    persistence_error: Optional[str] = None


def _build_execution_response(state: Mapping[str, Any]) -> ExecutionResponse:
    """Convert raw orchestrator state dictionary into a typed ExecutionResponse."""
    tokens = state.get("token_usage", {})
    total_tokens = tokens.get("total_tokens", 0)
    exec_id = state.get("execution_id", state["request_id"])

    return ExecutionResponse(
        request_id=state["request_id"],
        execution_id=exec_id,
        status=state.get("execution_status", "COMPLETED"),
        task_type=state.get("task_type", "factual"),
        complexity_level=state.get("complexity_level", 1),
        complexity_score=state.get("complexity_score", 0.1),
        selected_components=state.get("selected_components", []),
        total_latency=state.get("total_latency", 0.0),
        total_tokens=total_tokens,
        estimated_cost=state.get("estimated_cost", 0.0),
        confidence_score=state.get("confidence_score", 0.95),
        final_answer=state.get("final_answer"),
        termination_reason=state.get("termination_reason"),
        execution_graph=state.get("execution_graph", {}),
        provider_mode=state.get("provider_mode", "live"),
        auth_notice=state.get("auth_notice"),
        fallback_triggered=bool(state.get("fallback_triggered", False)),
        intended_model=state.get("intended_model"),
        fallback_reason=state.get("fallback_reason"),
        session_id=state.get("session_id"),
        memory_turn_count=int(state.get("memory_turn_count") or 0),
        memory_compacted=bool(state.get("memory_compacted", False)),
        cache_hit=bool(state.get("cache_hit", False)),
        cache_type=state.get("cache_type"),
        cache_similarity=state.get("cache_similarity"),
        cost_saved_usd=float(state.get("cost_saved_usd") or 0.0),
        consensus_result=state.get("consensus_result"),
        redaction_telemetry=state.get("redaction_telemetry"),
        persisted=bool(state.get("persisted", True)),
        persistence_error=state.get("persistence_error"),
    )


@router.post(
    "/requests",
    response_model=ExecutionResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Submit Inference Request",
    description="Submits prompt and attachments, dynamically compiles LangGraph DAG, executes components, and returns final answer.",
)
async def create_request(
    body: CreateInferenceRequest,
    db: AsyncSession = Depends(get_db),
) -> ExecutionResponse:
    state = await graph_executor.execute(
        prompt=body.prompt,
        attachments=body.attachments,
        constraints=body.constraints,
        db_session=db,
        session_id=body.session_id,
        conversation_history=body.conversation_history,
    )
    return _build_execution_response(state)


@router.post(
    "/requests/stream",
    summary="Stream Inference Request (Real-Time SSE Nodes + Token Deltas)",
    description="Streams LangGraph lifecycle events and token deltas over SSE, cancelling backend asyncio task cleanly on client disconnect.",
)
async def create_request_stream(
    body: CreateInferenceRequest,
    request: Request,
):
    execution_id = str(uuid.uuid4())

    async def event_generator():
        exec_task = asyncio.create_task(
            graph_executor.execute(
                prompt=body.prompt,
                attachments=body.attachments,
                constraints=body.constraints,
                execution_id=execution_id,
                stream_tokens=True,
                session_id=body.session_id,
                conversation_history=body.conversation_history,
            )
        )
        queue_iter = execution_tracer.stream_events(execution_id, heartbeat_interval=0.25)
        try:
            async for chunk in queue_iter:
                if await request.is_disconnected():
                    if not exec_task.done():
                        exec_task.cancel()
                    break
                if chunk.startswith(": ping"):
                    if exec_task.done():
                        break
                    continue
                yield chunk
                if (
                    "event: EXECUTION_COMPLETED" in chunk
                    or "event: EXECUTION_FAILED" in chunk
                    or "event: EXECUTION_CANCELLED" in chunk
                ):
                    break

            if await request.is_disconnected():
                if not exec_task.done():
                    exec_task.cancel()
                return

            state = await exec_task
            resp = _build_execution_response(state)
            yield f"event: FINAL_PAYLOAD\ndata: {resp.model_dump_json()}\n\n"
        except asyncio.CancelledError:
            if not exec_task.done():
                exec_task.cancel()
            raise
        except Exception as exc:
            err_payload = json.dumps({"error": str(exc)})
            yield f"event: EXECUTION_FAILED\ndata: {err_payload}\n\n"
        finally:
            await queue_iter.aclose()

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
