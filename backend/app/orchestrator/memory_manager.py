"""Multi-Turn Conversation Memory Manager with Automatic Context Compaction."""

import uuid
from typing import Any, Dict, List, Optional

from sqlalchemy import select

from app.core.logging import logger
from app.database.models import ConversationSessionModel, ConversationTurnModel, utc_now
from app.database.session import AsyncSessionLocal
from app.providers.gemini import gemini_provider
from app.providers.groq import groq_provider


def estimate_tokens(text: str) -> int:
    """Fast heuristic token estimator (~4 chars/token)."""
    if not text:
        return 0
    return max(1, len(text) // 4)


class ConversationMemoryManager:
    """Manages persistent session history, attachment continuity, and rolling compaction."""

    COMPACTION_TRIGGER_TOKENS = 2400
    KEEP_RECENT_TURNS = 4

    async def _summarize_turns(self, existing_summary: Optional[str], turns_to_compact: List[Dict[str, str]]) -> str:
        """Compact older conversation turns into crisp factual memory using a lightweight tier."""
        formatted = "\n".join(f"{t['role'].upper()}: {t['content'][:800]}" for t in turns_to_compact)
        prompt = (
            "Compress the following prior conversation history into concise factual bullet points preserving "
            "all key user constraints, file findings, numbers, code symbols, and conclusions:\n\n"
            + (f"Previous summary:\n{existing_summary}\n\n" if existing_summary else "")
            + f"Older turns:\n{formatted}"
        )
        try:
            if groq_provider.is_available():
                res = await groq_provider.generate(prompt=prompt, model_tier="light", timeout=10.0, max_tokens=450)
                if res.content and not res.raw_metadata.get("auth_notice"):
                    return res.content.strip()
        except Exception as exc:
            logger.debug(f"Groq compaction failed: {exc}")

        try:
            res = await gemini_provider.generate(prompt=prompt, model_tier="light", timeout=10.0, max_retries=1, max_tokens=450)
            if res.content:
                return res.content.strip()
        except Exception as exc:
            logger.debug(f"Gemini compaction failed: {exc}")

        # Deterministic extractive fallback when completely offline
        bullets = []
        for t in turns_to_compact[-6:]:
            snippet = t["content"].replace("\n", " ")[:180].strip()
            bullets.append(f"- {t['role']}: {snippet}")
        combined = ((existing_summary + "\n") if existing_summary else "") + "\n".join(bullets)
        return combined[-1800:]

    async def build_context(
        self,
        session_id: Optional[str],
        inline_history: Optional[List[Dict[str, Any]]] = None,
        compaction_threshold_tokens: int = COMPACTION_TRIGGER_TOKENS,
    ) -> Dict[str, Any]:
        """Load session turns + compact if above budget, returning model-ready memory string."""
        turns: List[Dict[str, str]] = []
        summary_text: Optional[str] = None
        compacted = False
        session_obj: Optional[ConversationSessionModel] = None

        if session_id:
            try:
                async with AsyncSessionLocal() as db:
                    res = await db.execute(
                        select(ConversationSessionModel).where(ConversationSessionModel.id == session_id)
                    )
                    session_obj = res.scalar_one_or_none()
                    if session_obj:
                        summary_text = session_obj.summary_text
                        t_stmt = (
                            select(ConversationTurnModel)
                            .where(ConversationTurnModel.session_id == session_id)
                            .order_by(ConversationTurnModel.turn_index.asc())
                        )
                        t_res = await db.execute(t_stmt)
                        all_rows = t_res.scalars().all()
                        start_idx = min(session_obj.summary_turn_count or 0, len(all_rows))
                        for row in all_rows[start_idx:]:
                            content_block = row.content
                            if row.attachment_summary:
                                content_block += f"\n[Prior Attachment Context: {row.attachment_summary}]"
                            turns.append({"role": row.role, "content": content_block})

                        # Check auto-compaction trigger on unsummarized window
                        window_tokens = sum(estimate_tokens(t["content"]) for t in turns)
                        if window_tokens > compaction_threshold_tokens and len(turns) > self.KEEP_RECENT_TURNS:
                            older = turns[: -self.KEEP_RECENT_TURNS]
                            recent = turns[-self.KEEP_RECENT_TURNS :]
                            new_summary = await self._summarize_turns(summary_text, older)
                            session_obj.summary_text = new_summary
                            session_obj.summary_turn_count = start_idx + len(older)
                            session_obj.updated_at = utc_now()
                            await db.commit()
                            summary_text = new_summary
                            turns = recent
                            compacted = True
            except Exception as exc:
                logger.warning(f"Failed to load session memory '{session_id}': {exc}")

        # Fallback to client-supplied inline history if DB session had no turns yet
        if not turns and not summary_text and inline_history:
            for item in inline_history[-10:]:
                role = str(item.get("role", "user")).lower()
                content = str(item.get("content", "")).strip()
                if role in ("user", "assistant") and content:
                    turns.append({"role": role, "content": content[:2000]})

            window_tokens = sum(estimate_tokens(t["content"]) for t in turns)
            if window_tokens > compaction_threshold_tokens and len(turns) > self.KEEP_RECENT_TURNS:
                older = turns[: -self.KEEP_RECENT_TURNS]
                summary_text = await self._summarize_turns(None, older)
                turns = turns[-self.KEEP_RECENT_TURNS :]
                compacted = True

        if not summary_text and not turns:
            return {
                "memory_context": "",
                "turn_count": 0,
                "memory_compacted": False,
                "has_prior_turns": False,
            }

        parts: List[str] = []
        if summary_text:
            parts.append(f"[Earlier Session Summary (Auto-Compacted)]\n{summary_text}")
        if turns:
            rendered = "\n".join(f"{t['role'].capitalize()}: {t['content']}" for t in turns[-8:])
            parts.append(f"[Recent Conversation Turns]\n{rendered}")

        return {
            "memory_context": "\n\n".join(parts),
            "turn_count": len(turns) + (session_obj.summary_turn_count if session_obj else 0),
            "memory_compacted": compacted or bool(summary_text),
            "has_prior_turns": True,
        }

    def _extract_attachment_summary(self, final_state: Dict[str, Any]) -> Optional[str]:
        """Distill concise file extraction facts so follow-up turns remember prior attachments."""
        comp = final_state.get("component_outputs") or {}
        pieces: List[str] = []
        csv_meta = comp.get("csv_analyzer") or {}
        if csv_meta.get("text_summary"):
            pieces.append(f"CSV({csv_meta.get('filename', 'data.csv')}): {csv_meta['text_summary'][:700]}")
        ret_meta = comp.get("retrieval") or {}
        if ret_meta.get("full_document_text"):
            pieces.append(f"Doc({ret_meta.get('document_name', 'doc')}): {ret_meta['full_document_text'][:700]}")
        media = final_state.get("media_context") or {}
        if media.get("audio_transcript"):
            pieces.append(f"Audio STT: {media['audio_transcript'][:500]}")
        if media.get("visual_transcript"):
            pieces.append(f"Vision OCR: {media['visual_transcript'][:500]}")
        elif (comp.get("vision_analyzer") or {}).get("images"):
            names = [i.get("filename", "image") for i in comp["vision_analyzer"]["images"]]
            pieces.append(f"Images attached: {', '.join(names)}")
        return " | ".join(pieces) if pieces else None

    async def save_turn(
        self,
        session_id: Optional[str],
        execution_id: str,
        user_prompt: str,
        final_state: Dict[str, Any],
    ) -> int:
        """Persist user & assistant turns cleanly for multi-turn recall."""
        if not session_id:
            return 0
        answer = (final_state.get("final_answer") or "").strip()
        if not answer or final_state.get("execution_status") not in ("COMPLETED", "ESCALATED"):
            return 0

        att_summary = self._extract_attachment_summary(final_state)
        u_tok = estimate_tokens(user_prompt + (att_summary or ""))
        a_tok = estimate_tokens(answer)

        try:
            async with AsyncSessionLocal() as db:
                res = await db.execute(
                    select(ConversationSessionModel).where(ConversationSessionModel.id == session_id)
                )
                sess = res.scalar_one_or_none()
                if not sess:
                    sess = ConversationSessionModel(
                        id=session_id,
                        summary_turn_count=0,
                        total_tokens=0,
                    )
                    db.add(sess)
                    await db.flush()

                t_res = await db.execute(
                    select(ConversationTurnModel)
                    .where(ConversationTurnModel.session_id == session_id)
                    .order_by(ConversationTurnModel.turn_index.desc())
                    .limit(1)
                )
                last_turn = t_res.scalar_one_or_none()
                next_idx = (last_turn.turn_index + 1) if last_turn else 0

                db.add(
                    ConversationTurnModel(
                        id=str(uuid.uuid4()),
                        session_id=session_id,
                        turn_index=next_idx,
                        role="user",
                        content=user_prompt[:4000],
                        attachment_summary=att_summary,
                        token_estimate=u_tok,
                        execution_id=execution_id,
                    )
                )
                db.add(
                    ConversationTurnModel(
                        id=str(uuid.uuid4()),
                        session_id=session_id,
                        turn_index=next_idx + 1,
                        role="assistant",
                        content=answer[:4000],
                        attachment_summary=None,
                        token_estimate=a_tok,
                        execution_id=execution_id,
                    )
                )
                sess.total_tokens = (sess.total_tokens or 0) + u_tok + a_tok
                sess.updated_at = utc_now()
                await db.commit()
                return next_idx + 2
        except Exception as exc:
            logger.warning(f"Failed saving conversation turn for session '{session_id}': {exc}")
            return 0


memory_manager = ConversationMemoryManager()
