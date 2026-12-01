# ADR 0002: Per-Request Dynamic DAG Compilation via LangGraph

- **Status:** Accepted
- **Date:** 2026-11-18

## Context

Incoming AI workloads span trivial factual queries (`"Capital of Japan"`), deterministic arithmetic (`100000 * 1.08**3`), code sandboxing, CSV profiling, multimodal images/audio, and complex policy-grounded RAG. Routing every request through one static monolithic pipeline wastes tokens and adds unnecessary latency; hardcoding per-task `if/elif` scripts makes tracing, cancellation, and escalation brittle.

## Decision

Compile an explicit computational Directed Acyclic Graph (DAG) dynamically per request using **LangGraph** (`backend/app/orchestrator/workflow_builder.py`, `nodes.py`, and `graph_executor.py`):
- **Stage 1 (`intake`):** Runs PII/Secret firewall sanitization and parses attachments/session memory.
- **Stage 2 (`complexity` + `router`):** Scores complexity (`Level 1`–`4`) and selects specialized tools (`calculator`, `python_sandbox`, `csv_analyzer`, `retrieval`, `vision_analyzer`, `audio_transcriber`) plus target model tier or semantic cache hit.
- **Stage 3 (`model` / parallel `consensus` -> `verifier` -> conditional `escalation` -> `synthesizer`):** Executes conditionally with structured SSE event emission (`execution_tracer`) and cancellation safety.

## Consequences

- **Positive:** Every execution emits an inspectable node/edge topology rendered live in Playground and Replay Graphs (`/graphs`), supports mid-flight cancellation, and avoids invoking LLMs altogether on deterministic tool offloads.
- **Negative:** Adds orchestration overhead compared to direct SDK calls (mitigated by fast heuristic paths and Semantic KV-Cache hits) and requires strict typed state management in `state.py`.
