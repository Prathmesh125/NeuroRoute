"""API routes for inspecting registered models, capabilities, pricing, and live telemetry."""

from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.database.models import ExecutionModel, ExecutionNodeModel
from app.database.session import ensure_db_initialized, get_db
from app.providers.registry import ModelMetadata, registry
from app.routing.circuit_breaker import circuit_breaker

router = APIRouter(prefix="/models", tags=["Models & Component Registry"])


@router.get(
    "",
    response_model=List[ModelMetadata],
    status_code=status.HTTP_200_OK,
    summary="List Registered Models",
    description="Returns all registered AI models, their logical tiers, capabilities, token pricing rates, and live telemetry.",
)
async def list_models(db: AsyncSession = Depends(get_db)) -> List[ModelMetadata]:
    models = registry.list_models()
    try:
        await ensure_db_initialized()
        # Group ExecutionNodeModel by component_id to calculate real telemetry per model
        stmt = (
            select(
                ExecutionNodeModel.component_id,
                func.count(ExecutionNodeModel.id).label("total_calls"),
                func.avg(ExecutionNodeModel.latency_ms).label("avg_lat"),
                func.sum(ExecutionNodeModel.input_tokens + ExecutionNodeModel.output_tokens).label("total_toks"),
            )
            .where(ExecutionNodeModel.component_type.in_(["LLM", "MODEL", "PROVIDER"]))
            .group_by(ExecutionNodeModel.component_id)
        )
        res = await db.execute(stmt)
        node_stats = {
            row.component_id: {
                "total_calls": int(row.total_calls or 0),
                "avg_lat": float(row.avg_lat or 0.0),
                "total_toks": int(row.total_toks or 0),
            }
            for row in res.all()
        }

        # Query ExecutionModel by strategy for fallback attribution
        stmt_exec = (
            select(
                ExecutionModel.selected_strategy,
                func.count(ExecutionModel.id).label("total_calls"),
                func.avg(ExecutionModel.total_latency_ms).label("avg_lat"),
                func.sum(ExecutionModel.total_tokens).label("total_toks"),
            )
            .group_by(ExecutionModel.selected_strategy)
        )
        res_exec = await db.execute(stmt_exec)
        strat_stats = {
            (row.selected_strategy or "").upper(): {
                "total_calls": int(row.total_calls or 0),
                "avg_lat": float(row.avg_lat or 0.0),
                "total_toks": int(row.total_toks or 0),
            }
            for row in res_exec.all()
        }

        enriched_models = []
        for m in models:
            m_dict = m.model_dump()
            mid = m.model_id

            calls = 0
            avg_lat = None
            toks = 0

            # Match on component_id
            for cid, stat in node_stats.items():
                if cid and (cid in mid or mid in cid):
                    calls += stat["total_calls"]
                    avg_lat = stat["avg_lat"]
                    toks += stat["total_toks"]

            # Fallback strategy attribution if direct component_id wasn't logged
            if calls == 0:
                if m.provider == "groq" or "20b" in mid:
                    s = strat_stats.get("LIGHTWEIGHT_FACTUAL") or strat_stats.get("LIGHTWEIGHT_FACTUAL_LPU")
                    if s:
                        calls = s["total_calls"]
                        avg_lat = s["avg_lat"]
                        toks = s["total_toks"]
                elif "pro" in mid:
                    s = strat_stats.get("MULTI_STAGE_SYNTHESIS_AND_VERIFICATION") or strat_stats.get("ADVANCED_MATH_VERIFICATION")
                    if s:
                        calls = s["total_calls"]
                        avg_lat = s["avg_lat"]
                        toks = s["total_toks"]
                elif "3.5" in mid or "flash" in mid:
                    s = strat_stats.get("DYNAMIC_SYNTHESIS") or strat_stats.get("DOCUMENT_GROUNDED_RAG") or strat_stats.get("TABULAR_DATA_ANALYSIS")
                    if s:
                        calls = s["total_calls"]
                        avg_lat = s["avg_lat"]
                        toks = s["total_toks"]

            cb_info = circuit_breaker.get_status(mid)
            m_dict["total_calls"] = calls
            m_dict["avg_latency_ms"] = round(avg_lat, 1) if avg_lat is not None else (140.0 if m.provider == "groq" else 280.0)
            m_dict["tokens_processed"] = toks
            if cb_info["circuit_state"] == "OPEN":
                m_dict["live_status"] = "degraded"
            elif cb_info["circuit_state"] == "HALF_OPEN":
                m_dict["live_status"] = "probing"
            else:
                m_dict["live_status"] = "active" if m.enabled and m.availability == "available" else "standby"
            m_dict["circuit_state"] = cb_info["circuit_state"]
            m_dict["cooldown_remaining_s"] = cb_info["cooldown_remaining_s"]
            m_dict["p95_latency_ms"] = cb_info["p95_latency_ms"]
            m_dict["rpm_1m"] = cb_info["rpm_1m"]
            m_dict["rpd_count"] = cb_info["rpd_count"]
            m_dict["open_reason"] = cb_info["open_reason"]
            enriched_models.append(ModelMetadata(**m_dict))
        return enriched_models
    except Exception as exc:
        logger.warning(f"Error enriching models with telemetry: {exc}")
        return models


@router.post(
    "/reset-breakers",
    status_code=status.HTTP_200_OK,
    summary="Reset All Model Circuit Breakers",
    description="Resets all OPEN/HALF_OPEN model circuit breakers back to CLOSED.",
)
async def reset_all_breakers() -> Dict[str, str]:
    circuit_breaker.reset()
    return {"status": "reset", "message": "All model circuit breakers reset to CLOSED."}


@router.post(
    "/{model_id:path}/reset-breaker",
    status_code=status.HTTP_200_OK,
    summary="Reset Model Circuit Breaker",
    description="Manually reset a model circuit breaker from OPEN/HALF_OPEN back to CLOSED.",
)
async def reset_model_breaker(model_id: str) -> Dict[str, str]:
    if not registry.get_model(model_id):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_id}' is not registered in the Component Registry.",
        )
    circuit_breaker.reset(model_id)
    return {"status": "reset", "model_id": model_id, "circuit_state": "CLOSED"}


@router.get(
    "/{model_id:path}",
    response_model=ModelMetadata,
    status_code=status.HTTP_200_OK,
    summary="Get Model Details",
    description="Returns metadata, capability tags, and pricing for a specific registered model ID.",
)
async def get_model(model_id: str) -> ModelMetadata:
    model = registry.get_model(model_id)
    if not model:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Model '{model_id}' is not registered in the Component Registry.",
        )
    cb_info = circuit_breaker.get_status(model_id)
    m_dict = model.model_dump()
    m_dict.update({
        "circuit_state": cb_info["circuit_state"],
        "cooldown_remaining_s": cb_info["cooldown_remaining_s"],
        "p95_latency_ms": cb_info["p95_latency_ms"],
        "rpm_1m": cb_info["rpm_1m"],
        "rpd_count": cb_info["rpd_count"],
        "open_reason": cb_info["open_reason"],
    })
    return ModelMetadata(**m_dict)
