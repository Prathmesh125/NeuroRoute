# NeuroRoute AI — Data Model Reference

NeuroRoute AI uses SQLAlchemy 2.0 async declarative models (`backend/app/database/models.py`) across both **SQLite** (`aiosqlite`) locally and **PostgreSQL + `pgvector`** (`asyncpg`) in production.

---

## Core Entity Relationships

```text
requests (RequestModel)
  └──< executions (ExecutionModel)
         ├──< execution_nodes (ExecutionNodeModel)
         ├──< execution_edges (ExecutionEdgeModel)
         ├──< execution_events (ExecutionEventModel)
         └──  execution_feedback (ExecutionFeedbackModel, 1:1)

workspace_documents (WorkspaceDocumentModel)
  └──< document_chunks (DocumentChunkModel)

conversation_sessions (ConversationSessionModel)
  └──< conversation_turns (ConversationTurnModel)

benchmark_runs (BenchmarkRunModel)
  └──< benchmark_results (BenchmarkResultModel)
```

---

## Table Catalog

| Model Class | Table Name | Purpose |
| :--- | :--- | :--- |
| `RequestModel` | `requests` | Stores raw (redacted) prompt text, detected `task_type`, `complexity_level`, and `complexity_score`. |
| `ExecutionModel` | `executions` | Execution summary: `status`, `selected_strategy`, latency, cost, tokens, confidence, `cache_hit`, and `cost_saved_usd`. |
| `ExecutionNodeModel` | `execution_nodes` | Per-node telemetry inside the DAG (`component_id`, `component_type`, latency, tokens, cost, errors). |
| `ExecutionEdgeModel` | `execution_edges` | Directed edges connecting executed DAG nodes (`source_node_id -> target_node_id`, `condition`). |
| `ExecutionEventModel` | `execution_events` | Chronological lifecycle audit events (`COMPLEXITY_ESTIMATED`, `ROUTE_DECIDED`, `SECURITY_FIREWALL`, etc.). |
| `ComponentRegistryModel` | `component_registry` | Synchronized catalog of registered AI models, internal tools, capabilities, and enabled status. |
| `BenchmarkRunModel` | `benchmark_runs` | Parent benchmark evaluation runs comparing Fixed Baseline vs. Adaptive NeuroRoute pipelines. |
| `BenchmarkResultModel` | `benchmark_results` | Per-case quality, latency, token count, and cost comparisons linked to `benchmark_runs`. |
| `WorkspaceDocumentModel` | `workspace_documents` | Metadata and enabled toggle for uploaded persistent Workspace Knowledge Base files. |
| `DocumentChunkModel` | `document_chunks` | Indexed text chunks and vector embeddings (`JSON` / native `pgvector`) linked to `workspace_documents`. |
| `ConversationSessionModel` | `conversation_sessions` | Persistent multi-turn chat sessions with compacted memory summary state. |
| `ConversationTurnModel` | `conversation_turns` | Individual user/assistant conversation turns linked to sessions and execution IDs. |
| `SemanticCacheEntryModel` | `semantic_cache` | Semantic KV-Cache entries keyed by normalized prompt SHA-256 hash + embedding vector. |
| `ExecutionFeedbackModel` | `execution_feedback` | User thumbs feedback (`+1` / `-1`) and computed continuous reward linked 1:1 to `executions`. |
| `BanditArmStatModel` | `bandit_arm_stats` | Contextual Thompson Sampling Beta posteriors (`alpha`, `beta`, `pulls`, `avg_reward`) per `(context_bucket, model_id)`. |
| `SystemSettingModel` | `system_settings` | Runtime governance ceilings (`max_escalations`, `token_ceiling`, `max_cost_per_request_usd`) and firewall/routing toggles. |
