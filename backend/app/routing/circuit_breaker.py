"""Proactive Model Quota, Latency, and Error Circuit Breaker Registry."""

import math
import time
from collections import deque
from datetime import datetime, timezone
from typing import Any, Deque, Dict, Optional


class ModelCircuitBreakerRegistry:
    """Tracks per-model sliding latency, RPM/RPD counters, and CLOSED/OPEN/HALF_OPEN breaker state."""

    def __init__(self):
        self._records: Dict[str, Dict[str, Any]] = {}

    def _ensure(self, model_id: str) -> Dict[str, Any]:
        today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        rec = self._records.get(model_id)
        if rec is None:
            rec = {
                "state": "CLOSED",
                "latencies_ms": deque(maxlen=25),
                "rpm_timestamps": deque(),
                "rpd_date": today,
                "rpd_count": 0,
                "consecutive_failures": 0,
                "open_reason": None,
                "opened_at": None,
                "cooldown_until": None,
            }
            self._records[model_id] = rec
        elif rec["rpd_date"] != today:
            rec["rpd_date"] = today
            rec["rpd_count"] = 0
            if rec["state"] == "OPEN" and rec["open_reason"] and "RPD" in rec["open_reason"]:
                rec["state"] = "CLOSED"
                rec["consecutive_failures"] = 0
                rec["open_reason"] = None
                rec["cooldown_until"] = None
        return rec

    def _prune_rpm(self, rec: Dict[str, Any], now_mono: float) -> int:
        ts_q: Deque[float] = rec["rpm_timestamps"]
        while ts_q and (now_mono - ts_q[0]) > 60.0:
            ts_q.popleft()
        return len(ts_q)

    def can_execute(self, model_id: str) -> bool:
        """Check pre-flight whether calls should route to model_id cleanly."""
        rec = self._ensure(model_id)
        if rec["state"] == "CLOSED":
            return True
        now_mono = time.monotonic()
        if rec["state"] == "OPEN":
            cooldown_until = rec.get("cooldown_until")
            if cooldown_until is not None and now_mono >= cooldown_until:
                rec["state"] = "HALF_OPEN"
                return True
            return False
        # HALF_OPEN allows probe traffic
        return True

    def record_success(self, model_id: str, latency_ms: float) -> None:
        """Record successful inference, closing HALF_OPEN circuits and updating latency metrics."""
        rec = self._ensure(model_id)
        now_mono = time.monotonic()
        rec["rpm_timestamps"].append(now_mono)
        self._prune_rpm(rec, now_mono)
        rec["rpd_count"] += 1
        if latency_ms is not None and latency_ms >= 0:
            rec["latencies_ms"].append(float(latency_ms))
        rec["state"] = "CLOSED"
        rec["consecutive_failures"] = 0
        rec["open_reason"] = None
        rec["opened_at"] = None
        rec["cooldown_until"] = None

    def record_failure(
        self,
        model_id: str,
        reason: str,
        is_daily_quota: bool = False,
        immediate_open: bool = False,
        cooldown_seconds: Optional[float] = None,
    ) -> Dict[str, Any]:
        """Record upstream failure, quota hit, or config/geo block and open circuit when threshold is crossed."""
        rec = self._ensure(model_id)
        now_mono = time.monotonic()
        rec["rpm_timestamps"].append(now_mono)
        self._prune_rpm(rec, now_mono)
        rec["rpd_count"] += 1
        rec["consecutive_failures"] += 1

        if is_daily_quota:
            cooldown = min(float(cooldown_seconds or 1800.0), 3600.0)
            rec["state"] = "OPEN"
            rec["open_reason"] = reason
            rec["opened_at"] = now_mono
            rec["cooldown_until"] = now_mono + cooldown
        elif immediate_open:
            cooldown = min(float(cooldown_seconds or 900.0), 3600.0)
            rec["state"] = "OPEN"
            rec["open_reason"] = reason
            rec["opened_at"] = now_mono
            rec["cooldown_until"] = now_mono + cooldown
        elif rec["state"] == "HALF_OPEN" or rec["consecutive_failures"] >= 2:
            exponent = max(0, rec["consecutive_failures"] - 2)
            cooldown = float(cooldown_seconds) if cooldown_seconds is not None else min(60.0 * (2 ** exponent), 300.0)
            rec["state"] = "OPEN"
            rec["open_reason"] = reason
            rec["opened_at"] = now_mono
            rec["cooldown_until"] = now_mono + cooldown

        return self.get_status(model_id)

    def record_provider_geo_block(
        self,
        model_ids: Any,
        reason: str,
        cooldown_seconds: float = 900.0,
    ) -> None:
        """Trip all sibling models of a geo-blocked provider simultaneously to stop repeated 400 round-trips."""
        seen = set()
        for mid in model_ids or ():
            if mid and mid not in seen:
                seen.add(mid)
                self.record_failure(
                    mid,
                    reason=reason,
                    immediate_open=True,
                    cooldown_seconds=cooldown_seconds,
                )

    def reset(self, model_id: Optional[str] = None) -> None:
        """Manually reset a specific model breaker or all breakers to CLOSED."""
        if model_id:
            rec = self._ensure(model_id)
            rec["state"] = "CLOSED"
            rec["consecutive_failures"] = 0
            rec["open_reason"] = None
            rec["opened_at"] = None
            rec["cooldown_until"] = None
        else:
            for mid in list(self._records.keys()):
                self.reset(mid)

    def get_status(self, model_id: str) -> Dict[str, Any]:
        """Return structured live breaker state, cooldown remaining, and latency percentiles."""
        rec = self._ensure(model_id)
        now_mono = time.monotonic()
        # Trigger automatic OPEN -> HALF_OPEN check
        if rec["state"] == "OPEN" and rec.get("cooldown_until") is not None and now_mono >= rec["cooldown_until"]:
            rec["state"] = "HALF_OPEN"

        cooldown_remaining_s = 0
        if rec["state"] == "OPEN" and rec.get("cooldown_until") is not None:
            cooldown_remaining_s = max(0, int(math.ceil(rec["cooldown_until"] - now_mono)))

        rpm_1m = self._prune_rpm(rec, now_mono)
        lats = sorted(rec["latencies_ms"])
        p50_ms = round(lats[len(lats) // 2], 1) if lats else None
        p95_ms = round(lats[min(len(lats) - 1, int(0.95 * len(lats)))], 1) if lats else None

        return {
            "model_id": model_id,
            "circuit_state": rec["state"],
            "cooldown_remaining_s": cooldown_remaining_s,
            "p50_latency_ms": p50_ms,
            "p95_latency_ms": p95_ms,
            "rpm_1m": rpm_1m,
            "rpd_count": rec["rpd_count"],
            "consecutive_failures": rec["consecutive_failures"],
            "open_reason": rec["open_reason"],
        }

    def list_all_statuses(self) -> Dict[str, Dict[str, Any]]:
        """Return live telemetry dictionary keyed by tracked model ID."""
        return {mid: self.get_status(mid) for mid in list(self._records.keys())}


circuit_breaker = ModelCircuitBreakerRegistry()
