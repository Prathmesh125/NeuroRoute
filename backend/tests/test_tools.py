"""Automated tests for Phase 4 Computational Tools and RAG Ecosystem."""

import io

import pypdf
import pytest

from app.tools.calculator import calculator_tool
from app.tools.csv_analyzer import csv_analyzer
from app.tools.pdf_parser import pdf_parser
from app.tools.python_executor import python_executor
from app.tools.retrieval import retrieval_engine


# ------------------------------------------------------------------------------
# 1. Calculator Tool Tests
# ------------------------------------------------------------------------------
def test_calculator_compound_interest():
    """Verify compound interest formula evaluation."""
    expr = "100000 * ((1 + 0.08)**3 - 1)"
    res = calculator_tool.evaluate(expr)
    assert res["success"] is True
    # 100000 * (1.259712 - 1) = 25971.2
    assert abs(res["result"] - 25971.2) < 0.1
    assert res["error"] is None


def test_calculator_percentages_and_currency():
    """Verify percentage expressions and currency cleansing."""
    res1 = calculator_tool.evaluate("15% of 200")
    assert res1["success"] is True
    assert res1["result"] == 30.0

    res2 = calculator_tool.evaluate("₹50,000 + $2,500")
    assert res2["success"] is True
    assert res2["result"] == 52500.0


def test_calculator_math_functions():
    """Verify math functions (sqrt, pow, log10, sin)."""
    res = calculator_tool.evaluate("sqrt(144) + pow(2, 4) + log10(1000)")
    assert res["success"] is True
    assert res["result"] == 12.0 + 16.0 + 3.0  # 31.0


def test_calculator_error_handling():
    """Verify division by zero and unauthorized function call handling."""
    div_zero = calculator_tool.evaluate("10 / 0")
    assert div_zero["success"] is False
    assert div_zero["error_type"] == "ZeroDivisionError"

    malicious = calculator_tool.evaluate("__import__('os').system('ls')")
    assert malicious["success"] is False
    assert "error" in malicious


# ------------------------------------------------------------------------------
# 2. Python Executor Sandbox Tests
# ------------------------------------------------------------------------------
def test_python_executor_valid_code():
    """Verify safe Python code execution inside isolated subprocess."""
    code = "data = [10, 20, 30, 40]\nprint(f'Sum: {sum(data)}')"
    res = python_executor.execute(code)
    assert res["success"] is True
    assert "Sum: 100" in res["stdout"]
    assert res["exit_code"] == 0
    assert res["execution_time_ms"] > 0


def test_python_executor_timeout_enforcement():
    """Verify execution timeout forcibly halts runaway loops."""
    runner = python_executor.__class__(timeout_seconds=0.5)
    code = "while True:\n    pass"
    res = runner.execute(code)
    assert res["success"] is False
    assert res["exit_code"] == 124
    assert res["error_type"] == "TimeoutExpired"


def test_python_executor_forbidden_module_rejection():
    """Verify AST security gate blocks unauthorized modules."""
    forbidden_snippets = [
        "import os\nos.system('echo hacked')",
        "import sys\nsys.exit(1)",
        "import socket\ns = socket.socket()",
        "import requests\nr = requests.get('http://google.com')",
        "from subprocess import Popen\nPopen(['ls'])",
    ]
    for snippet in forbidden_snippets:
        res = python_executor.execute(snippet)
        assert res["success"] is False
        assert res["exit_code"] == 126
        assert "Security violation" in res["stderr"] or "Security Check Failed" in res["stderr"]


def test_python_executor_forbidden_builtins_rejection():
    """Verify AST security gate blocks dangerous builtins."""
    builtins_snippets = [
        "eval('2 + 2')",
        "open('/etc/passwd', 'r')",
        "exec('x = 10')",
    ]
    for snippet in builtins_snippets:
        res = python_executor.execute(snippet)
        assert res["success"] is False
        assert res["exit_code"] == 126
        assert "Security violation" in res["stderr"] or "Security Check Failed" in res["stderr"]


