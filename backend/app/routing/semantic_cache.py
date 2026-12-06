"""Semantic KV-Cache & Exact Query Deduplication (Supabase pgvector + SQLite dual-engine)."""

import asyncio
import hashlib
import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Awaitable, Callable, Dict, List, Optional

from google.genai import types
from sqlalchemy import delete, func, select, text

from app.core.config import settings
from app.core.logging import logger
from app.core.runtime_settings import runtime_settings
from app.database.models import SemanticCacheEntryModel, utc_now
from app.database.session import AsyncSessionLocal
from app.providers.gemini import gemini_provider
from app.routing.circuit_breaker import circuit_breaker


def cosine_similarity(a: List[float], b: List[float]) -> float:
    """Compute exact cosine similarity between two equal-length float vectors."""
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a))
    norm_b = math.sqrt(sum(y * y for y in b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


class SemanticCacheEngine:
    """Two-stage Exact SHA-256 + pgvector semantic vector deduplication cache."""

    DEFAULT_TTL_HOURS = 24
    SIMILARITY_THRESHOLD = 0.96
    MIN_CONFIDENCE_FOR_CACHE = 0.85

    def __init__(self):
        self._custom_embedder: Optional[Callable[[str], Awaitable[Optional[List[float]]]]] = None

    def set_custom_embedder(
        self, fn: Optional[Callable[[str], Awaitable[Optional[List[float]]]]]
    ) -> None:
        """Hook for deterministic embedding injection during tests."""
        self._custom_embedder = fn

    @staticmethod
    def normalize_prompt(prompt: str) -> str:
        return " ".join((prompt or "").strip().lower().split())

    @classmethod
    def compute_cache_key(cls, prompt: str, provider_scope: str) -> str:
        norm = cls.normalize_prompt(prompt)
        scope = (provider_scope or "auto").strip().lower()
        return hashlib.sha256(f"{scope}::{norm}".encode("utf-8")).hexdigest()

    async def embed_text(self, text_value: str) -> Optional[List[float]]:
        """Generate 768-dim vector embedding via gemini-embedding-001 (fast 2.5s budget)."""
        if self._custom_embedder is not None:
            return await self._custom_embedder(text_value)
        if gemini_provider.mock_mode or not gemini_provider._client:
            return None
        cb_stat = circuit_breaker.get_status(settings.GEMINI_MODEL_LIGHT)
        open_reason = str(cb_stat.get("open_reason") or "").lower()
        if cb_stat.get("circuit_state") == "OPEN" and (
            "failed_precondition" in open_reason or "geo-blocked" in open_reason
        ):
            return None
        try:
            resp = await asyncio.wait_for(
                gemini_provider._client.aio.models.embed_content(
                    model="gemini-embedding-001",
                    contents=text_value[:3000],
                    config=types.EmbedContentConfig(output_dimensionality=768),
                ),
                timeout=2.5,
            )
            embs = getattr(resp, "embeddings", None) or []
            if embs and getattr(embs[0], "values", None):
                return [float(v) for v in embs[0].values]
        except Exception as exc:
            logger.debug(f"Semantic embedding skipped ({exc})")
        return None

    async def lookup(
        self,
        prompt: str,
        provider_scope: str = "auto",
        has_attachments: bool = False,
        has_prior_turns: bool = False,
        bypass_cache: bool = False,
        sim_threshold: float = SIMILARITY_THRESHOLD,
    ) -> Dict[str, Any]:
        """Run L1 Exact SHA-256 lookup (<2ms), then L2 Semantic pgvector / cosine similarity search."""
        if not runtime_settings.get().enable_semantic_cache:
            return {"hit": False, "skipped_reason": "disabled_by_governance_settings"}
        if bypass_cache or has_attachments or has_prior_turns:
            return {"hit": False, "skipped_reason": "ineligible_or_bypassed"}
        norm = self.normalize_prompt(prompt)
        if not norm:
            return {"hit": False, "skipped_reason": "empty_prompt"}

        scope = (provider_scope or "auto").strip().lower()
        cache_key = self.compute_cache_key(norm, scope)
        now = utc_now()

        try:
            async with AsyncSessionLocal() as db:
                # 1. L1 Exact Normalized Hash Lookup (<2ms)
                stmt = select(SemanticCacheEntryModel).where(SemanticCacheEntryModel.cache_key == cache_key)
                res = await db.execute(stmt)
                exact_entry = res.scalar_one_or_none()
                if exact_entry and exact_entry.confidence_score >= self.MIN_CONFIDENCE_FOR_CACHE:
                    if not exact_entry.expires_at or exact_entry.expires_at > now:
                        exact_entry.hit_count = (exact_entry.hit_count or 0) + 1
                        unit_saved = float(exact_entry.estimated_unit_cost_usd or 0.0)
                        exact_entry.total_cost_saved_usd = round((exact_entry.total_cost_saved_usd or 0.0) + unit_saved, 6)
                        await db.commit()
                        return {
                            "hit": True,
                            "cache_type": "exact",
                            "similarity": 1.0,
                            "cache_id": exact_entry.id,
                            "model_used": exact_entry.model_used,
                            "strategy_name": exact_entry.strategy_name,
                            "task_type": exact_entry.task_type,
                            "complexity_level": exact_entry.complexity_level,
                            "complexity_score": exact_entry.complexity_score,
                            "confidence_score": exact_entry.confidence_score,
                            "cached_answer": exact_entry.cached_answer,
                            "cost_saved_usd": unit_saved,
                        }

                # 2. L2 Semantic Similarity Vector Search
                query_vec = await self.embed_text(prompt)
                if not query_vec:
                    return {"hit": False}

                is_pg = not str(settings.DATABASE_URL).startswith("sqlite")
                best_row: Optional[SemanticCacheEntryModel] = None
                best_sim = 0.0

                if is_pg:
                    try:
                        vec_literal = "[" + ",".join(f"{v:.6f}" for v in query_vec) + "]"
                        sql = text(
                            """
                            SELECT id, 1.0 - (embedding <=> CAST(:qvec AS vector)) AS sim
                            FROM semantic_cache
                            WHERE provider_scope = :scope
                              AND confidence_score >= :min_conf
                              AND embedding IS NOT NULL
                              AND (expires_at IS NULL OR expires_at > :now)
                            ORDER BY embedding <=> CAST(:qvec AS vector) ASC
                            LIMIT 1
                            """
                        )
                        pg_res = await db.execute(
                            sql,
                            {
                                "qvec": vec_literal,
                                "scope": scope,
                                "min_conf": self.MIN_CONFIDENCE_FOR_CACHE,
                                "now": now,
                            },
                        )
                        top = pg_res.first()
                        if top and float(top.sim or 0.0) >= sim_threshold:
                            row_res = await db.execute(
                                select(SemanticCacheEntryModel).where(SemanticCacheEntryModel.id == top.id)
                            )
                            best_row = row_res.scalar_one_or_none()
                            best_sim = float(top.sim)
                    except Exception as pg_err:
                        logger.debug(f"pgvector native query skipped, using JSON cosine fallback: {pg_err}")

                if best_row is None:
                    cand_res = await db.execute(
                        select(SemanticCacheEntryModel)
                        .where(SemanticCacheEntryModel.provider_scope == scope)
                        .where(SemanticCacheEntryModel.confidence_score >= self.MIN_CONFIDENCE_FOR_CACHE)
                        .limit(200)
                    )
                    for row in cand_res.scalars().all():
                        if row.expires_at and row.expires_at <= now:
                            continue
                        if not row.embedding_json:
                            continue
                        sim = cosine_similarity(query_vec, row.embedding_json)
                        if sim >= sim_threshold and sim > best_sim:
                            best_sim = sim
                            best_row = row

                if best_row:
                    best_row.hit_count = (best_row.hit_count or 0) + 1
                    unit_saved = float(best_row.estimated_unit_cost_usd or 0.0)
                    best_row.total_cost_saved_usd = round((best_row.total_cost_saved_usd or 0.0) + unit_saved, 6)
                    await db.commit()
                    return {
                        "hit": True,
                        "cache_type": "semantic",
                        "similarity": round(best_sim, 4),
                        "cache_id": best_row.id,
                        "model_used": best_row.model_used,
                        "strategy_name": best_row.strategy_name,
                        "task_type": best_row.task_type,
                        "complexity_level": best_row.complexity_level,
                        "complexity_score": best_row.complexity_score,
                        "confidence_score": best_row.confidence_score,
                        "cached_answer": best_row.cached_answer,
                        "cost_saved_usd": unit_saved,
                    }
        except Exception as exc:
            logger.warning(f"Semantic cache lookup error: {exc}")

        return {"hit": False}

    async def store(
        self,
        prompt: str,
        provider_scope: str,
        model_used: str,
        strategy_name: str,
        task_type: str,
        complexity_level: int,
        complexity_score: float,
        confidence_score: float,
        cached_answer: str,
        estimated_cost_usd: float,
        has_attachments: bool = False,
        has_prior_turns: bool = False,
        fallback_triggered: bool = False,
    ) -> Optional[str]:
        """Store eligible verified response + embedding into semantic cache."""
        if (
            not runtime_settings.get().enable_semantic_cache
            or has_attachments
            or has_prior_turns
            or fallback_triggered
            or confidence_score < self.MIN_CONFIDENCE_FOR_CACHE
            or not (cached_answer or "").strip()
        ):
            return None

        norm = self.normalize_prompt(prompt)
        if not norm:
            return None

        scope = (provider_scope or "auto").strip().lower()
        cache_key = self.compute_cache_key(norm, scope)
        expires_at = (datetime.now(timezone.utc) + timedelta(hours=self.DEFAULT_TTL_HOURS)).replace(tzinfo=None)
        vec = await self.embed_text(prompt)

        try:
            async with AsyncSessionLocal() as db:
                existing_res = await db.execute(
                    select(SemanticCacheEntryModel).where(SemanticCacheEntryModel.cache_key == cache_key)
                )
                entry = existing_res.scalar_one_or_none()
                if entry:
                    entry.cached_answer = cached_answer
                    entry.model_used = model_used
                    entry.strategy_name = strategy_name
                    entry.confidence_score = confidence_score
                    entry.estimated_unit_cost_usd = float(estimated_cost_usd or 0.0)
                    entry.embedding_json = vec
                    entry.expires_at = expires_at
                else:
                    entry = SemanticCacheEntryModel(
                        id=str(uuid.uuid4()),
                        cache_key=cache_key,
                        normalized_prompt=norm,
                        provider_scope=scope,
                        model_used=model_used,
                        strategy_name=strategy_name,
                        task_type=task_type,
                        complexity_level=complexity_level,
                        complexity_score=complexity_score,
                        confidence_score=confidence_score,
                        cached_answer=cached_answer,
                        estimated_unit_cost_usd=float(estimated_cost_usd or 0.0),
                        embedding_json=vec,
                        hit_count=0,
                        total_cost_saved_usd=0.0,
                        expires_at=expires_at,
                    )
                    db.add(entry)
                await db.flush()

                # Populate native pgvector column when running on PostgreSQL
                if vec and not str(settings.DATABASE_URL).startswith("sqlite"):
                    try:
                        vec_literal = "[" + ",".join(f"{v:.6f}" for v in vec) + "]"
                        await db.execute(
                            text("UPDATE semantic_cache SET embedding = CAST(:qvec AS vector) WHERE id = :cid"),
                            {"qvec": vec_literal, "cid": entry.id},
                        )
                    except Exception as vec_exc:
                        logger.debug(f"pgvector column write skipped: {vec_exc}")

                await db.commit()
                return entry.id
        except Exception as exc:
            logger.warning(f"Semantic cache write failed: {exc}")
            return None

    async def get_stats(self) -> Dict[str, Any]:
        """Return total cached entries, hit counts, and estimated dollar savings."""
        try:
            async with AsyncSessionLocal() as db:
                res = await db.execute(
                    select(
                        func.count(SemanticCacheEntryModel.id),
                        func.coalesce(func.sum(SemanticCacheEntryModel.hit_count), 0),
                        func.coalesce(func.sum(SemanticCacheEntryModel.total_cost_saved_usd), 0.0),
                    )
                )
                row = res.one()
                return {
                    "entries": int(row[0] or 0),
                    "total_hits": int(row[1] or 0),
                    "total_cost_saved_usd": round(float(row[2] or 0.0), 6),
                    "backend": "pgvector (PostgreSQL)" if not str(settings.DATABASE_URL).startswith("sqlite") else "SQLite Vector Store",
                }
        except Exception:
            return {"entries": 0, "total_hits": 0, "total_cost_saved_usd": 0.0, "backend": "unavailable"}

    async def clear(self) -> int:
        """Purge all semantic cache entries and return deleted row count."""
        try:
            async with AsyncSessionLocal() as db:
                res = await db.execute(delete(SemanticCacheEntryModel))
                await db.commit()
                return int(res.rowcount or 0)
        except Exception as exc:
            logger.warning(f"Failed clearing semantic cache: {exc}")
            return 0


semantic_cache = SemanticCacheEngine()
