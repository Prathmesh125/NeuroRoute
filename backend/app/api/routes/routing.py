"""API routes for Complexity Estimation, Adaptive Routing, and Tool Registry."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database.models import ExecutionNodeModel
from app.database.session import ensure_db_initialized, get_db
from app.routing.adaptive_router import adaptive_router
from app.routing.complexity_estimator import complexity_estimator
from app.routing.component_registry import ToolMetadata, component_registry
from app.schemas.complexity import ComplexityOutput
from app.schemas.routing import RouteDecision, RouteRequest

router = APIRouter(tags=["Complexity & Routing"])


class ComplexityRequest(BaseModel):
    prompt: str = Field(..., description="User request prompt")
    attachments: Optional[List[Dict[str, Any]]] = Field(default_factory=list)
    force_level: Optional[int] = Field(default=None, ge=1, le=4)


@router.post(
    "/routing/estimate-complexity",
    response_model=ComplexityOutput,
    status_code=status.HTTP_200_OK,
    summary="Estimate Request Complexity",
    description="Analyzes input prompt and attachments, returning task type, complexity level (1-4), tool flags, and budget.",
)
async def estimate_complexity(request: ComplexityRequest) -> ComplexityOutput:
    return await complexity_estimator.estimate(
        prompt=request.prompt,
        attachments=request.attachments,
        force_level=request.force_level,
    )


@router.post(
    "/routing/route",
    response_model=RouteDecision,
    status_code=status.HTTP_200_OK,
    summary="Generate Adaptive Routing Decision",
    description="Determines optimal computational pathway, model tier, tools, and execution DAG for incoming request.",
)
async def get_routing_decision(request: RouteRequest) -> RouteDecision:
    return await adaptive_router.route(
        prompt=request.prompt,
        attachments=request.attachments,
        constraints=request.constraints,
        force_complexity_level=request.force_complexity_level,
    )


@router.get(
    "/tools",
    response_model=List[ToolMetadata],
    status_code=status.HTTP_200_OK,
    summary="List Registered Computational Tools",
    description="Returns all registered computational tools (Calculator, Python Sandbox, CSV Analyzer, RAG, Verifier) with capabilities and live telemetry.",
)
async def list_tools(db: AsyncSession = Depends(get_db)) -> List[ToolMetadata]:
    tools = component_registry.list_tools()
    try:
        await ensure_db_initialized()
        stmt = (
            select(
                ExecutionNodeModel.component_id,
                func.count(ExecutionNodeModel.id).label("call_count"),
                func.avg(ExecutionNodeModel.latency_ms).label("avg_lat"),
            )
            .where(ExecutionNodeModel.component_type.in_(["TOOL", "EVALUATOR"]))
            .group_by(ExecutionNodeModel.component_id)
        )
        res = await db.execute(stmt)
        node_stats = {row.component_id: (int(row.call_count), float(row.avg_lat)) for row in res.all()}

        enriched = []
        for t in tools:
            t_dict = t.model_dump()
            tid = t.tool_id
            cnt = 0
            alat = None
            for cid, (c, l) in node_stats.items():
                if cid and (cid == tid or tid in cid or cid in tid):
                    cnt += c
                    alat = l

            t_dict["call_count"] = cnt
            t_dict["avg_latency_ms"] = round(alat, 2) if alat is not None else round(t.estimated_latency_ms, 2)
            enriched.append(ToolMetadata(**t_dict))
        return enriched
    except Exception:
        return tools

