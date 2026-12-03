"""Tests for Execution Observability, 15 PRD Tracing Fields, SSE Streaming, and Analytics."""

import pytest
from httpx import AsyncClient

from app.observability.tracer import execution_tracer


@pytest.mark.asyncio
async def test_execution_tracer_lifecycle():
    """Verify in-memory event recording and chronological retrieval."""
    exec_id = "test-exec-123"
    execution_tracer.clear_trace(exec_id)

    # 1. Record events
    ev1 = execution_tracer.record_event(
        execution_id=exec_id,
        event_type="NODE_STARTED",
        payload={"node": "intake"},
    )
    ev2 = execution_tracer.record_event(
        execution_id=exec_id,
        event_type="TOOL_COMPLETED",
        payload={"tool_id": "calculator", "result": 42},
    )

    assert ev1["event_type"] == "NODE_STARTED"
    assert ev2["event_type"] == "TOOL_COMPLETED"

    # 2. Retrieve trace
    trace = execution_tracer.get_trace(exec_id)
    assert len(trace) == 2
    assert trace[0]["event_type"] == "NODE_STARTED"
    assert trace[1]["event_type"] == "TOOL_COMPLETED"

    # 3. Clear trace
    execution_tracer.clear_trace(exec_id)
    assert len(execution_tracer.get_trace(exec_id)) == 0


@pytest.mark.asyncio
async def test_execution_tracer_sse_streaming():
    """Verify SSE generator yields properly formatted text/event-stream chunks and closes on terminal event."""
    exec_id = "test-exec-sse"
    execution_tracer.clear_trace(exec_id)

    stream = execution_tracer.stream_events(exec_id, heartbeat_interval=1.0)

    # Record terminal event
    execution_tracer.record_event(
        execution_id=exec_id,
        event_type="EXECUTION_COMPLETED",
        payload={"status": "COMPLETED"},
    )

    # First event chunk from generator
    chunk = await stream.asend(None)
    assert "event: EXECUTION_COMPLETED" in chunk
    assert "data: " in chunk

    # Generator should terminate
    with pytest.raises(StopAsyncIteration):
        await stream.asend(None)


@pytest.mark.asyncio
async def test_execution_api_15_prd_fields_and_analytics(client: AsyncClient):
    """Test full inference request and inspect all 15 PRD execution tracing fields."""
    # 1. Submit request
    payload = {
        "prompt": "Calculate compound interest on ₹50,000 at 7% for 2 years.",
        "attachments": [],
    }
    post_resp = await client.post("/api/v1/requests", json=payload)
    assert post_resp.status_code == 201
    post_data = post_resp.json()
    exec_id = post_data["execution_id"]
    req_id = post_data["request_id"]

    # 2. Fetch full execution record and verify ALL 15 PRD fields
    get_resp = await client.get(f"/api/v1/executions/{exec_id}")
    assert get_resp.status_code == 200
    trace = get_resp.json()

    # Field 1: Request ID
    assert trace["request_id"] == req_id
    assert trace["execution_id"] == exec_id
    # Field 2: Complexity Classification
    assert "complexity_classification" in trace
    assert trace["complexity_classification"]["level"] in [1, 2, 3, 4]
    # Field 3: Routing Decision
    assert "routing_decision" in trace
    assert trace["routing_decision"]["strategy"]
    # Field 4: Selected Components
    assert "selected_components" in trace
    assert isinstance(trace["selected_components"], list)
    # Field 5: Model Calls
    assert "model_calls" in trace
    assert isinstance(trace["model_calls"], list)
    # Field 6: Tool Calls
    assert "tool_calls" in trace
    assert isinstance(trace["tool_calls"], list)
    # Field 7: Input Tokens
    assert "input_tokens" in trace
    assert isinstance(trace["input_tokens"], int)
    # Field 8: Output Tokens
    assert "output_tokens" in trace
    assert isinstance(trace["output_tokens"], int)
    # Field 9: Component Latency
    assert "component_latency" in trace
    assert isinstance(trace["component_latency"], dict)
    # Field 10: Total Latency
    assert "total_latency_ms" in trace
    assert trace["total_latency_ms"] >= 0
    # Field 11: Estimated Cost
    assert "estimated_cost_usd" in trace
    assert trace["estimated_cost_usd"] >= 0
    # Field 12: Confidence
    assert "confidence" in trace
    assert "score" in trace["confidence"]
    # Field 13: Verification
    assert "verification" in trace
    # Field 14: Escalation
    assert "escalation" in trace
    # Field 15: Final Result & Termination Reason
    assert "final_result" in trace
    assert "termination_reason" in trace
    assert trace["final_result"] is not None

    # 3. List historical executions
    list_resp = await client.get("/api/v1/executions?limit=10")
    assert list_resp.status_code == 200
    list_data = list_resp.json()
    assert list_data["total"] >= 1
    assert len(list_data["executions"]) >= 1

    # 4. Get chronological event trace
    trace_resp = await client.get(f"/api/v1/executions/{exec_id}/trace")
    assert trace_resp.status_code == 200
    trace_data = trace_resp.json()
    assert trace_data["event_count"] >= 1

    # 5. Get execution graph topology with coordinates and enriched metadata
    graph_resp = await client.get(f"/api/v1/executions/{exec_id}/graph")
    assert graph_resp.status_code == 200
    graph_data = graph_resp.json()
    assert graph_data["execution_id"] == exec_id
    assert "execution" in graph_data
    assert graph_data["execution"]["prompt"] == "Calculate compound interest on ₹50,000 at 7% for 2 years."
    assert graph_data["execution"]["strategy"] is not None
    assert graph_data["count"] >= 1
    assert len(graph_data["nodes"]) >= 1
    # Verify hierarchical coordinates and data
    first_node = graph_data["nodes"][0]
    assert "position" in first_node
    assert "x" in first_node["position"] and "y" in first_node["position"]
    assert "data" in first_node
    assert "component_type" in first_node["data"]

    # Test latest shortcut
    latest_graph_resp = await client.get("/api/v1/executions/latest/graph")
    assert latest_graph_resp.status_code == 200
    latest_graph_data = latest_graph_resp.json()
    assert latest_graph_data["execution_id"] == exec_id
    assert latest_graph_data["execution"]["prompt"] == "Calculate compound interest on ₹50,000 at 7% for 2 years."

    # 6. Get global analytics summary
    analytics_resp = await client.get("/api/v1/analytics/summary")
    assert analytics_resp.status_code == 200
    analytics_data = analytics_resp.json()
    assert analytics_data["total_executions"] >= 1
    assert analytics_data["total_cost_usd"] >= 0
    assert analytics_data["avg_latency_ms"] >= 0
    assert "status_distribution" in analytics_data
    assert "latency_percentiles" in analytics_data
    assert "p50_ms" in analytics_data["latency_percentiles"]
    assert "buckets" in analytics_data["latency_percentiles"]
    assert len(analytics_data["latency_percentiles"]["buckets"]) == 6
    assert "pathway_efficiency" in analytics_data
    assert len(analytics_data["pathway_efficiency"]) >= 1
    assert "success_rate_pct" in analytics_data


