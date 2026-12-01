"""Unified Component Registry managing Models and Computational Tools independently."""

from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.database.models import ComponentRegistryModel
from app.providers.registry import ModelMetadata
from app.providers.registry import registry as provider_registry


class ToolMetadata(BaseModel):
    """Detailed metadata for an executable computational tool component."""
    tool_id: str = Field(..., description="Unique tool identifier")
    name: str = Field(..., description="Human-readable tool name")
    component_type: str = Field(default="TOOL", description="Component category: TOOL or EVALUATOR")
    description: str = Field(..., description="Description of tool functionality")
    capabilities: List[str] = Field(default_factory=list, description="Capability tags")
    input_schema: Dict[str, Any] = Field(default_factory=dict, description="JSON Schema for input parameters")
    output_schema: Dict[str, Any] = Field(default_factory=dict, description="JSON Schema for tool output")
    estimated_latency_ms: float = Field(default=50.0, description="Estimated execution latency in ms")
    cost_per_call_usd: float = Field(default=0.0, description="Cost per execution in USD")
    availability: str = Field(default="available", description="available, degraded, unavailable")
    enabled: bool = Field(default=True, description="Whether tool is enabled for execution")
    safety_rules: str = Field(default="", description="Strict isolation and sandboxing constraints")
    avg_latency_ms: Optional[float] = Field(default=None, description="Measured average latency from database")
    call_count: int = Field(default=0, description="Total recorded invocations in database")


