# NeuroRoute AI — Architecture Specification

> **Tagline:** Intelligence That Knows How to Think.  
> **Problem Statement:** SNH-AI-02 — NeuroRoute: Self-Optimizing AI Inference Architecture  
> **Document Type:** System Architecture & Technical Design Document

---

## 1. System Overview & Architectural Paradigm

NeuroRoute AI is an adaptive AI inference platform that replaces fixed execution pipelines (`User Input → LLM → Output`) with an intelligent, self-optimizing orchestration layer. Incoming requests are analyzed in real-time, evaluated for complexity and task requirements, dynamically compiled into an optimal Directed Acyclic Graph (DAG) executed via LangGraph, validated using composite confidence scoring, and automatically escalated or terminated based on quality and computational budget.

```
                              ┌────────────────────────────────────────┐
                              │            Incoming Request            │
                              │       (Text / PDF / CSV / Code)        │
                              └───────────────────┬────────────────────┘
                                                  │
                                                  ▼
                              ┌────────────────────────────────────────┐
                              │       Intelligent Intake Engine        │
                              │    - Validation & ID Generation        │
                              │    - Attachment Parsing / Pre-extract  │
                              └───────────────────┬────────────────────┘
                                                  │
                                                  ▼
                              ┌────────────────────────────────────────┐
                              │      Complexity Estimation Engine      │
                              │   - Deterministic Heuristics (Regex,   │
                              │     Length, Code/Math/Entity Density)  │
                              │   - LLM-Assisted Fallback Classifier   │
                              │   - Budget & Capability Projection     │
                              └───────────────────┬────────────────────┘
                                                  │
                                                  ▼
                              ┌────────────────────────────────────────┐
                              │        Adaptive Dynamic Router         │
                              │   - Component Selection (Models/Tools) │
                              │   - Provider Availability & Constraints│
                              │   - Cost, Latency & Window Optimizer   │
                              └───────────────────┬────────────────────┘
                                                  │
                                                  ▼
                              ┌────────────────────────────────────────┐
                              │    Dynamic Execution Graph Generator   │
                              │   - LangGraph State Machine Compiler   │
                              │   - Node & Edge Dependency Synthesis   │
                              │   - Budget-bounded Conditional Paths   │
                              └───────────────────┬────────────────────┘
                                                  │
                                                  ▼
                              ┌────────────────────────────────────────┐
                              │     LangGraph Execution Environment    │
                              │   ┌──────────────────────────────────┐ │
                              │   │ Models: Flash-Lite / Flash / Pro │ │
                              │   │ Tools: Calc / PyExec / RAG / CSV │ │
                              │   └──────────────────────────────────┘ │
                              └───────────────────┬────────────────────┘
                                                  │
                                                  ▼
                              ┌────────────────────────────────────────┐
                              │      Confidence Estimation Engine      │
                              │   - Multi-Signal Scoring (Relevance,   │
                              │     Evidence, Tool Success, Schema)    │
                              │   - Verification & Hallucination Check │
                              └─────────┬────────────────────┬─────────┘
                                        │                    │
                          [Confidence < Threshold]    [Confidence >= Threshold
                           & Budget Available]         or Budget Exhausted]
                                        │                    │
                                        ▼                    ▼
                        ┌────────────────────────┐  ┌──────────────────┐
                        │  Escalation Controller │  │  Final Answer &  │
                        │ - Selects Stronger Path│  │  Trace Emission  │
                        │ - Records Reason       │  │ (SSE Stream & DB)│
                        │ - Loops into Graph     │  └──────────────────┘
                        └────────────────────────┘
```

---

## 2. Layered Architecture

The application is structured into four primary layers:

### 2.1 Presentation Layer (Frontend - Next.js 15+ App Router)
- **Framework:** React 19, Next.js (App Router), TypeScript.
- **Styling & UI:** Tailwind CSS, shadcn/ui design tokens, Lucide icons.
- **Visual Graph Rendering:** `@xyflow/react` (React Flow) with custom nodes for Model, Tool, RAG, Estimator, and Evaluator states.
- **Data Visualization:** Recharts for latency, token consumption, cost distributions, and benchmark comparative Pareto curves.
- **State & Communication:** TanStack Query for caching and server state; Server-Sent Events (SSE) `EventSource` subscriber for real-time node execution status streaming.

