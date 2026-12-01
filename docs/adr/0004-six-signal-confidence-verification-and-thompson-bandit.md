# ADR 0004: Six-Signal Confidence Verification & Contextual Thompson Sampling

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Routing to lighter/faster models lowers cost and latency, but blindly trusting cheap outputs risks hallucinations, incomplete code, or missing RAG citations. Static routing rules also fail to adapt over time to real-world model accuracy across specific query domains.

## Decision

Pair deterministic verification with online policy learning:
1. **Six-Signal Confidence Evaluator (`backend/app/evaluation/confidence.py`):** Computes a domain-weighted score (`0.0`–`1.0`) from relevance, completeness, evidence support, logical consistency, tool validity, and format validity. Responses below threshold trigger budget-guarded tier escalation (`escalation.py`), capped by persistent `SystemSettingModel` ceilings (`guardrails.py`).
2. **Contextual Thompson Sampling (`backend/app/routing/bandit_router.py`):** Maintains Beta `(alpha, beta)` posteriors per `(context_bucket, model_id)` in `BanditArmStatModel`, updated from user thumbs feedback (`/executions/{id}/feedback`) combined with latency, cost, and confidence reward signals.

## Consequences

- **Positive:** Safely routes simple queries to fast/cheap tiers without silent quality regressions, provides calibrated quality telemetry in `/analytics`, and continuously improves automatic model selection from feedback.
- **Negative:** Adds an evaluation pass on Level 3–4 / verified replies and requires cold-start safety guards (minimum feedback pull counts) before allowing bandit priors to outweigh base heuristics.
