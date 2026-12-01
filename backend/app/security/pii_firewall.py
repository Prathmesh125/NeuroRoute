"""Deterministic PII & Secret Firewall masking credentials and sensitive entities prior to external API calls."""

import base64
import re
from typing import Any, Dict, List, Optional, Tuple

from app.core.runtime_settings import runtime_settings

_CRITICAL_CATEGORIES = {"private_key", "db_uri", "api_key"}
_SECRET_CATEGORIES = {"private_key", "db_uri", "api_key", "jwt_token", "secret_assignment"}

_TEXT_EXTENSIONS = (
    ".csv", ".tsv", ".txt", ".md", ".json", ".py", ".js", ".ts", ".tsx",
    ".jsx", ".env", ".yaml", ".yml", ".sql", ".log", ".xml", ".html",
)


def _luhn_valid(digits: str) -> bool:
    if not digits.isdigit() or not (13 <= len(digits) <= 19):
        return False
    # Reject trivial uniform digits like 0000000000000000
    if len(set(digits)) == 1:
        return False
    total = 0
    rev = digits[::-1]
    for i, ch in enumerate(rev):
        d = int(ch)
        if i % 2 == 1:
            d *= 2
            if d > 9:
                d -= 9
        total += d
    return (total % 10) == 0


def _masked_preview(value: str) -> str:
    clean = value.strip()
    if len(clean) <= 10:
        return "[redacted]"
    return f"{clean[:3]}...{clean[-2:]}"


class _ScanSession:
    """Mutable per-execution deduplicated redaction session (zero raw secrets persisted)."""

    def __init__(self) -> None:
        self._value_to_token: Dict[Tuple[str, str], str] = {}
        self._counters: Dict[str, int] = {}
        self.categories: Dict[str, int] = {}
        self.sources: List[str] = []
        self.samples: List[Dict[str, str]] = []
        self.total_redactions: int = 0

    def _add_source(self, source: str) -> None:
        if source not in self.sources:
            self.sources.append(source)

    def register(self, category: str, raw_value: str, source: str) -> str:
        key = (category, raw_value)
        if key not in self._value_to_token:
            idx = self._counters.get(category, 0) + 1
            self._counters[category] = idx
            token = f"<REDACTED:{category.upper()}:{idx}>"
            self._value_to_token[key] = token
            if len(self.samples) < 8:
                self.samples.append({
                    "category": category,
                    "source": source,
                    "masked_preview": _masked_preview(raw_value),
                })
        else:
            token = self._value_to_token[key]

        self.categories[category] = self.categories.get(category, 0) + 1
        self.total_redactions += 1
        self._add_source(source)
        return token

    def build_telemetry(self, enabled: bool, strict_blocked: bool = False) -> Dict[str, Any]:
        secret_cnt = sum(v for k, v in self.categories.items() if k in _SECRET_CATEGORIES)
        pii_cnt = sum(v for k, v in self.categories.items() if k not in _SECRET_CATEGORIES)
        return {
            "active": enabled,
            "redacted_count": self.total_redactions,
            "secret_count": secret_cnt,
            "pii_count": pii_cnt,
            "categories": dict(self.categories),
            "sources": list(self.sources),
            "blocked": strict_blocked,
            "samples": list(self.samples),
        }


