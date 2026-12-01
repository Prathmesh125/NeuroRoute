"""Schemas for dynamic routing decisions and computational pathways."""

from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from app.schemas.complexity import BudgetEstimate, ComplexityOutput, UserConstraints


class RouteDecision(BaseModel):
    """Structured routing decision produced by the Adaptive Router."""
    strategy_name: str = Field(..., description="High-level strategy identifier (e.g. LIGHTWEIGHT_FACTUAL)")
    selected_model_tier: str = Field(..., description="Logical tier: light, standard, advanced")
    selected_model_id: str = Field(..., description="Concrete model ID from registry")
    selected_tools: List[str] = Field(default_factory=list, description="IDs of computational tools to execute")
    execution_pathway: List[str] = Field(default_factory=list, description="Ordered stages of execution DAG")
    estimated_latency_ms: float = Field(default=0.0, description="Estimated total execution latency")
    estimated_cost_usd: float = Field(default=0.0, description="Estimated total execution cost in USD")
    complexity_level: int = Field(..., description="Complexity level (1 to 4)")
    complexity_score: float = Field(..., description="Continuous complexity score")
    reasoning: str = Field(..., description="Explainable human-readable justification for the decision")
    budget: BudgetEstimate = Field(default_factory=BudgetEstimate, description="Enforced execution budget")
    constraints_applied: Dict[str, Any] = Field(default_factory=dict, description="User constraints honored or adapted")


class RouteRequest(BaseModel):
    """Input payload for testing or calling the router."""
    prompt: str = Field(..., description="User prompt or instructions")
    attachments: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    constraints: Optional[UserConstraints] = None
    force_complexity_level: Optional[int] = None

