# NeuroRoute AI — Complete Project Context & Technical Master Reference

> **Purpose of This Document:** This file provides a complete, self-contained technical briefing on **NeuroRoute AI**—its architecture, algorithms, data models, APIs, frontend experience, security guardrails, benchmarking suite, repository layout, and CI/testing stack—designed to give any engineer or AI assistant (such as ChatGPT) 100% accurate end-to-end context without needing to read dozens of files first.

---

## 1. What Is NeuroRoute AI?

**NeuroRoute AI** (*"Intelligence That Knows How to Think"*) is a **self-optimizing adaptive AI inference orchestration platform** and OpenAI-compatible AI gateway.

Traditional LLM applications send every prompt—whether `"What is the capital of Japan?"`, a multi-step compound interest calculation, a tabular CSV analysis, or an enterprise policy RAG audit—to a single static model. That fixed pattern wastes money, incurs heavy tail latency on simple queries, hallucinates on deterministic math/data tasks, and fails abruptly under single-provider rate limits (`429`) or API timeouts.

NeuroRoute AI solves this by compiling a **dynamic Computational Directed Acyclic Graph (DAG)** per request using **LangGraph**. For every incoming prompt and attachment set, NeuroRoute:
1. **Sanitizes secrets & PII** at intake via a deterministic firewall before any external call or database write.
2. **Classifies complexity (`Level 1`–`4`) and task taxonomy** using fast structural heuristics plus lightweight LLM boundary tie-breaking.
3. **Checks exact + vector Semantic KV-Cache (`pgvector`)** to serve recurring high-confidence responses in milliseconds at `$0.00` inference cost.
4. **Selects the optimal pathway** across **Groq LPU** hardware-accelerated models, **Google Gemini** frontier/multimodal models, and **7 internal computational/multimodal tools**—guided by user constraints, persisted budget ceilings, proactive circuit breakers, and Contextual Thompson Sampling posteriors.
5. **Verifies output quality** using a **6-Signal Composite Confidence Engine** and automatically escalates or swaps pathways within hard governance guardrails when quality falls short.
6. **Streams every node transition and token delta in real time (SSE)** to an interactive Next.js observability console and logs full 15+ telemetry metrics cleanly to PostgreSQL/SQLite.

---

## 2. Technology Stack & Pinned Toolchains

