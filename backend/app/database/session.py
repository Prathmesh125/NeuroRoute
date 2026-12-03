"""Async SQLAlchemy database session management with dual SQLite / PostgreSQL compatibility."""

import asyncio
import os
import weakref
from typing import Any, AsyncGenerator, Awaitable, Callable, Dict, NoReturn, Optional, Tuple
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from fastapi import HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings
from app.core.logging import logger
from app.database.models import Base

_init_locks: "weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock]" = weakref.WeakKeyDictionary()
_initialized_engine_id: Optional[int] = None
_bootstrapped_engine_id: Optional[int] = None
_bootstrap_hook: Optional[Callable[[], Awaitable[None]]] = None


def register_bootstrap_hook(hook: Callable[[], Awaitable[None]]) -> None:
    """Register an idempotent post-init hook (e.g., component registry & settings sync)."""
    global _bootstrap_hook
    _bootstrap_hook = hook


def _get_init_lock() -> asyncio.Lock:
    """Return a loop-scoped asyncio.Lock so cross-loop tests never reuse stale locks."""
    loop = asyncio.get_running_loop()
    lock = _init_locks.get(loop)
    if lock is None:
        lock = asyncio.Lock()
        _init_locks[loop] = lock
    return lock


def prepare_async_db_config(database_url: str) -> Tuple[str, Dict[str, Any]]:
    """Normalize asyncpg/SQLite URLs and extract driver-safe connect_args."""
    cleaned = database_url.strip()
    if cleaned.startswith("postgres://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgres://") :]
    elif cleaned.startswith("postgresql://"):
        cleaned = "postgresql+asyncpg://" + cleaned[len("postgresql://") :]

    connect_args: Dict[str, Any] = {}
    if cleaned.startswith("sqlite"):
        return cleaned, connect_args

    parts = urlsplit(cleaned)
    query_pairs = parse_qsl(parts.query, keep_blank_values=True)
    filtered_query = []
    for key, val in query_pairs:
        lower_key = key.lower()
        if lower_key == "sslmode":
            # asyncpg expects `ssl` in connect_args rather than libpq `sslmode`
            connect_args["ssl"] = False if val.lower() == "disable" else "require"
        elif lower_key == "statement_cache_size":
            try:
                connect_args["statement_cache_size"] = int(val)
            except ValueError:
                pass
        else:
            filtered_query.append((key, val))

    hostname = (parts.hostname or "").lower()
    if ("pooler.supabase.com" in hostname or parts.port == 6543) and "statement_cache_size" not in connect_args:
        # Disable asyncpg prepared-statement cache behind PgBouncer / Supabase poolers
        connect_args["statement_cache_size"] = 0

    normalized_url = urlunsplit(
        (parts.scheme, parts.netloc, parts.path, urlencode(filtered_query), parts.fragment)
    )
    return normalized_url, connect_args


def build_engine(database_url: str) -> AsyncEngine:
    """Create an AsyncEngine configured for SQLite or PostgreSQL/asyncpg."""
    normalized_url, connect_args = prepare_async_db_config(database_url)
    if normalized_url.startswith("sqlite"):
        if ":///" in normalized_url and ":memory:" not in normalized_url:
            db_path = normalized_url.split(":///", 1)[1].split("?", 1)[0]
            db_dir = os.path.dirname(db_path)
            if db_dir:
                os.makedirs(db_dir, exist_ok=True)
        connect_args["check_same_thread"] = False
        return create_async_engine(
            normalized_url,
            connect_args=connect_args,
            echo=False,
            future=True,
        )
    return create_async_engine(
        normalized_url,
        connect_args=connect_args,
        pool_size=10,
        max_overflow=20,
        pool_pre_ping=True,
        echo=False,
        future=True,
    )


engine = build_engine(settings.DATABASE_URL)
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency for obtaining an isolated async database session."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            try:
                await session.rollback()
            except Exception:
                pass
            raise
        finally:
            await session.close()


def _detect_engine_name() -> str:
    return "sqlite" if str(engine.url).startswith("sqlite") else "postgresql"


