"""Deterministic heuristic analysis for request complexity, task taxonomy, and tool triggers."""

import re
from typing import Any, Dict, List, Optional


# Regex pattern definitions
MATH_OPERATORS_REGEX = re.compile(r"[\+\-\*\/\^\%\=\<\>\(\)\[\]\{\}\√\±\×\÷]")
MATH_KEYWORDS_REGEX = re.compile(
    r"\b(calculate|computation|compound\s+interest|interest\s+rate|annual|annually|formula|equation|solve\s+for|"
    r"derivative|integral|matrix|matrices|variance|standard\s+deviation|mean|median|mode|percentage|percent|sum\s+of|"
    r"arithmetic|geometric|factorial|algebra|quadratic)\b",
    re.IGNORECASE,
)
NUMERIC_TOKENS_REGEX = re.compile(r"\b\d+(\.\d+)?%?\b")

CODE_KEYWORDS_REGEX = re.compile(
    r"\b(def\s+\w+|class\s+\w+|import\s+\w+|from\s+\w+\s+import|function\b|const\s+\w+|let\s+\w+|return\b|"
    r"try:|except\b|catch\b|async\s+def|await\b|public\s+class|struct\b|typedef|nullptr|traceback|syntaxerror|"
    r"nullpointerexception|sql\s+injection|vulnerability|security\s+audit|refactor|debugging|unit\s+test|"
    r"dynamic\s+programming|knapsack|time\s+complexity|algorithm\b|data\s+structure)\b",
    re.IGNORECASE,
)
CODE_BLOCK_REGEX = re.compile(r"```[\s\S]*?```|`[^`]+`")

TABULAR_KEYWORDS_REGEX = re.compile(
    r"\b(csv|dataframe|dataset|columns?|rows?|spreadsheet|tabular|correlation|groupby|outliers?|aggregat\w+|"
    r"sales\s+trends?|data\s+analysis|p-value|quantile)\b",
    re.IGNORECASE,
)

DOCUMENT_KEYWORDS_REGEX = re.compile(
    r"\b(pdf|document|attached\s+file|uploaded\s+document|agreement|contract|clause|section\s+\d+|policy|"
    r"report|findings?|in\s+the\s+attached|according\s+to\s+the\s+text|passage|cite\s+sources?)\b",
    re.IGNORECASE,
)

REASONING_KEYWORDS_REGEX = re.compile(
    r"\b(compare\b|comparison\b|compare\s+and\s+contrast|versus\b|vs\.?|trade-?offs?|pros\s+and\s+cons|step-by-step|"
    r"root\s+cause|implications?|evaluate|critique|philosophical|ethical|counter-?argument|synthesis|"
    r"in-depth|architectur\w+)\b",
    re.IGNORECASE,
)

VISION_KEYWORDS_REGEX = re.compile(
    r"\b(image|photo|picture|screenshot|diagram|chart|plot|graph|ocr|extract\s+text|read\s+from|ui|mockup|scan|receipt|visual)\b",
    re.IGNORECASE,
)

COMPLEX_VISION_REGEX = re.compile(
    r"\b(architectur\w+|diagram|chart|plot|graph|trend|debug|error|code|equation|formula|compare|audit|anomaly|table|financial)\b",
    re.IGNORECASE,
)

AUDIO_KEYWORDS_REGEX = re.compile(
    r"\b(audio|voice|recording|speech|transcribe|transcript|podcast|meeting|spoken|mp3|wav|m4a|listen)\b",
    re.IGNORECASE,
)


def calculate_math_density(text: str) -> float:
    """Calculate mathematical expression and numerical density score in [0.0, 1.0]."""
    words = text.split()
    total_words = max(1, len(words))

    keyword_matches = len(MATH_KEYWORDS_REGEX.findall(text))
    numeric_matches = len(NUMERIC_TOKENS_REGEX.findall(text))
    operator_matches = len(MATH_OPERATORS_REGEX.findall(text))

    score = (keyword_matches * 0.35) + (numeric_matches * 0.15) + (operator_matches * 0.05)
    return min(1.0, round(score, 3))


def calculate_code_density(text: str) -> float:
    """Calculate programming syntax and technical code density in [0.0, 1.0]."""
    code_blocks = len(CODE_BLOCK_REGEX.findall(text))
    keyword_matches = len(CODE_KEYWORDS_REGEX.findall(text))

    score = (code_blocks * 0.5) + (keyword_matches * 0.25)
    return min(1.0, round(score, 3))


def calculate_tabular_intent(text: str, attachments: Optional[List[Dict[str, Any]]] = None) -> float:
    """Detect whether request targets structured tabular data (CSV / Excel)."""
    if attachments:
        for att in attachments:
            fname = att.get("filename", "").lower()
            ftype = att.get("file_type", "").lower()
            if fname.endswith((".csv", ".xlsx", ".xls", ".tsv")) or ftype in ["csv", "xlsx", "xls", "excel", "spreadsheet"]:
                return 1.0

    matches = len(TABULAR_KEYWORDS_REGEX.findall(text))
    return min(1.0, round(matches * 0.3, 3))


