"""Lightweight LLM-assisted classifier for resolving boundary and ambiguous complexity requests."""

import json
from typing import Any, Dict, Optional
from app.core.logging import logger
from app.providers.gemini import GeminiProvider
from app.schemas.complexity import TaskType


CLASSIFIER_SYSTEM_PROMPT = """You are an AI request complexity classifier. 
Analyze the user request and return a JSON object with:
- "task_type": one of ["factual", "reasoning", "mathematical", "code_analysis", "document_rag", "data_analysis", "high_uncertainty"]
- "complexity_level": integer 1 (Simple), 2 (Moderate), 3 (Complex), or 4 (Advanced)
- "requires_tools": boolean
- "requires_verification": boolean
- "reason": concise explanation under 20 words

Format output ONLY as valid JSON.
"""


class LLMClassifier:
    """Invokes lightweight model tier to classify complex or ambiguous requests."""

    def __init__(self, provider: Optional[GeminiProvider] = None):
        self.provider = provider or GeminiProvider()

    async def classify(self, text: str, context_notes: str = "") -> Optional[Dict[str, Any]]:
        """Call lightweight classifier model and parse structured output."""
        prompt = f"User Request: {text}\nContext Notes: {context_notes}\nJSON Output:"
        try:
            res = await self.provider.generate(
                prompt=prompt,
                system_instruction=CLASSIFIER_SYSTEM_PROMPT,
                model_tier="light",
                temperature=0.1,
                max_tokens=256,
                timeout=5.0,
            )

            content = res.content.strip()
            # Clean possible markdown wrapping
            if content.startswith("```json"):
                content = content[7:]
            if content.startswith("```"):
                content = content[3:]
            if content.endswith("```"):
                content = content[:-3]
            content = content.strip()

            data = json.loads(content)
            return data
        except Exception as exc:
            logger.warning(f"LLM classifier fallback error: {exc}. Using deterministic heuristics.")
            return None

