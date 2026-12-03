"""API routes for document upload, PDF parsing, chunking, and semantic retrieval."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.session import (
    ensure_db_initialized,
    get_db,
    is_db_connectivity_error,
    raise_db_unavailable,
)
from app.tools.csv_analyzer import csv_analyzer
from app.tools.pdf_parser import pdf_parser
from app.tools.retrieval import retrieval_engine
from app.tools.workspace_kb import workspace_kb

router = APIRouter(prefix="/documents", tags=["Documents & RAG"])


class DocumentQueryRequest(BaseModel):
    query: str = Field(..., description="Semantic search query string", example="What is the contractor compliance policy?")
    top_k: int = Field(3, ge=1, le=10, description="Maximum number of relevant chunks to retrieve")
    min_similarity: float = Field(0.05, ge=0.0, le=1.0, description="Minimum similarity threshold")


@router.post("/upload", summary="Upload and index PDF, CSV, or TXT document")
async def upload_document(
    file: UploadFile = File(..., description="Document file to ingest (.pdf, .csv, .txt)"),
    persist: bool = Query(default=False, description="Also persist document chunks + embeddings to Workspace KB"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    """Ingest a document, extract text, split into semantic passages, and index into the retrieval engine."""
    filename = file.filename or "uploaded_file"
    content_bytes = await file.read()

    if not content_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    persisted_doc: Optional[Dict[str, Any]] = None
    if persist:
        try:
            await ensure_db_initialized()
            kb_res = await workspace_kb.ingest_document(db, filename=filename, content_bytes=content_bytes)
            persisted_doc = kb_res.get("document")
        except ValueError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
        except Exception as exc:
            if is_db_connectivity_error(exc):
                raise_db_unavailable(exc, operation="persisting uploaded document")
            raise

    # 1. PDF Document
    if filename.lower().endswith(".pdf"):
        parse_result = pdf_parser.parse(content_bytes, document_name=filename)
        if not parse_result["success"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=parse_result.get("error", "Failed to parse PDF document."),
            )

        # Index chunks
        indexed_count = retrieval_engine.index_chunks(parse_result["chunks"])
        return {
            "success": True,
            "filename": filename,
            "type": "pdf",
            "total_pages": parse_result["total_pages"],
            "total_characters": parse_result["total_characters"],
            "metadata": parse_result["metadata"],
            "chunks_indexed": indexed_count,
            "execution_time_ms": parse_result["execution_time_ms"],
            "workspace_document": persisted_doc,
        }

    # 2. CSV Tabular Dataset
    elif filename.lower().endswith(".csv"):
        text_content = content_bytes.decode("utf-8", errors="ignore")
        analysis = csv_analyzer.analyze(text_content, filename=filename)
        if not analysis["success"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=analysis.get("error", "Failed to analyze CSV document."),
            )
        return {
            "success": True,
            "filename": filename,
            "type": "csv",
            "row_count": analysis["row_count"],
            "column_count": analysis["column_count"],
            "columns": analysis["columns"],
            "summary_statistics": analysis["summary_statistics"],
            "correlations": analysis["correlations"],
            "trends": analysis["trends"],
            "execution_time_ms": analysis["execution_time_ms"],
            "workspace_document": persisted_doc,
        }

    # 3. Plain Text File
    else:
        text_content = content_bytes.decode("utf-8", errors="ignore")
        chunks = retrieval_engine.chunk_text(text_content, document_name=filename)
        indexed_count = retrieval_engine.index_chunks(chunks)
        return {
            "success": True,
            "filename": filename,
            "type": "text",
            "total_characters": len(text_content),
            "chunks_indexed": indexed_count,
            "workspace_document": persisted_doc,
        }


@router.post("/query", summary="Search indexed document chunks")
async def query_documents(req: DocumentQueryRequest) -> Dict[str, Any]:
    """Retrieve top-k relevant document passages for a query with similarity scores and evidence citations."""
    results = retrieval_engine.retrieve(
        query=req.query,
        top_k=req.top_k,
        min_similarity=req.min_similarity,
    )
    formatted_evidence = retrieval_engine.format_evidence_context(results)

    return {
        "query": req.query,
        "match_count": len(results),
        "results": results,
        "evidence_context": formatted_evidence,
    }


@router.get("/chunks", summary="List all indexed document chunks")
async def list_chunks() -> Dict[str, Any]:
    """Retrieve all document chunks currently stored in the retrieval index."""
    chunks = retrieval_engine._indexed_chunks
    return {
        "total_chunks": len(chunks),
        "chunks": chunks[:50],  # preview first 50
    }


@router.delete("/chunks", summary="Clear document retrieval index")
async def clear_chunks() -> Dict[str, Any]:
    """Wipe all currently indexed chunks from the retrieval engine."""
    retrieval_engine.clear_index()
    return {"success": True, "message": "Retrieval index cleared successfully."}


class WorkspaceDocumentPatch(BaseModel):
    enabled: bool = Field(..., description="Enable or disable this document for RAG grounding")


@router.post("/workspace/upload", summary="Upload and persist document into Workspace Knowledge Base")
async def upload_workspace_document(
    file: UploadFile = File(..., description="Document file (.pdf, .txt, .md, .csv, .xlsx)"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    filename = file.filename or "workspace_doc.txt"
    content_bytes = await file.read()
    if not content_bytes:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    try:
        await ensure_db_initialized()
        return await workspace_kb.ingest_document(db, filename=filename, content_bytes=content_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="uploading workspace document")
        raise


@router.get("/workspace", summary="List all persistent Workspace Knowledge Base documents")
async def list_workspace_documents(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    try:
        await ensure_db_initialized()
        docs = await workspace_kb.list_documents(db)
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="listing workspace documents")
        raise
    enabled_count = sum(1 for d in docs if d.get("enabled"))
    return {
        "total_documents": len(docs),
        "enabled_count": enabled_count,
        "documents": docs,
    }


@router.patch("/workspace/{doc_id}", summary="Toggle enabled state on a Workspace KB document")
async def toggle_workspace_document(
    doc_id: str,
    payload: WorkspaceDocumentPatch,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    try:
        await ensure_db_initialized()
        updated = await workspace_kb.set_document_enabled(db, doc_id, payload.enabled)
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="updating workspace document")
        raise
    if not updated:
        raise HTTPException(status_code=404, detail="Workspace document not found.")
    return {"success": True, "document": updated}


@router.delete("/workspace/{doc_id}", summary="Delete a Workspace KB document and all its vector chunks")
async def delete_workspace_document(
    doc_id: str,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    try:
        await ensure_db_initialized()
        removed = await workspace_kb.delete_document(db, doc_id)
    except Exception as exc:
        if is_db_connectivity_error(exc):
            raise_db_unavailable(exc, operation="deleting workspace document")
        raise
    if not removed:
        raise HTTPException(status_code=404, detail="Workspace document not found.")
    return {"success": True, "deleted_id": doc_id}

