"""Integration tests for RuntimeSettingsManager and /api/v1/system/settings routes."""

import pytest
from httpx import AsyncClient

from app.core.config import DEFAULT_CORS_ORIGINS, Settings


@pytest.mark.parametrize(
    ("raw_val", "expected"),
    [
        ("", DEFAULT_CORS_ORIGINS),
        ("https://neuroroute.vercel.app/", ["https://neuroroute.vercel.app"]),
        ("https://a.vercel.app/, http://localhost:3000/", ["https://a.vercel.app", "http://localhost:3000"]),
        ('["https://b.vercel.app","http://localhost:3000"]', ["https://b.vercel.app", "http://localhost:3000"]),
        ("['https://c.vercel.app']", ["https://c.vercel.app"]),
    ],
)
def test_cors_origins_parses_all_env_formats(raw_val: str, expected: list[str], monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify Settings accepts blank, single-URL, CSV, JSON, and single-quoted CORS_ORIGINS."""
    monkeypatch.setenv("CORS_ORIGINS", raw_val)
    cfg = Settings()
    assert cfg.CORS_ORIGINS == expected


@pytest.mark.asyncio
async def test_system_settings_get_put_validation_and_reset(client: AsyncClient) -> None:
    """Verify governance settings can be read, updated, validated, and reset."""
    initial = await client.get("/api/v1/system/settings")
    assert initial.status_code == 200
    initial_data = initial.json()
    assert "max_escalations" in initial_data
    assert "pii_firewall_enabled" in initial_data

    updated = await client.put(
        "/api/v1/system/settings",
        json={
            "max_escalations": 4,
            "token_ceiling": 45000,
            "pii_strict_block": True,
        },
    )
    assert updated.status_code == 200
    upd_data = updated.json()
    assert upd_data["max_escalations"] == 4
    assert upd_data["token_ceiling"] == 45000
    assert upd_data["pii_strict_block"] is True

    invalid = await client.put(
        "/api/v1/system/settings",
        json={"max_escalations": 99},
    )
    assert invalid.status_code == 422

    reset_res = await client.post("/api/v1/system/settings/reset")
    assert reset_res.status_code == 200
    reset_data = reset_res.json()
    assert reset_data["max_escalations"] == 2
    assert reset_data["pii_strict_block"] is False
