"""Pytest test configuration and async fixtures for NeuroRoute AI backend."""

import os
# Ensure tests run with an isolated SQLite database to avoid cross-loop pool issues
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///./test_neuroroute.db"

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from app.core.config import settings
settings.DATABASE_URL = "sqlite+aiosqlite:///./test_neuroroute.db"

import app.database.session as db_session
from app.database.session import build_engine, init_db
from sqlalchemy.ext.asyncio import async_sessionmaker, AsyncSession

# Re-bind session to test sqlite engine
test_engine = build_engine(settings.DATABASE_URL)
db_session.engine = test_engine
db_session.AsyncSessionLocal = async_sessionmaker(
    bind=test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)

from app.main import app


@pytest_asyncio.fixture(scope="session", autouse=True)
async def prepare_database():
    """Ensure database tables exist before running test suite."""
    await init_db()
    yield
    # Cleanup test db
    await test_engine.dispose()
    if os.path.exists("./test_neuroroute.db"):
        try:
            os.remove("./test_neuroroute.db")
        except OSError:
            pass


@pytest_asyncio.fixture(autouse=True)
async def reset_circuit_breakers():
    """Keep per-model circuit breaker, bandit, and governance settings isolated across tests."""
    from app.core.runtime_settings import runtime_settings
    from app.routing.bandit_router import bandit_router
    from app.routing.circuit_breaker import circuit_breaker
    circuit_breaker.reset()
    bandit_router.reset()
    runtime_settings.reset()
    yield
    circuit_breaker.reset()
    bandit_router.reset()
    runtime_settings.reset()


@pytest_asyncio.fixture
async def client():
    """Provides an isolated async HTTP client for FastAPI integration testing."""
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://testserver") as ac:
        yield ac
