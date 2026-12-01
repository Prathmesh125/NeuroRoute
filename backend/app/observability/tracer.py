"""Execution Tracer managing real-time lifecycle event broadcasting and SSE streaming."""

import asyncio
import json
import time
from datetime import datetime, timezone
from typing import Any, AsyncGenerator, Dict, List, Optional
from app.core.logging import logger


class ExecutionTracer:
    """Collects real-time execution lifecycle events and streams them via Server-Sent Events (SSE)."""

    def __init__(self):
        # Maps execution_id -> list of recorded event dictionaries
        self._traces: Dict[str, List[Dict[str, Any]]] = {}
        # Maps execution_id -> set of active subscriber asyncio.Queues
        self._subscribers: Dict[str, List[asyncio.Queue]] = {}

    def record_event(
        self,
        execution_id: str,
        event_type: str,
        payload: Dict[str, Any],
    ) -> Dict[str, Any]:
        """Record an execution lifecycle event and broadcast to active SSE subscribers."""
        event = {
            "execution_id": execution_id,
            "event_type": event_type,
            "payload": payload,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }

        if execution_id not in self._traces:
            self._traces[execution_id] = []
        self._traces[execution_id].append(event)

        # Broadcast to active SSE listeners
        if execution_id in self._subscribers:
            for q in list(self._subscribers[execution_id]):
                try:
                    q.put_nowait(event)
                except Exception as exc:
                    logger.debug(f"Failed to push SSE event to queue: {exc}")

        return event

    async def stream_events(
        self,
        execution_id: str,
        heartbeat_interval: float = 15.0,
    ) -> AsyncGenerator[str, None]:
        """Async generator yielding formatted SSE text/event-stream chunks."""
        queue: asyncio.Queue = asyncio.Queue()

        if execution_id not in self._subscribers:
            self._subscribers[execution_id] = []
        self._subscribers[execution_id].append(queue)

        # Replay any already recorded historical events for this execution
        terminal_replayed = False
        if execution_id in self._traces:
            for past_event in self._traces[execution_id]:
                event_type = past_event["event_type"]
                data = json.dumps(past_event)
                yield f"event: {event_type}\ndata: {data}\n\n"
                if event_type in ["EXECUTION_COMPLETED", "EXECUTION_FAILED", "EXECUTION_CANCELLED", "TERMINATED_BUDGET_EXHAUSTED"]:
                    terminal_replayed = True
                    break

        if terminal_replayed:
            return

        try:
            while True:
                try:
                    event = await asyncio.wait_for(queue.get(), timeout=heartbeat_interval)
                    event_type = event["event_type"]
                    data = json.dumps(event)
                    yield f"event: {event_type}\ndata: {data}\n\n"

                    # If final event arrived, close stream
                    if event_type in ["EXECUTION_COMPLETED", "EXECUTION_FAILED", "EXECUTION_CANCELLED", "TERMINATED_BUDGET_EXHAUSTED"]:
                        break
                except asyncio.TimeoutError:
                    # Heartbeat comment to keep HTTP connection alive
                    yield ": ping\n\n"
        finally:
            if execution_id in self._subscribers and queue in self._subscribers[execution_id]:
                self._subscribers[execution_id].remove(queue)
                if not self._subscribers[execution_id]:
                    del self._subscribers[execution_id]

    def get_trace(self, execution_id: str) -> List[Dict[str, Any]]:
        """Retrieve chronological event history for an execution."""
        return self._traces.get(execution_id, [])

    def clear_trace(self, execution_id: str) -> None:
        """Purge stored trace from memory."""
        self._traces.pop(execution_id, None)
        self._subscribers.pop(execution_id, None)


execution_tracer = ExecutionTracer()
