# ADR 0003: Multi-Provider Routing with Proactive Circuit Breakers & Step-Down

- **Status:** Accepted
- **Date:** 2026-11-24

## Context

Single-provider AI apps suffer hard outages and latency spikes during free-tier rate limits (`429`), daily RPD caps, or frontier model timeouts (`40s+` tail latency). Reactive retries against an already degraded frontier tier waste the user's wall-clock SLA budget.

## Decision

Combine **Google Gemini** (`gemini-3.5-flash-lite`, `gemini-3.5-flash`, `gemini-3.6-flash`) and **Groq LPU** (`openai/gpt-oss-20b`, `openai/gpt-oss-120b`) behind a unified `ProviderRegistry` with an in-memory **Proactive Circuit Breaker** (`backend/app/routing/circuit_breaker.py`):
- Tracks sliding p95 latency, 1-minute RPM, and daily RPD per model across `CLOSED`, `OPEN`, and `HALF_OPEN` states.
- Opens proactively when SLAs or quotas breach so subsequent requests bypass doomed waits pre-flight.
- Executes deterministic SLA/cost step-down (`Advanced -> Standard -> Light/Groq 120B`) while surfacing explicit `fallback_triggered` and `intended_model` telemetry to callers.

## Consequences

- **Positive:** Eliminates repeated 40s timeouts during provider throttling, gives sub-150ms LPU fast-paths for Level 1/2 tasks, and keeps failover transparent in UI and OpenAI-compatible responses (`/v1/chat/completions`).
- **Negative:** Breaker state is currently in-process memory (resettable via `/api/v1/models/{model_id}/reset-breaker`), so multi-replica deployments maintain per-worker breaker counters unless backed by Redis later.