def calculate_document_intent(text: str, attachments: Optional[List[Dict[str, Any]]] = None) -> float:
    """Detect whether request requires document parsing or RAG passage retrieval."""
    if attachments:
        for att in attachments:
            fname = att.get("filename", "").lower()
            ftype = att.get("file_type", "").lower()
            if fname.endswith(".pdf") or ftype == "pdf" or fname.endswith(".docx") or fname.endswith(".txt"):
                return 1.0

    matches = len(DOCUMENT_KEYWORDS_REGEX.findall(text))
    return min(1.0, round(matches * 0.3, 3))


def calculate_reasoning_density(text: str) -> float:
    """Detect analytical depth, comparison, and multi-stage reasoning markers."""
    matches = len(REASONING_KEYWORDS_REGEX.findall(text))
    word_count = len(text.split())
    length_factor = min(0.3, word_count / 300)
    return min(1.0, round((matches * 0.25) + length_factor, 3))


def calculate_vision_intent(text: str, attachments: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    """Detect whether request involves image attachments and estimate visual complexity."""
    image_exts = (".png", ".jpg", ".jpeg", ".webp", ".gif", ".bmp")
    image_count = 0
    total_bytes = 0
    max_mp = 0.0

    if attachments:
        for att in attachments:
            fname = (att.get("filename") or "").lower()
            ftype = (att.get("file_type") or "").lower()
            content = att.get("content") or ""
            is_img = (
                fname.endswith(image_exts)
                or ftype.startswith("image/")
                or ftype in ["png", "jpg", "jpeg", "webp", "gif", "image"]
                or (isinstance(content, str) and content.startswith("data:image/"))
            )
            if is_img:
                image_count += 1
                total_bytes += int(att.get("size_bytes") or 0)
                meta = att.get("media_metadata") or {}
                w = int(meta.get("width") or 0)
                h = int(meta.get("height") or 0)
                if w > 0 and h > 0:
                    max_mp = max(max_mp, (w * h) / 1_000_000)

    if image_count > 0:
        # Sub-score visual complexity: Light (OCR/small photo) vs Complex (chart/diagram/high-res)
        complex_kw = len(COMPLEX_VISION_REGEX.findall(text)) + len(REASONING_KEYWORDS_REGEX.findall(text))
        if image_count > 1 or max_mp > 1.5 or total_bytes > 1_500_000 or complex_kw >= 1:
            vis_complexity = min(0.92, round(0.72 + (complex_kw * 0.08) + (0.08 if image_count > 1 else 0.0), 3))
        else:
            vis_complexity = 0.40
        return {"score": 1.0, "complexity": vis_complexity, "count": image_count}

    matches = len(VISION_KEYWORDS_REGEX.findall(text))
    score = min(0.45, round(matches * 0.2, 3))
    return {"score": score, "complexity": score, "count": 0}


def calculate_audio_intent(text: str, attachments: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    """Detect whether request contains audio files or voice recordings."""
    audio_exts = (".mp3", ".wav", ".m4a", ".ogg", ".webm", ".flac", ".aac")
    audio_count = 0
    total_duration = 0.0

    if attachments:
        for att in attachments:
            fname = (att.get("filename") or "").lower()
            ftype = (att.get("file_type") or "").lower()
            content = att.get("content") or ""
            is_audio = (
                fname.endswith(audio_exts)
                or ftype.startswith("audio/")
                or ftype in ["mp3", "wav", "m4a", "ogg", "webm", "audio"]
                or (isinstance(content, str) and content.startswith("data:audio/"))
            )
            if is_audio:
                audio_count += 1
                meta = att.get("media_metadata") or {}
                total_duration += float(meta.get("duration_sec") or 0.0)

    if audio_count > 0:
        audio_complexity = 0.72 if total_duration > 45.0 or audio_count > 1 else 0.50
        return {"score": 1.0, "complexity": audio_complexity, "count": audio_count, "duration_sec": total_duration}

    matches = len(AUDIO_KEYWORDS_REGEX.findall(text))
    score = min(0.45, round(matches * 0.2, 3))
    return {"score": score, "complexity": score, "count": 0, "duration_sec": 0.0}


def analyze_heuristics(text: str, attachments: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
    """Run full deterministic heuristic analysis over prompt and attachments."""
    math_score = calculate_math_density(text)
    code_score = calculate_code_density(text)
    tabular_score = calculate_tabular_intent(text, attachments)
    doc_score = calculate_document_intent(text, attachments)
    reasoning_score = calculate_reasoning_density(text)
    vision_info = calculate_vision_intent(text, attachments)
    audio_info = calculate_audio_intent(text, attachments)

    # Token/word length factor
    word_count = len(text.split())
    length_score = min(1.0, round(word_count / 150, 3))

    return {
        "math_score": math_score,
        "code_score": code_score,
        "tabular_score": tabular_score,
        "doc_score": doc_score,
        "reasoning_score": reasoning_score,
        "vision_score": vision_info["score"],
        "vision_complexity": vision_info["complexity"],
        "audio_score": audio_info["score"],
        "audio_complexity": audio_info["complexity"],
        "length_score": length_score,
        "word_count": word_count,
    }
