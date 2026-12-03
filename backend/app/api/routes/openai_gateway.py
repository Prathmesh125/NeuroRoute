"""OpenAI-Compatible Inference Router Gateway (/v1/chat/completions & /v1/models)."""

import asyncio
import json
import time
import uuid
from typing import Any, Dict, List, Mapping, Optional, Tuple

from fastapi import APIRouter, Header, HTTPException, Request, status
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from app.core.config import settings
from app.observability.tracer import execution_tracer
from app.orchestrator.graph_executor import graph_executor
from app.providers.registry import registry

router = APIRouter(tags=["OpenAI-Compatible Gateway"])


class OpenAIChatCompletionRequest(BaseModel):
    """OpenAI-compatible /v1/chat/completions request schema."""

    model: str = Field(default="neuroroute-auto", description="Virtual alias (neuroroute-auto/fast/google/groq) or model ID")
    messages: List[Dict[str, Any]] = Field(..., min_length=1, description="OpenAI chat messages array")
    temperature: Optional[float] = Field(default=0.7, ge=0.0, le=2.0)
    max_tokens: Optional[int] = Field(default=None, ge=1)
    stream: bool = Field(default=False)
    user: Optional[str] = Field(default=None, description="Optional user/session identifier")


def _verify_gateway_auth(authorization: Optional[str]) -> None:
    """Enforce Bearer token if NEUROROUTE_GATEWAY_KEY is configured."""
    expected = (settings.NEUROROUTE_GATEWAY_KEY or "").strip()
    if not expected:
        return
    token = ""
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    if token != expected:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "error": {
                    "message": "Invalid gateway API key provided.",
                    "type": "invalid_request_error",
                    "code": "invalid_api_key",
                }
            },
        )


def _translate_openai_messages(
    messages: List[Dict[str, Any]]
) -> Tuple[str, List[Dict[str, Any]], List[Dict[str, str]]]:
    """Convert OpenAI messages[] (text + multimodal content parts) into prompt, attachments, and history."""
    system_notes: List[str] = []
    history: List[Dict[str, str]] = []
    attachments: List[Dict[str, Any]] = []
    user_indices = [idx for idx, m in enumerate(messages) if str(m.get("role", "")).lower() == "user"]
    last_user_idx = user_indices[-1] if user_indices else len(messages) - 1

    final_prompt = ""
    for idx, msg in enumerate(messages):
        role = str(msg.get("role", "user")).lower()
        raw_content = msg.get("content", "")
        text_pieces: List[str] = []

        if isinstance(raw_content, str):
            text_pieces.append(raw_content)
        elif isinstance(raw_content, list):
            for part in raw_content:
                if not isinstance(part, dict):
                    continue
                ptype = part.get("type", "")
                if ptype == "text" and part.get("text"):
                    text_pieces.append(str(part["text"]))
                elif ptype == "image_url" and idx == last_user_idx:
                    img_obj = part.get("image_url") or {}
                    url = img_obj.get("url") if isinstance(img_obj, dict) else str(img_obj)
                    if url:
                        attachments.append({
                            "filename": f"gateway_image_{len(attachments)+1}.png",
                            "file_type": "image/png",
                            "content": url,
                        })
                elif ptype == "input_audio" and idx == last_user_idx:
                    aud_obj = part.get("input_audio") or {}
                    if isinstance(aud_obj, dict) and aud_obj.get("data"):
                        fmt = aud_obj.get("format", "wav")
                        attachments.append({
                            "filename": f"gateway_audio_{len(attachments)+1}.{fmt}",
                            "file_type": f"audio/{fmt}",
                            "content": f"data:audio/{fmt};base64,{aud_obj['data']}",
                        })

        joined = "\n".join(p for p in text_pieces if p).strip()
        if role == "system":
            if joined:
                system_notes.append(joined)
        elif idx == last_user_idx:
            final_prompt = joined
        elif role in ("user", "assistant") and joined:
            history.append({"role": role, "content": joined})

    if not final_prompt and attachments:
        final_prompt = "Analyze the attached media accurately."
    if system_notes:
        prefix = "[System Instructions: " + " | ".join(system_notes) + "]\n\n"
        final_prompt = prefix + final_prompt

    return final_prompt, attachments, history


