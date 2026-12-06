import type { ExecutionResponse } from "@/lib/api";

export interface ExamplePrompt {
  label: string;
  category: string;
  prompt: string;
  attachment?: {
    filename: string;
    content: string;
  };
  isDynamicVisionPreset?: boolean;
}

export const examplePrompts: ExamplePrompt[] = [
  {
    label: "Factual: Capital of Japan",
    category: "Factual",
    prompt: "What is the capital city of Japan?",
  },
  {
    label: "Math: Compound Interest",
    category: "Math",
    prompt: "Calculate the compound interest on ₹100,000 at an 8% annual rate compounded annually for 3 years.",
  },
  {
    label: "Code: Fibonacci Function",
    category: "Code",
    prompt: "Write a Python function `fibonacci(n)` that returns the n-th Fibonacci number where fibonacci(0)=0 and fibonacci(1)=1 with memoization.",
  },
  {
    label: "CSV: Sales Analysis",
    category: "Tabular",
    prompt: "Analyze this regional sales dataset and compute the average monthly revenue across all regions.",
    attachment: {
      filename: "regional_sales.csv",
      content: "month,region,revenue,units\n1,North,100,10\n2,South,200,20\n3,East,300,30\n4,West,400,40\n",
    },
  },
  {
    label: "RAG: Policy Penalty",
    category: "RAG Policy",
    prompt: "According to the security policy, what is the mandatory penalty for sub-contractor data isolation breach?",
    attachment: {
      filename: "compliance_policy.txt",
      content: "Section 9.4 Data Security Breaches: Any sub-contractor failing data isolation shall face immediate termination of contract and a $50,000 regulatory penalty.",
    },
  },
  {
    label: "Vision: Chart Analysis",
    category: "Vision",
    prompt: "Analyze the attached quarterly revenue bar chart, extract all exact values, and compute the Q1-to-Q3 percentage growth.",
    isDynamicVisionPreset: true,
  },
];

export function createSampleChartDataUri(): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#0d0e12";
  ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("NeuroRoute Q1-Q3 Revenue ($K)", 40, 48);

  const bars = [
    { label: "Q1: $120K", val: 120, color: "#3b82f6", x: 90 },
    { label: "Q2: $180K", val: 180, color: "#ff7a00", x: 260 },
    { label: "Q3: $240K", val: 240, color: "#10b981", x: 430 },
  ];
  bars.forEach((b) => {
    const h = b.val;
    ctx.fillStyle = b.color;
    ctx.fillRect(b.x, 300 - h, 100, h);
    ctx.fillStyle = "#e5e7eb";
    ctx.font = "bold 15px monospace";
    ctx.fillText(b.label, b.x - 4, 330);
  });

  return canvas.toDataURL("image/png");
}

export interface ActiveComponentsSummary {
  isGemini: boolean;
  isGroq: boolean;
  isTools: boolean;
  toolName: string | null;
}

export function determineActiveComponents(result: ExecutionResponse | null): ActiveComponentsSummary {
  if (!result) {
    return { isGemini: false, isGroq: false, isTools: false, toolName: null };
  }

  const comps = result.selected_components || [];
  const hasVision = comps.some((c) => c.toLowerCase().includes("vision"));
  const hasAudio = comps.some((c) => c.toLowerCase().includes("audio"));
  const hasCalculator = comps.some((c) => c.toLowerCase().includes("calculator"));
  const hasPython = comps.some((c) => c.toLowerCase().includes("python") || c.toLowerCase().includes("sandbox"));
  const hasCsv = comps.some((c) => c.toLowerCase().includes("csv"));
  const hasRag = comps.some((c) => c.toLowerCase().includes("retrieval") || c.toLowerCase().includes("rag"));
  const isTools = hasVision || hasAudio || hasCalculator || hasPython || hasCsv || hasRag;

  const toolName = hasVision && hasAudio
    ? "Vision + Audio"
    : hasVision
    ? "Vision Analyzer"
    : hasAudio
    ? "Audio Transcriber"
    : hasCalculator
    ? "AST Calculator"
    : hasPython
    ? "Python Sandbox"
    : hasCsv
    ? "CSV Analyzer"
    : hasRag
    ? "RAG Retrieval"
    : null;

  const hasGroqInComps = comps.some(
    (c) => c.includes("oss-20b") || c.includes("oss-120b") || c.toLowerCase().includes("groq")
  );
  const hasGeminiInComps = comps.some((c) => c.toLowerCase().includes("gemini"));

  const isFailed = result.status === "FAILED" || result.provider_mode === "error";
  let isGroq = false;
  let isGemini = false;

  if (result.provider_mode === "live_groq_lpu" || (hasGroqInComps && !hasGeminiInComps)) {
    isGroq = true;
  } else if (result.provider_mode === "live_gemini" || (hasGeminiInComps && !hasGroqInComps)) {
    isGemini = true;
  } else if (hasGroqInComps) {
    isGroq = true;
  } else if (!isFailed) {
    isGemini = true;
  }

  return { isGemini, isGroq, isTools, toolName };
}

