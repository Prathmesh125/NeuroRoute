"""Automated tests for Vision & Audio Multimodal Routing Pipeline."""

import base64

import pytest
from httpx import AsyncClient

from app.orchestrator.graph_executor import graph_executor
from app.routing.adaptive_router import adaptive_router
from app.routing.complexity_estimator import complexity_estimator
from app.routing.heuristics import calculate_audio_intent, calculate_vision_intent
from app.schemas.complexity import TaskType, UserConstraints
from app.tools.media_processor import MAX_MEDIA_BYTES, inspect_image_payload, parse_data_uri

# Valid 1x1 transparent PNG data URI
TINY_PNG_B64 = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)
# Minimal valid WAV header data URI (0 samples)
TINY_WAV_B64 = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA="


def test_vision_and_audio_heuristics():
    """Verify heuristic detectors accurately identify visual/audio attachments and triage visual complexity."""
    light_img_att = [{"filename": "receipt.png", "file_type": "image/png", "size_bytes": 12000, "media_metadata": {"width": 400, "height": 300}}]
    vis_light = calculate_vision_intent("Extract text from this receipt", light_img_att)
    assert vis_light["score"] == 1.0
    assert vis_light["complexity"] <= 0.50

    complex_img_att = [{"filename": "architecture.png", "file_type": "image/png", "size_bytes": 2_200_000, "media_metadata": {"width": 2400, "height": 1600}}]
    vis_heavy = calculate_vision_intent("Compare the architecture diagram trends and debug bottlenecks", complex_img_att)
    assert vis_heavy["score"] == 1.0
    assert vis_heavy["complexity"] >= 0.70

    audio_att = [{"filename": "voice_note.webm", "file_type": "audio/webm", "size_bytes": 32000, "media_metadata": {"duration_sec": 5.2}}]
    aud = calculate_audio_intent("Listen to this recording", audio_att)
    assert aud["score"] == 1.0
    assert aud["count"] == 1


@pytest.mark.asyncio
async def test_complexity_estimator_multimodal_triage():
    """Verify ComplexityEstimator distinguishes Light Vision, Complex Vision, Audio, and Dual Multimodal."""
    # 1. Light Vision
    c_light = await complexity_estimator.estimate(
        prompt="Read the total on this receipt",
        attachments=[{"filename": "receipt.png", "file_type": "image/png", "size_bytes": 5000}],
    )
    assert c_light.task_type == TaskType.VISION_ANALYSIS
    assert c_light.requires_vision is True
    assert c_light.requires_audio is False
    assert c_light.complexity_level <= 2

    # 2. Complex Chart / Diagram Vision
    c_heavy = await complexity_estimator.estimate(
        prompt="Analyze this financial revenue chart diagram and compute YoY growth",
        attachments=[{"filename": "chart.png", "file_type": "image/png", "size_bytes": 1_800_000, "media_metadata": {"width": 1920, "height": 1080}}],
    )
    assert c_heavy.task_type == TaskType.VISION_ANALYSIS
    assert c_heavy.requires_vision is True
    assert c_heavy.complexity_level >= 3
    assert c_heavy.requires_verification is True

    # 3. Audio Input
    c_audio = await complexity_estimator.estimate(
        prompt="Answer my voice question",
        attachments=[{"filename": "voice.wav", "file_type": "audio/wav", "size_bytes": 4096}],
    )
    assert c_audio.task_type == TaskType.AUDIO_ANALYSIS
    assert c_audio.requires_audio is True

    # 4. Dual Vision + Audio
    c_dual = await complexity_estimator.estimate(
        prompt="Review the chart and my spoken notes",
        attachments=[
            {"filename": "chart.png", "file_type": "image/png", "size_bytes": 5000},
            {"filename": "notes.wav", "file_type": "audio/wav", "size_bytes": 4096},
        ],
    )
    assert c_dual.task_type == TaskType.MULTIMODAL_REASONING
    assert c_dual.requires_vision is True
    assert c_dual.requires_audio is True
    assert c_dual.complexity_level == 4


