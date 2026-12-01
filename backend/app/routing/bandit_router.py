"""Online Contextual Thompson Sampling Bandit Router driven by human feedback."""

import random
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.database.models import BanditArmStatModel, ExecutionFeedbackModel
from app.providers.registry import ModelMetadata
from app.routing.circuit_breaker import circuit_breaker


def make_context_bucket(complexity_level: int, task_type: Any) -> str:
    """Build normalized contextual bucket key, e.g. 'L2:reasoning'."""
    tt_str = task_type.value if hasattr(task_type, "value") else str(task_type or "factual")
    return f"L{int(complexity_level or 1)}:{tt_str.lower()}"


def compute_reward(
    rating: int,
    confidence_score: float,
    cost_usd: float,
    latency_ms: float,
) -> float:
    """Compute scalar bandit reward R in [0.05, 0.99] combining human feedback, quality, cost, and latency."""
    rating_norm = 1.0 if rating > 0 else 0.0
    conf = max(0.0, min(1.0, float(confidence_score or 0.0)))
    cost_penalty = 0.15 * min(1.0, max(0.0, float(cost_usd or 0.0) * 100.0))
    latency_penalty = 0.10 * min(1.0, max(0.0, float(latency_ms or 0.0) / 15000.0))
    raw = (0.65 * rating_norm) + (0.35 * conf) - cost_penalty - latency_penalty
    return round(max(0.05, min(0.99, raw)), 4)


