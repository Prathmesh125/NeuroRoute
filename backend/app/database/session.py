"""Async SQLAlchemy database session management with dual SQLite / PostgreSQL compatibility."""

import os
from typing import AsyncGenerator

from sqlalchemy import text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import settings
from app.core.logging import logger
from app.database.models import Base


def build_engine(database_url: str) -> AsyncEngine:
    connect_args = {}
    if database_url.startswith("sqlite"):
        if ":///" in database_url and ":memory:" not in database_url:
            db_path = database_url.split(":///", 1)[1].split("?", 1)[0]
            db_dir = os.path.dirname(db_path)
            if db_dir:
                os.makedirs(db_dir, exist_ok=True)
        connect_args["check_same_thread"] = False
        return create_async_engine(
            database_url,
            connect_args=connect_args,
            echo=False,
            future=True,
        )
    else:
        return create_async_engine(
            database_url,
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
            await session.rollback()
            raise
        finally:
            await session.close()


async def init_db() -> None:
    """Initialize database tables and idempotent pgvector / cache schema extensions."""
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
    logger.info("Database schema initialized successfully.")


async def check_db_health() -> dict:
    """Perform a ping query to verify database connectivity."""
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
        engine_type = "sqlite" if settings.DATABASE_URL.startswith("sqlite") else "postgresql"
        return {"status": "connected", "engine": engine_type}
    except Exception as exc:
        logger.error(f"Database health check failed: {exc}")
        return {"status": "error", "message": str(exc)}