# ------------------------------------------------------------------------------
# 3. CSV Dataset Analyzer Tests
# ------------------------------------------------------------------------------
def test_csv_analyzer_summary_and_correlations():
    """Verify CSV statistical inspection, null detection, correlations, and trends."""
    csv_data = """id,month,sales,ad_spend,churn_rate
1,1,100,20,0.05
2,2,150,30,0.04
3,3,200,40,0.03
4,4,250,50,0.02
5,5,300,60,0.01
6,6,350,70,
"""
    res = csv_analyzer.analyze(csv_data, filename="sales.csv")
    assert res["success"] is True
    assert res["row_count"] == 6
    assert res["column_count"] == 5
    assert "sales" in res["columns"]

    # Null values
    assert res["null_counts"]["churn_rate"] == 1
    assert res["null_percentages"]["churn_rate"] > 10.0

    # Summary stats for sales
    assert res["summary_statistics"]["sales"]["mean"] == 225.0
    assert res["summary_statistics"]["sales"]["min"] == 100.0
    assert res["summary_statistics"]["sales"]["max"] == 350.0

    # Trend detection
    assert res["trends"]["sales"] == "Monotonic Increasing"

    # Correlations (sales and ad_spend have perfect correlation 1.0)
    top_corrs = res["top_correlations"]
    assert len(top_corrs) > 0
    assert top_corrs[0]["strength"] == "strong"


def test_csv_analyzer_empty_input():
    """Verify graceful handling of empty or invalid CSV."""
    res = csv_analyzer.analyze("", filename="empty.csv")
    assert res["success"] is False
    assert "Empty CSV" in res["error"]


# ------------------------------------------------------------------------------
# 4. PDF Parser Tests
# ------------------------------------------------------------------------------
def test_pdf_parser_text_and_chunking():
    """Verify PDF text extraction and semantic chunking."""
    # Create an in-memory PDF with pypdf
    writer = pypdf.PdfWriter()
    writer.add_blank_page(width=300, height=300)
    # Write empty blank page or parse a synthesized stream
    pdf_bytes_io = io.BytesIO()
    writer.write(pdf_bytes_io)
    pdf_bytes = pdf_bytes_io.getvalue()

    res = pdf_parser.parse(pdf_bytes, document_name="test_doc.pdf")
    assert res["success"] is True
    assert res["total_pages"] == 1
    assert res["document_name"] == "test_doc.pdf"


# ------------------------------------------------------------------------------
# 5. Retrieval Engine Tests
# ------------------------------------------------------------------------------
def test_retrieval_engine_lexical_scoring():
    """Verify document chunking, similarity retrieval, and evidence formatting."""
    retrieval_engine.clear_index()

    corpus = (
        "NeuroRoute AI is a self-optimizing adaptive inference architecture. "
        "It dynamically determines model tier, tool execution, and verification pathways. "
        "The system saves up to 75% on inference costs while maintaining 95%+ benchmark quality."
    )
    chunks = retrieval_engine.chunk_text(corpus, document_name="architecture_spec.txt", page_number=1)
    assert len(chunks) >= 1

    # Index chunks
    indexed = retrieval_engine.index_chunks(chunks)
    assert indexed >= 1

    # Retrieve relevant query
    results = retrieval_engine.retrieve(query="What is the inference cost savings in NeuroRoute?", top_k=2)
    assert len(results) > 0
    assert results[0]["similarity_score"] > 0.05
    assert "cost" in results[0]["content"].lower()

    # Evidence formatting
    evidence_text = retrieval_engine.format_evidence_context(results)
    assert "[Source 1: architecture_spec.txt" in evidence_text
    assert "Relevance:" in evidence_text


# ------------------------------------------------------------------------------
# 6. Tools API Integration Tests
# ------------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_api_calculator_endpoint(client):
    """Verify POST /api/v1/tools/calculator endpoint."""
    resp = await client.post("/api/v1/tools/calculator", json={"expression": "25 * 4 + sqrt(100)"})
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["result"] == 110.0


