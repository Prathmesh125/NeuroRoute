<p align="center">
  <img src="frontend/public/namelogo.png" alt="NeuroRoute AI" width="500" />
</p>

<p align="center">
  <strong>Self-Optimizing Adaptive AI Inference Architecture</strong>
</p>

---

# NeuroRoute AI — Self-Optimizing AI Inference Architecture

> **Tagline:** Intelligence That Knows How to Think.  
> **Competition Track:** SNH — AI Track (Problem Statement: SNH-AI-02)  
> **Version:** `1.0.0`

---

## 1. Overview

NeuroRoute AI is an adaptive AI inference orchestration platform that dynamically compiles and executes the optimal computational pathway for every incoming AI request. Rather than treating all queries identically with a single static model, NeuroRoute evaluates task complexity, tool requirements, and budget/SLA constraints to synthesize a LangGraph execution DAG—combining Google Gemini, Groq LPU, deterministic tools, hybrid RAG, 6-signal verification, Semantic KV-Caching, Contextual Thompson Sampling, and a PII/Secret Firewall.

---

## 2. Technology Stack

- **Frontend:** Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS, `@xyflow/react`, Recharts, Lucide React, TanStack Query.
- **Backend:** Python 3.12+ (`.python-version` = `3.12`), FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), LangGraph.
- **AI Providers:** Google Gemini (`gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.6-flash`) + Groq LPU (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`).
- **Database:** Dual SQLite (`aiosqlite`) local engine & PostgreSQL / Supabase (`asyncpg` + `pgvector`).
- **Containerization & CI:** Docker, Docker Compose, GitHub Actions CI.

---

## 3. Clean-Checkout Setup, Verification & Run Commands

### Prerequisites
- Python `3.12+` (`.python-version` = `3.12`)
- Node.js `20+` (`.nvmrc` = `22` LTS) & `npm`

### 3.1 Clean Install & Environment Configuration
```bash
# 1. Configure environment variables
cp .env.example .env

# 2. Backend virtual environment & dependencies
python3 -m venv backend/.venv
source backend/.venv/bin/activate  # on Windows: backend\.venv\Scripts\activate
pip install -r backend/requirements.txt -r backend/requirements-dev.txt

# 3. Frontend dependencies
cd frontend
npm ci
cd ..
```

### 3.2 Run Locally
```bash
# Terminal 1 — Start FastAPI backend (http://localhost:8000, Swagger at /docs)
cd backend
source .venv/bin/activate
uvicorn app.main:app --reload --port 8000

# Terminal 2 — Start Next.js frontend (http://localhost:3000)
cd frontend
npm run dev
```

### 3.3 Verification (Lint, Typecheck, Tests & Production Build)
```bash
# Backend verification
ruff check --config pyproject.toml backend/app backend/tests
mypy --config-file pyproject.toml backend/app
cd backend && pytest tests/ -v && cd ..

# Frontend verification
cd frontend
npm run lint
npx tsc --noEmit
npm test
npm run build
```

### 3.4 Docker Compose Setup
```bash
docker compose up --build
```

---

## 4. Documentation & Repository Map

- **Architecture & API:**
  - [Architecture Overview](docs/architecture/ARCHITECTURE.md)
  - [API Specification](docs/architecture/API_SPECIFICATION.md)
  - [Data Model Reference](docs/architecture/DATA_MODEL.md)
  - [Architecture Decision Records (ADRs)](docs/adr/README.md)
- **Deployment & Examples:**
  - [Free-Tier Deployment Guide](docs/deployment/DEPLOYMENT_GUIDE.md)
  - [Runnable API & SDK Examples](examples/README.md)
- **Governance & Community:**
  - [Contributing Guide](CONTRIBUTING.md)
  - [Security Policy](SECURITY.md)
  - [Changelog](CHANGELOG.md)