class ComponentRegistry:
    """Manages independent computational components: Models, Tools, and Evaluators."""

    def __init__(self) -> None:
        self._tools: Dict[str, ToolMetadata] = {}
        self._initialized = False

    def initialize(self) -> None:
        """Register computational tools."""
        if self._initialized:
            return

        # 1. Calculator Tool
        self._tools["calculator"] = ToolMetadata(
            tool_id="calculator",
            name="Deterministic Calculator",
            component_type="TOOL",
            description="Safe AST-based arithmetic and algebraic expression evaluator.",
            capabilities=["arithmetic", "financial_formulas", "percentages", "powers", "compound_interest"],
            input_schema={"type": "object", "properties": {"expression": {"type": "string"}}, "required": ["expression"]},
            output_schema={"type": "object", "properties": {"result": {"type": "number"}, "expression": {"type": "string"}}},
            estimated_latency_ms=0.08,
            cost_per_call_usd=0.0,
            availability="available",
            enabled=True,
            safety_rules="AST syntax tree traversal only. Zero eval(), no globals/locals execution, strict integer overflow bounds. 0 tokens consumed.",
        )

        # 2. Python Sandbox Tool
        self._tools["python_sandbox"] = ToolMetadata(
            tool_id="python_sandbox",
            name="Isolated Python Sandbox",
            component_type="TOOL",
            description="Subprocess-isolated Python runtime with AST validation and resource limits.",
            capabilities=["code_execution", "statistical_computation", "numpy_math", "pandas_operations", "simulation"],
            input_schema={"type": "object", "properties": {"code": {"type": "string"}}, "required": ["code"]},
            output_schema={"type": "object", "properties": {"stdout": {"type": "string"}, "exit_code": {"type": "integer"}}},
            estimated_latency_ms=42.0,
            cost_per_call_usd=0.0,
            availability="available",
            enabled=True,
            safety_rules="Subprocess execution with -I isolated flags. 5.0s hard execution timeout, 50KB stdout memory cap, forbidden OS/subprocess/socket modules.",
        )

        # 3. CSV Dataset Analyzer
        self._tools["csv_analyzer"] = ToolMetadata(
            tool_id="csv_analyzer",
            name="CSV Dataset Analyzer",
            component_type="TOOL",
            description="Extracts column schemas, summary statistics, missing values, and anomalies from CSV datasets.",
            capabilities=["tabular_analysis", "schema_inference", "descriptive_stats", "outlier_detection"],
            input_schema={"type": "object", "properties": {"file_path": {"type": "string"}}, "required": ["file_path"]},
            output_schema={"type": "object", "properties": {"summary": {"type": "object"}, "columns": {"type": "array"}}},
            estimated_latency_ms=18.0,
            cost_per_call_usd=0.0,
            availability="available",
            enabled=True,
            safety_rules="In-memory Pandas DataFrame streaming. Read-only buffer, strict memory limits, zero external filesystem writes.",
        )

        # 4. Document RAG Retrieval Engine
        self._tools["rag_retrieval"] = ToolMetadata(
            tool_id="rag_retrieval",
            name="Semantic Document Retrieval (RAG)",
            component_type="TOOL",
            description="Embeds and queries document chunks using vector similarity for factual grounding.",
            capabilities=["vector_search", "pdf_chunk_retrieval", "evidence_grounding", "citation_extraction"],
            input_schema={"type": "object", "properties": {"query": {"type": "string"}, "top_k": {"type": "integer"}}, "required": ["query"]},
            output_schema={"type": "object", "properties": {"passages": {"type": "array"}, "scores": {"type": "array"}}},
            estimated_latency_ms=90.0,
            cost_per_call_usd=0.0,
            availability="available",
            enabled=True,
            safety_rules="Vector passage embedding with semantic chunk isolation and citation preservation. Deterministic local TF-IDF fallback when offline.",
        )

        # 5. Multimodal Vision Inspector Tool
        self._tools["vision_analyzer"] = ToolMetadata(
            tool_id="vision_analyzer",
            name="Multimodal Vision Inspector",
            component_type="TOOL",
            description="Inspects image resolution, decodes visual buffers, handles OCR triage, and bridges non-vision models.",
            capabilities=["image_inspection", "ocr_extraction", "chart_parsing", "resolution_triage", "multimodal_bridging"],
            input_schema={"type": "object", "properties": {"image_base64": {"type": "string"}, "prompt": {"type": "string"}}, "required": ["image_base64"]},
            output_schema={"type": "object", "properties": {"width": {"type": "integer"}, "height": {"type": "integer"}, "recommended_tier": {"type": "string"}}},
            estimated_latency_ms=65.0,
            cost_per_call_usd=0.0,
            availability="available",
            enabled=True,
            safety_rules="Strict 15MB payload ceiling, safe binary header dimension parsing, MIME allowlist validation (PNG/JPEG/WEBP/GIF).",
        )

        # 6. Audio Speech-to-Text & Acoustic Router
        self._tools["audio_transcriber"] = ToolMetadata(
            tool_id="audio_transcriber",
            name="Audio Transcriber (Whisper / Gemini)",
            component_type="TOOL",
            description="Transcribes voice/audio clips via Groq Whisper LPU or Gemini Audio and dynamically re-evaluates spoken query complexity.",
            capabilities=["speech_to_text", "whisper_lpu", "gemini_audio", "transcript_rerouting"],
            input_schema={"type": "object", "properties": {"audio_base64": {"type": "string"}, "filename": {"type": "string"}}, "required": ["audio_base64"]},
            output_schema={"type": "object", "properties": {"transcript": {"type": "string"}, "stt_provider": {"type": "string"}}},
            estimated_latency_ms=210.0,
            cost_per_call_usd=0.0,
            availability="available",
            enabled=True,
            safety_rules="Strict 15MB ceiling, MIME verification (MP3/WAV/WEBM/M4A/OGG), automated provider failover.",
        )

        # 7. Verification Component
        self._tools["verifier"] = ToolMetadata(
            tool_id="verifier",
            name="Response Grounding & Verification",
            component_type="EVALUATOR",
            description="Verifies generated statements against retrieved context passages and tool outputs.",
            capabilities=["fact_checking", "evidence_validation", "hallucination_detection", "consistency_checking"],
            input_schema={"type": "object", "properties": {"statement": {"type": "string"}, "evidence": {"type": "string"}}},
            output_schema={"type": "object", "properties": {"is_grounded": {"type": "boolean"}, "confidence": {"type": "number"}}},
            estimated_latency_ms=45.0,
            cost_per_call_usd=0.0,
            availability="available",
            enabled=True,
            safety_rules="Multi-signal confidence assessment evaluating factual consistency, relevance, format compliance, and tool output validity.",
        )

        self._initialized = True
        logger.info(f"Component registry initialized with {len(self._tools)} tools.")

    # Tool accessors
    def get_tool(self, tool_id: str) -> Optional[ToolMetadata]:
        if not self._initialized:
            self.initialize()
        return self._tools.get(tool_id)

    def list_tools(self) -> List[ToolMetadata]:
        if not self._initialized:
            self.initialize()
        return list(self._tools.values())

    def get_all_tools(self) -> List[ToolMetadata]:
        return self.list_tools()

    def set_component_availability(self, component_id: str, availability: str) -> None:
        """Enable, degrade, or disable a model or tool dynamically."""
        if not self._initialized:
            self.initialize()

        if component_id in self._tools:
            self._tools[component_id].availability = availability
            self._tools[component_id].enabled = (availability == "available")
        else:
            model = provider_registry.get_model(component_id)
            if model:
                model.availability = availability
                model.enabled = (availability == "available")

    # Delegated Model accessors
    def get_model(self, model_id: str) -> Optional[ModelMetadata]:
        return provider_registry.get_model(model_id)

    def get_model_for_tier_exact(self, tier: str) -> Optional[ModelMetadata]:
        return provider_registry.get_model_for_tier_exact(tier)

    def get_model_for_tier(self, tier: str) -> ModelMetadata:
        return provider_registry.get_model_for_tier(tier)

    def get_model_for_tier_and_provider(self, tier: str, provider: str) -> ModelMetadata:
        return provider_registry.get_model_for_tier_and_provider(tier, provider)

    def list_models(self) -> List[ModelMetadata]:
        return provider_registry.list_models()

    async def sync_to_database(self, db: AsyncSession) -> None:
        """Sync both models and tools to database component_registry table."""
        if not self._initialized:
            self.initialize()

        # 1. Sync models
        await provider_registry.sync_to_database(db)

        # 2. Sync tools
        for tool in self._tools.values():
            stmt = select(ComponentRegistryModel).where(ComponentRegistryModel.id == tool.tool_id)
            res = await db.execute(stmt)
            existing = res.scalar_one_or_none()

            config_data = {
                "input_schema": tool.input_schema,
                "output_schema": tool.output_schema,
                "estimated_latency_ms": tool.estimated_latency_ms,
                "cost_per_call_usd": tool.cost_per_call_usd,
                "description": tool.description,
            }

            if not existing:
                record = ComponentRegistryModel(
                    id=tool.tool_id,
                    name=tool.name,
                    component_type=tool.component_type,
                    provider="internal",
                    model_identifier=None,
                    capabilities=tool.capabilities,
                    enabled=tool.enabled,
                    configuration=config_data,
                )
                db.add(record)
            else:
                existing.name = tool.name
                existing.capabilities = tool.capabilities
                existing.enabled = tool.enabled
                existing.configuration = config_data

        await db.commit()
        logger.info("Synchronized tools and models into database component_registry.")


component_registry = ComponentRegistry()
component_registry.initialize()
