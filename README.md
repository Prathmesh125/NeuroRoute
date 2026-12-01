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
> **Status:** Phase 0 Complete · Foundation Verified  

---

## 1. Overview
NeuroRoute AI is an adaptive AI inference orchestration platform that dynamically compiles and executes the optimal computational pathway for every incoming AI request. Rather than treating all queries identically with a single static model, NeuroRoute evaluates task complexity, tool requirements, and budget constraints to synthesize an execution Directed Acyclic Graph (DAG) executed via LangGraph.

---

## 2. Technology Stack

- **Frontend:** Next.js 15+ (App Router), React 19, TypeScript, Tailwind CSS, `@xyflow/react`, Recharts, Lucide React, TanStack Query.
- **Backend:** Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2.0 (async), LangGraph.
- **Primary AI Provider:** Google Gemini API (Flash-Lite, Flash, Pro/Advanced).
- **Database:** Dual SQLite (`aiosqlite`) local engine & Supabase PostgreSQL (`asyncpg` + `pgvector`).
- **Containerization:** Docker & Docker Compose.

---

## 3. Quickstart & Local Development

### Prerequisites
- Node.js `v20+` & npm
- Python `3.12+`

### 3.1 Backend Setup
```bash
# 1. Navigate to backend
cd backend

# 2. Activate virtual environment
source .venv/bin/activate  # on Windows: .venv\Scripts\activate

# 3. Start FastAPI server
uvicorn app.main:app --reload --port 8000

# 4. Run automated tests
pytest tests/ -v
```
Backend will be live at `http://localhost:8000` (Docs at `http://localhost:8000/docs`).

### 3.2 Frontend Setup
```bash
# 1. Navigate to frontend
cd frontend

# 2. Run Next.js development server
npm run dev
```
Frontend will be live at `http://localhost:3000`.

### 3.3 Docker Compose Setup
```bash
docker-compose up --build
```

---

## 4. Acceptance Criteria Checklist (Phase 0)
- [x] Backend FastAPI application starts and handles requests on port 8000.
- [x] Dual-mode database layer initializes tables in `neuroroute.db` automatically.
- [x] Health endpoint `GET /api/v1/health` responds `200 OK`.
- [x] Next.js 15 App Router frontend builds and runs on port 3000.
- [x] Frontend successfully pings and displays backend status in real-time.
- [x] Pytest test suite passes with 100% success rate.
- [x] Docker and Docker Compose configurations validated.

# NeuroRoute
