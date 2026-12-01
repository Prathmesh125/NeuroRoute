"""Schemas for task types, complexity estimation, and execution budgets."""

from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class TaskType(str, Enum):
    """Categorized task taxonomy for incoming requests."""
    FACTUAL = "factual"
    REASONING = "reasoning"
    MATHEMATICAL = "mathematical"
    CODE_ANALYSIS = "code_analysis"
    DOCUMENT_RAG = "document_rag"
    DATA_ANALYSIS = "data_analysis"
    VISION_ANALYSIS = "vision_analysis"
    AUDIO_ANALYSIS = "audio_analysis"
    MULTIMODAL_REASONING = "multimodal_reasoning"
    HIGH_UNCERTAINTY = "high_uncertainty"


class AttachmentInput(BaseModel):
    """Input attachment metadata."""
    filename: str
    file_type: str  # "pdf" | "csv" | "txt" | "code" | "image/*" | "audio/*"
    size_bytes: int = 0
    preview_text: Optional[str] = None
    media_metadata: Optional[Dict[str, Any]] = None


class UserConstraints(BaseModel):
    """Optional user-specified constraints on execution."""
    max_latency_ms: Optional[float] = None
    max_cost_usd: Optional[float] = None
    preferred_tier: Optional[str] = None  # "light" | "standard" | "advanced"
    preferred_provider: Optional[str] = None  # "auto" | "google" | "groq"
    force_verification: bool = False
    allowed_tools: Optional[List[str]] = None
    use_workspace_docs: bool = False
    workspace_doc_ids: Optional[List[str]] = None


class BudgetEstimate(BaseModel):
    """Allocated computational budget for a request."""
    max_steps: int = Field(default=4, description="Maximum execution DAG steps")
    max_model_calls: int = Field(default=2, description="Maximum LLM provider invocations")
    max_tokens: int = Field(default=8000, description="Token ceiling")
    cost_ceiling_usd: float = Field(default=0.02, description="Maximum allocated cost in USD")


class ComplexityOutput(BaseModel):
    """Structured complexity estimation result."""
    complexity_level: int = Field(..., ge=1, le=4, description="1 (Simple), 2 (Moderate), 3 (Complex), 4 (Advanced)")
    complexity_score: float = Field(..., ge=0.0, le=1.0, description="Continuous complexity score from 0.0 to 1.0")
    task_type: TaskType = Field(..., description="Classified primary task category")
    requires_retrieval: bool = Field(default=False, description="Whether document retrieval (RAG) is needed")
    requires_vision: bool = Field(default=False, description="Whether image/visual inspection is needed")
    requires_audio: bool = Field(default=False, description="Whether audio transcription or acoustic analysis is needed")
    requires_code_execution: bool = Field(default=False, description="Whether Python/code execution is needed")
    requires_external_tools: bool = Field(default=False, description="Whether external tools (calculator, python, csv) are needed")
    requires_verification: bool = Field(default=False, description="Whether independent verification is required")
    estimated_budget: BudgetEstimate = Field(default_factory=BudgetEstimate, description="Recommended execution budget")
    reason: str = Field(..., description="Explainable rationale behind the classification")
    heuristic_signals: Dict[str, float] = Field(default_factory=dict, description="Underlying heuristic signal scores")

