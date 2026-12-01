"""API routes for direct tool execution and inspection."""

from typing import Any, Dict, Optional

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field

from app.providers.gemini import gemini_provider
from app.routing.component_registry import component_registry
from app.tools.calculator import calculator_tool
from app.tools.csv_analyzer import csv_analyzer
from app.tools.media_processor import (
    inspect_image_payload,
    parse_data_uri,
    transcribe_audio_payload,
)
from app.tools.python_executor import python_executor

router = APIRouter(prefix="/tools", tags=["Tools"])


class CalculatorRequest(BaseModel):
    expression: str = Field(..., description="Mathematical or financial expression to evaluate", example="100000 * (1 + 0.08)**3")


class PythonRequest(BaseModel):
    code: str = Field(..., description="Python script to execute inside the isolated sandbox", example="data = [10, 20, 30]\nprint('Sum:', sum(data))")


class CSVAnalyzeRequest(BaseModel):
    csv_content: str = Field(..., description="Raw CSV string content to analyze")
    filename: Optional[str] = Field("dataset.csv", description="Original filename")


class VisionTestRequest(BaseModel):
    image_base64: str = Field(..., description="Base64 encoded image or data URI to inspect")
    filename: Optional[str] = Field("sample.png", description="Image filename")


class AudioTestRequest(BaseModel):
    audio_base64: str = Field(..., description="Base64 encoded audio or data URI to transcribe")
    filename: Optional[str] = Field("sample.wav", description="Audio filename")


@router.get("", summary="List all registered tools")
async def list_tools() -> Dict[str, Any]:
    """Retrieve all available computational tools with their capability tags and latency estimates."""
    tools = component_registry.list_tools()
    return {
        "count": len(tools),
        "tools": [
            {
                "tool_id": t.tool_id,
                "id": t.tool_id,
                "name": t.name,
                "component_type": t.component_type,
                "type": t.component_type,
                "description": t.description,
                "capabilities": t.capabilities,
                "estimated_latency_ms": t.estimated_latency_ms,
                "cost_per_call": t.cost_per_call_usd,
                "cost_per_call_usd": t.cost_per_call_usd,
                "available": t.availability,
                "availability": t.availability,
                "safety_rules": t.safety_rules,
            }
            for t in tools
        ],
    }


@router.post("/calculator", summary="Execute safe mathematical calculation")
async def execute_calculator(req: CalculatorRequest) -> Dict[str, Any]:
    """Parse and compute a mathematical expression using the AST-safe calculator tool."""
    res = calculator_tool.evaluate(req.expression)
    if not res["success"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res["error"])
    return res


@router.post("/python", summary="Execute code inside isolated Python sandbox")
async def execute_python(req: PythonRequest) -> Dict[str, Any]:
    """Execute a Python snippet inside an isolated subprocess sandbox with AST security checks."""
    res = python_executor.execute(req.code)
    return res


@router.post("/csv", summary="Profile and analyze tabular CSV data")
async def analyze_csv(req: CSVAnalyzeRequest) -> Dict[str, Any]:
    """Generate structural profiling, summary statistics, correlations, and trend analysis on CSV data."""
    res = csv_analyzer.analyze(req.csv_content, filename=req.filename or "dataset.csv")
    if not res["success"]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=res["error"])
    return res


@router.post("/vision", summary="Inspect image dimensions, MIME type, and routing tier")
async def test_vision_inspector(req: VisionTestRequest) -> Dict[str, Any]:
    """Decode base64 image payload, extract pixel resolution, and return recommended Gemini Vision tier."""
    try:
        raw_bytes, mime_type = parse_data_uri(req.image_base64, req.filename or "sample.png")
        return inspect_image_payload(raw_bytes, mime_type)
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))


@router.post("/audio", summary="Transcribe audio payload via Whisper LPU or Gemini Audio")
async def test_audio_transcriber(req: AudioTestRequest) -> Dict[str, Any]:
    """Decode base64 audio payload and run speech-to-text transcription."""
    try:
        raw_bytes, mime_type = parse_data_uri(req.audio_base64, req.filename or "sample.wav")
        return await transcribe_audio_payload(
            raw_bytes=raw_bytes,
            filename=req.filename or "sample.wav",
            mime_type=mime_type,
            gemini_client=gemini_provider._client,
        )
    except Exception as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
