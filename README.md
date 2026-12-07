<p align="center">
  <img src="frontend/public/namelogo.png" alt="NeuroRoute AI" width="480" />
</p>

<h3 align="center">Self-Optimizing Adaptive AI Inference Architecture</h3>

<p align="center">
  <em>Intelligence That Knows How to Think — Dynamic LangGraph Routing, Multi-Provider Failover, Semantic KV-Caching, and Deterministic Tool Offloading.</em>
</p>

<p align="center">
  <a href="https://neurorouteai.vercel.app"><img src="https://img.shields.io/badge/Live%20App-neurorouteai.vercel.app-ff7a00?style=flat-square" alt="Live App" /></a>
  <img src="https://img.shields.io/badge/Next.js-15-black?style=flat-square&logo=next.js" alt="Next.js 15" />
  <img src="https://img.shields.io/badge/FastAPI-Python%203.12+-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI Python 3.12+" />
  <img src="https://img.shields.io/badge/LangGraph-DAG%20Orchestrator-1c3c3c?style=flat-square" alt="LangGraph" />
  <img src="https://img.shields.io/badge/PostgreSQL-pgvector-336791?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL pgvector" />
  <img src="https://img.shields.io/badge/Version-1.0.0-blue?style=flat-square" alt="Version 1.0.0" />
</p>

---

## Overview

**NeuroRoute AI** is a full-stack adaptive AI inference orchestration platform that dynamically compiles and executes the optimal computational pathway for every incoming prompt.

Instead of sending every request—from trivial arithmetic to multi-step reasoning—to a single expensive frontier model, NeuroRoute AI evaluates query complexity, modality, tool needs, and cost/latency SLAs in real time to synthesize a **LangGraph execution DAG** backed by Google Gemini, Groq LPU, deterministic sandboxes, hybrid `pgvector` RAG, and Semantic KV-Caching.

---

## Key Capabilities

- **Adaptive Complexity & Bandit Routing:** Classifies incoming requests across complexity tiers and uses **Contextual Thompson Sampling** to balance quality, latency, and cost per query.
- **Multi-Provider Execution & Resilience:** Routes across **Google Gemini** (`gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.6-flash`) and **Groq LPU** (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`) with per-model **circuit breakers**, geo/quota classification, and automatic cross-provider failover.
- **Zero-Token Deterministic Offloading:** Offloads exact math, code execution, and tabular analysis to native tools—an isolated Python subprocess sandbox (`-I` mode, 5s timeout), AST math evaluator, and in-memory Pandas CSV/Excel streamer.
- **Semantic KV-Cache & Hybrid RAG:** Deduplicates exact and semantically similar queries via `pgvector` embeddings for sub-millisecond `$0.00` responses, and grounds answers over uploaded workspace documents.
- **6-Signal Verification & Consensus Debate:** Scores response confidence, grounds citations, and optionally runs parallel multi-model **Consensus Debate** (`Gemini + Groq 120B Arbiter`).
- **PII & Secret Firewall:** Configurable pre-execution guardrails to mask emails, phone numbers, and secrets or enforce strict blocking before any prompt leaves your server.
- **OpenAI-Compatible Gateway & Live SSE Tracing:** Drop-in `/v1/chat/completions` & `/v1/models` endpoints plus real-time Server-Sent Events (SSE) execution telemetry in the web console.
- **Responsive Desktop & Mobile Control Plane:** Warm-ivory light mode and obsidian dark mode with a floating mobile bottom navigation bar, live backend wake-up status pill, and interactive DAG visualization.

---

## System Architecture

```mermaid
flowchart LR
    U["Client / Web Console / OpenAI SDK"] --> FW["PII & Secret Firewall"]
    FW --> CACHE{"Semantic KV-Cache\n(pgvector + Exact)"}
    CACHE -- "Hit ($0.00)" --> OUT["Streamed Response + Telemetry"]
    CACHE -- "Miss" --> ROUTER["Complexity Scorer &\nThompson Bandit Router"]
    ROUTER --> DAG["LangGraph DAG Orchestrator"]
    DAG --> GEM["Google Gemini\n(3.5 Lite / 3.5 / 3.6)"]
    DAG --> GROQ["Groq LPU\n(GPT-OSS 20B / 120B)"]
    DAG --> TOOLS["Deterministic Tools\n(Python Sandbox / AST / Pandas / RAG)"]
    GEM --> VER["6-Signal Verifier &\nCircuit Breakers"]
    GROQ --> VER
    TOOLS --> VER
    VER --> DB[("PostgreSQL + pgvector\n(or Local SQLite)")]
    VER --> OUT
```

---

## Control Plane Views

| Route | Purpose |
| :--- | :--- |
| `/playground` | Interactive chat, multimodal attachments (PDF, CSV, Excel, image, audio), live SSE routing flow, and workspace KB grounding |
| `/dashboard` | Real-time KPI overview, provider health, spend/latency distribution, and recent execution feed |
| `/graphs` | Interactive `@xyflow/react` DAG topology inspector for any recorded execution |
| `/analytics` | Cost savings, KV-cache hit rate, token economics, and Thompson Sampling bandit telemetry |
| `/models-tools` | Configured Gemini/Groq tiers, circuit-breaker states, and native deterministic tool registry |
| `/benchmarks` | Fixed-baseline vs. Adaptive NeuroRoute head-to-head evaluation runner |
| `/prompts` | Categorized evaluation prompt library across reasoning, coding, RAG, math, and vision |
| `/history` | Filterable execution audit log with full trace inspection |
| `/settings` | Live governance toggles (PII firewall, auto-escalation, semantic cache, bandit routing) and system ping |
| `/routing-guide` | Interactive walkthrough of NeuroRoute's scoring, routing, and verification pipeline |

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, `@xyflow/react`, Recharts, TanStack Query, Lucide React, Vitest |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), LangGraph, Uvicorn |
| **AI Providers** | Google GenAI SDK (`gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.6-flash`), GroqCloud LPU (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`) |
| **Storage** | PostgreSQL 15 + `pgvector` (Supabase) for production; zero-config SQLite (`aiosqlite`) for local development |
| **DevOps & CI** | Docker, Docker Compose, GitHub Actions (`ruff`, `mypy`, `pytest`, `eslint`, `tsc`, `vitest`, `next build`) |

