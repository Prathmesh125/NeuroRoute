# NeuroRoute AI — Architectural Decision Records (ADRs)

This document tracks all significant architectural, technical, and algorithmic decisions made during the design and implementation of NeuroRoute AI.

---

## ADR-001: Execution Orchestrator — LangGraph StateGraph

- **Status:** Accepted
- **Context:** The system requires dynamic graph generation where nodes (models, tools, evaluators) and edges (dependencies, conditional routing, loops, escalation) are synthesized per request rather than hardcoded into fixed sequences.
- **Decision:** Use LangGraph's `StateGraph` with a strongly-typed Pydantic state container.
- **Rationale:**
  - LangGraph natively supports conditional branching, cyclical graphs (for escalation loops), and checkpointing.
  - Enables clean separation between graph synthesis (`workflow_builder.py`) and execution runtime (`graph_executor.py`).
  - Graph topologies can be serialized into JSON directly matching React Flow nodes/edges for the frontend visualizer.
- **Consequences:** All nodes must accept the typed `NeuroRouteState` and return state delta dictionaries.

---

## ADR-002: Dual-Mode Database Support (PostgreSQL + SQLite)

- **Status:** Accepted
- **Context:** PRD specifies PostgreSQL with pgvector for production. However, local developer setups and hackathon live testing may lack active PostgreSQL daemons or Docker privileges.
- **Decision:** Architect the database abstraction layer using SQLAlchemy async sessions supporting both `postgresql+asyncpg://` and `sqlite+aiosqlite:///neuroroute.db`. Embeddings use pgvector when PostgreSQL is active, and a lightweight vector similarity engine (such as sqlite-vec or in-memory cosine similarity over NumPy embeddings) when SQLite is active.
- **Rationale:**
  - Zero-friction developer setup: the backend runs immediately with zero external container dependencies.
  - Production-ready: changing `DATABASE_URL` seamlessly points to cloud PostgreSQL/Supabase without altering application code.
- **Consequences:** Database queries and migrations must avoid Postgres-only proprietary SQL syntax in core repositories.

---

## ADR-003: Isolated Python Execution Tool

- **Status:** Accepted
- **Context:** FR-06 mandates tool execution for mathematical computations, CSV analysis, and controlled code execution. Arbitrary code execution inside the main FastAPI process poses security, stability, and blocking risks.
- **Decision:** Implement `PythonExecutorTool` as an isolated subprocess worker with:
  1. AST pre-validation (rejecting dangerous modules like `subprocess`, `os.system`, `socket`, `shutil`).
  2. Hard execution timeout (configurable, default 5.0 seconds).
  3. Memory limit enforcement via `resource.setrlimit`.
  4. Execution in a temporary, isolated working directory.
- **Rationale:** Prevents denial-of-service, hangs, or state pollution of the primary API server.
- **Consequences:** Complex multi-file executions are restricted to single-file self-contained scripts utilizing standard libraries, numpy, and pandas.

---

## ADR-004: Multi-Signal Composite Confidence Scoring

- **Status:** Accepted
- **Context:** LLMs frequently exhibit overconfidence and hallucination; relying solely on self-reported confidence scores from an LLM is known to be unreliable.
- **Decision:** Implement a deterministic composite confidence scoring function combining four independent, verifiable signals:
  1. Query relevance / semantic overlap.
  2. Factual grounding / evidence passage support.
  3. Computational tool exit status and output validity.
  4. Cross-step reasoning consistency and schema conformance.
- **Rationale:** Provides explainable, calibrated confidence metrics that can reliably trigger automated escalation.
- **Consequences:** The evaluation stage requires structured extraction of signals before computing the final composite score.

---

## ADR-005: Real-time Communication Protocol — Server-Sent Events (SSE)

- **Status:** Accepted
- **Context:** The frontend React Flow visualizer requires real-time updates as nodes start, execute, invoke tools, stream tokens, and complete.
- **Decision:** Use Server-Sent Events (SSE) via FastAPI's `StreamingResponse` for execution progress, with REST endpoints for idempotent queries.
- **Rationale:**
  - SSE operates cleanly over HTTP/1.1 and HTTP/2 without WebSocket handshake complexity or proxy disconnect issues.
  - Native browser `EventSource` and `fetch` with `ReadableStream` are lightweight and fault-tolerant.
  - Unidirectional server-to-client streaming is the exact communication pattern needed for execution graph updates.
- **Consequences:** If bidirectional client-interruption (e.g. cancellation) is needed, it is handled via a dedicated POST endpoint `POST /api/v1/executions/{id}/cancel`.

---

## ADR-006: Model Provider Abstraction with Configurable Pricing

- **Status:** Accepted
- **Context:** Google Gemini is the primary provider with Flash-Lite, Flash, and Pro/Advanced tiers. Future providers (Groq, OpenRouter) should be pluggable without breaking routing logic. Model pricing changes frequently.
- **Decision:** Implement a `BaseLLMProvider` interface and a `ComponentRegistry` where model identifiers, capability tags, context window sizes, and pricing per 1M tokens (input and output) are loaded from configuration / environment variables.
- **Rationale:** Completely decouples router heuristics from provider-specific SDK idiosyncrasies and eliminates hardcoded model strings.
- **Consequences:** Token usage and costs are calculated uniformly across all provider responses.

---

## ADR-007: Streamlined Infrastructure for Solo Velocity (Skip Redis & Docker Initially)

- **Status:** Accepted
- **Context:** Developer is solo on a 48–72h hackathon deadline with ₹0 additional API budget. Managing Redis daemons and Docker virtualization during iterative development introduces friction, port clashes, and overhead.
- **Decision:** 
  1. Skip Redis initially: Use Python's native `asyncio.Queue` and in-memory caches for event streaming and transient caching.
  2. Skip Docker initially: Run FastAPI (`uvicorn`) and Next.js (`npm run dev`) directly on host machine. Dockerfiles remain available for eventual production deployment.
  3. Keep: Next.js, FastAPI, LangGraph, Google Gemini API, Supabase PostgreSQL / local SQLite, pgvector / vector similarity for RAG.
- **Rationale:** Dramatically accelerates development velocity, eliminates external dependency failures, and keeps resource consumption minimal while maintaining clean architectural boundaries.
- **Consequences:** Event streaming and caching are single-process in-memory, which is optimal for the MVP and demonstration.

