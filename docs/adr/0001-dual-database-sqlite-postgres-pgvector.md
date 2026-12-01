# ADR 0001: Dual-Mode Async Database Layer (SQLite + PostgreSQL/pgvector)

- **Status:** Accepted
- **Date:** 2026-11-14

## Context

NeuroRoute AI must run smoothly in two distinct environments:
1. **Local developer & CI checkout:** Needs zero external infrastructure setup, deterministic fast execution during `pytest`, and simple file-based persistence.
2. **Production / cloud deployment (e.g., Supabase):** Requires concurrent multi-worker relational storage plus vector similarity search for persistent Workspace Knowledge Base retrieval and Semantic KV-Caching.

Requiring PostgreSQL + `pgvector` locally creates onboarding friction and slows CI, whereas supporting only SQLite blocks vector-indexed RAG and production concurrency.

## Decision

Implement a dual-mode async SQLAlchemy 2.0 layer (`backend/app/database/session.py`) driven solely by `DATABASE_URL`:
- `sqlite+aiosqlite:///./data/neuroroute.db` (or `:memory:` / `test_neuroroute.db` in CI/tests) with `check_same_thread=False`, schema auto-migration checks, and in-process TF-IDF / cosine fallback for retrieval and caching.
- `postgresql+asyncpg://...` in production with pooled connections (`pool_size=10`, `max_overflow=20`, `pool_pre_ping=True`) and automatic `pgvector` DDL extensions (`init_db()`).

## Consequences

- **Positive:** Single-command local startup (`uvicorn` or `pytest`) with zero Docker dependency required for tests, while seamlessly scaling to Supabase `pgvector` via one environment variable change.
- **Negative:** Retrieval/cache queries must maintain clean dual code paths (`pgvector` SQL similarity vs. Python cosine/TF-IDF fallback), and schema changes require idempotent column checks in `init_db()` alongside PostgreSQL DDL.
