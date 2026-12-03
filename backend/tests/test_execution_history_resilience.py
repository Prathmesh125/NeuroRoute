"""Tests for database URL pooling compatibility, lazy init recovery, persistence status, and 503 error reporting."""

import socket
import uuid
from datetime import timedelta

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

import app.database.session as db_session
from app.api.routes.requests import _build_execution_response
from app.database.models import ExecutionModel, utc_now
from app.database.session import (
    AsyncSessionLocal,
    ensure_db_initialized,
    get_db,
    prepare_async_db_config,
)
from app.main import app
from app.observability.persistence import persist_execution_trace
from app.observability.tracer import execution_tracer
from app.orchestrator.graph_executor import graph_executor


def test_prepare_async_db_config_normalizes_pooler_and_sslmode():
    url, connect_args = prepare_async_db_config(
        "postgresql://postgres.proj:pass@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require"
    )
    assert url.startswith("postgresql+asyncpg://")
    assert "sslmode" not in url
    assert connect_args["ssl"] == "require"
    assert connect_args["statement_cache_size"] == 0


def test_prepare_async_db_config_transaction_pooler_port_6543():
    url, connect_args = prepare_async_db_config(
        "postgres://postgres.proj:pass@example.com:6543/postgres?sslmode=disable"
    )
    assert url.startswith("postgresql+asyncpg://")
    assert connect_args["ssl"] is False
    assert connect_args["statement_cache_size"] == 0


@pytest.mark.asyncio
async def test_ensure_db_initialized_retries_when_uninitialized(monkeypatch):
    calls = 0

    async def fake_init_db():
        nonlocal calls
        calls += 1
        db_session._initialized_engine_id = id(db_session.engine)

    monkeypatch.setattr(db_session, "_initialized_engine_id", None)
    monkeypatch.setattr(db_session, "init_db", fake_init_db)

    assert await ensure_db_initialized() is True
    assert await ensure_db_initialized() is True
    assert calls == 1


@pytest.mark.asyncio
async def test_persist_execution_trace_returns_failure_status_on_init_error(monkeypatch):
    async def failing_ensure():
        raise socket.gaierror(-2, "Name or service not known")

    monkeypatch.setattr("app.observability.persistence.ensure_db_initialized", failing_ensure)

    ok, err = await persist_execution_trace(
        request_id="req-fail-1",
        execution_id="exec-fail-1",
        prompt="hello",
        final_state={"token_usage": {}, "component_outputs": {}},  # type: ignore[arg-type]
        react_flow={"nodes": [], "edges": []},
    )
    assert ok is False
    assert err is not None and "Name or service not known" in err

    resp = _build_execution_response(
        {
            "request_id": "req-fail-1",
            "execution_id": "exec-fail-1",
            "persisted": ok,
            "persistence_error": err,
        }
    )
    assert resp.persisted is False
    assert resp.persistence_error == err


@pytest.mark.asyncio
async def test_execution_and_analytics_routes_return_503_on_db_outage(client: AsyncClient):
    class FailingSession:
        async def execute(self, *_args, **_kwargs):
            raise OperationalError("SELECT 1", {}, Exception("[Errno -2] Name or service not known"))

    async def override_get_db():
        yield FailingSession()

    app.dependency_overrides[get_db] = override_get_db
    try:
        list_resp = await client.get("/api/v1/executions?limit=20&offset=0")
        assert list_resp.status_code == 503
        detail = list_resp.json()["detail"]
        assert detail["code"] == "DATABASE_UNAVAILABLE"

        analytics_resp = await client.get("/api/v1/analytics/summary")
        assert analytics_resp.status_code == 503
        assert analytics_resp.json()["detail"]["code"] == "DATABASE_UNAVAILABLE"
    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.mark.asyncio
async def test_persist_execution_trace_clamps_fields_and_preserves_chronology():
    exec_id = str(uuid.uuid4())
    req_id = str(uuid.uuid4())
    started = utc_now() - timedelta(seconds=3)
    ok, err = await persist_execution_trace(
        request_id=req_id,
        execution_id=exec_id,
        prompt="Clamp oversized PostgreSQL bounded columns",
        final_state={  # type: ignore[arg-type]
            "started_at_utc": started,
            "task_type": "x" * 60,
            "complexity_level": 2,
            "complexity_score": 0.4,
            "execution_status": "COMPLETED",
            "termination_reason": "EXECUTION_ERROR: " + ("long_reason_" * 10),
            "cache_type": "semantic_extended_type_name",
            "token_usage": {"prompt_tokens": 10, "completion_tokens": 20, "total_tokens": 30},
            "estimated_cost": 0.0001,
            "total_latency": 0.5,
            "confidence_score": 0.92,
            "component_outputs": {
                "router": {"strategy_name": "S" * 90},
                "model": {"model_name": "provider/" + ("model-" * 20)},
            },
        },
        react_flow={
            "nodes": [{"id": "model", "data": {"component_type": "LLM_PROVIDER_" * 5, "status": "completed"}}],
            "edges": [{"id": "edge_" * 40, "source": "router", "target": "model"}],
        },
    )
    assert ok is True
    assert err is None

    async with AsyncSessionLocal() as db:
        row = (await db.execute(select(ExecutionModel).where(ExecutionModel.id == exec_id))).scalar_one()
        assert len(row.selected_strategy or "") <= 64
        assert len(row.termination_reason or "") <= 64
        assert len(row.cache_type or "") <= 16
        assert row.completed_at is not None
        assert row.started_at <= row.completed_at


