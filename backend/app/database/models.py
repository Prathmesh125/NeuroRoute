"""SQLAlchemy declarative models for requests, dynamic executions, registry, and benchmarks."""

import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    JSON,
)
from sqlalchemy.orm import DeclarativeBase, relationship


class Base(DeclarativeBase):
    pass


def generate_uuid() -> str:
    return str(uuid.uuid4())


def utc_now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class RequestModel(Base):
    __tablename__ = "requests"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(64), nullable=True, default="default-user")
    input_text = Column(Text, nullable=False)
    task_type = Column(String(32), nullable=True)
    complexity_level = Column(Integer, nullable=True)
    complexity_score = Column(Float, nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    executions = relationship("ExecutionModel", back_populates="request", cascade="all, delete-orphan")


class ExecutionModel(Base):
    __tablename__ = "executions"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    request_id = Column(String(36), ForeignKey("requests.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(32), default="PENDING", nullable=False)  # PENDING, RUNNING, COMPLETED, ESCALATED, FAILED, TERMINATED
    execution_mode = Column(String(32), default="automatic", nullable=False)  # automatic, manual_debug
    selected_strategy = Column(String(64), nullable=True)
    started_at = Column(DateTime, default=utc_now, nullable=False)
    completed_at = Column(DateTime, nullable=True)
    total_latency_ms = Column(Float, default=0.0, nullable=False)
    total_cost_usd = Column(Float, default=0.0, nullable=False)
    total_tokens = Column(Integer, default=0, nullable=False)
    confidence_score = Column(Float, nullable=True)
    termination_reason = Column(String(64), nullable=True)
    final_answer = Column(Text, nullable=True)
    cache_hit = Column(Boolean, default=False, nullable=False)
    cache_type = Column(String(16), nullable=True)
    cost_saved_usd = Column(Float, default=0.0, nullable=False)

    request = relationship("RequestModel", back_populates="executions")
    nodes = relationship("ExecutionNodeModel", back_populates="execution", cascade="all, delete-orphan")
    edges = relationship("ExecutionEdgeModel", back_populates="execution", cascade="all, delete-orphan")
    events = relationship("ExecutionEventModel", back_populates="execution", cascade="all, delete-orphan")


class ExecutionNodeModel(Base):
    __tablename__ = "execution_nodes"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    execution_id = Column(String(36), ForeignKey("executions.id", ondelete="CASCADE"), nullable=False, index=True)
    node_id = Column(String(64), nullable=False)
    component_id = Column(String(64), nullable=False)
    component_type = Column(String(32), nullable=False)  # MODEL, TOOL, EVALUATOR, ROUTER, INTAKE
    status = Column(String(32), default="pending", nullable=False)  # pending, running, completed, failed, skipped
    input_summary = Column(Text, nullable=True)
    output_summary = Column(Text, nullable=True)
    started_at = Column(DateTime, nullable=True)
    completed_at = Column(DateTime, nullable=True)
    latency_ms = Column(Float, default=0.0, nullable=False)
    input_tokens = Column(Integer, default=0, nullable=False)
    output_tokens = Column(Integer, default=0, nullable=False)
    cost_usd = Column(Float, default=0.0, nullable=False)
    error_message = Column(Text, nullable=True)

    execution = relationship("ExecutionModel", back_populates="nodes")


class ExecutionEdgeModel(Base):
    __tablename__ = "execution_edges"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    execution_id = Column(String(36), ForeignKey("executions.id", ondelete="CASCADE"), nullable=False, index=True)
    source_node_id = Column(String(64), nullable=False)
    target_node_id = Column(String(64), nullable=False)
    condition = Column(String(128), nullable=True)

    execution = relationship("ExecutionModel", back_populates="edges")


class ComponentRegistryModel(Base):
    __tablename__ = "component_registry"

    id = Column(String(64), primary_key=True)
    name = Column(String(128), nullable=False)
    component_type = Column(String(32), nullable=False)  # MODEL, TOOL, EVALUATOR
    provider = Column(String(32), nullable=False)  # google, internal, groq, openrouter
    model_identifier = Column(String(128), nullable=True)
    capabilities = Column(JSON, default=list, nullable=False)
    enabled = Column(Boolean, default=True, nullable=False)
    configuration = Column(JSON, default=dict, nullable=False)


class BenchmarkRunModel(Base):
    __tablename__ = "benchmark_runs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    dataset_name = Column(String(128), nullable=False)
    baseline_configuration = Column(JSON, default=dict, nullable=False)
    adaptive_configuration = Column(JSON, default=dict, nullable=False)
    started_at = Column(DateTime, default=utc_now, nullable=False)
    completed_at = Column(DateTime, nullable=True)
    status = Column(String(32), default="RUNNING", nullable=False)  # RUNNING, COMPLETED, FAILED

    results = relationship("BenchmarkResultModel", back_populates="benchmark_run", cascade="all, delete-orphan")


class BenchmarkResultModel(Base):
    __tablename__ = "benchmark_results"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    benchmark_run_id = Column(String(36), ForeignKey("benchmark_runs.id", ondelete="CASCADE"), nullable=False, index=True)
    request_id = Column(String(36), nullable=False)
    pipeline_type = Column(String(32), nullable=False)  # fixed, adaptive
    quality_score = Column(Float, nullable=False)
    latency_ms = Column(Float, nullable=False)
    total_cost_usd = Column(Float, nullable=False)
    token_count = Column(Integer, nullable=False)
    success = Column(Boolean, default=True, nullable=False)

    benchmark_run = relationship("BenchmarkRunModel", back_populates="results")


class ExecutionEventModel(Base):
    __tablename__ = "execution_events"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    execution_id = Column(String(36), ForeignKey("executions.id", ondelete="CASCADE"), nullable=False, index=True)
    event_type = Column(String(64), nullable=False)
    event_payload = Column(JSON, default=dict, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    execution = relationship("ExecutionModel", back_populates="events")


class WorkspaceDocumentModel(Base):
    __tablename__ = "workspace_documents"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    filename = Column(String(256), nullable=False, index=True)
    file_type = Column(String(32), default="text", nullable=False)
    char_count = Column(Integer, default=0, nullable=False)
    page_count = Column(Integer, default=1, nullable=False)
    chunk_count = Column(Integer, default=0, nullable=False)
    enabled = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)


class DocumentChunkModel(Base):
    __tablename__ = "document_chunks"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    document_id = Column(
        String(36),
        ForeignKey("workspace_documents.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    chunk_id = Column(String(128), unique=True, nullable=False, index=True)
    document_name = Column(String(256), nullable=False, index=True)
    page_number = Column(Integer, default=1, nullable=False)
    content = Column(Text, nullable=False)
    embedding = Column(JSON, nullable=True)  # Float array embedding representation
    created_at = Column(DateTime, default=utc_now, nullable=False)


class ConversationSessionModel(Base):
    __tablename__ = "conversation_sessions"

    id = Column(String(64), primary_key=True, default=generate_uuid)
    summary_text = Column(Text, nullable=True)
    summary_turn_count = Column(Integer, default=0, nullable=False)
    total_tokens = Column(Integer, default=0, nullable=False)
    updated_at = Column(DateTime, default=utc_now, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    turns = relationship("ConversationTurnModel", back_populates="session", cascade="all, delete-orphan")


class ConversationTurnModel(Base):
    __tablename__ = "conversation_turns"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    session_id = Column(String(64), ForeignKey("conversation_sessions.id", ondelete="CASCADE"), nullable=False, index=True)
    turn_index = Column(Integer, default=0, nullable=False)
    role = Column(String(16), nullable=False)  # user, assistant
    content = Column(Text, nullable=False)
    attachment_summary = Column(Text, nullable=True)
    token_estimate = Column(Integer, default=0, nullable=False)
    execution_id = Column(String(36), nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)

    session = relationship("ConversationSessionModel", back_populates="turns")


class SemanticCacheEntryModel(Base):
    __tablename__ = "semantic_cache"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    cache_key = Column(String(64), unique=True, nullable=False, index=True)
    normalized_prompt = Column(Text, nullable=False)
    provider_scope = Column(String(32), default="auto", nullable=False, index=True)
    model_used = Column(String(128), nullable=False)
    strategy_name = Column(String(64), default="DYNAMIC_ROUTED", nullable=False)
    task_type = Column(String(32), default="factual", nullable=False)
    complexity_level = Column(Integer, default=1, nullable=False)
    complexity_score = Column(Float, default=0.1, nullable=False)
    confidence_score = Column(Float, default=0.95, nullable=False)
    cached_answer = Column(Text, nullable=False)
    estimated_unit_cost_usd = Column(Float, default=0.0, nullable=False)
    embedding_json = Column(JSON, nullable=True)  # Portable vector representation (+ native pgvector column in PG)
    hit_count = Column(Integer, default=0, nullable=False)
    total_cost_saved_usd = Column(Float, default=0.0, nullable=False)
    created_at = Column(DateTime, default=utc_now, nullable=False)
    expires_at = Column(DateTime, nullable=True)


class ExecutionFeedbackModel(Base):
    __tablename__ = "execution_feedback"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    execution_id = Column(
        String(36),
        ForeignKey("executions.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    task_type = Column(String(32), default="factual", nullable=False, index=True)
    complexity_level = Column(Integer, default=1, nullable=False)
    complexity_score = Column(Float, default=0.1, nullable=False)
    model_id = Column(String(128), nullable=False, index=True)
    provider = Column(String(32), default="google", nullable=False)
    cost_usd = Column(Float, default=0.0, nullable=False)
    latency_ms = Column(Float, default=0.0, nullable=False)
    confidence_score = Column(Float, default=0.0, nullable=False)
    rating = Column(Integer, nullable=False)  # +1 or -1
    reward = Column(Float, nullable=False)
    comment = Column(Text, nullable=True)
    created_at = Column(DateTime, default=utc_now, nullable=False)


class BanditArmStatModel(Base):
    __tablename__ = "bandit_arm_stats"
    __table_args__ = (
        UniqueConstraint("context_bucket", "model_id", name="uq_bandit_bucket_model"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    context_bucket = Column(String(64), nullable=False, index=True)
    model_id = Column(String(128), nullable=False, index=True)
    alpha = Column(Float, default=1.0, nullable=False)
    beta = Column(Float, default=1.0, nullable=False)
    pulls = Column(Integer, default=0, nullable=False)
    positive_count = Column(Integer, default=0, nullable=False)
    negative_count = Column(Integer, default=0, nullable=False)
    total_reward = Column(Float, default=0.0, nullable=False)
    avg_reward = Column(Float, default=0.0, nullable=False)
    updated_at = Column(DateTime, default=utc_now, nullable=False)


class SystemSettingModel(Base):
    __tablename__ = "system_settings"

    id = Column(String(64), primary_key=True, default="default")
    max_escalations = Column(Integer, default=2, nullable=False)
    execution_timeout_sec = Column(Float, default=60.0, nullable=False)
    python_sandbox_timeout_sec = Column(Float, default=5.0, nullable=False)
    token_ceiling = Column(Integer, default=30000, nullable=False)
    max_cost_per_request_usd = Column(Float, default=0.50, nullable=False)
    max_model_calls = Column(Integer, default=5, nullable=False)
    max_tool_calls = Column(Integer, default=8, nullable=False)

    pii_firewall_enabled = Column(Boolean, default=True, nullable=False)
    pii_mask_emails = Column(Boolean, default=True, nullable=False)
    pii_mask_phones = Column(Boolean, default=True, nullable=False)
    pii_strict_block = Column(Boolean, default=False, nullable=False)
    allow_auto_escalation = Column(Boolean, default=True, nullable=False)
    enable_semantic_cache = Column(Boolean, default=True, nullable=False)
    enable_bandit_routing = Column(Boolean, default=True, nullable=False)
    updated_at = Column(DateTime, default=utc_now, nullable=False)