### 2.2 Orchestration & Routing Layer (Backend - FastAPI & LangGraph)
- **API Engine:** FastAPI (Python 3.12+), Pydantic v2 schemas for strict contract enforcement.
- **State Machine:** LangGraph `StateGraph` dynamically constructed per request with runtime conditional edge dispatching.
- **Complexity Estimator:** Dual-tier hybrid engine combining deterministic regex/AST/statistical heuristics with a calibrated lightweight LLM fallback.
- **Adaptive Router:** Model and tool router computing Pareto-optimal component allocations against user constraints (max latency, cost ceiling, accuracy target).
- **Evaluation & Escalation:** Multi-signal confidence engine with automated escalation loops and loop-prevention termination guards.

### 2.3 Computational Component Layer (Provider & Tool Abstraction)
- **Model Provider Abstraction:** Uniform `BaseLLMProvider` contract supporting:
  - Google Gemini (Gemini 2.5 Flash, Gemini Flash-Lite, Gemini 2.5 Pro / Advanced).
  - Extensible adapters for Groq and OpenRouter.
  - Strict token extraction, latency timers, error categorizers (rate limits, context overflow, auth failures).
- **Tool Ecosystem:**
  - `CalculatorTool`: Safe arithmetic & algebraic evaluator with timeout.
  - `PythonExecutorTool`: Subprocess-isolated, timeout-restricted (default 5s), memory-limited, read-only filesystem sandbox for statistical calculations, numpy, and pandas operations.
  - `CSVAnalyzerTool`: Schema-aware tabular parsing, descriptive statistics, anomaly detection, and controlled aggregation.
  - `RAGRetrievalEngine`: Ingestion pipeline for PDFs/text with semantic chunking, embeddings, and vector similarity search.
  - `VerificationComponent`: Grounding and fact-checking module verifying answers against retrieved evidence or computational tool outputs.

### 2.4 Persistence & Observability Layer
- **Relational Storage:** SQLAlchemy (asyncio) supporting PostgreSQL (with pgvector) for production and SQLite (with aiosqlite / vector extension) for self-contained, out-of-the-box local development and testing.
- **Event Streaming:** In-memory async broadcast channels streaming fine-grained execution events (node_started, node_completed, tool_output, token_update, escalation) via SSE.
- **Observability:** Integrated execution tracing with millisecond-precision node timers, token accumulators, cost calculators, structured logging, and optional Langfuse exporter.

---

## 3. LangGraph State Machine Specification

The shared LangGraph state adheres to a strongly-typed Pydantic model containing exactly the 21 fields specified in PRD Section 5.4:

| State Field | Type | Description |
|---|---|---|
| `request_id` | `str` | Unique UUID for the incoming user request |
| `user_input` | `str` | Raw input prompt or instructions |
| `attachments` | `List[AttachmentMetadata]` | List of attached files (PDF, CSV, code) |
| `task_type` | `TaskType` (Enum) | Classified category (factual, math, code, rag, tabular, analytical) |
| `complexity_level` | `int` (1-4) | Calibrated complexity level |
| `complexity_score` | `float` (0.0-1.0) | Continuous complexity score |
| `execution_budget` | `ExecutionBudget` | Max steps, max model calls, max tokens, cost ceiling |
| `selected_components` | `List[str]` | IDs of models and tools scheduled by the router |
| `execution_graph` | `GraphDefinition` | Node and edge topology generated for the request |
| `current_node` | `Optional[str]` | Currently executing node identifier |
| `component_outputs` | `Dict[str, Any]` | Dictionary of outputs keyed by component/node ID |
| `tool_results` | `List[ToolExecutionResult]` | Execution records for all invoked tools |
| `retrieved_context` | `List[DocumentChunk]` | Context passages retrieved from documents |
| `verification_results`| `Optional[VerificationResult]` | Grounding and consistency validation results |
| `confidence_score` | `float` (0.0-1.0) | Multi-signal composite confidence |
| `escalation_count` | `int` | Number of escalation attempts executed |
| `token_usage` | `TokenUsage` | Input, output, and total token counters |
| `estimated_cost` | `float` | Cumulative calculated cost in USD |
| `total_latency` | `float` | Cumulative execution time in seconds |
| `execution_status` | `ExecutionStatus` (Enum)| PENDING, RUNNING, COMPLETED, ESCALATED, FAILED, TERMINATED |
| `final_answer` | `Optional[str]` | Synthesized final response presented to the user |
| `termination_reason` | `Optional[str]` | Reason for completion (e.g. THRESHOLD_MET, BUDGET_REACHED) |