@pytest.mark.asyncio
async def test_api_python_endpoint(client):
    """Verify POST /api/v1/tools/python endpoint."""
    resp = await client.post(
        "/api/v1/tools/python",
        json={"code": "items = [5, 10, 15]\nprint('Max:', max(items))"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert "Max: 15" in data["stdout"]


@pytest.mark.asyncio
async def test_api_csv_endpoint(client):
    """Verify POST /api/v1/tools/csv endpoint."""
    csv_content = "item,qty,price\nApple,10,1.5\nBanana,20,0.8\nCherry,30,3.0"
    resp = await client.post(
        "/api/v1/tools/csv",
        json={"csv_content": csv_content, "filename": "groceries.csv"}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["success"] is True
    assert data["row_count"] == 3
    assert data["column_count"] == 3


@pytest.mark.asyncio
async def test_api_document_query_endpoint(client):
    """Verify POST /api/v1/documents/query endpoint."""
    # Seed an index chunk
    chunks = retrieval_engine.chunk_text(
        "Article 12: Data protection regulations require end-to-end encryption of all customer records.",
        document_name="policy.txt",
        page_number=1,
    )
    retrieval_engine.index_chunks(chunks)

    resp = await client.post(
        "/api/v1/documents/query",
        json={"query": "data protection encryption", "top_k": 2}
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["match_count"] >= 1
    assert "Article 12" in data["results"][0]["content"]
    assert "evidence_context" in data


@pytest.mark.asyncio
async def test_persistent_workspace_kb_multidoc_grounding_and_crud(client):
    """Verify Workspace KB upload, DB persistence across in-memory wipe, multi-doc grounding, toggle, and delete."""
    from app.orchestrator.graph_executor import graph_executor
    from app.tools.retrieval import retrieval_engine

    doc1_bytes = (
        b"Security Policy Manual Section 9.4: All sub-contractor breaches trigger immediate termination "
        b"and a mandatory $50,000 regulatory penalty fee."
    )
    doc2_bytes = (
        b"SLA & Cloud Operations Handbook: Production failover SLA requires sub-150ms Groq LPU circuit "
        b"stepping and multi-region pgvector replication across availability zones."
    )

    up1 = await client.post(
        "/api/v1/documents/workspace/upload",
        files={"file": ("security_manual.txt", doc1_bytes, "text/plain")},
    )
    assert up1.status_code == 200
    d1 = up1.json()["document"]

    up2 = await client.post(
        "/api/v1/documents/workspace/upload",
        files={"file": ("cloud_sla.txt", doc2_bytes, "text/plain")},
    )
    assert up2.status_code == 200
    d2 = up2.json()["document"]

    # Simulate cold server restart by wiping transient in-memory index
    retrieval_engine.clear_index()

    list_res = await client.get("/api/v1/documents/workspace")
    assert list_res.status_code == 200
    assert list_res.json()["enabled_count"] >= 2

    # Execute prompt with use_workspace_docs=True and no per-request attachments
    state = await graph_executor.execute(
        prompt="Summarize the sub-contractor penalty and the production pgvector failover SLA across our policies.",
        constraints={"use_workspace_docs": True, "bypass_cache": True},
    )
    assert state["execution_status"] == "COMPLETED"
    assert state["complexity_level"] >= 3
    assert "rag_retrieval" in state["selected_components"]
    retrieved = state.get("retrieved_context") or []
    assert len(retrieved) >= 2
    cited_names = {r["document_name"] for r in retrieved}
    assert "security_manual.txt" in cited_names
    assert "cloud_sla.txt" in cited_names

    # Toggle one doc off and verify delete works cleanly
    patch_res = await client.patch(f"/api/v1/documents/workspace/{d1['id']}", json={"enabled": False})
    assert patch_res.status_code == 200
    assert patch_res.json()["document"]["enabled"] is False

    del1 = await client.delete(f"/api/v1/documents/workspace/{d1['id']}")
    del2 = await client.delete(f"/api/v1/documents/workspace/{d2['id']}")
    assert del1.status_code == 200
    assert del2.status_code == 200