@pytest.mark.asyncio
async def test_execution_completed_event_emitted_after_db_commit(monkeypatch):
    exec_id = str(uuid.uuid4())
    persisted_when_emitted = False
    original_record_event = execution_tracer.record_event

    async def fake_ainvoke(initial_state):
        st = dict(initial_state)
        st.update({
            "task_type": "factual",
            "complexity_level": 1,
            "complexity_score": 0.1,
            "selected_components": ["openai/gpt-oss-20b"],
            "component_outputs": {"router": {"strategy_name": "LIGHTWEIGHT_FACTUAL"}, "model": {"model_name": "openai/gpt-oss-20b"}},
            "execution_status": "COMPLETED",
            "final_answer": "Synced answer",
            "confidence_score": 0.95,
            "token_usage": {"prompt_tokens": 5, "completion_tokens": 5, "total_tokens": 10},
        })
        return st

    monkeypatch.setattr("app.orchestrator.graph_executor.compiled_workflow.ainvoke", fake_ainvoke)
    monkeypatch.setattr("app.routing.semantic_cache.semantic_cache.lookup", lambda **_kwargs: _async_val({"hit": False}))

    # Record timing relative to persist_execution_trace
    events_order = []
    orig_persist = __import__("app.orchestrator.graph_executor", fromlist=["persist_execution_trace"]).persist_execution_trace

    async def tracked_persist(*args, **kwargs):
        res = await orig_persist(*args, **kwargs)
        events_order.append("persisted")
        return res

    def tracked_record_event(execution_id, event_type, payload):
        if event_type == "EXECUTION_COMPLETED":
            events_order.append("completed_event")
            nonlocal persisted_when_emitted
            persisted_when_emitted = bool(payload.get("persisted"))
        return original_record_event(execution_id=execution_id, event_type=event_type, payload=payload)

    monkeypatch.setattr("app.orchestrator.graph_executor.persist_execution_trace", tracked_persist)
    monkeypatch.setattr(execution_tracer, "record_event", tracked_record_event)

    state = await graph_executor.execute(prompt="Verify commit before event", execution_id=exec_id)
    assert state["persisted"] is True
    assert persisted_when_emitted is True
    assert events_order == ["persisted", "completed_event"]


async def _async_val(val):
    return val


@pytest.mark.asyncio
async def test_verify_executions_endpoint_and_extended_503_guards(client: AsyncClient):
    existing_id = str(uuid.uuid4())
    missing_id = str(uuid.uuid4())
    ok, _ = await persist_execution_trace(
        request_id=str(uuid.uuid4()),
        execution_id=existing_id,
        prompt="Verify existence",
        final_state={"token_usage": {}, "component_outputs": {}},  # type: ignore[arg-type]
        react_flow={"nodes": [], "edges": []},
    )
    assert ok is True

    verify_resp = await client.post(
        "/api/v1/executions/verify",
        json={"execution_ids": [existing_id, missing_id]},
    )
    assert verify_resp.status_code == 200
    body = verify_resp.json()
    assert body["existing_ids"] == [existing_id]
    assert body["missing_ids"] == [missing_id]

    class FailingSession:
        async def execute(self, *_args, **_kwargs):
            raise OperationalError("SELECT 1", {}, Exception("[Errno -2] Name or service not known"))

    async def override_get_db():
        yield FailingSession()

    app.dependency_overrides[get_db] = override_get_db
    try:
        for method, path, payload in [
            ("GET", "/api/v1/documents/workspace", None),
            ("GET", "/api/v1/system/settings", None),
            ("GET", "/api/v1/benchmarks/runs", None),
            ("POST", "/api/v1/executions/verify", {"execution_ids": [existing_id]}),
        ]:
            if method == "GET":
                resp = await client.get(path)
            else:
                resp = await client.post(path, json=payload)
            assert resp.status_code == 503
            assert resp.json()["detail"]["code"] == "DATABASE_UNAVAILABLE"
    finally:
        app.dependency_overrides.pop(get_db, None)