def raise_db_unavailable(exc: Exception, operation: str = "database operation") -> NoReturn:
    """Raise structured HTTP 503 with CORS-compatible JSON when database access fails."""
    engine_type = _detect_engine_name()
    logger.error(f"Database unavailable during {operation} ({engine_type}): {exc}")
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={
            "code": "DATABASE_UNAVAILABLE",
            "message": f"Database unavailable during {operation}. Verify DATABASE_URL and connectivity.",
            "engine": engine_type,
            "error": str(exc)[:300],
        },
    ) from exc


async def init_db() -> None:
    """Initialize database tables and idempotent pgvector / cache schema extensions."""
    global _initialized_engine_id
    logger.info("Initializing database schema...")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        is_sqlite = str(conn.engine.url).startswith("sqlite")
        if is_sqlite:
            col_res = await conn.execute(text("PRAGMA table_info(executions)"))
            existing_cols = {row[1] for row in col_res.fetchall()}
            if "cache_hit" not in existing_cols:
                await conn.execute(text("ALTER TABLE executions ADD COLUMN cache_hit BOOLEAN NOT NULL DEFAULT 0"))
            if "cache_type" not in existing_cols:
                await conn.execute(text("ALTER TABLE executions ADD COLUMN cache_type VARCHAR(16)"))
            if "cost_saved_usd" not in existing_cols:
                await conn.execute(text("ALTER TABLE executions ADD COLUMN cost_saved_usd FLOAT NOT NULL DEFAULT 0.0"))
            chunk_res = await conn.execute(text("PRAGMA table_info(document_chunks)"))
            chunk_cols = {row[1] for row in chunk_res.fetchall()}
            if chunk_cols and "document_id" not in chunk_cols:
                await conn.execute(text("ALTER TABLE document_chunks ADD COLUMN document_id VARCHAR(36)"))
        else:
            for ddl in (
                "ALTER TABLE executions ADD COLUMN IF NOT EXISTS cache_hit BOOLEAN NOT NULL DEFAULT FALSE",
                "ALTER TABLE executions ADD COLUMN IF NOT EXISTS cache_type VARCHAR(16)",
                "ALTER TABLE executions ADD COLUMN IF NOT EXISTS cost_saved_usd DOUBLE PRECISION NOT NULL DEFAULT 0.0",
                "CREATE EXTENSION IF NOT EXISTS vector",
                "ALTER TABLE semantic_cache ADD COLUMN IF NOT EXISTS embedding vector(768)",
                "CREATE INDEX IF NOT EXISTS ix_semantic_cache_embedding ON semantic_cache USING hnsw (embedding vector_cosine_ops)",
                "ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS document_id VARCHAR(36)",
                "ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS embedding_vector vector(768)",
                "CREATE INDEX IF NOT EXISTS ix_document_chunks_embedding_vector ON document_chunks USING hnsw (embedding_vector vector_cosine_ops)",
            ):
                try:
                    await conn.execute(text(ddl))
                except Exception as ddl_exc:
                    logger.debug(f"Optional DDL skipped ({ddl[:48]}): {ddl_exc}")
    _initialized_engine_id = id(engine)
    logger.info("Database schema initialized successfully.")


async def ensure_db_initialized() -> bool:
    """Lazily run init_db() and bootstrap sync if startup failed or the engine changed."""
    global _bootstrapped_engine_id
    current_id = id(engine)
    needs_init = _initialized_engine_id != current_id
    needs_bootstrap = _bootstrap_hook is not None and _bootstrapped_engine_id != current_id
    if not needs_init and not needs_bootstrap:
        return True
    async with _get_init_lock():
        current_id = id(engine)
        if _initialized_engine_id != current_id:
            await init_db()
        if _bootstrap_hook is not None and _bootstrapped_engine_id != current_id:
            await _bootstrap_hook()
            _bootstrapped_engine_id = current_id
        return True


def is_db_connectivity_error(exc: Exception) -> bool:
    """Return True for SQLAlchemy/driver/socket failures indicating DB unavailability."""
    return isinstance(exc, (SQLAlchemyError, OSError, TimeoutError, ConnectionError))


async def check_db_health() -> dict:
    """Perform a ping query to verify database connectivity."""
    engine_type = _detect_engine_name()
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
        return {"status": "connected", "engine": engine_type}
    except Exception as exc:
        logger.error(f"Database health check failed: {exc}")
        return {"status": "error", "engine": engine_type, "message": str(exc)}

