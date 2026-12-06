"""Integration tests for the health check and root endpoints."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_root_endpoint(client: AsyncClient):
    response = await client.get("/")
    assert response.status_code == 200
    data = response.json()
    assert data["app"] == "NeuroRoute AI"
    assert "tagline" in data
    assert data["health_url"] == "/api/v1/health"


@pytest.mark.asyncio
async def test_health_endpoint(client: AsyncClient):
    response = await client.get("/api/v1/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] in ["healthy", "degraded"]
    assert "timestamp" in data
    assert data["app_name"] == "NeuroRoute AI"
    assert data["database"]["status"] == "connected"
    assert data["database"]["engine"] in ["sqlite", "postgresql"]
    assert "providers" in data
    assert "gemini" in data["providers"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "origin",
    [
        "https://neuro-route-mu.vercel.app",
        "https://neurorouteai.vercel.app",
    ],
)
async def test_cors_preflight_allows_vercel_deployment(client: AsyncClient, origin: str) -> None:
    """Verify OPTIONS preflight allows deployed NeuroRoute Vercel frontends."""
    response = await client.options(
        "/api/v1/system/settings",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "GET",
        },
    )
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origin


@pytest.mark.asyncio
async def test_system_ping_reports_geo_blocked_accurately(client: AsyncClient, monkeypatch) -> None:
    """Verify /system/ping surfaces geo_blocked or degraded status instead of truthy-dict connected lies."""
    from app.core.config import settings
    from app.providers.registry import registry

    gem_provider = registry.get_provider("google")

    async def fake_geo_blocked_hc():
        return {
            "status": "geo_blocked",
            "mode": "live",
            "provider": "google",
            "error_category": "geo_blocked",
            "error": "User location is not supported",
        }

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "AIzaSyFakeTestKeyForDiagnostic")
    monkeypatch.setattr(gem_provider, "health_check", fake_geo_blocked_hc)

    res = await client.post("/api/v1/system/ping")
    assert res.status_code == 200
    body = res.json()
    assert body["gemini_status"].startswith("geo_blocked")
    assert body["gemini_status"] != "connected"

