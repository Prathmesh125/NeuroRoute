"""Unit tests for BudgetManager constraints and ConversationMemoryManager compaction."""

import pytest

from app.core.runtime_settings import GovernanceSettings, runtime_settings
from app.orchestrator.memory_manager import ConversationMemoryManager, estimate_tokens
from app.routing.budget_manager import budget_manager
from app.schemas.complexity import BudgetEstimate, UserConstraints


def test_budget_manager_enforces_latency_and_cost_ceilings() -> None:
    """Verify BudgetManager forces light tier when strict SLA latency or cost caps apply."""
    budget = BudgetEstimate(estimated_tokens=500, estimated_cost_usd=0.01, estimated_latency_ms=2000)

    tier_lat, _, applied_lat = budget_manager.optimize_selection(
        recommended_tier="advanced",
        recommended_tools=[],
        constraints=UserConstraints(max_latency_ms=400),
        budget=budget,
    )
    assert tier_lat == "light"
    assert applied_lat.get("latency_forced_tier") == "light"

    tier_cost, _, applied_cost = budget_manager.optimize_selection(
        recommended_tier="advanced",
        recommended_tools=[],
        constraints=UserConstraints(max_cost_usd=0.0002),
        budget=budget,
    )
    assert tier_cost == "light"
    assert applied_cost.get("cost_capped_tier") == "light"


def test_budget_manager_filters_disallowed_and_capped_tools() -> None:
    """Verify allowed_tools filtering, force_verification, and max_tool_calls caps."""
    budget = BudgetEstimate(estimated_tokens=400, estimated_cost_usd=0.001, estimated_latency_ms=800)
    _, tools, applied = budget_manager.optimize_selection(
        recommended_tier="standard",
        recommended_tools=["calculator", "python_sandbox", "csv_analyzer"],
        constraints=UserConstraints(
            allowed_tools=["calculator", "csv_analyzer"],
            force_verification=True,
        ),
        budget=budget,
    )
    assert "python_sandbox" not in tools
    assert applied.get("tool_disallowed_python_sandbox") is True
    assert "calculator" in tools
    assert "verifier" in tools

    runtime_settings.set_snapshot(GovernanceSettings(max_tool_calls=1))
    _, capped_tools, capped_meta = budget_manager.optimize_selection(
        recommended_tier="standard",
        recommended_tools=["calculator", "csv_analyzer"],
        constraints=None,
        budget=budget,
    )
    assert len(capped_tools) == 1
    assert capped_meta.get("tool_call_cap_applied") == 1


def test_estimate_tokens_helper() -> None:
    """Verify fast heuristic token estimator boundary cases."""
    assert estimate_tokens("") == 0
    assert estimate_tokens("hi") == 1
    assert estimate_tokens("a" * 400) == 100


@pytest.mark.asyncio
async def test_memory_manager_inline_history_compaction(monkeypatch: pytest.MonkeyPatch) -> None:
    """Verify inline history above compaction threshold summarizes older turns safely."""
    mgr = ConversationMemoryManager()

    async def _fake_summarize(existing, older):
        return f"Compacted {len(older)} turns."

    monkeypatch.setattr(mgr, "_summarize_turns", _fake_summarize)

    inline = [
        {"role": "user" if idx % 2 == 0 else "assistant", "content": ("message " * 40) + str(idx)}
        for idx in range(8)
    ]
    ctx = await mgr.build_context(
        session_id=None,
        inline_history=inline,
        compaction_threshold_tokens=100,
    )
    assert ctx["memory_compacted"] is True
    assert ctx["has_prior_turns"] is True
    assert "Compacted 4 turns." in ctx["memory_context"]
    assert ctx["turn_count"] == mgr.KEEP_RECENT_TURNS
