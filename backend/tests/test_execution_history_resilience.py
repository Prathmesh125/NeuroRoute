"""Tests for database URL pooling compatibility, lazy init recovery, persistence status, and 503 error reporting."""

import socket

import pytest
from httpx import AsyncClient
from sqlalchemy.exc import OperationalError

import app.database.session as db_session
from app.api.routes.requests import _build_execution_response
from app.database.session import ensure_db_initialized, get_db, prepare_async_db_config
from app.main import app
from app.observability.persistence import persist_execution_trace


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
