# Contributing to NeuroRoute AI

Thank you for contributing to **NeuroRoute AI**! Follow these guidelines to keep the backend orchestrator, multi-provider router, frontend playground, and test suite clean and verifiable.

---

## 1. Local Development Setup

### Prerequisites
- **Python:** `3.12+` (`.python-version` = `3.12`)
- **Node.js:** `20+` (`.nvmrc` = `22` LTS) & `npm`

### Backend Setup
```bash
cp .env.example .env
python3 -m venv backend/.venv
source backend/.venv/bin/activate
pip install -r backend/requirements.txt -r backend/requirements-dev.txt
```

### Frontend Setup
```bash
cd frontend
npm ci
```

---

## 2. Running Tests, Linters & Builds

Every change must pass both backend and frontend verification checks before opening a pull request:

```bash
# Backend Lint, Type Check & Tests
ruff check --config pyproject.toml backend/app backend/tests
mypy --config-file pyproject.toml backend/app
cd backend && pytest tests/ -v

# Frontend Lint, Type Check, Unit Tests & Production Build
cd frontend
npm run lint
npx tsc --noEmit
npm test
npm run build
```

Optional pre-commit/pre-push automation:
```bash
pip install pre-commit
pre-commit install
pre-commit install --hook-type pre-push
```

---

## 3. Branch & Pull Request Workflow

1. Create a descriptive branch from `main` (`feat/...`, `fix/...`, `refactor/...`, `docs/...`).
2. Keep commits focused and well-scoped. Never commit `.env*`, local `*.db` files, `.next/`, or `.venv/`.
3. Add or update automated tests whenever adding routing rules, evaluators, tools, API endpoints, or frontend utilities.
4. Update `CHANGELOG.md` under `[Unreleased]` and update docs (`docs/architecture/`, `docs/adr/`, `README.md`) when behavior or architecture changes.
5. Complete every checklist item in `.github/pull_request_template.md`.

---

## 4. Coding & Documentation Conventions

- **Python (`backend/`):** Follow `pyproject.toml` Ruff rules (`line-length = 100`, target `py312`), add explicit type annotations on parameters and return types, and provide concise docstrings on every public class, schema, and route handler.
- **TypeScript / React (`frontend/`):** Strict TypeScript (`tsc --noEmit`), modular functional components under `frontend/components/`, domain-scoped API modules under `frontend/lib/api/`, and concise JSDoc comments on exported helpers and types.
- **Architectural Changes:** Record major architectural choices under `docs/adr/` using the lightweight Nygard ADR format (`Context / Decision / Consequences`).
