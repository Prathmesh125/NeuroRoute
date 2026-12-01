# Architecture Decision Records (ADRs)

This directory captures key architectural decisions for **NeuroRoute AI** using the lightweight [Nygard ADR format](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) (`Context`, `Decision`, `Consequences`).

| ID | Title | Status |
| :--- | :--- | :--- |
| [0001](0001-dual-database-sqlite-postgres-pgvector.md) | Dual-Mode Async Database Layer (SQLite + PostgreSQL/pgvector) | Accepted |
| [0002](0002-langgraph-dynamic-dag-orchestration.md) | Per-Request Dynamic DAG Compilation via LangGraph | Accepted |
| [0003](0003-multi-provider-groq-gemini-circuit-breaker.md) | Multi-Provider Routing with Proactive Circuit Breakers & Step-Down | Accepted |
| [0004](0004-six-signal-confidence-verification-and-thompson-bandit.md) | Six-Signal Confidence Verification & Contextual Thompson Sampling | Accepted |
