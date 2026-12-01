"""Integration tests for analytics summary, bandit telemetry, and semantic cache endpoints."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_analytics_summary_bandit_and_cache_endpoints(client: AsyncClient) -> None:
    """Verify analytics summary structure, bandit telemetry, and semantic cache CRUD routes."""
    summary = await client.get("/api/v1/analytics/summary")
    assert summary.status_code == 200
    s_data = summary.json()
    for required_key in (
        "total_executions",
        "total_cost_usd",
        "avg_latency_ms",
        "latency_percentiles",
        "pathway_efficiency",
        "tools_ecosystem",
        "cache_stats",
        "kpi_metrics",
    ):
        assert required_key in s_data

    bandit = await client.get("/api/v1/analytics/bandit")
    assert bandit.status_code == 200
    assert "total_feedback" in bandit.json()

    cache_stats = await client.get("/api/v1/cache/stats")
    assert cache_stats.status_code == 200
    assert "entries" in cache_stats.json()

    cleared = await client.post("/api/v1/cache/clear")
    assert cleared.status_code == 200
    assert cleared.json()["status"] == "cleared"