def test_media_processor_parsing_and_guardrails():
    """Verify safe base64 decoding, PNG dimension header inspection, and 15MB ceiling rejection."""
    raw_bytes, mime = parse_data_uri(TINY_PNG_B64, "tiny.png")
    assert mime == "image/png"
    assert len(raw_bytes) > 20

    info = inspect_image_payload(raw_bytes, mime)
    assert info["success"] is True
    assert info["width"] == 1
    assert info["height"] == 1
    assert info["recommended_tier"] == "light"

    # Reject oversized payload cleanly
    oversized_b64 = base64.b64encode(b"A" * (MAX_MEDIA_BYTES + 1024)).decode("ascii")
    with pytest.raises(ValueError, match="exceeds"):
        parse_data_uri(f"data:image/png;base64,{oversized_b64}", "huge.png")


@pytest.mark.asyncio
async def test_adaptive_router_multimodal_pathways():
    """Verify AdaptiveRouter assigns appropriate tiers, strategies, and Groq visual bridging."""
    # Light Vision in Auto mode -> locks onto Google Gemini Flash-Lite
    dec_vis_light = await adaptive_router.route(
        prompt="Identify object in photo",
        attachments=[{"filename": "photo.png", "file_type": "image/png", "size_bytes": 10000}],
    )
    assert dec_vis_light.strategy_name == "VISION_LIGHT_EXTRACTION"
    assert "vision_analyzer" in dec_vis_light.selected_tools
    assert dec_vis_light.selected_model_id == "gemini-3.5-flash-lite"

    # Vision with explicit Groq provider lock -> enables OCR bridge flag
    dec_vis_groq = await adaptive_router.route(
        prompt="Identify object in photo",
        attachments=[{"filename": "photo.png", "file_type": "image/png", "size_bytes": 10000}],
        constraints=UserConstraints(preferred_provider="groq"),
    )
    assert dec_vis_groq.constraints_applied.get("vision_bridged_for_groq") is True
    assert "vision_analyzer" in dec_vis_groq.selected_tools

    # Audio Analysis -> schedules audio_transcriber
    dec_audio = await adaptive_router.route(
        prompt="Transcribe and answer",
        attachments=[{"filename": "voice.wav", "file_type": "audio/wav", "size_bytes": 8000}],
    )
    assert dec_audio.strategy_name == "AUDIO_TRANSCRIPTION_AND_ROUTING"
    assert "audio_transcriber" in dec_audio.selected_tools


@pytest.mark.asyncio
async def test_e2e_multimodal_vision_and_audio_execution():
    """Verify full LangGraph execution for both Vision and Audio payloads including React Flow DAG output."""
    # 1. Vision E2E
    vis_state = await graph_executor.execute(
        prompt="Inspect this image",
        attachments=[{"filename": "tiny.png", "file_type": "image/png", "size_bytes": 90, "content": TINY_PNG_B64}],
    )
    assert vis_state["execution_status"] == "COMPLETED"
    assert "vision_analyzer" in vis_state["selected_components"]
    vis_node_ids = [n["id"] for n in vis_state["execution_graph"]["nodes"]]
    assert "vision_analyzer" in vis_node_ids
    assert vis_state.get("final_answer")

    # 2. Audio E2E
    aud_state = await graph_executor.execute(
        prompt="Listen to voice clip",
        attachments=[{"filename": "voice.wav", "file_type": "audio/wav", "size_bytes": 60, "content": TINY_WAV_B64}],
    )
    assert aud_state["execution_status"] == "COMPLETED"
    assert "audio_transcriber" in aud_state["selected_components"]
    aud_node_ids = [n["id"] for n in aud_state["execution_graph"]["nodes"]]
    assert "audio_transcriber" in aud_node_ids
    assert aud_state.get("final_answer")


@pytest.mark.asyncio
async def test_multimodal_tools_api_endpoints(client: AsyncClient):
    """Verify /api/v1/tools/vision and /api/v1/tools/audio endpoints."""
    res_vis = await client.post(
        "/api/v1/tools/vision",
        json={"image_base64": TINY_PNG_B64, "filename": "tiny.png"},
    )
    assert res_vis.status_code == 200
    data_vis = res_vis.json()
    assert data_vis["success"] is True
    assert data_vis["width"] == 1
    assert data_vis["height"] == 1

    res_aud = await client.post(
        "/api/v1/tools/audio",
        json={"audio_base64": TINY_WAV_B64, "filename": "tiny.wav"},
    )
    assert res_aud.status_code == 200
    data_aud = res_aud.json()
    assert data_aud["success"] is True
    assert "transcript" in data_aud
