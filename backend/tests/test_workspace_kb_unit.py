"""Unit tests for WorkspaceKBService cosine helpers, validation, and lifecycle."""

import pytest
from httpx import AsyncClient

from app.tools.workspace_kb import _cosine_similarity, workspace_kb


def test_cosine_similarity_edge_cases() -> None:
    """Verify cosine similarity handles zero vectors, mismatches, and unit vectors safely."""
    assert _cosine_similarity([], []) == 0.0
    assert _cosine_similarity([1.0, 0.0], [1.0]) == 0.0
    assert _cosine_similarity([0.0, 0.0], [1.0, 2.0]) == 0.0
    assert _cosine_similarity([1.0, 0.0], [1.0, 0.0]) == pytest.approx(1.0)
    assert _cosine_similarity([1.0, 0.0], [0.0, 1.0]) == pytest.approx(0.0)


@pytest.mark.asyncio
async def test_workspace_kb_rejects_empty_document_upload(client: AsyncClient) -> None:
    """Verify uploading an empty text file yields a clear 400 error."""
    res = await client.post(
        "/api/v1/documents/workspace/upload",
        files={"file": ("empty.txt", b"   \n  ", "text/plain")},
    )
    assert res.status_code == 400


@pytest.mark.asyncio
async def test_workspace_kb_custom_embedder_hook_is_restorable() -> None:
    """Verify custom embedder injection works deterministically for offline testing."""
    async def _stub_embedder(text: str):
        return [0.5, 0.5, 0.0]

    workspace_kb.set_custom_embedder(_stub_embedder)
    try:
        vec = await workspace_kb._embed("policy test")
        assert vec == [0.5, 0.5, 0.0]
    finally:
        workspace_kb.set_custom_embedder(None)