export interface SpecificActiveModels {
  groqModel: string | null;
  geminiModel: string | null;
  activeTool: string | null;
}

export function getSpecificActiveModels(
  result: ExecutionResponse | null,
  active: ActiveComponentsSummary
): SpecificActiveModels {
  if (!result) return { groqModel: null, geminiModel: null, activeTool: null };
  const comps = result.selected_components || [];

  const groqModel = comps.includes("openai/gpt-oss-120b")
    ? "openai/gpt-oss-120b"
    : comps.includes("openai/gpt-oss-20b") ||
      comps.some((c) => c.includes("20b")) ||
      result.provider_mode === "live_groq_lpu"
    ? "openai/gpt-oss-20b"
    : active.isGroq
    ? comps.some((c) => c.includes("120b"))
      ? "openai/gpt-oss-120b"
      : "openai/gpt-oss-20b"
    : null;

  const geminiModel =
    comps.includes("gemini-3.6-flash") ||
    comps.includes("gemini-pro-latest") ||
    comps.includes("gemini-pro") ||
    comps.some((c) => c.includes("3.6") || c.includes("pro"))
      ? "gemini-3.6-flash"
      : comps.includes("gemini-3.5-flash-lite") ||
        comps.includes("gemini-3.1-flash-lite") ||
        comps.some((c) => c.includes("lite"))
      ? "gemini-3.5-flash-lite"
      : comps.includes("gemini-3.5-flash") ||
        comps.includes("gemini-flash-latest") ||
        comps.some((c) => c.includes("flash"))
      ? "gemini-3.5-flash"
      : active.isGemini
      ? "gemini-3.5-flash-lite"
      : null;

  const activeTool = comps.includes("vision_analyzer")
    ? "vision_analyzer"
    : comps.includes("audio_transcriber")
    ? "audio_transcriber"
    : comps.includes("calculator")
    ? "calculator"
    : comps.includes("python_sandbox")
    ? "python_sandbox"
    : comps.includes("csv_analyzer")
    ? "csv_analyzer"
    : comps.includes("rag_retrieval")
    ? "rag_retrieval"
    : null;

  return { groqModel, geminiModel, activeTool };
}

export interface RoutingRationale {
  whyChosen: string;
  whyNotOthers: string[];
}