def _map_model_alias_to_constraints(model_alias: str) -> Dict[str, Any]:
    """Translate virtual aliases and direct model IDs into AdaptiveRouter constraints."""
    m = (model_alias or "neuroroute-auto").strip().lower()
    constraints: Dict[str, Any] = {"mode": "automatic"}
    if m == "neuroroute-fast":
        constraints["max_latency_ms"] = 400.0
    elif m == "neuroroute-google":
        constraints["preferred_provider"] = "google"
    elif m == "neuroroute-groq":
        constraints["preferred_provider"] = "groq"
    elif m == "neuroroute-consensus":
        constraints["consensus_mode"] = True
    elif "lite" in m or "20b" in m:
        constraints["preferred_tier"] = "light"
        constraints["preferred_provider"] = "groq" if "20b" in m else "google"
    elif "3.6" in m or "pro" in m:
        constraints["preferred_tier"] = "advanced"
        constraints["preferred_provider"] = "google"
    elif "3.5-flash" in m:
        constraints["preferred_tier"] = "standard"
        constraints["preferred_provider"] = "google"
    elif "120b" in m:
        constraints["preferred_tier"] = "standard"
        constraints["preferred_provider"] = "groq"
    return constraints


def _build_gateway_headers(state: Mapping[str, Any], fallback_model: str) -> Dict[str, str]:
    """Build X-NeuroRoute-* telemetry headers for gateway responses."""
    model_meta = state.get("component_outputs", {}).get("model", {})
    actual_model = model_meta.get("model_name") or (
        state.get("selected_components", [None])[0] if state.get("selected_components") else None
    ) or fallback_model
    provider = model_meta.get("provider_name") or (
        "semantic_cache" if state.get("cache_hit") else "google" if "gemini" in str(actual_model) else "groq"
    )
    lvl = state.get("complexity_level", 1)
    ttype = state.get("task_type", "factual")
    score = float(state.get("complexity_score", 0.1))
    cost = float(state.get("estimated_cost", 0.0))
    lat_ms = round(float(state.get("total_latency", 0.0)) * 1000, 1)

    redaction = state.get("redaction_telemetry") or {}
    redacted_cnt = int(redaction.get("redacted_count") or 0)
    redacted_cats = ",".join(sorted((redaction.get("categories") or {}).keys()))

    return {
        "X-NeuroRoute-Model": str(actual_model),
        "X-NeuroRoute-Provider": str(provider),
        "X-NeuroRoute-Cost-USD": f"{cost:.6f}",
        "X-NeuroRoute-Complexity": f"Level {lvl} ({ttype}, score={score:.2f})",
        "X-NeuroRoute-Latency-Ms": str(lat_ms),
        "X-NeuroRoute-Cache-Hit": "true" if state.get("cache_hit") else "false",
        "X-NeuroRoute-Execution-Id": str(state.get("execution_id") or ""),
        "X-NeuroRoute-Redacted-Count": str(redacted_cnt),
        "X-NeuroRoute-Redacted-Categories": redacted_cats or "none",
    }


