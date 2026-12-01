"""PDF Ingestion and Document Parsing Tool using pypdf with Base64 & binary stream resilience."""

import base64
import io
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Union
import pypdf
from app.core.logging import logger


class PDFParserTool:
    """Extracts text and page-aware metadata from PDF documents using pypdf."""

    def __init__(self, chunk_size: int = 500, chunk_overlap: int = 50):
        self.chunk_size = chunk_size
        self.chunk_overlap = chunk_overlap

    def _extract_stream(self, pdf_input: Union[bytes, str, Path], document_name: str) -> io.BytesIO:
        """Convert input (bytes, base64 data URL, raw base64, or file path) into a binary BytesIO stream."""
        if isinstance(pdf_input, bytes):
            return io.BytesIO(pdf_input)

        if isinstance(pdf_input, Path) or (isinstance(pdf_input, str) and os.path.exists(pdf_input)):
            with open(pdf_input, "rb") as f:
                return io.BytesIO(f.read())

        if isinstance(pdf_input, str):
            cleaned = pdf_input.strip()
            # Handle Data URL: data:application/pdf;base64,JVBERi...
            if cleaned.startswith("data:") and ";base64," in cleaned:
                cleaned = cleaned.split(";base64,")[1]

            # Attempt standard base64 decoding
            try:
                decoded = base64.b64decode(cleaned, validate=True)
                if len(decoded) > 0:
                    return io.BytesIO(decoded)
            except Exception:
                pass

            # Check if it starts with raw PDF magic header %PDF
            if cleaned.startswith("%PDF"):
                return io.BytesIO(cleaned.encode("latin-1"))

            # Fallback to UTF-8 encode
            return io.BytesIO(cleaned.encode("utf-8", errors="ignore"))

        return io.BytesIO(b"")

    def parse(
        self,
        pdf_input: Union[bytes, str, Path],
        document_name: str = "document.pdf",
    ) -> Dict[str, Any]:
        """Parse a PDF document, extract text page-by-page, and generate structured chunks."""
        start_time = time.perf_counter()

        # If plain text string without PDF markers, parse directly as plain text document
        if isinstance(pdf_input, str) and not pdf_input.startswith("data:") and not pdf_input.startswith("%PDF"):
            # Check if it could be base64
            is_likely_base64 = len(pdf_input) > 100 and not any(c in pdf_input[:100] for c in [" ", "\n", "\t"])
            if not is_likely_base64 and not os.path.exists(pdf_input):
                return self._parse_plain_text(pdf_input, document_name, start_time)

        try:
            stream = self._extract_stream(pdf_input, document_name)
            reader = pypdf.PdfReader(stream)

            # Check encryption
            if reader.is_encrypted:
                try:
                    # Attempt empty password decrypt
                    reader.decrypt("")
                except Exception:
                    return {
                        "success": False,
                        "document_name": document_name,
                        "error": "PDF is password-protected and could not be decrypted.",
                        "error_type": "EncryptedPDFError",
                        "full_text": "",
                        "chunks": [],
                        "pages": [],
                    }

            total_pages = len(reader.pages)
            pages_data: List[Dict[str, Any]] = []
            all_chunks: List[Dict[str, Any]] = []
            full_text_parts: List[str] = []
            total_chars = 0
            chunk_seq = 0

            # Document metadata
            raw_metadata = reader.metadata or {}
            metadata = {
                "title": getattr(raw_metadata, "title", None),
                "author": getattr(raw_metadata, "author", None),
                "creator": getattr(raw_metadata, "creator", None),
                "producer": getattr(raw_metadata, "producer", None),
            }

            for page_idx, page in enumerate(reader.pages, start=1):
                page_text = page.extract_text() or ""
                # Normalize excessive whitespace
                cleaned_text = " ".join(page_text.split())
                total_chars += len(cleaned_text)
                if cleaned_text:
                    full_text_parts.append(cleaned_text)

                pages_data.append({
                    "page_number": page_idx,
                    "char_count": len(cleaned_text),
                    "text": cleaned_text,
                })

                # Chunk page content if not empty
                if cleaned_text:
                    page_chunks = self._chunk_page_text(
                        text=cleaned_text,
                        document_name=document_name,
                        page_number=page_idx,
                        start_seq=chunk_seq,
                    )
                    all_chunks.extend(page_chunks)
                    chunk_seq += len(page_chunks)

            full_text = "\n\n".join(full_text_parts)
            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)

            return {
                "success": True,
                "document_name": document_name,
                "total_pages": total_pages,
                "total_characters": total_chars,
                "metadata": metadata,
                "pages": pages_data,
                "chunks": all_chunks,
                "total_chunks": len(all_chunks),
                "full_text": full_text,
                "execution_time_ms": latency_ms,
                "error": None,
            }
        except Exception as exc:
            # Fallback if binary parsing failed: try as plain text
            if isinstance(pdf_input, str):
                return self._parse_plain_text(pdf_input, document_name, start_time)

            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
            logger.error(f"PDF parsing error for '{document_name}': {exc}")
            return {
                "success": False,
                "document_name": document_name,
                "error": f"PDF parsing error: {str(exc)}",
                "error_type": type(exc).__name__,
                "full_text": "",
                "chunks": [],
                "pages": [],
                "execution_time_ms": latency_ms,
            }

    def _parse_plain_text(self, text: str, document_name: str, start_time: float) -> Dict[str, Any]:
        """Fallback parser treating raw string as a document for testing or plain text files."""
        cleaned = text.strip()
        chunks = self._chunk_page_text(cleaned, document_name, page_number=1, start_seq=0)
        latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
        return {
            "success": True,
            "document_name": document_name,
            "total_pages": 1,
            "total_characters": len(cleaned),
            "metadata": {},
            "pages": [{"page_number": 1, "char_count": len(cleaned), "text": cleaned}],
            "chunks": chunks,
            "total_chunks": len(chunks),
            "full_text": cleaned,
            "execution_time_ms": latency_ms,
            "error": None,
        }

    def _chunk_page_text(
        self,
        text: str,
        document_name: str,
        page_number: int,
        start_seq: int = 0,
    ) -> List[Dict[str, Any]]:
        """Split a page's text into overlapping semantic character chunks."""
        words = text.split()
        if not words:
            return []

        # Target roughly ~80 words (~500 chars) with 10 words overlap
        words_per_chunk = max(15, self.chunk_size // 6)
        overlap_words = max(3, self.chunk_overlap // 6)

        chunks = []
        seq = start_seq

        for i in range(0, len(words), max(1, words_per_chunk - overlap_words)):
            chunk_words = words[i:i + words_per_chunk]
            if not chunk_words:
                break
            passage = " ".join(chunk_words)
            seq += 1
            chunks.append({
                "chunk_id": f"{document_name}-p{page_number}-c{seq}",
                "document_name": document_name,
                "page_number": page_number,
                "content": passage,
                "word_count": len(chunk_words),
            })
            if i + words_per_chunk >= len(words):
                break

        return chunks


pdf_parser = PDFParserTool()