| Layer | Technologies & Versions |
| :--- | :--- |
| **Backend Runtime & API** | Python `>=3.12` (`.python-version`: `3.12`), FastAPI, Uvicorn, Pydantic v2, `pydantic-settings`, HTTPX |
| **Orchestration Engine** | LangGraph (`StateGraph` dynamically compiled per request) |
| **AI Model Providers** | Google GenAI (`google-genai` SDK: `gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.6-flash`, `gemini-embedding-001`) + Groq LPU (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`) |
| **Database & Vector Search** | SQLAlchemy 2.0 (async) dual-mode engine: SQLite (`aiosqlite`) locally & PostgreSQL + `pgvector` (`asyncpg`, e.g., Supabase) in production |
| **Data & Tool Libraries** | Pandas, NumPy, PyPDF, OpenPyXL, isolated Python subprocess sandbox (`python -I`) |
| **Frontend Stack** | Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, `@xyflow/react` (DAG visualization), Recharts, Lucide React, `react-markdown` + `remark-gfm` |
| **Node Runtime** | Node.js `>=20.0.0` (`.nvmrc`: `22` LTS), `npm` (`package-lock.json` committed) |
| **Quality, CI & Testing** | GitHub Actions CI (`.github/workflows/ci.yml`), Ruff, Mypy, ESLint (`eslint-config-next`), Pytest (`117` backend tests), Vitest (`9` frontend unit tests), Pre-commit hooks |
| **Containerization** | Multi-stage `backend/Dockerfile`, `frontend/Dockerfile`, `docker-compose.yml` (with optional `pgvector/pgvector:pg16` Postgres profile) |

---

## 3. End-to-End Request Lifecycle (14-Node LangGraph DAG)

All orchestration state is stored in `NeuroRouteState` (`backend/app/orchestrator/state.py`), a typed state dictionary carrying 30 operational fields (identifiers, complexity metadata, selected components, DAG graph nodes/edges, tool results, retrieved RAG chunks, media context, confidence breakdown, escalation count, token usage, cost, latency, failover telemetry, session memory summary, cache hit telemetry, consensus results, and security firewall redaction telemetry).

`WorkflowBuilder` (`backend/app/orchestrator/workflow_builder.py`) builds and compiles a `StateGraph(NeuroRouteState)` containing **14 registered nodes**:

```text
[intake] ──▶ [complexity] ──▶ [router]
                                 │
      ┌──────────────────────────┼──────────────────────────────────────┐
      ▼                          ▼                                      ▼
[vision_analyzer]        [csv_analyzer / calculator /             (Direct LLM)
      │                   python_sandbox / retrieval]                   │
      ├──▶ [audio_transcriber]   │                                      │
      │          │               │                                      │
      └──────────┴───────────────┴──────────────▶ [model] OR [consensus] ◀┘
                                                      │
                                        (if "verifier" scheduled)
                                            ┌─────────┴─────────┐
                                            ▼                   ▼
                                        [verifier]        [synthesizer] ──▶ END
                                            │
                          (if confidence < 0.70 & within budget
                           & allow_auto_escalation & < max_escalations)
                                            │
                                  ┌─────────┴─────────┐
                                  ▼                   ▼
                             [escalation] ──────▶ [synthesizer] ──▶ END
```

### Node-by-Node Execution Flow
1. **`intake` (`intake_node`):**
   - Runs **PII & Secret Firewall** (`pii_firewall`) on the prompt and text attachments (`strict_block` terminates immediately if configured).
   - Loads/compacts persistent multi-turn conversation memory via `ConversationMemoryManager` (`memory_manager.py`). When unsummarized turns exceed `2,400` tokens across > `4` turns (`KEEP_RECENT_TURNS = 4`), older turns are auto-summarized and stored on `ConversationSessionModel` while keeping recent turns intact.
   - Emits `INTAKE_COMPLETED` and `SECURITY_FIREWALL` events via `execution_tracer`.
2. **`complexity` (`complexity_node`):**
   - Runs `ComplexityEstimator` (`complexity_estimator.py`) combining deterministic heuristic extraction (`heuristics.py`: math density, code markers, CSV/tabular structures, document/RAG signals, vision/audio resolution & duration, length, reasoning markers) with domain floors:
     - Vision + Audio together → minimum `0.86` (`MULTIMODAL_REASONING`)
     - Tabular (`tab_s >= 0.5`) or Document RAG (`doc_s >= 0.5`) → minimum `0.72` (`Level 3+`)
     - Code (`code_s >= 0.4`) → minimum `0.68` (`Level 3+`)
     - Math (`math_s >= 0.35`) or Reasoning (`reas_s >= 0.3`) → minimum `0.48` / `0.45` (`Level 2+`)
   - In ambiguous boundary bands (`0.31–0.38` or `0.61–0.68`), invokes lightweight `LLMClassifier` (`llm_classifier.py`) with deterministic heuristic fallback if unavailable.
   - Maps final `complexity_score` (`0.08`–`1.0`) to `complexity_level` (`1` = Simple/Factual, `2` = Moderate/Balanced, `3` = Complex/Tool-Grounded, `4` = Advanced/Multi-Stage).
3. **`router` (`router_node`):**
   - Evaluates **Semantic KV-Cache** (`semantic_cache.lookup(...)`) if eligible (cache enabled, no attachments, no prior multi-turn context, `bypass_cache` not forced). On hit, short-circuits expensive inference cleanly and preserves full trace telemetry.
   - Runs `AdaptiveRouter` (`adaptive_router.py`) + `BudgetManager` (`budget_manager.py`) to map `(complexity_level, task_type)` to model tier (`light`, `standard`, `advanced`), candidate tools, and strategy name (e.g., `LIGHTWEIGHT_FACTUAL`, `DETERMINISTIC_MATH_TOOL`, `TABULAR_DATA_ANALYSIS`, `DOCUMENT_GROUNDED_RAG`, `VISION_LIGHT_EXTRACTION`, `AUDIO_TRANSCRIPTION_AND_ROUTING`, `OMNI_MULTIMODAL_SYNTHESIS`, `MULTI_STAGE_SYNTHESIS_AND_VERIFICATION`).
   - Checks **Proactive Circuit Breakers** (`circuit_breaker`) pre-flight so `OPEN` models are bypassed automatically before incurring wait timeouts.
   - Applies **Contextual Thompson Sampling** (`bandit_router`) priors when `enable_bandit_routing` is active and sufficient feedback pulls (`MIN_PULLS_FOR_POLICY = 2`) exist for the `(L{level}:{task_type})` bucket.
4. **Specialized Computational & Multimodal Tool Nodes:**
   - `vision_analyzer` (`vision_node`): Inspects image dimensions/MIME metadata, OCR triage, and bridges visual context for inference; chains into `audio_transcriber` if audio is also attached.
   - `audio_transcriber` (`audio_node`): Transcribes audio via Groq Whisper / Gemini audio and can route spoken math straight into `calculator`.
   - `calculator` (`calculator_node`): Evaluates algebraic/arithmetic expressions deterministically using safe AST node traversal (`ast.parse` allowlist—zero `eval()`, zero token spend).
   - `python_sandbox` (`python_node`): Runs isolated Python inside a clean subprocess (`python -I`) after AST validation blocking dangerous imports (`os`, `subprocess`, `socket`, etc.) and builtins (`exec`, `eval`, `open`) with a strict timeout (`PYTHON_EXECUTION_TIMEOUT`, default `5.0s`).
   - `csv_analyzer` (`csv_node`): Profiles CSV/TSV/Excel datasets via Pandas (`row_count`, `column_count`, column dtypes, nulls, summary stats, correlations, trends, Markdown preview table).
   - `retrieval` (`retrieval_node`): Searches both ephemeral attached documents (`pdf_parser.py` + `retrieval.py`) and the persistent Workspace Knowledge Base (`workspace_kb.py`) using `pgvector` cosine similarity when running on PostgreSQL or hybrid cosine + lexical TF-IDF fallback on SQLite.
5. **Inference Execution (`model_node` vs. `consensus_node`):**
   - **Standard (`model_node`):** Invokes selected provider/model via `ProviderRegistry` (`registry.py`) with streaming token deltas (`TOKEN_DELTA` SSE frames) when enabled. Tracks latency, RPM/RPD, and executes ordered **SLA/Quota Step-Down Failover** (e.g., `gemini-3.6-flash` → `gemini-3.5-flash` → `gemini-3.5-flash-lite` or Groq `openai/gpt-oss-120b`), setting `fallback_triggered`, `intended_model`, and `fallback_reason`.
   - **Level-4 Swarm Consensus (`consensus_node`):** Activated when `consensus_mode = true`; executes two distinct model families (Google Gemini + Groq LPU 120B) in parallel, checks cross-model agreement & contradictions, and synthesizes a unified verdict via an Arbiter pass.
6. **6-Signal Verification (`verification_node`) & Conditional `escalation_node`:**
   - Runs `CompositeConfidenceEngine` (`backend/app/evaluation/confidence.py`) across **6 independent evaluators**:
     1. `relevance`
     2. `completeness` (also detects abrupt truncation)
     3. `evidence_support` (grounding against `retrieved_context`)
     4. `tool_validity` (tool exit codes / failures)
     5. `format_validity`
     6. `consistency` (checks output numbers/claims against `tool_results` for contradictions)
   - Combines scores using **domain-calibrated weight matrices (`TASK_WEIGHT_MATRICES`)**:
     - `MATHEMATICAL`: `tool_validity 0.30`, `consistency 0.25`, `completeness 0.20`, `relevance 0.15`, `format_validity 0.05`, `evidence_support 0.05`
     - `CODE_ANALYSIS`: `tool_validity 0.30`, `format_validity 0.25`, `relevance 0.20`, `completeness 0.15`, `consistency 0.10`, `evidence_support 0.00`
     - `DOCUMENT_RAG`: `evidence_support 0.35`, `relevance 0.25`, `completeness 0.20`, `consistency 0.10`, `tool_validity 0.05`, `format_validity 0.05`
     - `DATA_ANALYSIS`: `tool_validity 0.30`, `consistency 0.25`, `evidence_support 0.15`, `completeness 0.15`, `relevance 0.10`, `format_validity 0.05`
     - `DEFAULT`: `relevance 0.35`, `completeness 0.25`, `consistency 0.20`, `evidence_support 0.10`, `tool_validity 0.05`, `format_validity 0.05`
   - Classifies `HIGH` (`>= 0.85`), `MODERATE` (`>= 0.70`), or `LOW` (`< 0.70`).
   - Triggers `escalation_node` (`DynamicEscalationController`, `escalation.py`) if `allow_auto_escalation` is enabled, `confidence_score < 0.70` (or tool failure / contradiction / truncation), `escalation_count < max_escalations`, and `guardrails_manager` shows remaining wall-clock/token/cost budget. Escalation promotes tiers (`lightweight -> standard -> advanced`), injects recovery directives (`python_sandbox` fallback if `calculator` failed, grounding directives for RAG, anti-contradiction prompts), and re-runs synthesis.
7. **`synthesizer` (`synthesizer_node`) & Post-Execution Persistence:**
   - Finalizes answer text, computes cumulative tokens/cost/latency, generates React Flow DAG `execution_graph`, persists trace records (`persistence.py`) + conversation turns, and caches eligible high-confidence (`>= 0.85`) answers into `semantic_cache`.

---

## 4. Deep Dive: Key Subsystems & Algorithms

### 4.1 Model Registry & Pricing Tiers (`backend/app/providers/registry.py`)
Five concrete models are registered across two primary providers (configurable via `.env`):
- **Google Gemini (`google`):**
  - `gemini-3.5-flash-lite` (`light` tier, `1,048,576` context window, `$0.075` in / `$0.30` out per 1M tokens)
  - `gemini-3.5-flash` (`standard` tier, `1,048,576` context window, `$0.15` in / `$0.60` out per 1M tokens)
  - `gemini-3.6-flash` (`advanced` tier, `2,097,152` context window, `$1.25` in / `$5.00` out per 1M tokens)
- **Groq LPU (`groq`, active when `GROQ_API_KEY` is configured):**
  - `openai/gpt-oss-20b` (`light` tier, `131,072` context window, `$0.075` in / `$0.30` out per 1M tokens)
  - `openai/gpt-oss-120b` (`standard` tier, `131,072` context window, `$0.15` in / `$0.60` out per 1M tokens)

### 4.2 Proactive Circuit Breakers (`backend/app/routing/circuit_breaker.py`)
`ModelCircuitBreakerRegistry` maintains per-model sliding state (`latencies_ms` deque `maxlen=25`, 60-second `rpm_timestamps`, UTC-day `rpd_count`, `consecutive_failures`, `cooldown_until`):
- **States:** `CLOSED` → `OPEN` (after `2` consecutive errors with exponential cooldown `60s * 2^(failures-2)` capped at `300s`, OR immediately on daily RPD quota exhaustion for up to `1800s`–`3600s`) → `HALF_OPEN` (automatically after cooldown expires to permit a single probe) → `CLOSED` (on probe success).
- Manual reset supported per model (`POST /api/v1/models/{model_id}/reset-breaker`) or globally (`POST /api/v1/models/reset-breakers`).

### 4.3 Two-Stage Semantic KV-Cache (`backend/app/routing/semantic_cache.py`)
- **Stage L1 (Exact Match):** Normalizes prompt whitespace/casing and computes `SHA-256("{provider_scope}::{normalized_prompt}")` for `<2ms` lookup against `semantic_cache`.
- **Stage L2 (Semantic Match):** Embeds prompt into a `768`-dim vector via `gemini-embedding-001` (`2.5s` timeout budget) and queries cosine similarity (`SIMILARITY_THRESHOLD = 0.96`).
- **Safety Gates:** Only caches/serves answers with `confidence_score >= 0.85` (`MIN_CONFIDENCE_FOR_CACHE`), `24`-hour TTL (`DEFAULT_TTL_HOURS = 24`), and skips automatically when attachments exist, prior multi-turn history is active, `bypass_cache` is true, or `enable_semantic_cache` is turned off in Settings.

### 4.4 Contextual Thompson Sampling Bandit (`backend/app/routing/bandit_router.py`)
- Context buckets use normalized `L{complexity_level}:{task_type}` keys (e.g., `L2:reasoning`).
- Scalar reward formula (`compute_reward` clamped to `[0.05, 0.99]`):
  $$R = 0.65 \cdot \text{rating\_norm} + 0.35 \cdot \text{confidence} - 0.15 \cdot \min(1, 100 \cdot \text{cost\_usd}) - 0.10 \cdot \min(1, \frac{\text{latency\_ms}}{15000})$$
- Updates persistent `BanditArmStatModel` Beta priors (`alpha += reward`, `beta += (1.0 - reward)`) when users click 👍 (`+1`) or 👎 (`-1`) in Playground, with a cold-start safeguard (`MIN_PULLS_FOR_POLICY = 2`) before steering routing decisions.

### 4.5 Zero-Leak PII & Secret Firewall (`backend/app/security/pii_firewall.py`)
Scans prompts and text attachments (`.csv`, `.tsv`, `.txt`, `.md`, `.json`, `.py`, `.ts`, `.env`, `.sql`, etc.) in specificity order before external model calls or DB logging:
- **Critical Secret Patterns:** PEM private keys (`private_key`), credentialed DB URIs (`db_uri`), provider API keys (`sk-proj-*`, `sk-ant-*`, `sk_live_*`, `AIza*`, `gsk_*`, `gh*`, `AKIA*`, `xox*`, `hf_*`), JWTs (`jwt_token`), and secret key/password assignments (`secret_assignment`).
- **PII Patterns:** SSNs (`ssn`), Luhn-validated credit/debit card digits (`credit_card`), email addresses (`email`, toggleable via `pii_mask_emails`), and phone numbers (`phone`, toggleable via `pii_mask_phones`).
- Replaces matches consistently per execution with `<REDACTED:{CATEGORY}:{N}>` placeholders, records only non-sensitive masked previews (`abc...xy`) in `redaction_telemetry`, preserves CSV numerical columns cleanly, and supports `pii_strict_block` rejection when critical secrets are detected.

### 4.6 Runtime Governance & Budget Ceilings (`backend/app/core/runtime_settings.py` & `guardrails.py`)
`RuntimeSettingsManager` maintains a zero-latency in-memory snapshot synchronized with the `system_settings` database table (`SystemSettingModel`):
- Editable defaults: `max_escalations = 2`, `execution_timeout_sec = 60.0`, `python_sandbox_timeout_sec = 5.0`, `token_ceiling = 30000`, `max_cost_per_request_usd = 0.50`, `max_model_calls = 5`, `max_tool_calls = 8`.
- Policy toggles: `pii_firewall_enabled`, `pii_mask_emails`, `pii_mask_phones`, `pii_strict_block`, `allow_auto_escalation`, `enable_semantic_cache`, `enable_bandit_routing`.

---

## 5. Database Schema (16 SQLAlchemy Models)

Defined in `backend/app/database/models.py` (documented in detail in [DATA_MODEL.md](architecture/DATA_MODEL.md)):
1. `requests` (`RequestModel`) — sanitized user input, `task_type`, `complexity_level`, `complexity_score`
2. `executions` (`ExecutionModel`) — status, strategy, latency, cost, tokens, confidence, `cache_hit`, `cache_type`, `cost_saved_usd`, `final_answer`
3. `execution_nodes` (`ExecutionNodeModel`) — node-level component ID, type (`MODEL`, `TOOL`, `EVALUATOR`, `ROUTER`, `INTAKE`), status, token/cost/latency breakdown
4. `execution_edges` (`ExecutionEdgeModel`) — directed DAG topology edges and branch conditions
5. `execution_events` (`ExecutionEventModel`) — chronological audit trace (`COMPLEXITY_ESTIMATED`, `ROUTE_DECIDED`, `SECURITY_FIREWALL`, `MODEL_COMPLETED`, etc.)
6. `component_registry` (`ComponentRegistryModel`) — synchronized models, tools, and evaluators
7. `benchmark_runs` (`BenchmarkRunModel`) & `benchmark_results` (`BenchmarkResultModel`) — Fixed vs. Adaptive benchmark comparisons
8. `workspace_documents` (`WorkspaceDocumentModel`) & `document_chunks` (`DocumentChunkModel`) — persistent RAG files + `768`-dim chunks
9. `conversation_sessions` (`ConversationSessionModel`) & `conversation_turns` (`ConversationTurnModel`) — multi-turn session history & rolling memory summary
10. `semantic_cache` (`SemanticCacheEntryModel`) — cached query answers, hashes, embeddings, hit counts, USD saved
11. `execution_feedback` (`ExecutionFeedbackModel`) & `bandit_arm_stats` (`BanditArmStatModel`) — thumbs votes, scalar rewards, and Thompson Sampling Beta posteriors
12. `system_settings` (`SystemSettingModel`) — live persistent governance ceilings & security/routing switches

---

## 6. REST, SSE & OpenAI-Compatible API Surface

Full contract reference is maintained in [API_SPECIFICATION.md](architecture/API_SPECIFICATION.md) covering **44 registered FastAPI paths** across 10 modular route files (`backend/app/api/routes/`):
- **Inference & Streaming (`requests.py`):** `POST /api/v1/requests`, `POST /api/v1/requests/stream` (SSE lifecycle events + `TOKEN_DELTA` + `FINAL_PAYLOAD` with disconnect cancellation)
- **Executions & Feedback (`executions.py`):** `GET /api/v1/executions`, `GET /api/v1/executions/{execution_id}` (15 PRD fields), `/trace`, `/stream`, `/graph` (supports `latest`), `POST .../feedback`
- **Analytics & Semantic Cache (`analytics.py`):** `GET /api/v1/analytics/summary`, `GET /api/v1/analytics/bandit`, `GET /api/v1/cache/stats`, `POST /api/v1/cache/clear`
- **Models & Breakers (`models.py`):** `GET /api/v1/models`, `GET /api/v1/models/{model_id}`, `POST .../reset-breaker`, `POST /api/v1/models/reset-breakers`
- **Routing Preview (`routing.py`):** `POST /api/v1/routing/estimate-complexity`, `POST /api/v1/routing/route`
- **Tools (`tools.py`):** `GET /api/v1/tools`, `POST /api/v1/tools/{calculator,python,csv,vision,audio}`
- **Documents & Workspace KB (`documents.py`):** `POST /upload`, `POST /query`, `GET/DELETE /chunks`, `GET/POST/PATCH/DELETE /workspace*`
- **Benchmarks (`benchmarks.py`):** `GET /dataset`, `POST /run`, `GET /latest`, `GET /runs`, `GET /runs/{run_id}`
- **Health & Governance (`health.py`):** `GET /api/v1/health`, `GET /api/v1/system/status`, `POST /api/v1/system/ping`, `GET/PUT/POST /api/v1/system/settings*`
- **OpenAI Gateway (`openai_gateway.py`):** `GET /v1/models`, `POST /v1/chat/completions` (and `/api/v1/...`), supporting aliases `neuroroute-auto`, `neuroroute-fast`, `neuroroute-google`, `neuroroute-groq`, `neuroroute-consensus`, optional `NEUROROUTE_GATEWAY_KEY` Bearer auth, and `X-NeuroRoute-*` telemetry headers

---

## 7. Frontend Console Pages & UX Architecture

The Next.js 15 App Router console (`frontend/app/`) shares persistent execution state via `PlaygroundContext` (`frontend/context/PlaygroundContext.tsx`), so long-running SSE requests continue uninterrupted and stay synced even when switching tabs:

- **`/playground` (`playground/page.tsx` + `components/playground/*`):**
  - Dual-pane split UI with a **collapsible Live Execution & Routing Flow panel** (edge handle toggle persisted in `localStorage`) allowing full-width chat mode.
  - ChatGPT-style rounded pill composer (`ComposerPill.tsx`) with file attachments (PDF, CSV/Excel, TXT, Images, Audio), Web Audio live waveform voice recorder, `Auto / Gemini / Groq` routing preference popover, `Consensus Debate` & `Bypass KV-Cache` toggles, and an active `Stop` cancellation button.
  - Persistent Workspace Knowledge Base modal (`WorkspaceKbModal.tsx`) for indexing/muting/deleting RAG files.
  - Live 4-stage pipeline graph (`ExecutionFlowPanel.tsx`), expandable Gemini/Groq/Internal-Tools cards, dynamic "Why Selected vs. Bypassed" card (`RoutingRationaleCard.tsx`), Swarm Debate inspector accordion, Failover & PII Redaction badges, 👍/👎 Bandit feedback buttons, Quick Test Scenarios, and `"How Routing Works"` link.
- **`/routing-guide` (`routing-guide/page.tsx`):** Human-readable technical explainer detailing complexity scoring, routing decisions, 6-signal domain weights (interactive domain selector), circuit breakers, bandit learning, governance guardrails, and firewall behavior.
- **`/dashboard` (`dashboard/page.tsx`):** Executive overview of system KPIs, health, and live telemetry.
- **`/graphs` (`graphs/page.tsx`):** Interactive `@xyflow/react` DAG topology viewer inspecting every node/edge, latency, tokens, and state output of any execution (`latest` or historical).
- **`/analytics` (`analytics/page.tsx`):** Recharts dashboards for latency percentiles (`p50`, `p90`, `p99`), pathway cost/efficiency matrix, tool invocations, Semantic KV-Cache savings, and Thompson Bandit arm posteriors.
- **`/models-tools` (`models-tools/page.tsx`):** Live model catalog, circuit breaker state monitor/reset controls, and interactive test runners for Calculator, Python Sandbox, CSV, RAG, Vision, and Audio tools.
- **`/benchmarks` (`benchmarks/page.tsx`):** Comparative evaluation runner contrasting Fixed Baseline vs. Adaptive NeuroRoute on quality parity, cost reduction, latency speedup, token savings, and escalation rate.
- **`/prompts` (`prompts/page.tsx`):** Curated Prompt Library (`20` categorized test scenarios in `frontend/lib/promptLibrary.ts`) that load cleanly into `/playground`.
- **`/history` (`history/page.tsx`):** Paginated execution history with full 15-field trace inspection.
- **`/settings` (`settings/page.tsx`):** Live database-backed governance editor for latency/token/cost/escalation ceilings, PII firewall switches, bandit/cache toggles, API key diagnostics, and active latency ping (`Database`, `Gemini`, `Groq`).

---

## 8. Repository Structure Overview

```text
NeuroRoute AI/
├── .github/
│   ├── workflows/ci.yml               # GitHub Actions CI (backend + frontend checks)
│   ├── CODEOWNERS                     # Mandatory review ownership boundaries
│   └── pull_request_template.md       # Standardized PR verification & changelog checklist
├── .env.example                       # Synced environment variable template
├── .nvmrc / .python-version           # Pinned runtime targets (Node 22 LTS / Python 3.12)
├── .pre-commit-config.yaml            # Local pre-commit & pre-push checks (Ruff, pytest, tsc)
├── pyproject.toml                     # Root Python config (bounded deps, Ruff, Mypy, Pytest)
├── docker-compose.yml                 # Backend + Frontend + optional pgvector Postgres stack
├── README.md / CONTRIBUTING.md / CHANGELOG.md / SECURITY.md
├── docs/
│   ├── PROJECT_CONTEXT.md             # This master technical context document
│   ├── adr/                           # Nygard Architecture Decision Records (0001–0004)
│   ├── architecture/                  # ARCHITECTURE.md, API_SPECIFICATION.md, DATA_MODEL.md
│   ├── deployment/                    # DEPLOYMENT_GUIDE.md (free-tier Vercel/Render/Supabase guide)
│   └── planning/                      # Local implementation & progress logs (gitignored)
├── examples/                          # Runnable curl, OpenAI SDK, and Workspace RAG examples
├── backend/
│   ├── Dockerfile & requirements*.txt
│   ├── data/neuroroute.db             # Default local SQLite database location
│   ├── app/
│   │   ├── main.py                    # FastAPI app entrypoint & lifespan DB/bandit hydration
│   │   ├── api/routes/                # Modular routers: requests, executions, analytics, models,
│   │   │                              # routing, tools, documents, benchmarks, health, openai_gateway
│   │   ├── benchmarking/              # Dataset, objective evaluator, comparative runner
│   │   ├── core/                      # Config, runtime_settings, exceptions, logging
│   │   ├── database/                  # SQLAlchemy models (16 tables) & async session engine
│   │   ├── evaluation/                # Confidence engine, 6 evaluators, escalation, guardrails
│   │   ├── observability/             # ExecutionTracer (SSE queues) & trace persistence
│   │   ├── orchestrator/              # LangGraph WorkflowBuilder, nodes, state, graph_executor, memory
│   │   ├── providers/                 # Base adapter, Gemini, Groq, ProviderRegistry
│   │   ├── routing/                   # AdaptiveRouter, BudgetManager, CircuitBreaker, Bandit, Cache, Heuristics
│   │   ├── schemas/                   # Pydantic API & complexity contracts
│   │   ├── security/                  # Deterministic PII & Secret Firewall
│   │   └── tools/                     # Calculator, Python sandbox, CSV, PDF, retrieval, media, WorkspaceKB
│   └── tests/                         # 19 pytest modules (117 passing tests)
└── frontend/
    ├── Dockerfile, package.json, .eslintrc.json, vitest.config.ts, tailwind.config.ts
    ├── __tests__/                     # Vitest unit suites (routingUtils, utils, apiClient)
    ├── app/                           # Next.js 15 App Router pages (10 feature pages + root)
    ├── components/                    # Modular UI (playground/*, chat/*, brand/*, layout/*)
    ├── context/                       # Persistent PlaygroundContext across routes
    ├── hooks/                         # useExecutionStream SSE hook
    ├── lib/                           # Modular API client barrel (lib/api/*), promptLibrary, utils
    └── public/                        # Canonical assets (logo.png, namelogo.png, favicon.ico, samples)
```

---

## 9. How to Use This Context with ChatGPT

When starting a fresh ChatGPT thread, paste or upload this file (`docs/PROJECT_CONTEXT.md`) along with your goal (e.g., *"You are helping me extend NeuroRoute AI; here is the complete system context"*). Key conventions to remind it to preserve:
1. All inference orchestrations flow through `NeuroRouteState` and `WorkflowBuilder` (`backend/app/orchestrator/`).
2. Governance ceilings and firewall toggles come from `runtime_settings.get()` rather than static constants.
3. Database logic must remain dual-mode compatible with both local SQLite (`aiosqlite`) and production PostgreSQL + `pgvector` (`asyncpg`).
4. Any new backend code must stay clean under `ruff check`, bounded `mypy`, and `pytest`, while frontend additions must import from `@/lib/api` and pass `npm run lint`, `tsc --noEmit`, `npm test`, and `npm run build`.