class ThompsonBanditRouter:
    """Maintains Beta posteriors per (context_bucket, model_id) with zero-blocking in-memory lookup."""

    MIN_PULLS_FOR_POLICY = 2

    def __init__(self) -> None:
        self._arms: Dict[Tuple[str, str], Dict[str, Any]] = {}

    def reset(self) -> None:
        """Clear in-memory posterior cache (used for clean test isolation)."""
        self._arms.clear()

    async def load_from_db(self, db: AsyncSession) -> None:
        """Hydrate in-memory bandit posteriors from persistent BanditArmStatModel rows."""
        res = await db.execute(select(BanditArmStatModel))
        rows = res.scalars().all()
        self._arms.clear()
        for r in rows:
            self._arms[(r.context_bucket, r.model_id)] = {
                "alpha": float(r.alpha),
                "beta": float(r.beta),
                "pulls": int(r.pulls),
                "positive_count": int(r.positive_count),
                "negative_count": int(r.negative_count),
                "total_reward": float(r.total_reward),
                "avg_reward": float(r.avg_reward),
            }
        logger.info(f"Loaded {len(rows)} Thompson bandit arm priors from database.")

    def get_arm(self, context_bucket: str, model_id: str) -> Dict[str, Any]:
        return self._arms.get(
            (context_bucket, model_id),
            {
                "alpha": 1.0,
                "beta": 1.0,
                "pulls": 0,
                "positive_count": 0,
                "negative_count": 0,
                "total_reward": 0.0,
                "avg_reward": 0.0,
            },
        )

    async def record_feedback(
        self,
        db: AsyncSession,
        *,
        execution_id: str,
        task_type: str,
        complexity_level: int,
        complexity_score: float,
        model_id: str,
        provider: str,
        cost_usd: float,
        latency_ms: float,
        confidence_score: float,
        rating: int,
        comment: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Persist human feedback for an execution and update Beta(alpha, beta) posterior cleanly."""
        norm_rating = 1 if rating > 0 else -1
        reward = compute_reward(norm_rating, confidence_score, cost_usd, latency_ms)
        bucket = make_context_bucket(complexity_level, task_type)

        # Ensure DB arm row exists cleanly
        arm_stmt = select(BanditArmStatModel).where(
            BanditArmStatModel.context_bucket == bucket,
            BanditArmStatModel.model_id == model_id,
        )
        arm_row = (await db.execute(arm_stmt)).scalar_one_or_none()
        if arm_row is None:
            arm_row = BanditArmStatModel(
                context_bucket=bucket,
                model_id=model_id,
                alpha=1.0,
                beta=1.0,
                pulls=0,
                positive_count=0,
                negative_count=0,
                total_reward=0.0,
                avg_reward=0.0,
            )
            db.add(arm_row)

        fb_stmt = select(ExecutionFeedbackModel).where(
            ExecutionFeedbackModel.execution_id == execution_id
        )
        existing_fb = (await db.execute(fb_stmt)).scalar_one_or_none()

        if existing_fb is not None:
            # Undo prior feedback contribution before applying updated vote
            old_reward = float(existing_fb.reward)
            old_pos = 1 if existing_fb.rating > 0 else 0
            arm_row.alpha = max(1.0, float(arm_row.alpha) - old_reward)
            arm_row.beta = max(1.0, float(arm_row.beta) - (1.0 - old_reward))
            arm_row.pulls = max(0, int(arm_row.pulls) - 1)
            arm_row.positive_count = max(0, int(arm_row.positive_count) - old_pos)
            arm_row.negative_count = max(0, int(arm_row.negative_count) - (1 - old_pos))
            arm_row.total_reward = max(0.0, float(arm_row.total_reward) - old_reward)

            existing_fb.rating = norm_rating
            existing_fb.reward = reward
            existing_fb.comment = comment
        else:
            db.add(
                ExecutionFeedbackModel(
                    execution_id=execution_id,
                    task_type=task_type,
                    complexity_level=complexity_level,
                    complexity_score=complexity_score,
                    model_id=model_id,
                    provider=provider,
                    cost_usd=cost_usd,
                    latency_ms=latency_ms,
                    confidence_score=confidence_score,
                    rating=norm_rating,
                    reward=reward,
                    comment=comment,
                )
            )

        is_pos = 1 if norm_rating > 0 else 0
        arm_row.alpha = round(float(arm_row.alpha) + reward, 4)
        arm_row.beta = round(float(arm_row.beta) + (1.0 - reward), 4)
        arm_row.pulls = int(arm_row.pulls) + 1
        arm_row.positive_count = int(arm_row.positive_count) + is_pos
        arm_row.negative_count = int(arm_row.negative_count) + (1 - is_pos)
        arm_row.total_reward = round(float(arm_row.total_reward) + reward, 4)
        arm_row.avg_reward = round(arm_row.total_reward / max(1, arm_row.pulls), 4)
        arm_row.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)

        await db.commit()
        await db.refresh(arm_row)

        arm_payload = {
            "context_bucket": arm_row.context_bucket,
            "model_id": arm_row.model_id,
            "alpha": arm_row.alpha,
            "beta": arm_row.beta,
            "pulls": arm_row.pulls,
            "positive_count": arm_row.positive_count,
            "negative_count": arm_row.negative_count,
            "win_rate_pct": round((arm_row.positive_count / max(1, arm_row.pulls)) * 100.0, 1),
            "total_reward": arm_row.total_reward,
            "avg_reward": arm_row.avg_reward,
        }
        self._arms[(bucket, model_id)] = {
            "alpha": arm_row.alpha,
            "beta": arm_row.beta,
            "pulls": arm_row.pulls,
            "positive_count": arm_row.positive_count,
            "negative_count": arm_row.negative_count,
            "total_reward": arm_row.total_reward,
            "avg_reward": arm_row.avg_reward,
        }

        return {
            "execution_id": execution_id,
            "rating": norm_rating,
            "reward": reward,
            "context_bucket": bucket,
            "updated_arm": arm_payload,
        }

    def select_model(
        self,
        context_bucket: str,
        candidates: List[ModelMetadata],
        default_model: ModelMetadata,
    ) -> Tuple[ModelMetadata, Optional[Dict[str, Any]]]:
        """Select optimal healthy candidate via Thompson Sampling once sufficient bucket observations exist."""
        eligible = [
            m
            for m in candidates
            if m.enabled and m.availability == "available" and circuit_breaker.can_execute(m.model_id)
        ]
        if not eligible:
            return default_model, None

        bucket_pulls = sum(self.get_arm(context_bucket, m.model_id)["pulls"] for m in eligible)
        if bucket_pulls < self.MIN_PULLS_FOR_POLICY:
            return default_model, None

        best_model = default_model
        best_score = -1.0
        best_arm: Dict[str, Any] = self.get_arm(context_bucket, default_model.model_id)

        for m in eligible:
            arm = self.get_arm(context_bucket, m.model_id)
            score = random.betavariate(max(0.05, float(arm["alpha"])), max(0.05, float(arm["beta"])))
            if score > best_score:
                best_score = score
                best_model = m
                best_arm = arm

        return best_model, {
            "context_bucket": context_bucket,
            "selected_arm": best_model.model_id,
            "thompson_score": round(best_score, 4),
            "arm_avg_reward": round(float(best_arm.get("avg_reward", 0.0)), 4),
            "arm_pulls": int(best_arm.get("pulls", 0)),
        }

    async def get_analytics(self, db: AsyncSession) -> Dict[str, Any]:
        """Return aggregated feedback metrics, per-arm Beta posteriors, and reward uplift timeline."""
        arms_res = await db.execute(select(BanditArmStatModel))
        arms = arms_res.scalars().all()

        fb_res = await db.execute(
            select(ExecutionFeedbackModel).order_by(ExecutionFeedbackModel.created_at.asc())
        )
        feedbacks = fb_res.scalars().all()

        total_feedback = len(feedbacks)
        pos_count = sum(1 for f in feedbacks if f.rating > 0)
        neg_count = total_feedback - pos_count
        pos_rate = round((pos_count / max(1, total_feedback)) * 100.0, 1) if total_feedback > 0 else 0.0
        avg_reward = round(sum(f.reward for f in feedbacks) / max(1, total_feedback), 4) if total_feedback > 0 else 0.0

        arm_stats = []
        for a in sorted(arms, key=lambda x: (x.avg_reward, x.pulls), reverse=True):
            arm_stats.append({
                "context_bucket": a.context_bucket,
                "model_id": a.model_id,
                "alpha": round(float(a.alpha), 3),
                "beta": round(float(a.beta), 3),
                "pulls": int(a.pulls),
                "positive_count": int(a.positive_count),
                "negative_count": int(a.negative_count),
                "win_rate_pct": round((a.positive_count / max(1, a.pulls)) * 100.0, 1),
                "avg_reward": round(float(a.avg_reward), 4),
            })

        running_sum = 0.0
        reward_timeline = []
        for idx, fb in enumerate(feedbacks[-40:], start=1):
            running_sum += float(fb.reward)
            reward_timeline.append({
                "step": f"#{idx}",
                "timestamp": fb.created_at.strftime("%H:%M") if fb.created_at else f"#{idx}",
                "reward": round(float(fb.reward), 4),
                "cumulative_avg_reward": round(running_sum / idx, 4),
                "model_id": fb.model_id,
                "context_bucket": make_context_bucket(fb.complexity_level, fb.task_type),
                "rating": int(fb.rating),
            })

        return {
            "total_feedback": total_feedback,
            "positive_count": pos_count,
            "negative_count": neg_count,
            "positive_rate_pct": pos_rate,
            "avg_reward": avg_reward,
            "arm_stats": arm_stats,
            "reward_timeline": reward_timeline,
        }


bandit_router = ThompsonBanditRouter()
