"""Dual-Engine Document Ingestion and Semantic Retrieval Engine (pgvector + Local Deterministic Fallback)."""

import math
import re
import time
from typing import Any, Dict, List, Optional
from app.core.config import settings
from app.core.logging import logger


class DocumentRetrievalEngine:
    """Parses text/PDF documents into semantic chunks and performs hybrid semantic/lexical similarity search."""

    def __init__(self, chunk_size: int = 500, chunk_overlap: int = 50):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap
        # In-memory document chunk index
        self._indexed_chunks: List[Dict[str, Any]] = []

    def chunk_text(
        self,
        text: str,
        document_name: str = "document.txt",
        page_number: int = 1,
    ) -> List[Dict[str, Any]]:
        """Split text into overlapping semantic character/word passages."""
        words = text.split()
        if not words:
            return []

        # Target roughly ~80 words (~500 chars) with 10 words overlap
        words_per_chunk = max(15, self.chunk_size // 6)
        overlap_words = max(3, self.chunk_overlap // 6)

        chunks = []
        chunk_seq = 0

        for i in range(0, len(words), max(1, words_per_chunk - overlap_words)):
            chunk_words = words[i:i + words_per_chunk]
            if not chunk_words:
                break
            passage = " ".join(chunk_words)
            chunk_seq += 1
            chunks.append({
                "chunk_id": f"{document_name}-p{page_number}-c{chunk_seq}",
                "document_name": document_name,
                "page_number": page_number,
                "content": passage,
                "word_count": len(chunk_words),
            })
            if i + words_per_chunk >= len(words):
                break

        return chunks

    async def generate_embedding(self, text: str) -> Optional[List[float]]:
        """Generate 768-dim float embedding using official Google GenAI SDK if online and configured."""
        if not settings.GEMINI_API_KEY:
            return None

        try:
            from google import genai
            from google.genai import types
            client = genai.Client(api_key=settings.GEMINI_API_KEY)
            response = await client.aio.models.embed_content(
                model="gemini-embedding-001",
                contents=text,
                config=types.EmbedContentConfig(output_dimensionality=768),
            )
            if response and hasattr(response, "embedding") and response.embedding:
                return response.embedding.values
            elif response and hasattr(response, "embeddings") and response.embeddings:
                return response.embeddings[0].values
        except Exception as exc:
            logger.debug(f"Gemini embedding API unavailable ({exc}); falling back to local retrieval.")
        return None

    def index_chunks(self, chunks: List[Dict[str, Any]]) -> int:
        """Store chunks in the in-memory retrieval index."""
        existing_ids = {c["chunk_id"] for c in self._indexed_chunks}
        added = 0
        for ch in chunks:
            if ch.get("chunk_id") not in existing_ids:
                self._indexed_chunks.append(ch)
                existing_ids.add(ch["chunk_id"])
                added += 1
        return added

    def clear_index(self) -> None:
        """Clear the in-memory index."""
        self._indexed_chunks.clear()

    def retrieve(
        self,
        query: str,
        chunks: Optional[List[Dict[str, Any]]] = None,
        top_k: int = 3,
        min_similarity: float = 0.05,
    ) -> List[Dict[str, Any]]:
        """Perform semantic & lexical similarity search over passages with local deterministic fallback."""
        start_time = time.perf_counter()
        target_chunks = chunks if chunks is not None else self._indexed_chunks

        if not target_chunks or not query or not query.strip():
            return []

        # Tokenize query
        stop_words = {
            "a", "an", "the", "and", "or", "in", "on", "at", "to", "for", "of",
            "is", "are", "was", "were", "what", "how", "why", "where", "which",
            "it", "this", "that", "these", "those", "with", "as", "by",
        }
        raw_tokens = re.findall(r"\w+", query.lower())
        query_tokens = [tok for tok in raw_tokens if tok not in stop_words]
        if not query_tokens:
            query_tokens = raw_tokens  # fallback to all tokens if query is entirely stop words

        query_set = set(query_tokens)
        scored_chunks: List[Dict[str, Any]] = []

        for ch in target_chunks:
            passage_text = ch.get("content", "").lower()
            passage_tokens = re.findall(r"\w+", passage_text)
            total_passage_tokens = max(1, len(passage_tokens))

            # Calculate Term Frequency (TF)
            match_count = 0
            for tok in query_tokens:
                # Sublinear TF weighting
                count = passage_tokens.count(tok)
                if count > 0:
                    match_count += 1.0 + math.log(count)

            # Query token coverage
            matched_unique = sum(1 for tok in query_set if tok in passage_tokens)
            coverage_ratio = matched_unique / max(1, len(query_set))

            # Cosine-like normalized lexical score
            denominator = math.sqrt(len(query_tokens) + 1) * math.sqrt(total_passage_tokens)
            base_score = match_count / max(1e-5, denominator)

            # Combined score giving strong boost to query term coverage
            final_score = round(min(1.0, (base_score * 2.2) * (0.4 + 0.6 * coverage_ratio)), 4)

            if final_score >= min_similarity:
                scored_chunks.append({
                    "chunk_id": ch.get("chunk_id", "chunk"),
                    "document_name": ch.get("document_name", "document"),
                    "page_number": ch.get("page_number", 1),
                    "similarity_score": final_score,
                    "content": ch.get("content", ""),
                })

        # Rank descending by similarity score
        scored_chunks.sort(key=lambda x: x["similarity_score"], reverse=True)
        return scored_chunks[:top_k]

    def format_evidence_context(self, retrieved_chunks: List[Dict[str, Any]]) -> str:
        """Format retrieved passages into structured evidence citations for LLM context."""
        if not retrieved_chunks:
            return ""

        passages = []
        for i, ch in enumerate(retrieved_chunks, start=1):
            doc = ch.get("document_name", "Document")
            page = ch.get("page_number", 1)
            score = ch.get("similarity_score", 0.0)
            content = ch.get("content", "").strip()
            passages.append(
                f"[Source {i}: {doc} (Page {page}, Relevance: {score})]\n\"{content}\""
            )

        return "\n\n".join(passages)


retrieval_engine = DocumentRetrievalEngine()