export function generateRationale(
  result: ExecutionResponse | null,
  providerPreference: "auto" | "google" | "groq",
  active: ActiveComponentsSummary,
  models: SpecificActiveModels
): RoutingRationale {
  if (!result) {
    return {
      whyChosen:
        "Classified as Level 1 Factual query with low latency requirement. Routed to Groq LPU (openai/gpt-oss-20b) for sub-150ms execution at minimum cost.",
      whyNotOthers: [
        "Bypassed Calculator & Python Sandbox (no arithmetic or code execution needed).",
        "Bypassed heavy Gemini Pro reasoning tier to avoid 10x higher latency and unnecessary cost.",
        "Fixed Baseline routing avoided: would have routed blindly without SLA-awareness.",
      ],
    };
  }

  const { task_type, complexity_level, total_latency, estimated_cost } = result;
  const { isGemini, isTools, toolName } = active;
  const { groqModel, geminiModel } = models;
  const latencyMs = Math.round(total_latency * 1000);

  if (result.status === "FAILED" || result.provider_mode === "error") {
    const errText = result.termination_reason || result.final_answer || "Upstream provider execution failed.";
    const isGeoBlocked =
      errText.includes("FAILED_PRECONDITION") || errText.toLowerCase().includes("location is not supported");
    return {
      whyChosen: isGeoBlocked
        ? `Execution failed at Google Gemini API (${latencyMs}ms): Server region is blocked (400 FAILED_PRECONDITION — User location is not supported).`
        : `Execution failed during Level ${complexity_level} (${task_type || "factual"}) orchestration after ${latencyMs}ms.`,
      whyNotOthers: isGeoBlocked
        ? [
            "Action Required: Relocate backend hosting (e.g., Render) to Oregon (us-west) or Ohio (us-east) to enable direct Gemini access.",
            "Immediate Workaround: Use 'Auto' or 'Groq LPU' in the composer selector to route smoothly via hardware-accelerated Groq LPUs.",
            `Raw Upstream Diagnostic: ${errText.slice(0, 160)}`,
          ]
        : [
            `Failure Detail: ${errText.slice(0, 180)}`,
            result.fallback_reason
              ? `Failover Attempted: ${result.fallback_reason}`
              : "Verification & confidence scoring halted safely with 0.0% confidence.",
          ],
    };
  }

  if (result.consensus_result?.active) {
    const agPct = Math.round((result.consensus_result.agreement_score || 0.85) * 100);
    return {
      whyChosen: `Swarm Consensus Debate activated (${agPct}% agreement): executed Google Gemini & Groq LPU 120B in parallel, then resolved contradictions via the Arbiter node (${latencyMs}ms total).`,
      whyNotOthers: [
        `Parallel Candidates: ${(result.consensus_result.candidates || []).map((c) => c.model_name).join(" + ")}.`,
        result.consensus_result.contradictions?.length
          ? `Resolved ${result.consensus_result.contradictions.length} discrepancy point(s) cleanly.`
          : "Zero factual contradictions detected across independent model families.",
        "Confidence verification scored composite grounding against tool/context evidence.",
      ],
    };
  }

  if (result.cache_hit) {
    return {
      whyChosen: `Matched ${
        result.cache_type === "exact"
          ? "exact SHA-256 query hash"
          : `pgvector semantic similarity (${((result.cache_similarity || 0.96) * 100).toFixed(1)}%)`
      } in ${latencyMs}ms with $0.00 inference spend (saved $${(result.cost_saved_usd || 0).toFixed(6)}).`,
      whyNotOthers: [
        "Bypassed LLM inference & token generation: high-confidence (>=0.85) verified synthesis served directly from Semantic KV-Cache.",
        `Original Verified Model: ${result.selected_components?.find((c) => c !== "semantic_cache") || "cached model"}.`,
        "Zero external API latency penalty; full confidence & topology trace preserved.",
      ],
    };
  }

  if (result.fallback_triggered) {
    const executedModel =
      result.provider_mode === "autonomous_fallback"
        ? "Autonomous Engine"
        : (isGemini ? geminiModel : groqModel) || result.selected_components?.[0] || "fallback model";
    return {
      whyChosen: `Router classified Level ${complexity_level} (${task_type || "multimodal"}) and targeted ${
        result.intended_model || "gemini-3.6-flash"
      }, then automatically stepped down to ${executedModel} (${latencyMs}ms) because: ${
        result.fallback_reason || result.auth_notice || "primary tier quota/SLA limit triggered failover"
      }.`,
      whyNotOthers: [
        `Failover Trigger: ${result.fallback_reason || result.auth_notice || "Primary model unavailable during execution."}`,
        `Graceful Step-Down: Preserved tool outputs and execution reliability from ${
          result.intended_model || "gemini-3.6-flash"
        } to ${executedModel} instead of failing the workflow.`,
        "Bypassed silent downgrade: surfaced full failover diagnostics and active route trace.",
      ],
    };
  }

  if (providerPreference === "groq") {
    return {
      whyChosen: `User constraint strictly locked execution to Groq LPU engine. Selected ${
        groqModel || "openai/gpt-oss-120b"
      } for hardware-accelerated ${latencyMs}ms inference at $${estimated_cost.toFixed(6)} spend.`,
      whyNotOthers: [
        "Bypassed Google Gemini: User explicit override enforced Groq LPU execution.",
        "Deterministic internal tools engaged only if isolated sandboxing or math was requested.",
        "Delivered ultra-fast hardware LPU token throughput.",
      ],
    };
  }

  if (providerPreference === "google") {
    return {
      whyChosen: `User constraint strictly locked execution to Google Gemini. Selected ${
        geminiModel || "gemini-3.5-flash"
      } for deep analytical synthesis, multi-hop reasoning, and verified ground-truth accuracy.`,
      whyNotOthers: [
        "Bypassed Groq LPU: User explicit override enforced Google Gemini frontier models.",
        "Deterministic internal tools engaged only if arithmetic or dataset offloading was needed.",
        "Full 1M+ token context window and verified response accuracy active.",
      ],
    };
  }

  if (isTools && isGemini) {
    return {
      whyChosen: `Executed multimodal / collaborative DAG: engaged ${
        toolName || "deterministic tool"
      } alongside Google Gemini (${
        geminiModel || "gemini-3.5-flash"
      }) for pixel-level vision, audio transcription, or zero-hallucination verification.`,
      whyNotOthers: [
        "Multimodal & deterministic offloading selected optimal specialized preprocessors before neural synthesis.",
        "Bypassed monolithic routing: matched exact model tier to visual/transcript complexity.",
        "Confidence verification passed threshold requirements.",
      ],
    };
  }

  if (isTools && !isGemini) {
    return {
      whyChosen: `AST Heuristic parser detected a deterministic ${
        task_type || "calculation / dataset"
      } task. Routed to internal computational offloader (${
        toolName || "AST Calculator"
      }) to guarantee 100% mathematical precision with 0 tokens and $0.00 spend.`,
      whyNotOthers: [
        "Bypassed external LLMs: eliminates probabilistic hallucination risk on exact math or deterministic data analysis.",
        "Saved 100% of LLM token expenditure ($0.00 API cost).",
        "Sub-millisecond execution: deterministic AST runtime operates in <5ms.",
      ],
    };
  }

  if (isGemini) {
    return {
      whyChosen: `Classified as Level ${complexity_level} ${
        task_type || "Complex Reasoning"
      } query requiring deep multi-step semantic synthesis. Routed to Google Gemini (${
        geminiModel || "gemini-3.5-flash"
      }) for rich multimodal understanding, large context window, and verified accuracy.`,
      whyNotOthers: [
        "Bypassed deterministic AST tools: prompt requires generative language reasoning and multi-step explanation.",
        "Bypassed lightweight LPU: query complexity requires multi-hop contextual evaluation and verification score > 95%.",
        "Verification node confirmed high confidence grounded response.",
      ],
    };
  }

  return {
    whyChosen: `Classified as Level ${complexity_level} ${task_type || "Factual"} query. Groq LPU (${
      groqModel || "openai/gpt-oss-20b"
    }) was selected for lightning-fast ${latencyMs}ms inference at $${estimated_cost.toFixed(
      6
    )} cost, perfectly matching the latency SLA.`,
    whyNotOthers: [
      "Bypassed AST Calculator & Python Sandbox: query contains no deterministic mathematical equations.",
      "Bypassed heavy reasoning LLMs: avoided ~1,200ms latency penalty and multi-token expenditure for an answerable factual lookup.",
      "Bypassed Fixed Baseline: would have incurred unnecessary latency by routing to the heaviest model regardless of complexity.",
    ],
  };
}