# Ordered longest/highest-specificity first
_PRIVATE_KEY_RE = re.compile(
    r"-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----"
)
_DB_URI_RE = re.compile(
    r"(?:postgresql(?:\+\w+)?|postgres|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s\/]+:[^@\s]+@[^\s\"'`,;<>]+"
)
_API_KEY_RE = re.compile(
    r"\b(?:"
    r"sk-proj-[A-Za-z0-9_-]{18,}"
    r"|sk-ant-[A-Za-z0-9_-]{18,}"
    r"|sk_live_[A-Za-z0-9_-]{16,}"
    r"|sk-[A-Za-z0-9_-]{20,}"
    r"|AIza[0-9A-Za-z_-]{30,45}"
    r"|gsk_[0-9A-Za-z_-]{20,}"
    r"|gh[pousr]_[0-9A-Za-z]{30,}"
    r"|github_pat_[0-9A-Za-z_]{22,}"
    r"|AKIA[0-9A-Z]{16}"
    r"|xox[baprs]-[0-9A-Za-z-]{10,}"
    r"|hf_[A-Za-z0-9]{20,}"
    r")\b"
)
_JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
_SECRET_ASSIGN_RE = re.compile(
    r"(?i)(\b(?:authorization\s*:\s*bearer\s+|bearer\s+|(?:api[_-]?key|secret[_-]?key|aws_secret_access_key|access[_-]?token|auth[_-]?token|client[_-]?secret|password|passwd)\s*[:=]\s*[\"']?))([A-Za-z0-9_\-\.\/+=]{8,})"
)
_SSN_RE = re.compile(r"\b(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b")
_CARD_CANDIDATE_RE = re.compile(r"(?<![\d.])(?:\d[ -]?){13,19}(?![\d.])")
_EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
_PHONE_RE = re.compile(
    r"(?<!\d)(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)[\s.-]?|\d{3}[\s.-])\d{3}[\s.-]\d{4}(?!\d)"
)
_ALREADY_REDACTED_RE = re.compile(r"<REDACTED:[A-Z_]+:\d+>")