---

## 4. Multi-Signal Confidence & Escalation Algorithm

Confidence is mathematically formulated as an explainable weighted linear combination of verified signals rather than trusting raw LLM self-confidence:

$$\text{Confidence} = w_r \cdot S_{\text{relevance}} + w_e \cdot S_{\text{evidence}} + w_t \cdot S_{\text{tool\_success}} + w_c \cdot S_{\text{consistency}} + w_s \cdot S_{\text{schema}}$$

Where:
- $S_{\text{relevance}} \in [0, 1]$: Semantic overlap between prompt query terms and generated answer.
- $S_{\text{evidence}} \in [0, 1]$: Grounding score (proportion of generated claims supported by retrieved context or tool results).
- $S_{\text{tool\_success}} \in [0, 1]$: 1.0 if all invoked computational tools exited cleanly with exit code 0; 0.0 if failed or syntax error occurred.
- $S_{\text{consistency}} \in [0, 1]$: Consistency check across steps or between explanation and numerical result.
- $S_{\text{schema}} \in [0, 1]$: Output structure conformance against expected schema.

### Escalation Policy
An escalation is triggered if:
$$\text{Confidence} < \tau_{\text{threshold}} \quad \text{AND} \quad \text{escalation\_count} < \text{max\_escalations} \quad \text{AND} \quad \text{cost} < \text{cost\_ceiling}$$

Upon escalation:
1. The escalation reason is recorded in the trace (e.g., `LOW_CONFIDENCE_UNVERIFIED_CLAIM`).
2. The router promotes the request to the next tier model (e.g., Gemini Flash $\rightarrow$ Gemini Pro / Advanced) or introduces a missing verification/retrieval node.
3. The graph transitions back through the synthesized fallback path with accumulated state.
4. If budget limits or max escalations (default: 2) are reached, the system executes graceful termination with a transparent uncertainty disclosure.

---

## 5. Benchmarking Architecture: Fixed vs. Adaptive

NeuroRoute includes a built-in, scientific benchmarking engine that evaluates identical prompt sets across two concurrent pipelines:

```
                       ┌─────────────────────────────┐
                       │   Benchmark Request Suite   │
                       │ (Simple, Math, RAG, Code)   │
                       └──────────────┬──────────────┘
                                      │
                 ┌────────────────────┴────────────────────┐
                 │                                         │
                 ▼                                         ▼
   ┌───────────────────────────┐             ┌───────────────────────────┐
   │    Baseline A: Fixed      │             │    Baseline B: Adaptive   │
   │ - Single Fixed Model      │             │ - Dynamic Complexity Est. │
   │ - Static Linear Pipeline  │             │ - Component/Tool Routing  │
   │ - No Dynamic Tools        │             │ - Confidence & Escalation │
   └─────────────┬─────────────┘             └─────────────┬─────────────┘
                 │                                         │
                 └────────────────────┬────────────────────┘
                                      │
                                      ▼
                       ┌─────────────────────────────┐
                       │ Comparative Evaluator Engine│
                       │ - Quality/Accuracy Scoring  │
                       │ - Latency Distribution (ms) │
                       │ - Token & Cost Tracking ($) │
                       │ - Pareto Trade-off Analysis │
                       └─────────────────────────────┘
```

The evaluator measures empirical metrics without fabrication:
- **Cost Reduction Percentage:** $(1 - \frac{\text{Cost}_{\text{adaptive}}}{\text{Cost}_{\text{fixed}}}) \times 100\%$
- **Latency Acceleration:** Speedup on Level 1 & 2 tasks.
- **Accuracy Parity / Gain:** Correctness on mathematical, tabular, and evidence-grounded queries.

