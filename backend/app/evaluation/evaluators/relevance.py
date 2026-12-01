"""Relevance Evaluator measuring semantic alignment and intent fulfillment between prompt and response."""

import re
from typing import Any, Dict, List


class RelevanceEvaluator:
    """Evaluates whether the generated response directly addresses the user prompt."""

    def evaluate(self, prompt: str, answer: str) -> Dict[str, Any]:
        """Compute query-response alignment score in [0.0, 1.0]."""
        if not answer or not answer.strip():
            return {
                "score": 0.0,
                "matched_keywords": [],
                "explanation": "Response is completely empty.",
            }

        prompt_clean = prompt.lower()
        answer_clean = answer.lower()

        # Stop words to filter out
        stop_words = {
            "a", "an", "the", "and", "or", "in", "on", "at", "to", "for", "of",
            "is", "are", "was", "were", "what", "how", "why", "where", "which",
            "it", "this", "that", "these", "those", "with", "as", "by", "can",
            "you", "please", "tell", "me", "about", "give", "provide", "write",
            "explain", "describe", "show", "detail", "works", "work", "mean",
        }

        raw_prompt_tokens = re.findall(r"\w{3,}", prompt_clean)
        key_tokens = [tok for tok in raw_prompt_tokens if tok not in stop_words]

        if not key_tokens:
            key_tokens = raw_prompt_tokens or ["query"]

        # Check token matches in answer with flexible prefix/stem matching
        matched = []
        for tok in set(key_tokens):
            stem = tok[:5] if len(tok) >= 5 else tok
            if tok in answer_clean or stem in answer_clean or tok.rstrip("s") in answer_clean:
                matched.append(tok)

        coverage = len(matched) / max(1, len(set(key_tokens)))

        # Length sanity check (penalize 1-word deflection answers like "I cannot")
        length_factor = min(1.0, len(answer.split()) / 8.0)

        # Base score combining keyword coverage and substance length
        raw_score = (0.75 * coverage + 0.25 * length_factor)
        score = round(min(1.0, max(0.1, raw_score)), 4)

        if score >= 0.8:
            explanation = f"High relevance: matched {len(matched)}/{len(set(key_tokens))} prompt concepts with substantive response."
        elif score >= 0.5:
            explanation = f"Moderate relevance: partially addressed prompt with {len(matched)}/{len(set(key_tokens))} matching terms."
        else:
            explanation = "Low relevance: response appears disconnected or lacks critical prompt concepts."

        return {
            "score": score,
            "matched_keywords": matched,
            "explanation": explanation,
        }


relevance_evaluator = RelevanceEvaluator()