---

## Repository Structure

```text
NeuroRoute AI/
├── backend/
│   ├── app/
│   │   ├── api/routes/      # FastAPI endpoints (requests, executions, analytics, benchmarks, documents, health, OpenAI gateway)
│   │   ├── core/            # Config, logging, lifespan, and security/PII firewall
│   │   ├── db/              # Async SQLAlchemy models & session management (PostgreSQL / SQLite)
│   │   ├── orchestrator/    # LangGraph state machine, DAG executor, and SSE streaming
│   │   ├── providers/       # Google Gemini & Groq LPU clients with error classification & failover
│   │   ├── routing/         # Complexity scorer, Thompson Sampling bandit, circuit breakers, semantic cache
│   │   └── tools/           # Isolated Python sandbox, AST calculator, tabular streamer, hybrid RAG
│   └── tests/               # Pytest unit & integration test suite
├── frontend/
│   ├── app/                 # Next.js 15 App Router pages
│   ├── components/          # Layout shell, mobile bottom nav, playground, DAG flow, charts, theme UI
│   ├── context/             # Playground & Theme React contexts
│   ├── hooks/               # SSE execution streaming hook
│   ├── lib/                 # Typed API client, backend wake-up probe, routing & benchmark helpers
│   └── __tests__/           # Vitest unit tests
├── docs/                    # Architecture, API spec, data model, ADRs, and deployment guide
├── examples/                # Runnable API & OpenAI SDK examples
└── docker-compose.yml       # Full-stack local container setup
```

---

## Quickstart

### Prerequisites
- **Python** `3.12+` (`.python-version` = `3.12`)
- **Node.js** `20+` (`.nvmrc` = `22` LTS) & `npm`

### 1. Clean Install & Environment Setup
```bash
# Configure environment variables (add GEMINI_API_KEY and/or GROQ_API_KEY)
cp .env.example .env

# Backend setup
python3 -m venv backend/.venv
source backend/.venv/bin/activate  # Windows: backend\.venv\Scripts\activate
pip install -r backend/requirements.txt -r backend/requirements-dev.txt

# Frontend setup
cd frontend
npm ci
cd ..
```

### 2. Run Locally
```bash
# Terminal 1 — FastAPI backend (http://localhost:8000, Swagger UI at /docs)
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000

# Terminal 2 — Next.js frontend (http://localhost:3000)
cd frontend
npm run dev
```

### 3. Run With Docker Compose
```bash
docker compose up --build
```

### 4. Verification (Lint, Typecheck, Tests & Production Build)
```bash
# Backend
ruff check --config pyproject.toml backend/app backend/tests
mypy --config-file pyproject.toml backend/app
cd backend && pytest tests/ -v && cd ..

# Frontend
cd frontend
npm run lint
npx tsc --noEmit
npm test
npm run build
```

---

## Documentation & Governance

- **Architecture & API:**
  - [Architecture Overview](docs/architecture/ARCHITECTURE.md)
  - [API Specification](docs/architecture/API_SPECIFICATION.md)
  - [Data Model Reference](docs/architecture/DATA_MODEL.md)
  - [Architecture Decision Records (ADRs)](docs/adr/README.md)
- **Deployment & Examples:**
  - [Deployment Guide](docs/deployment/DEPLOYMENT_GUIDE.md)
  - [Runnable API & SDK Examples](examples/README.md)
- **Project Governance:**
  - [Contributing Guide](CONTRIBUTING.md)
  - [Security Policy](SECURITY.md)
  - [Changelog](CHANGELOG.md)
