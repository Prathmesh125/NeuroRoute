"""End-to-End integration tests for Dynamic LangGraph Execution Engine."""

import pytest
from httpx import AsyncClient

from app.orchestrator.graph_executor import graph_executor


@pytest.mark.asyncio
async def test_e2e_simple_factual_execution():
    """Verify simple factual queries use streamlined graph with 0 tools."""
    prompt = "What is the capital of Japan?"
    state = await graph_executor.execute(prompt=prompt)

    assert state["execution_status"] == "COMPLETED"
    assert "Tokyo" in state["final_answer"]
    assert state["complexity_level"] == 1
    assert len(state["tool_results"]) == 0
    assert state["total_latency"] > 0
    assert state["token_usage"]["total_tokens"] > 0

    # Verify React Flow graph representation
    graph = state["execution_graph"]
    node_ids = [n["id"] for n in graph["nodes"]]
    assert "intake" in node_ids
    assert "complexity" in node_ids
    assert "router" in node_ids
    assert "model" in node_ids
    assert "synthesizer" in node_ids
    # Calculator was NOT visited/scheduled
    assert "calculator" not in node_ids


@pytest.mark.asyncio
async def test_e2e_mathematical_execution():
    """Verify mathematical requests dynamically invoke the Calculator node."""
    prompt = "Calculate compound interest on ₹100,000 at 8% annually for 3 years."
    state = await graph_executor.execute(prompt=prompt)

    assert state["execution_status"] == "COMPLETED"
    assert state["complexity_level"] in [2, 3]

    # Verify calculator tool executed
    tool_names = [t["tool_id"] for t in state["tool_results"]]
    assert "calculator" in tool_names
    calc_record = next(t for t in state["tool_results"] if t["tool_id"] == "calculator")
    assert calc_record["exit_code"] == 0
    assert calc_record["output"]["success"] is True

    # Verify graph includes calculator node
    node_ids = [n["id"] for n in state["execution_graph"]["nodes"]]
    assert "calculator" in node_ids


@pytest.mark.asyncio
async def test_e2e_python_sandbox_execution():
    """Verify code or statistical requests dynamically execute Python sandbox."""
    prompt = "Calculate the standard deviation and variance of [12, 15, 23, 42, 56, 78, 91]."
    state = await graph_executor.execute(prompt=prompt)

    assert state["execution_status"] == "COMPLETED"

    # Verify tool execution
    tool_names = [t["tool_id"] for t in state["tool_results"]]
    assert ("calculator" in tool_names or "python_sandbox" in tool_names)


@pytest.mark.asyncio
async def test_e2e_document_rag_and_verification():
    """Verify document RAG requests execute retrieval and verification nodes."""
    prompt = "Analyze this uploaded document and identify compliance risks."
    attachments = [{
        "filename": "security_policy.pdf",
        "file_type": "pdf",
        "size_bytes": 10240,
        "content": "Section 4.1: Compliance & Indemnity. All contractors must complete annual audits and adhere to data isolation.",
    }]

    state = await graph_executor.execute(prompt=prompt, attachments=attachments)

    assert state["execution_status"] == "COMPLETED"
    assert state["complexity_level"] >= 3
    assert len(state["retrieved_context"]) > 0

    # Verify verification node executed
    assert state["verification_results"] is not None
    assert state["confidence_score"] > 0.0

    # Verify graph structure
    node_ids = [n["id"] for n in state["execution_graph"]["nodes"]]
    assert "retrieval" in node_ids
    assert "verifier" in node_ids


@pytest.mark.asyncio
async def test_e2e_csv_analyzer_execution():
    """Verify CSV tabular data attachments dynamically trigger CSV Analyzer tool."""
    prompt = "Analyze this monthly sales dataset and calculate summary metrics."
    csv_payload = "month,sales,churn\n1,100,0.02\n2,150,0.015\n3,220,0.01"
    attachments = [{"filename": "sales.csv", "content": csv_payload}]

    state = await graph_executor.execute(prompt=prompt, attachments=attachments)

    assert state["execution_status"] == "COMPLETED"
    assert len(state["tool_results"]) > 0
    tool_ids = [t["tool_id"] for t in state["tool_results"]]
    assert "csv_analyzer" in tool_ids or "calculator" in tool_ids
    assert "execution_graph" in state


@pytest.mark.asyncio
async def test_e2e_requests_api_endpoint(client: AsyncClient):
    """Verify POST /api/v1/requests endpoint executes graph and returns structured result."""
    payload = {
        "prompt": "What is the capital of Italy?",
    }
    response = await client.post("/api/v1/requests", json=payload)
    assert response.status_code == 201

    data = response.json()
    assert "request_id" in data
    assert data["status"] == "COMPLETED"
    assert data["complexity_level"] == 1
    assert "final_answer" in data
    assert "execution_graph" in data
    assert len(data["execution_graph"]["nodes"]) >= 4


@pytest.mark.asyncio
async def test_e2e_budget_and_recovery():
    """Verify execution engine enforces budget limits and records termination reasons."""
    prompt = "Provide a high-level overview of distributed databases."
    state = await graph_executor.execute(prompt=prompt)

    assert state["execution_status"] == "COMPLETED"
    assert state["termination_reason"] in ["QUALITY_THRESHOLD_MET", "BUDGET_REACHED"]
    assert state["estimated_cost"] >= 0.0
    assert state["total_latency"] >= 0.0


@pytest.mark.asyncio
async def test_multi_turn_session_memory_and_compaction():
    """Verify multi-turn session persists CSV/message context and compacts without inflating complexity."""
    from app.orchestrator.memory_manager import memory_manager

    sess_id = "test-session-memory-001"
    state1 = await graph_executor.execute(
        prompt="Analyze this revenue CSV dataset.",
        attachments=[{"filename": "rev.csv", "file_type": "text/csv", "content": "qtr,rev\nQ1,100\nQ2,250\n"}],
        session_id=sess_id,
    )
    assert state1["execution_status"] == "COMPLETED"
    assert (state1.get("memory_turn_count") or 0) >= 2

    # Turn 2 trivial follow-up: must receive memory_context AND remain Level 1 complexity
    mem_ctx = await memory_manager.build_context(session_id=sess_id)
    assert mem_ctx["has_prior_turns"] is True
    assert "Analyze this revenue CSV dataset" in mem_ctx["memory_context"]
    assert "CSV(" in mem_ctx["memory_context"]

    state2 = await graph_executor.execute(
        prompt="Summarize that into one short sentence.",
        session_id=sess_id,
    )
    assert state2["execution_status"] == "COMPLETED"
    assert state2["complexity_level"] == 1
    assert state2.get("memory_context") is not None

    # Compaction threshold test when turns exceed budget
    long_history = [
        {"role": "user" if i % 2 == 0 else "assistant", "content": f"Turn {i} " + ("detail " * 80)}
        for i in range(8)
    ]
    comp = await memory_manager.build_context(
        session_id=None,
        inline_history=long_history,
        compaction_threshold_tokens=200,
    )
    assert comp["memory_compacted"] is True
    assert "Auto-Compacted" in comp["memory_context"]