@router.get(
    "/models",
    summary="List OpenAI-Compatible Models & Virtual Router Aliases",
)
async def list_openai_models(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    _verify_gateway_auth(authorization)
    now_ts = int(time.time())
    virtual = [
        {"id": "neuroroute-auto", "object": "model", "created": now_ts, "owned_by": "neuroroute-ai"},
        {"id": "neuroroute-fast", "object": "model", "created": now_ts, "owned_by": "neuroroute-ai"},
        {"id": "neuroroute-google", "object": "model", "created": now_ts, "owned_by": "neuroroute-ai"},
        {"id": "neuroroute-groq", "object": "model", "created": now_ts, "owned_by": "neuroroute-ai"},
        {"id": "neuroroute-consensus", "object": "model", "created": now_ts, "owned_by": "neuroroute-ai"},
    ]
    physical = [
        {
            "id": m.model_id,
            "object": "model",
            "created": now_ts,
            "owned_by": m.provider,
        }
        for m in registry.list_models()
    ]
    return {"object": "list", "data": virtual + physical}


@router.post(
    "/chat/completions",
    summary="OpenAI-Compatible Adaptive Chat Completions Gateway",
    description="Drop-in replacement for OpenAI /v1/chat/completions supporting 'neuroroute-auto', SSE streaming chunks, and X-NeuroRoute-* telemetry headers.",
)
async def chat_completions(
    body: OpenAIChatCompletionRequest,
    request: Request,
    authorization: Optional[str] = Header(default=None),
):
    _verify_gateway_auth(authorization)
    prompt, attachments, history = _translate_openai_messages(body.messages)
    constraints = _map_model_alias_to_constraints(body.model)
    completion_id = f"chatcmpl-{uuid.uuid4().hex[:20]}"
    created_ts = int(time.time())

    if not body.stream:
        state = await graph_executor.execute(
            prompt=prompt,
            attachments=attachments,
            constraints=constraints,
            session_id=body.user,
            conversation_history=history or None,
        )
        headers = _build_gateway_headers(state, body.model)
        tokens = state.get("token_usage", {})
        payload = {
            "id": completion_id,
            "object": "chat.completion",
            "created": created_ts,
            "model": headers["X-NeuroRoute-Model"],
            "choices": [
                {
                    "index": 0,
                    "message": {
                        "role": "assistant",
                        "content": state.get("final_answer") or "",
                    },
                    "finish_reason": "stop",
                }
            ],
            "usage": {
                "prompt_tokens": int(tokens.get("prompt_tokens", 0)),
                "completion_tokens": int(tokens.get("completion_tokens", 0)),
                "total_tokens": int(tokens.get("total_tokens", 0)),
            },
            "neuroroute_meta": {
                "execution_id": state.get("execution_id"),
                "complexity_level": state.get("complexity_level"),
                "task_type": state.get("task_type"),
                "confidence_score": state.get("confidence_score"),
                "estimated_cost_usd": state.get("estimated_cost", 0.0),
                "cache_hit": bool(state.get("cache_hit", False)),
            },
        }
        return JSONResponse(content=payload, headers=headers)

    execution_id = str(uuid.uuid4())

    async def openai_sse_stream():
        exec_task = asyncio.create_task(
            graph_executor.execute(
                prompt=prompt,
                attachments=attachments,
                constraints=constraints,
                execution_id=execution_id,
                stream_tokens=True,
                session_id=body.user,
                conversation_history=history or None,
            )
        )
        queue_iter = execution_tracer.stream_events(execution_id, heartbeat_interval=0.25)
        streamed_model = body.model
        try:
            async for raw_frame in queue_iter:
                if await request.is_disconnected():
                    if not exec_task.done():
                        exec_task.cancel()
                    return
                if raw_frame.startswith(": ping"):
                    if exec_task.done():
                        break
                    continue
                ev_type = None
                ev_data = None
                for line in raw_frame.splitlines():
                    if line.startswith("event:"):
                        ev_type = line[6:].strip()
                    elif line.startswith("data:"):
                        ev_data = line[5:].strip()
                if not ev_data:
                    continue
                parsed = json.loads(ev_data)
                p = parsed.get("payload", {})
                if ev_type == "ROUTE_DECIDED" and p.get("selected_model_id"):
                    streamed_model = p["selected_model_id"]
                elif ev_type == "TOKEN_DELTA" and p.get("delta"):
                    chunk_obj = {
                        "id": completion_id,
                        "object": "chat.completion.chunk",
                        "created": created_ts,
                        "model": streamed_model,
                        "choices": [{"index": 0, "delta": {"content": p["delta"]}, "finish_reason": None}],
                    }
                    yield f"data: {json.dumps(chunk_obj)}\n\n"
                elif ev_type in ("EXECUTION_COMPLETED", "EXECUTION_FAILED", "EXECUTION_CANCELLED"):
                    break

            if not await request.is_disconnected() and not exec_task.done():
                await exec_task

            final_chunk = {
                "id": completion_id,
                "object": "chat.completion.chunk",
                "created": created_ts,
                "model": streamed_model,
                "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
            }
            yield f"data: {json.dumps(final_chunk)}\n\n"
            yield "data: [DONE]\n\n"
        except asyncio.CancelledError:
            if not exec_task.done():
                exec_task.cancel()
            raise
        finally:
            await queue_iter.aclose()

    return StreamingResponse(
        openai_sse_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
            "X-NeuroRoute-Execution-Id": execution_id,
        },
    )
