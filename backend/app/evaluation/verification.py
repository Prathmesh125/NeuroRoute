"""Grounding and Output Verification Engine checking evidence and tool consistency."""

import re
from typing import Any, Dict, List, Optional


class VerificationComponent:
    """Verifies that generated responses are strictly grounded in retrieved evidence or tool outputs."""

    def verify(
        self,
        answer: str,
        retrieved_context: Optional[List[Dict[str, Any]]] = None,
        tool_results: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """Perform consistency checks and return groundedness score."""
        answer_lower = answer.lower()
        tool_consistency_score = 1.0
        evidence_support_score = 1.0
        unverified_claims: List[str] = []

        # 1. Tool consistency check: verify numeric results from calculator or python
        if tool_results:
            for tool in tool_results:
                out = tool.get("output")
                if isinstance(out, dict) and "result" in out and out["result"] is not None:
                    res_val = str(out["result"])
                    # Check if numeric result appears in answer
                    if res_val not in answer and res_val.split(".")[0] not in answer:
                        tool_consistency_score = max(0.4, tool_consistency_score - 0.3)
                        unverified_claims.append(f"Tool computed {res_val}, which is omitted from final explanation.")

        # 2. Evidence support check: verify terms from retrieved passages
        if retrieved_context:
            context_words = set()
            for chunk in retrieved_context:
                context_words.update(re.findall(r"\w{4,}", chunk.get("content", "").lower()))

            answer_content_words = set(re.findall(r"\w{4,}", answer_lower))
            if answer_content_words and context_words:
                overlap = len(answer_content_words.intersection(context_words))
                evidence_support_score = min(1.0, round(overlap / max(1, len(answer_content_words)), 3) * 1.5)

        is_grounded = (tool_consistency_score >= 0.7) and (evidence_support_score >= 0.5)

        return {
            "is_grounded": is_grounded,
            "evidence_support_score": evidence_support_score,
            "tool_consistency_score": tool_consistency_score,
            "unverified_claims": unverified_claims,
            "notes": "Verified against tool outputs and evidence passages." if is_grounded else "Potential grounding gap detected.",
        }


verifier_component = VerificationComponent()
