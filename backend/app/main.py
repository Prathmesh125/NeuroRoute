"""NeuroRoute AI — Adaptive AI Inference Engine API Entrypoint."""

from contextlib import asynccontextmanager
from typing import Any, AsyncIterator, Dict

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import (
    analytics,
    benchmarks,
    documents,
    executions,
    health,
    models,
    openai_gateway,
    requests,
    routing,
    tools,
)
from app.core.config import settings
from app.core.logging import logger
from app.core.runtime_settings import runtime_settings
from app.database.session import AsyncSessionLocal, ensure_db_initialized, register_bootstrap_hook
from app.routing.bandit_router import bandit_router
from app.routing.component_registry import component_registry


async def _sync_runtime_registries() -> None:
    """Synchronize component registry, bandit posteriors, and governance settings with DB."""
    async with AsyncSessionLocal() as session:
        await component_registry.sync_to_database(session)
        await bandit_router.load_from_db(session)
        await runtime_settings.load_from_db(session)


register_bootstrap_hook(_sync_runtime_registries)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Application lifespan manager: sets up DB tables on start and closes pools on shutdown."""
    logger.info("Starting up NeuroRoute AI Engine...")
    try:
        await ensure_db_initialized()
        logger.info("Database and component registry initialization verified.")
    except Exception as exc:
        logger.error(f"Database initialization error: {exc}", exc_info=True)
    yield
    logger.info("Shutting down NeuroRoute AI Engine...")


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description=(
        "NeuroRoute AI is a self-optimizing AI inference architecture that dynamically "
        "determines the optimal computational pathway (model, tools, RAG, verification, escalation) "
        "for every incoming request."
    ),
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS Middleware configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"^https://neuro-?route([a-z0-9-]+)?\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API v1 Routers
app.include_router(health.router, prefix=settings.API_V1_PREFIX)
app.include_router(models.router, prefix=settings.API_V1_PREFIX)
app.include_router(routing.router, prefix=settings.API_V1_PREFIX)
app.include_router(tools.router, prefix=settings.API_V1_PREFIX)
app.include_router(documents.router, prefix=settings.API_V1_PREFIX)
app.include_router(requests.router, prefix=settings.API_V1_PREFIX)
app.include_router(executions.router, prefix=settings.API_V1_PREFIX)
app.include_router(analytics.router, prefix=settings.API_V1_PREFIX)
app.include_router(benchmarks.router, prefix=settings.API_V1_PREFIX)
app.include_router(openai_gateway.router, prefix="/v1")
app.include_router(openai_gateway.router, prefix=settings.API_V1_PREFIX)


@app.get("/", tags=["Root"])
async def root() -> Dict[str, Any]:
    """Return API banner, version, and primary discovery URLs."""
    return {
        "app": settings.APP_NAME,
        "tagline": "Intelligence That Knows How to Think.",
        "version": settings.APP_VERSION,
        "docs_url": "/docs",
        "health_url": f"{settings.API_V1_PREFIX}/health",
    }

