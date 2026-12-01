"""Evidence Support Evaluator verifying response claims against retrieved RAG documents."""

import re
from typing import Any, Dict, List, Optional


class EvidenceSupportEvaluator:
    """Verifies that generated claims are factually supported by retrieved context passages."""

    def evaluate(
        self,
        answer: str,
        retrieved_context: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Compute evidence support score in [0.0, 1.0]."""
        # If no RAG context was provided (e.g. general factual or math task), evidence check is non-applicable
        if not retrieved_context:
            return {
                "score": 1.0,
                "is_grounded": True,
                "supported_passages_count": 0,
                "unsupported_claims": [],
                "explanation": "No retrieval context required or provided for this task; evidence check bypassed.",
            }

        if not answer or not answer.strip():
            return {
                "score": 0.0,
                "is_grounded": False,
                "supported_passages_count": 0,
                "unsupported_claims": ["Empty answer cannot be grounded."],
                "explanation": "Empty answer provided.",
            }

        answer_lower = answer.lower()
        context_passages = [c.get("content", "").lower() for c in retrieved_context]
        combined_context = " ".join(context_passages)

        # Extract meaningful claim sentences from answer
        sentences = [s.strip() for s in re.split(r"[.!?\n]+", answer) if len(s.strip().split()) >= 4]
        if not sentences:
            sentences = [answer.strip()]

        supported_count = 0
        unsupported: List[str] = []

        for sent in sentences:
            # Extract content words (length >= 4, ignoring punctuation)
            sent_words = set(re.findall(r"\w{4,}", sent.lower()))
            if not sent_words:
                continue

            # Check overlap against context
            overlap = [w for w in sent_words if w in combined_context]
            ratio = len(overlap) / max(1, len(sent_words))

            if ratio >= 0.40:
                supported_count += 1
            else:
                unsupported.append(sent[:80] + ("..." if len(sent) > 80 else ""))

        total_claims = max(1, len(sentences))
        support_ratio = supported_count / total_claims

        # If retrieved context has high similarity but answer doesn't use it, penalize
        top_similarity = max((c.get("similarity_score", 0.0) for c in retrieved_context), default=0.0)
        score = round(min(1.0, max(0.15, support_ratio * (0.8 + 0.2 * top_similarity))), 4)

        is_grounded = score >= 0.60
        if is_grounded:
            explanation = f"Strong evidence support: {supported_count}/{total_claims} assertions verified against source passages."
        else:
            explanation = f"Weak evidence support: {len(unsupported)} claims lack direct factual grounding in retrieved documents."

        return {
            "score": score,
            "is_grounded": is_grounded,
            "supported_passages_count": supported_count,
            "unsupported_claims": unsupported,
            "explanation": explanation,
        }


evidence_support_evaluator = EvidenceSupportEvaluator()
