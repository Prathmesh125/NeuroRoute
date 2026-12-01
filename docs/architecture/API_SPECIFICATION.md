# NeuroRoute AI — API Specification

Version: `1.0.0`  
Primary Prefix: `/api/v1`  
OpenAI-Compatible Gateway Prefix: `/v1` (and `/api/v1`)

---

## 1. Inference & Streaming (`/api/v1`)

| Endpoint | Method | Module | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/requests` | `POST` | `routes/requests.py` | Submit prompt & attachments for adaptive DAG execution |
| `/api/v1/requests/stream` | `POST` | `routes/requests.py` | Real-time SSE node transitions & token deltas (`FINAL_PAYLOAD`) |

---

## 2. Executions, Graphs & Human Feedback (`/api/v1`)

| Endpoint | Method | Module | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/executions` | `GET` | `routes/executions.py` | Paginated execution history with optional status filtering |
| `/api/v1/executions/{execution_id}` | `GET` | `routes/executions.py` | Complete 15-field PRD execution trace |
| `/api/v1/executions/{execution_id}/trace` | `GET` | `routes/executions.py` | Chronological lifecycle event trace |
| `/api/v1/executions/{execution_id}/stream` | `GET` | `routes/executions.py` | Subscribe to live SSE stream for a running execution |
| `/api/v1/executions/{execution_id}/graph` | `GET` | `routes/executions.py` | React Flow DAG nodes & edges (supports `latest`) |
| `/api/v1/executions/{execution_id}/feedback` | `POST` | `routes/executions.py` | Submit `+1`/`-1` feedback to update Contextual Thompson Sampling posteriors |

---

## 3. Analytics & Semantic KV-Cache (`/api/v1`)

| Endpoint | Method | Module | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/analytics/summary` | `GET` | `routes/analytics.py` | Cumulative metrics, latency percentiles, pathway efficiency, and cache savings |
| `/api/v1/analytics/bandit` | `GET` | `routes/analytics.py` | Contextual Bandit Beta posteriors & reward uplift timeline |
| `/api/v1/cache/stats` | `GET` | `routes/analytics.py` | Semantic KV-Cache entry count, hits, and USD savings |
| `/api/v1/cache/clear` | `POST` | `routes/analytics.py` | Clear all semantic cache entries |

---

## 4. Models, Routing & Tools (`/api/v1`)

| Endpoint | Method | Module | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/models` | `GET` | `routes/models.py` | Registered models, pricing, telemetry, and circuit-breaker states |
| `/api/v1/models/{model_id}` | `GET` | `routes/models.py` | Detailed metadata for a specific model |
| `/api/v1/models/reset-breakers` | `POST` | `routes/models.py` | Reset all model circuit breakers |
| `/api/v1/models/{model_id}/reset-breaker` | `POST` | `routes/models.py` | Reset circuit breaker for a specific model |
| `/api/v1/routing/estimate-complexity` | `POST` | `routes/routing.py` | Preview task classification and complexity heuristics |
| `/api/v1/routing/route` | `POST` | `routes/routing.py` | Preview adaptive route selection & DAG plan |
| `/api/v1/tools` | `GET` | `routes/tools.py` | List registered internal computational & multimodal tools |
| `/api/v1/tools/calculator` | `POST` | `routes/tools.py` | Deterministic AST calculator evaluation |
| `/api/v1/tools/python` | `POST` | `routes/tools.py` | Isolated Python subprocess execution |
| `/api/v1/tools/csv` | `POST` | `routes/tools.py` | Tabular CSV statistical profiling |
| `/api/v1/tools/vision` | `POST` | `routes/tools.py` | Image resolution & vision routing inspection |
| `/api/v1/tools/audio` | `POST` | `routes/tools.py` | Audio transcription via Whisper LPU or Gemini |

---

## 5. Documents & Workspace Knowledge Base (`/api/v1`)

| Endpoint | Method | Module | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/documents/upload` | `POST` | `routes/documents.py` | Upload and chunk ephemeral session documents |
| `/api/v1/documents/query` | `POST` | `routes/documents.py` | Hybrid vector + lexical retrieval query |
| `/api/v1/documents/chunks` | `GET` / `DELETE` | `routes/documents.py` | Inspect or clear indexed document chunks |
| `/api/v1/documents/workspace` | `GET` | `routes/documents.py` | List persistent pgvector Workspace KB documents |
| `/api/v1/documents/workspace/upload` | `POST` | `routes/documents.py` | Upload & persist document in Workspace Knowledge Base |
| `/api/v1/documents/workspace/{doc_id}` | `PATCH` / `DELETE` | `routes/documents.py` | Toggle enabled state or delete Workspace KB document |

---

## 6. Benchmarks, Health, Governance & OpenAI Gateway

| Endpoint | Method | Module | Purpose |
| :--- | :--- | :--- | :--- |
| `/api/v1/benchmarks/dataset` | `GET` | `routes/benchmarks.py` | Fetch reference benchmark evaluation suite |
| `/api/v1/benchmarks/run` | `POST` | `routes/benchmarks.py` | Run Fixed Baseline vs Adaptive NeuroRoute benchmark suite |
| `/api/v1/benchmarks/latest` | `GET` | `routes/benchmarks.py` | Fetch latest completed benchmark comparison |
| `/api/v1/benchmarks/runs` | `GET` | `routes/benchmarks.py` | List historical benchmark runs |
| `/api/v1/benchmarks/runs/{run_id}` | `GET` | `routes/benchmarks.py` | Detailed results for a specific benchmark run |
| `/api/v1/health` | `GET` | `routes/health.py` | Database & AI provider connectivity check |
| `/api/v1/system/status` | `GET` | `routes/health.py` | Runtime diagnostics, DB table counts, guardrails & pricing |
| `/api/v1/system/ping` | `POST` | `routes/health.py` | Active latency ping to DB, Gemini, and Groq |
| `/api/v1/system/settings` | `GET` / `PUT` | `routes/health.py` | Read or update persistent governance limits & toggles |
| `/api/v1/system/settings/reset` | `POST` | `routes/health.py` | Reset governance settings to factory defaults |
| `/v1/models` | `GET` | `routes/openai_gateway.py` | OpenAI-compatible model catalog |
| `/v1/chat/completions` & `/api/v1/chat/completions` | `POST` | `routes/openai_gateway.py` | Drop-in OpenAI Chat Completions proxy |