@pytest.mark.asyncio
async def test_streaming_endpoint_sse_and_final_payload(client):
    """Verify POST /api/v1/requests/stream emits ordered lifecycle events, TOKEN_DELTA chunks, and FINAL_PAYLOAD."""
    event_types = []
    final_payload = None
    tokens_received = []

    async with client.stream(
        "POST",
        "/api/v1/requests/stream",
        json={"prompt": "What is the capital of Japan?", "constraints": {"mode": "automatic", "bypass_cache": True}},
    ) as resp:
        assert resp.status_code == 200
        assert "text/event-stream" in resp.headers.get("content-type", "")
        buffer = ""
        async for chunk in resp.aiter_text():
            buffer += chunk
            while "\n\n" in buffer:
                frame, buffer = buffer.split("\n\n", 1)
                ev_name = None
                ev_data = None
                for line in frame.splitlines():
                    if line.startswith("event:"):
                        ev_name = line[6:].strip()
                    elif line.startswith("data:"):
                        ev_data = line[5:].strip()
                if ev_name and ev_data:
                    import json as _json
                    parsed = _json.loads(ev_data)
                    event_types.append(ev_name)
                    if ev_name == "TOKEN_DELTA":
                        tokens_received.append(parsed.get("payload", {}).get("delta", ""))
                    elif ev_name == "FINAL_PAYLOAD":
                        final_payload = parsed

    assert "EXECUTION_STARTED" in event_types
    assert "COMPLEXITY_ESTIMATED" in event_types
    assert "ROUTE_DECIDED" in event_types
    assert "MODEL_STARTED" in event_types
    assert "TOKEN_DELTA" in event_types
    assert len(tokens_received) >= 1
    assert "FINAL_PAYLOAD" in event_types
    assert final_payload is not None
    assert final_payload["status"] == "COMPLETED"
    assert final_payload["final_answer"]


@pytest.mark.asyncio
async def test_openai_compatible_gateway_json_and_streaming(
    client: AsyncClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify /v1/models and /v1/chat/completions support OpenAI format, streaming chunks, and X-NeuroRoute headers."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "NEUROROUTE_GATEWAY_KEY", "")
    m_resp = await client.get("/v1/models")
    assert m_resp.status_code == 200
    m_ids = [m["id"] for m in m_resp.json()["data"]]
    assert "neuroroute-auto" in m_ids

    c_resp = await client.post(
        "/v1/chat/completions",
        headers={"Authorization": "Bearer neuroroute-dev"},
        json={
            "model": "neuroroute-auto",
            "messages": [{"role": "user", "content": "What is the capital of Japan?"}],
        },
    )
    assert c_resp.status_code == 200
    assert "X-NeuroRoute-Model" in c_resp.headers
    assert "X-NeuroRoute-Cost-USD" in c_resp.headers
    assert "X-NeuroRoute-Complexity" in c_resp.headers
    data = c_resp.json()
    assert data["object"] == "chat.completion"
    assert len(data["choices"]) == 1
    assert data["choices"][0]["message"]["content"]

    chunks = []
    saw_done = False
    async with client.stream(
        "POST",
        "/v1/chat/completions",
        json={
            "model": "neuroroute-auto",
            "stream": True,
            "messages": [{"role": "user", "content": "What is 2 + 2?"}],
        },
    ) as s_resp:
        assert s_resp.status_code == 200
        async for line in s_resp.aiter_lines():
            if not line or not line.startswith("data: "):
                continue
            payload = line[6:].strip()
            if payload == "[DONE]":
                saw_done = True
                break
            import json as _json
            chunks.append(_json.loads(payload))

    assert saw_done is True
    assert len(chunks) >= 1
    assert chunks[0]["object"] == "chat.completion.chunk"


