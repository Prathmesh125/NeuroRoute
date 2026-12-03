"""Strongly-typed LangGraph Execution State container with all 21 PRD fields."""

from typing import Any, Dict, List, Optional, TypedDict


class AttachmentMetadata(TypedDict):
    filename: str
    file_type: str
    size_bytes: int
    content: Optional[str]


class ToolExecutionRecord(TypedDict):
    tool_id: str
    tool_name: str
    input_parameters: Dict[str, Any]
    output: Any
    exit_code: int
    execution_time_ms: float
    error: Optional[str]


class DocumentChunk(TypedDict):
    chunk_id: str
    document_name: str
    page_number: Optional[int]
    content: str
    similarity_score: float


class VerificationRecord(TypedDict):
    is_grounded: bool
    unverified_claims: List[str]
    evidence_support_score: float
    tool_consistency_score: float
    notes: str


class NeuroRouteState(TypedDict):
    # 1. Unique execution & request identifiers
    request_id: str
    execution_id: Optional[str]
    # 2. Raw input prompt or instructions
    user_input: str
    # 3. Attached files (PDF, CSV, code, txt)
    attachments: List[Dict[str, Any]]
    # Optional runtime user constraints and provider preferences
    constraints: Optional[Dict[str, Any]]

    # 4. Classified task taxonomy (factual, math, code, rag, tabular, reasoning)
    task_type: str
    # 5. Complexity level (1 to 4)
    complexity_level: int
    # 6. Continuous complexity score (0.0 to 1.0)
    complexity_score: float
    # 7. Allocated computational budget
    execution_budget: Dict[str, Any]
    # 8. List of component IDs scheduled by router
    selected_components: List[str]

    # 9. Dynamic execution graph structure (nodes & edges)
    execution_graph: Dict[str, Any]
    # 10. Currently executing graph node ID
    current_node: Optional[str]

    # 11. Intermediate component outputs dictionary
    component_outputs: Dict[str, Any]
    # 12. Records of all external tools executed
    tool_results: List[Dict[str, Any]]
    # 13. Retrieved document passages (RAG)
    retrieved_context: List[Dict[str, Any]]
    # Multimodal image/audio extracted context & native parts
    media_context: Optional[Dict[str, Any]]
    # 14. Verification and grounding evaluation result
    verification_results: Optional[Dict[str, Any]]

    # 15. Multi-signal composite confidence score (0.0 to 1.0)
    confidence_score: float
    # 16. Count of automatic escalations executed
    escalation_count: int

    # 17. Input, output, and total token usage counter
    token_usage: Dict[str, int]
    # 18. Cumulative calculated financial cost in USD
    estimated_cost: float
    # 19. Cumulative round-trip execution latency in seconds
    total_latency: float

    # 20. Lifecycle execution status (PENDING, RUNNING, COMPLETED, ESCALATED, FAILED, TERMINATED)
    execution_status: str
    # 21. Synthesized final answer presented to user
    final_answer: Optional[str]
    # 22. Explanation of why execution terminated (e.g. QUALITY_THRESHOLD_MET, BUDGET_REACHED)
    termination_reason: Optional[str]
    # 23. Execution mode (live vs autonomous_fallback)
    provider_mode: Optional[str]
    # 24. Actionable diagnostic or restriction notice
    auth_notice: Optional[str]
    # 25. Failover telemetry when intended model steps down or switches provider
    fallback_triggered: Optional[bool]
    intended_model: Optional[str]
    fallback_reason: Optional[str]
    # 26. Real-time token streaming flag
    stream_tokens: Optional[bool]
    # 27. Multi-turn session memory & auto-compaction telemetry
    session_id: Optional[str]
    conversation_history: Optional[List[Dict[str, Any]]]
    memory_context: Optional[str]
    memory_turn_count: Optional[int]
    memory_compacted: Optional[bool]
    # 28. Semantic KV-Cache hit metrics
    cache_hit: Optional[bool]
    cache_type: Optional[str]
    cache_similarity: Optional[float]
    cost_saved_usd: Optional[float]
    # 29. Multi-agent Consensus / Debate telemetry
    consensus_result: Optional[Dict[str, Any]]
    # 30. Runtime wall-clock tracker & Security Firewall telemetry
    started_at_wall: Optional[float]
    started_at_utc: Optional[Any]
    redaction_telemetry: Optional[Dict[str, Any]]
    # 31. Trace persistence telemetry
    persisted: Optional[bool]
    persistence_error: Optional[str]
