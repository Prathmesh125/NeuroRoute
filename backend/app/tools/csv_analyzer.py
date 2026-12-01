"""Statistical Tabular Dataset Analyzer tool supporting CSV, TSV, and Excel (.xlsx, .xls) files."""

import base64
import io
import time
import zipfile
import xml.etree.ElementTree as ET
from typing import Any, Dict, List, Optional, Union
import numpy as np
import pandas as pd


class CSVAnalyzerTool:
    """Analyzes CSV, TSV, and Excel datasets and extracts structural, statistical, correlation, and trend insights."""

    def _decode_to_bytes(self, content: Union[str, bytes]) -> bytes:
        """Extract pristine binary bytes from base64 string, data URL, or raw bytes."""
        if isinstance(content, bytes):
            return content
        if isinstance(content, str):
            cleaned = content.strip()
            if cleaned.startswith("data:") and ";base64," in cleaned:
                cleaned = cleaned.split(";base64,")[1]
            try:
                decoded = base64.b64decode(cleaned, validate=True)
                if len(decoded) > 0:
                    return decoded
            except Exception:
                pass
            return cleaned.encode("utf-8", errors="ignore")
        return b""

    def _fallback_parse_xlsx_bytes(self, content_bytes: bytes) -> pd.DataFrame:
        """Parse .xlsx archive using standard library zipfile and XML (failsafe without third-party dependencies)."""
        with zipfile.ZipFile(io.BytesIO(content_bytes)) as z:
            shared_strings = []
            if "xl/sharedStrings.xml" in z.namelist():
                tree = ET.fromstring(z.read("xl/sharedStrings.xml"))
                for si in tree.findall("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}si"):
                    t = si.find("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                    shared_strings.append(t.text if t is not None and t.text else "")

            rows = []
            sheet_name = "xl/worksheets/sheet1.xml"
            if sheet_name in z.namelist():
                tree = ET.fromstring(z.read(sheet_name))
                sheet_data = tree.find("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}sheetData")
                if sheet_data is not None:
                    for row_el in sheet_data.findall("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}row"):
                        row = []
                        for c_el in row_el.findall("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}c"):
                            t_attr = c_el.get("t")
                            v_el = c_el.find("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}v")
                            val = v_el.text if v_el is not None and v_el.text else ""
                            if t_attr == "s" and val.isdigit():
                                idx = int(val)
                                val = shared_strings[idx] if idx < len(shared_strings) else val
                            row.append(val)
                        if any(cell != "" for cell in row):
                            rows.append(row)

            if len(rows) > 1:
                header = [str(c) if c else f"Col_{i+1}" for i, c in enumerate(rows[0])]
                return pd.DataFrame(rows[1:], columns=header)
            elif len(rows) == 1:
                return pd.DataFrame(columns=[str(c) for c in rows[0]])
            return pd.DataFrame()

    def analyze(self, csv_content: Union[str, bytes], filename: str = "dataset.csv") -> Dict[str, Any]:
        """Parse CSV, TSV, or Excel spreadsheet and return comprehensive summary statistics and column schema."""
        start_time = time.perf_counter()

        if not csv_content:
            return {
                "success": False,
                "filename": filename,
                "error": "Empty CSV or tabular content provided.",
                "execution_time_ms": 0.0,
            }

        try:
            fn_lower = filename.lower()
            df = None

            # 1. Excel (.xlsx / .xls) parsing
            if fn_lower.endswith((".xlsx", ".xls")):
                content_bytes = self._decode_to_bytes(csv_content)
                try:
                    df = pd.read_excel(io.BytesIO(content_bytes))
                except Exception:
                    df = self._fallback_parse_xlsx_bytes(content_bytes)

            # 2. CSV / TSV / plain text parsing
            else:
                if isinstance(csv_content, bytes):
                    csv_text = csv_content.decode("utf-8", errors="ignore")
                elif isinstance(csv_content, str):
                    # Check if base64 encoded
                    if csv_content.startswith("data:") or (len(csv_content) > 100 and not any(c in csv_content[:100] for c in ["\n", "\r", ","])):
                        try:
                            csv_text = self._decode_to_bytes(csv_content).decode("utf-8", errors="ignore")
                        except Exception:
                            csv_text = csv_content
                    else:
                        csv_text = csv_content
                else:
                    csv_text = str(csv_content)

                sep = "\t" if fn_lower.endswith(".tsv") or "\t" in csv_text[:200] else ","
                df = pd.read_csv(io.StringIO(csv_text.strip()), sep=sep)

            if df is None or df.empty:
                return {
                    "success": False,
                    "filename": filename,
                    "error": "Tabular dataset is empty or could not be parsed.",
                    "execution_time_ms": round((time.perf_counter() - start_time) * 1000, 2),
                }

            row_count, col_count = df.shape
            columns = list(df.columns)
            dtypes = {str(col): str(dtype) for col, dtype in df.dtypes.items()}

            # 1. Missing values analysis
            null_counts = df.isnull().sum().to_dict()
            null_percentages = {
                str(col): round((count / max(1, row_count)) * 100, 2)
                for col, count in null_counts.items()
            }

            # 2. Descriptive statistics for numeric columns
            numeric_df = df.select_dtypes(include=[np.number])
            stats_summary: Dict[str, Any] = {}
            correlations: Dict[str, Any] = {}
            top_correlations: List[Dict[str, Any]] = []
            trends: Dict[str, str] = {}

            if not numeric_df.empty:
                desc = numeric_df.describe().to_dict()
                for col, col_stats in desc.items():
                    stats_summary[str(col)] = {
                        stat_name: (
                            round(float(val), 4)
                            if pd.notnull(val) and not np.isnan(val)
                            else None
                        )
                        for stat_name, val in col_stats.items()
                    }

                # Correlation analysis (Pearson)
                if numeric_df.shape[1] >= 2 and row_count >= 2:
                    correlations = numeric_df.corr().round(4).to_dict()
                    cols = list(numeric_df.columns)
                    pair_list = []
                    for i in range(len(cols)):
                        for j in range(i + 1, len(cols)):
                            c1, c2 = cols[i], cols[j]
                            val = numeric_df[c1].corr(numeric_df[c2])
                            if pd.notnull(val) and not np.isnan(val):
                                pair_list.append({
                                    "col_a": str(c1),
                                    "col_b": str(c2),
                                    "correlation": round(float(val), 4),
                                    "strength": (
                                        "strong" if abs(val) >= 0.7
                                        else "moderate" if abs(val) >= 0.4
                                        else "weak"
                                    ),
                                })
                    pair_list.sort(key=lambda x: abs(x["correlation"]), reverse=True)
                    top_correlations = pair_list[:5]

                # Trend detection along sequence
                for col in numeric_df.columns:
                    series = numeric_df[col].dropna()
                    if len(series) >= 3:
                        diffs = series.diff().dropna()
                        pos_count = (diffs > 0).sum()
                        neg_count = (diffs < 0).sum()
                        total = len(diffs)
                        if pos_count / total >= 0.75:
                            trend = "Monotonic Increasing"
                        elif neg_count / total >= 0.75:
                            trend = "Monotonic Decreasing"
                        elif pos_count == neg_count:
                            trend = "Flat / Balanced"
                        else:
                            trend = "Volatile / Fluctuating"
                        trends[str(col)] = trend

            # 3. Sample Preview & Text Representation
            sample_df = df.head(10).replace({np.nan: ""})
            sample_rows = sample_df.to_dict(orient="records")

            # Build readable Markdown table representation for LLM context
            header_line = "| " + " | ".join(str(c) for c in columns) + " |"
            sep_line = "| " + " | ".join("---" for _ in columns) + " |"
            data_lines = [
                "| " + " | ".join(str(row.get(c, "")) for c in columns) + " |"
                for row in sample_rows
            ]
            markdown_table = "\n".join([header_line, sep_line] + data_lines)

            text_summary = (
                f"Spreadsheet Dataset '{filename}': {row_count} rows x {col_count} columns.\n"
                f"Columns: {', '.join(str(c) for c in columns)}\n\n"
                f"Sample Records:\n{markdown_table}"
            )

            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)

            return {
                "success": True,
                "filename": filename,
                "row_count": row_count,
                "column_count": col_count,
                "columns": [str(c) for c in columns],
                "data_types": dtypes,
                "null_counts": {str(k): int(v) for k, v in null_counts.items()},
                "null_percentages": null_percentages,
                "summary_statistics": stats_summary,
                "correlations": correlations,
                "top_correlations": top_correlations,
                "trends": trends,
                "sample_preview": sample_rows,
                "markdown_table": markdown_table,
                "text_summary": text_summary,
                "execution_time_ms": latency_ms,
                "error": None,
            }
        except Exception as exc:
            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
            return {
                "success": False,
                "filename": filename,
                "error": f"Tabular parse/analysis error: {str(exc)}",
                "execution_time_ms": latency_ms,
            }
        except Exception as exc:
            latency_ms = round((time.perf_counter() - start_time) * 1000, 2)
            return {
                "success": False,
                "filename": filename,
                "error": f"CSV parse/analysis error: {str(exc)}",
                "execution_time_ms": latency_ms,
            }


csv_analyzer = CSVAnalyzerTool()
