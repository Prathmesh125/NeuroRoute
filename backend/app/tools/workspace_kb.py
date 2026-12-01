"""Persistent RAG Workspace Knowledge Base backed by PostgreSQL pgvector + SQLite lexical fallback."""

import asyncio
import math
from typing import Any, Awaitable, Callable, Dict, List, Optional

from sqlalchemy import delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.database.models import DocumentChunkModel, WorkspaceDocumentModel
from app.tools.csv_analyzer import csv_analyzer
from app.tools.pdf_parser import pdf_parser
from app.tools.retrieval import retrieval_engine


def _cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a))
    nb = math.sqrt(sum(y * y for y in b))
    if na <= 0.0 or nb <= 0.0:
        return 0.0
    return max(0.0, min(1.0, dot / (na * nb)))


class WorkspaceKBService:
    """Ingests, persists, manages, and hybrid-searches workspace documents across sessions."""

    def __init__(self) -> None:
        self._custom_embedder: Optional[Callable[[str], Awaitable[Optional[List[float]]]]] = None

    def set_custom_embedder(
        self, fn: Optional[Callable[[str], Awaitable[Optional[List[float]]]]]
    ) -> None:
        self._custom_embedder = fn

    async def _embed(self, text_value: str) -> Optional[List[float]]:
        if self._custom_embedder is not None:
            return await self._custom_embedder(text_value)
        return await retrieval_engine.generate_embedding(text_value)

    async def ingest_document(
        self,
        db: AsyncSession,
        *,
        filename: str,
        content_bytes: bytes,
    ) -> Dict[str, Any]:
        """Parse PDF, CSV/TSV/Excel, or TXT/MD, generate 768-dim embeddings, and persist chunks."""
        lower = filename.lower()
        chunks: List[Dict[str, Any]] = []
        file_type = "text"
        page_count = 1
        char_count = 0

        if lower.endswith(".pdf"):
            file_type = "pdf"
            parsed = pdf_parser.parse(content_bytes, document_name=filename)
            if not parsed.get("success"):
                raise ValueError(parsed.get("error") or "Failed to parse PDF document.")
            chunks = parsed.get("chunks", [])
            page_count = int(parsed.get("total_pages", 1) or 1)
            char_count = int(parsed.get("total_characters", 0) or 0)
            if not chunks and parsed.get("full_text"):
                chunks = retrieval_engine.chunk_text(parsed["full_text"], document_name=filename, page_number=1)

        elif lower.endswith((".csv", ".tsv", ".xlsx", ".xls")):
            file_type = "csv"
            analysis = csv_analyzer.analyze(content_bytes, filename=filename)
            if not analysis.get("success"):
                raise ValueError(analysis.get("error") or "Failed to parse tabular dataset.")
            summary_lines = [
                f"Dataset: {filename} ({analysis.get('row_count', 0)} rows, {analysis.get('column_count', 0)} columns)",
                f"Columns: {', '.join(analysis.get('columns', []))}",
                f"Summary Statistics: {analysis.get('summary_statistics', {})}",
                f"Correlations: {analysis.get('correlations', {})}",
                f"Trends: {analysis.get('trends', {})}",
            ]
            if not lower.endswith((".xlsx", ".xls")):
                raw_text = content_bytes.decode("utf-8", errors="ignore")
                summary_lines.append(raw_text[:8000])
            combined = "\n".join(summary_lines)
            char_count = len(combined)
            chunks = retrieval_engine.chunk_text(combined, document_name=filename, page_number=1)

        else:
            file_type = "markdown" if lower.endswith(".md") else "text"
            raw_text = content_bytes.decode("utf-8", errors="ignore")
            char_count = len(raw_text)
            chunks = retrieval_engine.chunk_text(raw_text, document_name=filename, page_number=1)

        if not chunks:
            raise ValueError("No extractable text passages found in uploaded document.")

        doc = WorkspaceDocumentModel(
            filename=filename,
            file_type=file_type,
            char_count=char_count,
            page_count=page_count,
            chunk_count=len(chunks),
            enabled=True,
        )
        db.add(doc)
        await db.flush()

        # Generate embeddings concurrently with bounded fan-out
        sem = asyncio.Semaphore(5)

        async def _embed_one(txt: str) -> Optional[List[float]]:
            async with sem:
                return await self._embed(txt)

        vectors = await asyncio.gather(*[_embed_one(c.get("content", "")) for c in chunks])

        is_pg = db.bind is not None and not str(db.bind.url).startswith("sqlite")
        chunk_rows: List[tuple[DocumentChunkModel, Optional[List[float]]]] = []
        for idx, (ch, vec) in enumerate(zip(chunks, vectors), start=1):
            unique_chunk_id = f"{doc.id[:8]}-{ch.get('chunk_id') or f'c{idx}'}"
            row = DocumentChunkModel(
                document_id=doc.id,
                chunk_id=unique_chunk_id,
                document_name=filename,
                page_number=int(ch.get("page_number", 1) or 1),
                content=ch.get("content", ""),
                embedding=vec,
            )
            db.add(row)
            chunk_rows.append((row, vec))

        await db.flush()

        if is_pg:
            for row, vec in chunk_rows:
                if vec and len(vec) == 768:
                    vec_literal = "[" + ",".join(f"{float(v):.6f}" for v in vec) + "]"
                    try:
                        await db.execute(
                            text(
                                "UPDATE document_chunks SET embedding_vector = CAST(:vec AS vector) WHERE id = :id"
                            ),
                            {"vec": vec_literal, "id": row.id},
                        )
                    except Exception as pg_exc:
                        logger.debug(f"pgvector update skipped on document_chunks: {pg_exc}")

        await db.commit()
        await db.refresh(doc)

        return {
            "success": True,
            "document": self._serialize_doc(doc),
            "chunks_indexed": len(chunks),
            "embeddings_generated": sum(1 for v in vectors if v is not None),
        }

    def _serialize_doc(self, doc: WorkspaceDocumentModel) -> Dict[str, Any]:
        return {
            "id": doc.id,
            "filename": doc.filename,
            "file_type": doc.file_type,
            "char_count": int(doc.char_count or 0),
            "page_count": int(doc.page_count or 1),
            "chunk_count": int(doc.chunk_count or 0),
            "enabled": bool(doc.enabled),
            "created_at": doc.created_at.isoformat() if doc.created_at else None,
        }

    async def list_documents(self, db: AsyncSession) -> List[Dict[str, Any]]:
        res = await db.execute(
            select(WorkspaceDocumentModel).order_by(WorkspaceDocumentModel.created_at.desc())
        )
        return [self._serialize_doc(d) for d in res.scalars().all()]

    async def count_enabled(self, db: AsyncSession) -> int:
        res = await db.execute(
            select(func.count(WorkspaceDocumentModel.id)).where(WorkspaceDocumentModel.enabled == True)  # noqa: E712
        )
        return int(res.scalar() or 0)

    async def set_document_enabled(
        self,
        db: AsyncSession,
        doc_id: str,
        enabled: bool,
    ) -> Optional[Dict[str, Any]]:
        res = await db.execute(select(WorkspaceDocumentModel).where(WorkspaceDocumentModel.id == doc_id))
        doc = res.scalar_one_or_none()
        if not doc:
            return None
        doc.enabled = bool(enabled)
        await db.commit()
        await db.refresh(doc)
        return self._serialize_doc(doc)

    async def delete_document(self, db: AsyncSession, doc_id: str) -> bool:
        res = await db.execute(select(WorkspaceDocumentModel).where(WorkspaceDocumentModel.id == doc_id))
        doc = res.scalar_one_or_none()
        if not doc:
            return False
        await db.execute(delete(DocumentChunkModel).where(DocumentChunkModel.document_id == doc_id))
        await db.delete(doc)
        await db.commit()
        return True

    async def query(
        self,
        db: AsyncSession,
        *,
        query: str,
        top_k: int = 5,
        doc_ids: Optional[List[str]] = None,
        min_similarity: float = 0.04,
    ) -> List[Dict[str, Any]]:
        """Hybrid vector + lexical search across persisted enabled Workspace KB chunks."""
        if not query or not query.strip():
            return []

        doc_stmt = select(WorkspaceDocumentModel.id).where(WorkspaceDocumentModel.enabled == True)  # noqa: E712
        if doc_ids:
            doc_stmt = doc_stmt.where(WorkspaceDocumentModel.id.in_(doc_ids))
        enabled_ids = [r[0] for r in (await db.execute(doc_stmt)).all()]
        if not enabled_ids:
            return []

        chunk_res = await db.execute(
            select(DocumentChunkModel).where(DocumentChunkModel.document_id.in_(enabled_ids))
        )
        chunk_rows = chunk_res.scalars().all()
        if not chunk_rows:
            return []

        # Lexical score across all enabled workspace chunks
        raw_dicts = [
            {
                "chunk_id": r.chunk_id,
                "document_id": r.document_id,
                "document_name": r.document_name,
                "page_number": r.page_number,
                "content": r.content,
            }
            for r in chunk_rows
        ]
        lex_results = retrieval_engine.retrieve(
            query=query,
            chunks=raw_dicts,
            top_k=len(raw_dicts),
            min_similarity=0.0,
        )
        lex_map = {item["chunk_id"]: float(item["similarity_score"]) for item in lex_results}

        query_vec = await self._embed(query)
        pg_vec_scores: Dict[str, float] = {}
        is_pg = db.bind is not None and not str(db.bind.url).startswith("sqlite")

        if is_pg and query_vec and len(query_vec) == 768:
            vec_literal = "[" + ",".join(f"{float(v):.6f}" for v in query_vec) + "]"
            try:
                pg_res = await db.execute(
                    text(
                        """
                        SELECT chunk_id, (1 - (embedding_vector <=> CAST(:qvec AS vector))) AS cos_sim
                        FROM document_chunks
                        WHERE document_id = ANY(:doc_ids) AND embedding_vector IS NOT NULL
                        ORDER BY embedding_vector <=> CAST(:qvec AS vector)
                        LIMIT :lim
                        """
                    ),
                    {"qvec": vec_literal, "doc_ids": enabled_ids, "lim": max(20, top_k * 4)},
                )
                for cid, cos_sim in pg_res.fetchall():
                    pg_vec_scores[str(cid)] = max(0.0, min(1.0, float(cos_sim or 0.0)))
            except Exception as pg_exc:
                logger.debug(f"pgvector workspace query fallback to JSON/lexical: {pg_exc}")

        scored: List[Dict[str, Any]] = []
        for r in chunk_rows:
            lex_sim = lex_map.get(r.chunk_id, 0.0)
            sem_sim: Optional[float] = None
            if r.chunk_id in pg_vec_scores:
                sem_sim = pg_vec_scores[r.chunk_id]
            elif query_vec and isinstance(r.embedding, list) and len(r.embedding) == len(query_vec):
                sem_sim = _cosine_similarity(query_vec, r.embedding)

            if sem_sim is not None:
                hybrid_score = round((0.70 * sem_sim) + (0.30 * lex_sim), 4)
            else:
                hybrid_score = round(lex_sim, 4)

            if hybrid_score >= min_similarity:
                scored.append({
                    "chunk_id": r.chunk_id,
                    "document_id": r.document_id,
                    "document_name": r.document_name,
                    "page_number": int(r.page_number or 1),
                    "similarity_score": hybrid_score,
                    "content": r.content,
                    "source_scope": "workspace_kb",
                })

        scored.sort(key=lambda x: x["similarity_score"], reverse=True)
        return scored[:top_k]


workspace_kb = WorkspaceKBService()
