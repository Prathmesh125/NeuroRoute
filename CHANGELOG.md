# Changelog

All notable changes to **NeuroRoute AI** are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added
- Automated GitHub Actions CI pipeline (`.github/workflows/ci.yml`), `.github/CODEOWNERS`, `.github/pull_request_template.md`, and `.pre-commit-config.yaml`.
- Root `pyproject.toml` (Ruff, Mypy, Pytest), bounded `backend/requirements.txt` constraints, `backend/requirements-dev.txt`, `.nvmrc`, and `.python-version`.
- Frontend ESLint (`eslint.config.mjs` / `next lint`) and Vitest unit testing setup (`frontend/__tests__/`).
- Architecture Decision Records (`docs/adr/0001`–`0004`), database schema reference (`docs/architecture/DATA_MODEL.md`), `CONTRIBUTING.md`, `SECURITY.md`, and runnable integration snippets in `examples/`.
- Expanded backend unit/integration tests covering circuit breakers, budget/memory management, OpenAI gateway auth, runtime settings, analytics endpoints, and Workspace KB workflows.

### Changed
- Reorganized repository structure: consolidated docs under `docs/`, moved local SQLite state into `backend/data/`, deduplicated brand assets into `frontend/public/`, and updated `API_SPECIFICATION.md`.
- Modularized `backend/app/api/routes/` (`requests.py`, `executions.py`, `analytics.py`) and added explicit `__init__.py` markers across all Python subpackages.
- Modularized `frontend/lib/api.ts` into domain modules under `frontend/lib/api/` and decomposed `frontend/app/playground/page.tsx` into `frontend/components/playground/*`.

---

## [1.0.0] - 2026-12-01

### Added
- **Dynamic LangGraph Orchestrator:** Real-time per-query DAG compilation, complexity classification, multi-turn session memory compaction, and SSE lifecycle streaming (`/api/v1/requests/stream`).
- **Multi-Provider Engine & Resilience:** Google Gemini + Groq LPU routing with proactive circuit breakers (`Closed` / `Open` / `Half-Open`), ordered SLA/quota step-down failover, and OpenAI-compatible gateway (`/v1/chat/completions`).
- **Deterministic & Multimodal Tool Suite:** Zero-token AST Calculator, `-I` isolated Python sandbox, Pandas CSV profiler, hybrid pgvector + TF-IDF Workspace Knowledge Base, Vision analyzer, and Audio transcriber.
- **6-Signal Verification & Governance:** Completeness, relevance, evidence support, logical consistency, tool validity, and format compliance scoring; automatic escalation; Level 4 Swarm Consensus Debate + Arbiter; Contextual Thompson Sampling feedback policy; Semantic KV-Cache; and PII/Secret Firewall.
- **Observability Web Console:** Next.js 15 dashboard featuring Adaptive Playground, collapsible Live Execution & Routing Flow, React Flow DAG viewer, Execution History, Prompt Library, Benchmarks, Analytics, Models & Tools, Routing Guide (`/routing-guide`), and Settings.