class PIIFirewall:
    """Zero-network PII and secret detection/masking firewall."""

    def sanitize_text(
        self,
        text_value: str,
        *,
        source: str = "prompt",
        session: Optional[_ScanSession] = None,
        mask_emails: Optional[bool] = None,
        mask_phones: Optional[bool] = None,
    ) -> Tuple[str, Dict[str, Any]]:
        """Scan text and replace sensitive tokens/PII with comma-free indexed placeholders."""
        gov = runtime_settings.get()
        if not gov.pii_firewall_enabled or not text_value:
            sess = session or _ScanSession()
            return text_value, sess.build_telemetry(enabled=gov.pii_firewall_enabled)

        sess = session or _ScanSession()
        do_emails = gov.pii_mask_emails if mask_emails is None else mask_emails
        do_phones = gov.pii_mask_phones if mask_phones is None else mask_phones

        # Temporarily protect existing <REDACTED:...> markers so re-scans remain idempotent
        protected: Dict[str, str] = {}

        def _stash(m: re.Match) -> str:
            tok = f"__NR_PROTECTED_{len(protected)}__"
            protected[tok] = m.group(0)
            return tok

        working = _ALREADY_REDACTED_RE.sub(_stash, text_value)

        working = _PRIVATE_KEY_RE.sub(
            lambda m: sess.register("private_key", m.group(0), source), working
        )
        working = _DB_URI_RE.sub(
            lambda m: sess.register("db_uri", m.group(0), source), working
        )
        working = _API_KEY_RE.sub(
            lambda m: sess.register("api_key", m.group(0), source), working
        )
        working = _JWT_RE.sub(
            lambda m: sess.register("jwt_token", m.group(0), source), working
        )

        def _replace_assign(m: re.Match) -> str:
            prefix, secret_val = m.group(1), m.group(2)
            if secret_val.startswith("__NR_PROTECTED_") or "<REDACTED:" in secret_val:
                return m.group(0)
            return f"{prefix}{sess.register('secret_assignment', secret_val, source)}"

        working = _SECRET_ASSIGN_RE.sub(_replace_assign, working)
        working = _SSN_RE.sub(lambda m: sess.register("ssn", m.group(0), source), working)

        def _replace_card(m: re.Match) -> str:
            raw = m.group(0)
            # Avoid hyphenated dates like 2026-11-28 or pure phone delimiters where Luhn fails
            digits = re.sub(r"\D", "", raw)
            if _luhn_valid(digits):
                return sess.register("credit_card", raw, source)
            return raw

        working = _CARD_CANDIDATE_RE.sub(_replace_card, working)

        if do_emails:
            working = _EMAIL_RE.sub(
                lambda m: sess.register("email", m.group(0), source), working
            )
        if do_phones:
            working = _PHONE_RE.sub(
                lambda m: sess.register("phone", m.group(0), source), working
            )

        for tok, orig in protected.items():
            working = working.replace(tok, orig)

        strict_blocked = bool(
            gov.pii_strict_block and any(c in _CRITICAL_CATEGORIES for c in sess.categories)
        )
        return working, sess.build_telemetry(enabled=True, strict_blocked=strict_blocked)

    def _is_text_attachment(self, att: Dict[str, Any]) -> Tuple[bool, bool]:
        """Return (is_scannable_text, is_base64_data_uri)."""
        fn = str(att.get("filename") or "").lower()
        ftype = str(att.get("file_type") or "").lower()
        content = att.get("content")
        if not isinstance(content, str) or not content:
            return False, False
        if ftype.startswith(("image/", "audio/", "video/")) or fn.endswith((".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp3", ".wav", ".m4a", ".pdf", ".xlsx", ".xls")):
            return False, False
        if content.startswith("data:") and ";base64," in content:
            header = content.split(";base64,", 1)[0].lower()
            if any(k in header for k in ("text/", "application/json", "application/csv", "application/javascript")):
                return True, True
            return False, False
        if fn.endswith(_TEXT_EXTENSIONS) or ftype in ("csv", "tsv", "txt", "text", "markdown", "json", "code", "text/plain", "text/csv") or not content.startswith("data:"):
            return True, False
        return False, False

    def sanitize_execution_inputs(
        self,
        *,
        prompt: str,
        attachments: Optional[List[Dict[str, Any]]] = None,
        conversation_history: Optional[List[Dict[str, Any]]] = None,
        memory_context: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Sanitize prompt, text/CSV attachments, inline history, and memory context together."""
        gov = runtime_settings.get()
        sess = _ScanSession()

        if not gov.pii_firewall_enabled:
            return {
                "prompt": prompt,
                "attachments": attachments or [],
                "conversation_history": conversation_history,
                "memory_context": memory_context,
                "telemetry": sess.build_telemetry(enabled=False, strict_blocked=False),
            }

        clean_prompt, _ = self.sanitize_text(prompt, source="prompt", session=sess)

        clean_attachments: List[Dict[str, Any]] = []
        for att in attachments or []:
            att_copy = dict(att)
            scannable, is_b64 = self._is_text_attachment(att_copy)
            fn = str(att_copy.get("filename") or "attachment")
            if scannable:
                raw_content = att_copy["content"]
                if is_b64:
                    prefix, b64_part = raw_content.split(";base64,", 1)
                    try:
                        decoded = base64.b64decode(b64_part).decode("utf-8", errors="ignore")
                        cleaned_txt, _ = self.sanitize_text(decoded, source=fn, session=sess)
                        att_copy["content"] = f"{prefix};base64," + base64.b64encode(cleaned_txt.encode("utf-8")).decode("ascii")
                    except Exception:
                        pass
                else:
                    cleaned_txt, _ = self.sanitize_text(raw_content, source=fn, session=sess)
                    att_copy["content"] = cleaned_txt
            clean_attachments.append(att_copy)

        clean_history: Optional[List[Dict[str, Any]]] = None
        if conversation_history is not None:
            clean_history = []
            for turn in conversation_history:
                t_copy = dict(turn)
                if isinstance(t_copy.get("content"), str):
                    t_copy["content"], _ = self.sanitize_text(
                        t_copy["content"], source="conversation_history", session=sess
                    )
                clean_history.append(t_copy)

        clean_memory = memory_context
        if isinstance(memory_context, str) and memory_context:
            clean_memory, _ = self.sanitize_text(memory_context, source="session_memory", session=sess)

        strict_blocked = bool(
            gov.pii_strict_block and any(c in _CRITICAL_CATEGORIES for c in sess.categories)
        )
        return {
            "prompt": clean_prompt,
            "attachments": clean_attachments,
            "conversation_history": clean_history,
            "memory_context": clean_memory,
            "telemetry": sess.build_telemetry(enabled=True, strict_blocked=strict_blocked),
        }


pii_firewall = PIIFirewall()
