/**
 * NeuroRoute AI — Verified Prompt Evaluation Library & Synthetic Multimodal Builders
 */

export type ModelCategoryKey =
  | "groq-20b"
  | "groq-120b"
  | "gemini-lite"
  | "gemini-flash"
  | "gemini-pro"
  | "multimodal";

export interface ScenarioAttachmentSpec {
  kind: "csv" | "txt" | "receipt_png" | "chart_png" | "architecture_png" | "factual_wav" | "math_wav" | "omni_wav";
  filename: string;
  label: string;
  rawContent?: string;
  sampleUrl?: string;
}

export interface PromptScenario {
  id: string;
  title: string;
  category: ModelCategoryKey;
  categoryLabel: string;
  providerPreference: "auto" | "google" | "groq";

  // Section 1: Input & Attachments ("What to Send")
  prompt: string;
  attachmentsSpec: ScenarioAttachmentSpec[];

  // Section 2: Expected Routing & Pipeline ("Which Model & Tools Will Run")
  targetModelId: string;
  targetModelDisplay: string;
  targetProvider: "Google Gemini" | "Groq LPU" | "Hybrid (Tools + Model)";
  expectedLevel: 1 | 2 | 3 | 4;
  expectedTaskType: string;
  expectedStrategy: string;
  expectedPathway: string[];
  whySelected: string;

  // Section 3: Verification Checklist ("How to Verify It Worked")
  verificationChecklist: string[];
}

export const MODEL_CATEGORIES: Array<{
  key: "all" | ModelCategoryKey;
  label: string;
  badge: string;
  description: string;
}> = [
  { key: "all", label: "All Scenarios", badge: "20", description: "Complete judge & QA evaluation suite" },
  { key: "groq-20b", label: "Groq GPT-OSS 20B", badge: "L1 Fast", description: "Sub-150ms factual inference" },
  { key: "groq-120b", label: "Groq GPT-OSS 120B", badge: "LPU Reasoning", description: "High-speed LPU reasoning & OCR bridge" },
  { key: "gemini-lite", label: "Gemini 3.5 Flash-Lite", badge: "Light & OCR", description: "Cost-efficient fast Gemini & lightweight OCR" },
  { key: "gemini-flash", label: "Gemini 3.5 Flash + Tools", badge: "Standard & Tools", description: "AST Math, Python Sandbox, CSV & Document RAG" },
  { key: "gemini-pro", label: "Gemini 3.6 Flash (Pro)", badge: "Level 4 Frontier", description: "Deep audit, complex chart analysis & Omni multimodal" },
  { key: "multimodal", label: "Vision & Audio Multimodal", badge: "Audio + Vision", description: "Whisper STT rerouting & native pixel vision" },
];

// ---------------------------------------------------------------------------
// Synthetic Canvas PNG & Audio Attachment Builders (Zero broken external URLs)
// ---------------------------------------------------------------------------

function createReceiptPngDataUri(): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 420;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, 420, 320);
  ctx.strokeStyle = "#cbd5e1";
  ctx.strokeRect(16, 16, 388, 288);

  ctx.fillStyle = "#0f172a";
  ctx.font = "bold 20px monospace";
  ctx.fillText("CLOUDCAFE ROASTERS", 85, 56);
  ctx.font = "13px monospace";
  ctx.fillStyle = "#475569";
  ctx.fillText("Date: 2026-11-27   Receipt #4092", 75, 86);
  ctx.fillText("------------------------------------", 50, 112);

  ctx.fillStyle = "#1e293b";
  ctx.font = "15px monospace";
  ctx.fillText("1x Double Espresso           $4.50", 54, 145);
  ctx.fillText("1x Almond Croissant          $3.75", 54, 178);
  ctx.fillText("Sales Tax (8%)               $0.66", 54, 211);

  ctx.fillStyle = "#0f172a";
  ctx.fillText("------------------------------------", 50, 238);
  ctx.font = "bold 18px monospace";
  ctx.fillText("TOTAL PAID:                  $8.91", 54, 272);

  return canvas.toDataURL("image/png");
}

function createChartPngDataUri(): string {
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
  ctx.fillText("NeuroRoute Q1-Q3 Revenue Growth ($K)", 40, 46);

  const bars = [
    { label: "Q1: $120K", val: 120, color: "#3b82f6", x: 95 },
    { label: "Q2: $180K", val: 180, color: "#ff7a00", x: 265 },
    { label: "Q3: $240K", val: 240, color: "#10b981", x: 435 },
  ];
  bars.forEach((b) => {
    ctx.fillStyle = b.color;
    ctx.fillRect(b.x, 300 - b.val, 100, b.val);
    ctx.fillStyle = "#e5e7eb";
    ctx.font = "bold 15px monospace";
    ctx.fillText(b.label, b.x - 4, 330);
  });

  return canvas.toDataURL("image/png");
}

function createArchitecturePngDataUri(): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 720;
  canvas.height = 420;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, 720, 420);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 18px sans-serif";
  ctx.fillText("Distributed Cloud Topology — Failure Audit Diagram", 34, 40);

  const drawBox = (x: number, y: number, w: number, h: number, title: string, sub: string, border: string) => {
    ctx.fillStyle = "#161922";
    ctx.strokeStyle = border;
    ctx.lineWidth = 2;
    ctx.fillRect(x, y, w, h);
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(title, x + 14, y + 28);
    ctx.fillStyle = "#9ca3af";
    ctx.font = "11px monospace";
    ctx.fillText(sub, x + 14, y + 50);
  };

  drawBox(40, 160, 150, 76, "Client Edge CDN", "10k req/s HTTP", "#3b82f6");
  drawBox(265, 160, 190, 76, "Single Auth Gateway", "SPOF! No Replica", "#ef4444");
  drawBox(525, 85, 165, 76, "Redis Cache", "Cluster 3 Nodes", "#10b981");
  drawBox(525, 235, 165, 76, "Primary Postgres", "Unsharded Write DB", "#f59e0b");

  ctx.strokeStyle = "#94a3b8";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(190, 198);
  ctx.lineTo(265, 198);
  ctx.moveTo(455, 198);
  ctx.lineTo(525, 123);
  ctx.moveTo(455, 198);
  ctx.lineTo(525, 273);
  ctx.stroke();

  ctx.fillStyle = "#f87171";
  ctx.font = "bold 12px monospace";
  ctx.fillText("Warning: Single Auth Node bottlenecks P99 latency", 170, 365);

  return canvas.toDataURL("image/png");
}

function createFallbackWavDataUri(): string {
  // Minimal valid 0.5s 8kHz mono silent PCM WAV fallback if static file unavailable
  return "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
}

export async function buildPresetAttachments(specs: ScenarioAttachmentSpec[]): Promise<any[]> {
  const out: any[] = [];
  for (const spec of specs) {
    if (spec.kind === "csv" || spec.kind === "txt") {
      const content = spec.rawContent || "";
      out.push({
        filename: spec.filename,
        content,
        file_type: spec.kind === "csv" ? "text/csv" : "text/plain",
        size_bytes: content.length,
      });
    } else if (spec.kind === "receipt_png" || spec.kind === "chart_png" || spec.kind === "architecture_png") {
      const content =
        spec.kind === "receipt_png"
          ? createReceiptPngDataUri()
          : spec.kind === "chart_png"
          ? createChartPngDataUri()
          : createArchitecturePngDataUri();
      const dims =
        spec.kind === "receipt_png"
          ? { width: 420, height: 320 }
          : spec.kind === "chart_png"
          ? { width: 640, height: 360 }
          : { width: 720, height: 420 };
      out.push({
        filename: spec.filename,
        content,
        file_type: "image/png",
        size_bytes: content.length,
        media_metadata: { ...dims, modality: "image" },
      });
    } else if (spec.kind === "factual_wav" || spec.kind === "math_wav" || spec.kind === "omni_wav") {
      let dataUrl = createFallbackWavDataUri();
      let sizeBytes = 64;
      if (spec.sampleUrl && typeof window !== "undefined") {
        try {
          const resp = await fetch(spec.sampleUrl);
          if (resp.ok) {
            const blob = await resp.blob();
            sizeBytes = blob.size;
            dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve((reader.result as string) || dataUrl);
              reader.readAsDataURL(blob);
            });
          }
        } catch {
          // Safe fallback already set
        }
      }
      out.push({
        filename: spec.filename,
        content: dataUrl,
        file_type: "audio/wav",
        size_bytes: sizeBytes,
        media_metadata: { duration_sec: 1.6, modality: "audio" },
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Complete Verified Prompt Evaluation Catalog (20 Scenarios across all models)
// ---------------------------------------------------------------------------

export const PROMPT_LIBRARY: PromptScenario[] = [
  // =========================================================================
  // CATEGORY 1: GROQ LPU GPT-OSS 20B (Light Tier, Level 1, Sub-150ms)
  // =========================================================================
  {
    id: "groq-20b-capital",
    title: "World Capital Factual Lookup",
    category: "groq-20b",
    categoryLabel: "Groq GPT-OSS 20B",
    providerPreference: "auto",
    prompt: "What is the capital city of Japan?",
    attachmentsSpec: [],
    targetModelId: "openai/gpt-oss-20b",
    targetModelDisplay: "Groq LPU GPT-OSS 20B",
    targetProvider: "Groq LPU",
    expectedLevel: 1,
    expectedTaskType: "factual",
    expectedStrategy: "LIGHTWEIGHT_FACTUAL",
    expectedPathway: ["Intake", "Complexity (L1)", "Router", "Groq GPT-OSS 20B", "Synthesizer"],
    whySelected:
      "Heuristics detect zero math operators, code blocks, or retrieval keywords (Score ~0.08). Under Auto mode, Level 1 factual queries automatically route to Groq Hardware LPU for sub-150ms inference at minimal cost.",
    verificationChecklist: [
      "Active Route badge turns cyan on Groq LPU (`openai/gpt-oss-20b`).",
      "Complexity shows `Level 1 (factual)` with Score around `0.08`.",
      "Both Google Gemini and Internal Tools remain in `Bypassed` state.",
    ],
  },
  {
    id: "groq-20b-photosynthesis",
    title: "Concise Science Concept Definition",
    category: "groq-20b",
    categoryLabel: "Groq GPT-OSS 20B",
    providerPreference: "auto",
    prompt: "Define photosynthesis in two concise sentences.",
    attachmentsSpec: [],
    targetModelId: "openai/gpt-oss-20b",
    targetModelDisplay: "Groq LPU GPT-OSS 20B",
    targetProvider: "Groq LPU",
    expectedLevel: 1,
    expectedTaskType: "factual",
    expectedStrategy: "LIGHTWEIGHT_FACTUAL",
    expectedPathway: ["Intake", "Complexity (L1)", "Router", "Groq GPT-OSS 20B", "Synthesizer"],
    whySelected:
      "Short conceptual definition falls cleanly below the 0.35 complexity floor, letting the 20B LPU respond rapidly without burning flagship Gemini tokens.",
    verificationChecklist: [
      "Chat message header badge displays `Live Groq LPU`.",
      "Sub-card `GPT-OSS 20B` is highlighted as `Selected`.",
      "Low token count and ultra-low spend (< $0.0001) recorded.",
    ],
  },
  {
    id: "groq-20b-history",
    title: "Historical Fact Retrieval",
    category: "groq-20b",
    categoryLabel: "Groq GPT-OSS 20B",
    providerPreference: "auto",
    prompt: "Who invented the World Wide Web and at which research organization?",
    attachmentsSpec: [],
    targetModelId: "openai/gpt-oss-20b",
    targetModelDisplay: "Groq LPU GPT-OSS 20B",
    targetProvider: "Groq LPU",
    expectedLevel: 1,
    expectedTaskType: "factual",
    expectedStrategy: "LIGHTWEIGHT_FACTUAL",
    expectedPathway: ["Intake", "Complexity (L1)", "Router", "Groq GPT-OSS 20B", "Synthesizer"],
    whySelected:
      "Pure factual knowledge query requires zero multi-step reasoning or external tools, maximizing speed parity over a fixed frontier model.",
    verificationChecklist: [
      "Routed to `openai/gpt-oss-20b` with 0 escalations.",
      "Response accurately identifies Tim Berners-Lee and CERN.",
      "Inspect Execution Graph (`/graphs`) to see direct 5-node L1 DAG.",
    ],
  },
  {
    id: "groq-20b-audio-factual",
    title: "Audio Clip -> Transcript Rerouting to L1 Fast Model",
    category: "multimodal",
    categoryLabel: "Vision & Audio Multimodal",
    providerPreference: "auto",
    prompt: "Listen to my voice recording and answer the question directly.",
    attachmentsSpec: [
      {
        kind: "factual_wav",
        filename: "factual_voice.wav",
        label: "Audio WAV (1.5s)",
        sampleUrl: "/samples/factual_voice.wav",
      },
    ],
    targetModelId: "openai/gpt-oss-20b",
    targetModelDisplay: "Audio Transcriber + Groq 20B",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 1,
    expectedTaskType: "audio_analysis",
    expectedStrategy: "AUDIO_TRANSCRIPTION_AND_ROUTING",
    expectedPathway: ["Intake", "Router", "Audio Transcriber", "Transcript Re-Check", "Groq 20B", "Synthesizer"],
    whySelected:
      "Audio Transcriber runs Groq Whisper STT first, then re-runs Complexity Estimator on the spoken transcript so simple voice requests downgrade dynamically to lightweight inference.",
    verificationChecklist: [
      "Internal Tools highlights `Audio Transcriber` (`Executed`).",
      "You can click the audio player inside the user bubble to hear the attached WAV.",
      "Execution Graph (`/graphs`) contains the `Audio Transcriber` node before the model.",
    ],
  },

  // =========================================================================
  // CATEGORY 2: GROQ LPU GPT-OSS 120B (High-Speed LPU Reasoning)
  // =========================================================================
  {
    id: "groq-120b-rust-go",
    title: "Systems Engineering Trade-Off Critique (Groq Lock)",
    category: "groq-120b",
    categoryLabel: "Groq GPT-OSS 120B",
    providerPreference: "groq",
    prompt:
      "Compare and contrast Rust ownership semantics versus Go garbage collection trade-offs and pros and cons step-by-step for low-latency backend services.",
    attachmentsSpec: [],
    targetModelId: "openai/gpt-oss-120b",
    targetModelDisplay: "Groq LPU GPT-OSS 120B",
    targetProvider: "Groq LPU",
    expectedLevel: 2,
    expectedTaskType: "reasoning",
    expectedStrategy: "STANDARD_REASONING",
    expectedPathway: ["Intake", "Complexity (L2)", "Router (Groq Lock)", "Groq GPT-OSS 120B", "Synthesizer"],
    whySelected:
      "Reasoning keywords (`compare and contrast`, `trade-offs`, `pros and cons`, `step-by-step`) trigger Level 2 Standard tier, while the `Groq` constraint maps Standard tier to `openai/gpt-oss-120b`.",
    verificationChecklist: [
      "Provider dropdown displays `Groq` before sending.",
      "Active Route turns cyan on Groq LPU and `GPT-OSS 120B` card shows `Selected`.",
      "Routing Rationale explains explicit Groq LPU lock.",
    ],
  },
  {
    id: "groq-120b-distributed-consensus",
    title: "Distributed Transactions Architecture Analysis",
    category: "groq-120b",
    categoryLabel: "Groq GPT-OSS 120B",
    providerPreference: "groq",
    prompt:
      "Evaluate two-phase commit versus Saga orchestration trade-offs, root cause failure scenarios, and latency implications in event-driven microservices.",
    attachmentsSpec: [],
    targetModelId: "openai/gpt-oss-120b",
    targetModelDisplay: "Groq LPU GPT-OSS 120B",
    targetProvider: "Groq LPU",
    expectedLevel: 2,
    expectedTaskType: "reasoning",
    expectedStrategy: "STANDARD_REASONING",
    expectedPathway: ["Intake", "Complexity (L2)", "Router (Groq Lock)", "Groq GPT-OSS 120B", "Synthesizer"],
    whySelected:
      "Multi-concept architectural comparison combined with Groq provider lock targets the 120B high-capacity LPU model for rapid structured synthesis.",
    verificationChecklist: [
      "`openai/gpt-oss-120b` is selected under Groq LPU Engine Models.",
      "Google Gemini remains bypassed strictly per user preference.",
    ],
  },
  {
    id: "groq-120b-bridged-vision",
    title: "Cross-Provider Bridged Vision on Groq LPU",
    category: "groq-120b",
    categoryLabel: "Groq GPT-OSS 120B",
    providerPreference: "groq",
    prompt:
      "Analyze this quarterly revenue bar chart image and evaluate Q1-to-Q3 growth implications.",
    attachmentsSpec: [
      {
        kind: "chart_png",
        filename: "q1_q3_revenue_chart.png",
        label: "Chart PNG (640×360)",
      },
    ],
    targetModelId: "openai/gpt-oss-120b",
    targetModelDisplay: "Vision OCR Bridge + Groq 120B",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 4,
    expectedTaskType: "vision_analysis",
    expectedStrategy: "VISION_MULTIMODAL_REASONING",
    expectedPathway: ["Intake", "Router", "Vision Analyzer (OCR Bridge)", "Groq 120B", "Verifier", "Synthesizer"],
    whySelected:
      "Groq LLMs are text-only, so `BudgetManager` sets `vision_bridged_for_groq=True`: `vision_node` extracts structured visual metrics via light Gemini Vision first, then passes dense visual context to Groq 120B.",
    verificationChecklist: [
      "Both `Internal Tools` (`Vision Analyzer`) and `Groq LPU` (`120B`) succeed cleanly with zero error.",
      "Groq accurately cites `$120K`, `$180K`, `$240K` extracted from the PNG.",
    ],
  },

  // =========================================================================
  // CATEGORY 3: GOOGLE GEMINI 3.5 FLASH-LITE (Light Tier & Fast OCR)
  // =========================================================================
  {
    id: "gemini-lite-factual",
    title: "Direct Gemini Flash-Lite Factual Query",
    category: "gemini-lite",
    categoryLabel: "Gemini 3.5 Flash-Lite",
    providerPreference: "google",
    prompt: "What is the capital city of America and what river borders it?",
    attachmentsSpec: [],
    targetModelId: "gemini-3.5-flash-lite",
    targetModelDisplay: "Gemini 3.5 Flash-Lite",
    targetProvider: "Google Gemini",
    expectedLevel: 1,
    expectedTaskType: "factual",
    expectedStrategy: "LIGHTWEIGHT_FACTUAL",
    expectedPathway: ["Intake", "Complexity (L1)", "Router (Gemini Lock)", "Gemini 3.5 Flash-Lite", "Synthesizer"],
    whySelected:
      "Level 1 factual classification maps to `light` tier; setting the model selector to `Gemini` locks provider to Google, selecting `gemini-3.5-flash-lite` cleanly without escalating.",
    verificationChecklist: [
      "Active Route highlights Google Gemini and `Flash-Lite` card shows `Active` (`gemini-3.5-flash-lite`).",
      "Chat message header badge displays `Live Gemini API`.",
      "Responds cleanly without hitting `3.5-flash` or `3.6-flash`.",
    ],
  },
  {
    id: "gemini-lite-summary",
    title: "Concise Technical Summary (Gemini Light)",
    category: "gemini-lite",
    categoryLabel: "Gemini 3.5 Flash-Lite",
    providerPreference: "google",
    prompt: "Explain why adaptive model routing saves cloud inference spend in 3 concise bullet points.",
    attachmentsSpec: [],
    targetModelId: "gemini-3.5-flash-lite",
    targetModelDisplay: "Gemini 3.5 Flash-Lite",
    targetProvider: "Google Gemini",
    expectedLevel: 1,
    expectedTaskType: "factual",
    expectedStrategy: "LIGHTWEIGHT_FACTUAL",
    expectedPathway: ["Intake", "Complexity (L1)", "Router (Gemini Lock)", "Gemini 3.5 Flash-Lite", "Synthesizer"],
    whySelected:
      "Low complexity prompt locked to Google Gemini uses the ultra-efficient Light tier (`$0.075 / 1M` input tokens).",
    verificationChecklist: [
      "`Flash-Lite` sub-card illuminates orange (`Active`).",
      "Spend remains near minimum baseline for Google Gemini.",
    ],
  },
  {
    id: "gemini-lite-receipt-ocr",
    title: "Lightweight Receipt OCR Extraction (Auto Vision Triage)",
    category: "gemini-lite",
    categoryLabel: "Gemini 3.5 Flash-Lite",
    providerPreference: "auto",
    prompt: "Extract the merchant name, date, line items, and total paid from this receipt.",
    attachmentsSpec: [
      {
        kind: "receipt_png",
        filename: "receipt_ocr.png",
        label: "Receipt PNG (420×320)",
      },
    ],
    targetModelId: "gemini-3.5-flash-lite",
    targetModelDisplay: "Vision Analyzer + Gemini 3.5 Flash-Lite",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 2,
    expectedTaskType: "vision_analysis",
    expectedStrategy: "VISION_LIGHT_EXTRACTION",
    expectedPathway: ["Intake", "Complexity (OCR Light)", "Router", "Vision Analyzer", "Gemini 3.5 Flash-Lite", "Synthesizer"],
    whySelected:
      "Auto mode detects an image (`420×320`) with a lightweight OCR prompt (`vis_comp = 0.40`). It locks provider to Google Gemini for native Vision and picks cost-effective `gemini-3.5-flash-lite` instead of heavy Pro.",
    verificationChecklist: [
      "Internal Tools highlights `Vision Analyzer` (`Executed`).",
      "Google Gemini activates `Flash-Lite` (`gemini-3.5-flash-lite`) under `Auto` mode!",
      "Accurately extracts `CLOUDCAFE ROASTERS` and `$8.91` from the image.",
    ],
  },

  // =========================================================================
  // CATEGORY 4: GOOGLE GEMINI 3.5 FLASH + BUILT-IN TOOLS
  // =========================================================================
  {
    id: "gemini-flash-compare",
    title: "REST vs GraphQL Architectural Comparison",
    category: "gemini-flash",
    categoryLabel: "Gemini 3.5 Flash + Tools",
    providerPreference: "auto",
    prompt:
      "Compare and contrast REST versus GraphQL APIs, analyzing trade-offs and pros and cons for high-throughput microservices.",
    attachmentsSpec: [],
    targetModelId: "gemini-3.5-flash",
    targetModelDisplay: "Gemini 3.5 Flash",
    targetProvider: "Google Gemini",
    expectedLevel: 2,
    expectedTaskType: "reasoning",
    expectedStrategy: "STANDARD_REASONING",
    expectedPathway: ["Intake", "Complexity (L2)", "Router", "Gemini 3.5 Flash", "Synthesizer"],
    whySelected:
      "Comparative reasoning triggers Level 2 Standard tier (`Score ~0.45`). Under Auto mode, Level 2+ reasoning automatically prefers Google Gemini 3.5 Flash.",
    verificationChecklist: [
      "Google Gemini is `Active Route` with `Gemini 3.5 Flash` highlighted.",
      "Internal Tools stays `Bypassed` (no math or external files needed).",
    ],
  },
  {
    id: "gemini-flash-calculator",
    title: "Deterministic AST Calculator Offloading",
    category: "gemini-flash",
    categoryLabel: "Gemini 3.5 Flash + Tools",
    providerPreference: "auto",
    prompt:
      "Calculate the compound interest on ₹100,000 at an 8% annual rate compounded annually for 3 years.",
    attachmentsSpec: [],
    targetModelId: "openai/gpt-oss-120b",
    targetModelDisplay: "AST Calculator + Fast 120B Synthesis",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 2,
    expectedTaskType: "mathematical",
    expectedStrategy: "DETERMINISTIC_MATH_TOOL",
    expectedPathway: ["Intake", "Complexity (Math)", "Router", "AST Calculator", "Fast 120B Synthesis", "Synthesizer"],
    whySelected:
      "Math regex triggers `TaskType.MATHEMATICAL` (L2). NeuroRoute computes the exact formula inside the zero-token AST Calculator first, then offloads fast explanation synthesis (`~1s`) to `openai/gpt-oss-120b`.",
    verificationChecklist: [
      "Internal Tools turns emerald with `AST Calculator` (`Executed`).",
      "Groq `openai/gpt-oss-120b` explains the verified output `₹25,971.20` rapidly.",
      "Execution Graph (`/graphs`) displays `calculator` feeding into `model`.",
    ],
  },
  {
    id: "gemini-flash-python",
    title: "Isolated Python Sandbox Code Execution",
    category: "gemini-flash",
    categoryLabel: "Gemini 3.5 Flash + Tools",
    providerPreference: "auto",
    prompt:
      "Analyze the time complexity and verify execution of this Python dynamic programming snippet:\n```python\ndef knapsack(W, wt, val, n):\n    dp = [0] * (W + 1)\n    for i in range(n):\n        for w in range(W, wt[i] - 1, -1):\n            dp[w] = max(dp[w], dp[w - wt[i]] + val[i])\n    return dp[W]\nprint('Max Knapsack Value:', knapsack(50, [10, 20, 30], [60, 100, 120], 3))\n```",
    attachmentsSpec: [],
    targetModelId: "openai/gpt-oss-120b",
    targetModelDisplay: "Python Sandbox + Fast 120B Synthesis",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 3,
    expectedTaskType: "code_analysis",
    expectedStrategy: "ISOLATED_CODE_ANALYSIS",
    expectedPathway: ["Intake", "Complexity (L3 Code)", "Router", "Python Sandbox (-I)", "Fast 120B Synthesis", "Synthesizer"],
    whySelected:
      "Code fence & `dynamic programming` markers trigger Level 3 `ISOLATED_CODE_ANALYSIS`. Python runs safely inside `-I` subprocess sandbox before high-speed 120B synthesis explains the verified stdout.",
    verificationChecklist: [
      "Internal Tools highlights `Python Sandbox` (`Executed`).",
      "Real stdout (`Max Knapsack Value: 220`) appears rapidly without downstream timeout.",
    ],
  },
  {
    id: "gemini-flash-csv",
    title: "CSV Dataset Tabular Profiling + Verifier",
    category: "gemini-flash",
    categoryLabel: "Gemini 3.5 Flash + Tools",
    providerPreference: "auto",
    prompt: "Analyze this regional sales dataset, compute summary statistics, and identify average monthly revenue.",
    attachmentsSpec: [
      {
        kind: "csv",
        filename: "regional_sales.csv",
        label: "Sales CSV (5 rows)",
        rawContent: "month,region,revenue,units\n1,North,100,10\n2,South,200,20\n3,East,300,30\n4,West,400,40\n",
      },
    ],
    targetModelId: "openai/gpt-oss-120b",
    targetModelDisplay: "CSV Analyzer + Fast LPU Synthesis",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 3,
    expectedTaskType: "data_analysis",
    expectedStrategy: "TABULAR_DATA_ANALYSIS",
    expectedPathway: ["Intake", "Router", "CSV Analyzer", "Fast 120B Synthesis", "Verifier", "Synthesizer"],
    whySelected:
      "CSV attachment triggers Level 3 `TABULAR_DATA_ANALYSIS` (`0.72`). Pandas profiler computes exact averages and correlations deterministically in <5ms, then synthesizes via ultra-fast 120B LPU (~1.2s total!).",
    verificationChecklist: [
      "Internal Tools shows `CSV Analyzer` (`Executed`) and completes in ~1–3 seconds (no slow hangs!).",
      "Confidence score validates accurate calculation of `250.0` mean revenue.",
    ],
  },
  {
    id: "gemini-flash-rag",
    title: "Document Grounded RAG Citation Search",
    category: "gemini-flash",
    categoryLabel: "Gemini 3.5 Flash + Tools",
    providerPreference: "auto",
    prompt: "According to the attached security compliance policy, what is the exact penalty for sub-contractor data isolation breach?",
    attachmentsSpec: [
      {
        kind: "txt",
        filename: "compliance_policy.txt",
        label: "Policy Document (TXT)",
        rawContent:
          "Section 9.4 Data Security Breaches: Any sub-contractor failing strict tenant data isolation shall face immediate termination of contract and a mandatory $50,000 regulatory penalty.\nSection 10.2 Audits: Quarterly SOC2 audits are required for all production environments.",
      },
    ],
    targetModelId: "openai/gpt-oss-120b",
    targetModelDisplay: "RAG Retrieval + Fast 120B Synthesis",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 3,
    expectedTaskType: "document_rag",
    expectedStrategy: "DOCUMENT_GROUNDED_RAG",
    expectedPathway: ["Intake", "Router", "RAG Retrieval", "Fast 120B Synthesis", "Evidence Verifier", "Synthesizer"],
    whySelected:
      "Document attachment triggers Level 3 `DOCUMENT_GROUNDED_RAG` (`0.72`). Passages are extracted via lexical retrieval, grounded via `evidence_support_evaluator`, and synthesized rapidly.",
    verificationChecklist: [
      "Internal Tools turns emerald with `RAG Retrieval` (`Executed`) and finishes in ~1–3 seconds.",
      "Answer accurately cites immediate contract termination and `$50,000` penalty.",
    ],
  },
  {
    id: "gemini-flash-audio-math",
    title: "Audio Voice Math -> Dynamic Calculator Branching",
    category: "multimodal",
    categoryLabel: "Vision & Audio Multimodal",
    providerPreference: "auto",
    prompt: "Listen to this audio clip requesting a financial calculation and solve it with exact precision.",
    attachmentsSpec: [
      {
        kind: "math_wav",
        filename: "math_voice.wav",
        label: "Audio Math WAV (1.8s)",
        sampleUrl: "/samples/math_voice.wav",
      },
    ],
    targetModelId: "gemini-3.5-flash",
    targetModelDisplay: "Audio Transcriber -> Calculator + Model",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 2,
    expectedTaskType: "audio_analysis",
    expectedStrategy: "AUDIO_TRANSCRIPTION_AND_ROUTING",
    expectedPathway: ["Intake", "Router", "Audio Transcriber", "Transcript Math Check", "Calculator", "Synthesizer"],
    whySelected:
      "Demonstrates runtime adaptive re-routing: `audio_node` transcribes speech and re-evaluates prompt+transcript intent, branching dynamically into deterministic math if equations are detected.",
    verificationChecklist: [
      "Internal Tools executes `Audio Transcriber`.",
      "Click the Voice button inside the pill bar to test speaking your own math query live!",
    ],
  },

  // =========================================================================
  // CATEGORY 5: GOOGLE GEMINI 3.6 FLASH / ADVANCED PRO (Level 4 Frontier)
  // =========================================================================
  {
    id: "gemini-pro-omni-multimodal",
    title: "Omni-Multimodal Verification (Image + Audio -> Gemini Pro)",
    category: "gemini-pro",
    categoryLabel: "Gemini 3.6 Flash (Pro)",
    providerPreference: "auto",
    prompt:
      "Cross-reference the attached cloud architecture diagram with my audio walkthrough, diagnose single points of failure, evaluate database bottlenecks, and verify high-availability remediations.",
    attachmentsSpec: [
      {
        kind: "architecture_png",
        filename: "architecture_diagram.png",
        label: "Architecture PNG (720×420)",
      },
      {
        kind: "omni_wav",
        filename: "omni_audit_voice.wav",
        label: "Voice Walkthrough WAV (2.0s)",
        sampleUrl: "/samples/omni_audit_voice.wav",
      },
    ],
    targetModelId: "gemini-3.6-flash",
    targetModelDisplay: "Gemini 3.6 Flash (Advanced Pro)",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 4,
    expectedTaskType: "multimodal_reasoning",
    expectedStrategy: "OMNI_MULTIMODAL_SYNTHESIS",
    expectedPathway: ["Intake", "Router", "Vision Analyzer", "Audio Transcriber", "Gemini 3.6 Flash", "Verifier", "Synthesizer"],
    whySelected:
      "Simultaneous visual diagram + spoken audio triggers `TaskType.MULTIMODAL_REASONING` at Complexity Level 4 (`score >= 0.86`), chaining both multimodal nodes into frontier `gemini-3.6-flash` (calibrated `thinking_budget=1024`). If Google's 20 RPD free-tier quota is exhausted, steps down cleanly one tier to `gemini-3.5-flash` with an explicit Failover Notice.",
    verificationChecklist: [
      "Google Gemini activates `Gemini Advanced` (`gemini-3.6-flash`) when within Google's 20 RPD free-tier limit.",
      "If 20 RPD quota is exceeded, steps down one tier to `Gemini 3.5 Flash` (not Flash-Lite) with a visible Failover Alert.",
      "Internal Tools shows `Vision + Audio` chained before the model; inspect `/graphs` to verify.",
    ],
  },
  {
    id: "gemini-pro-complex-chart",
    title: "Complex Financial Chart & Growth Forecast (Level 4 Vision)",
    category: "gemini-pro",
    categoryLabel: "Gemini 3.6 Flash (Pro)",
    providerPreference: "auto",
    prompt:
      "Analyze this quarterly revenue chart diagram, extract all Q1-Q3 exact values, evaluate growth rate trends and trade-offs, and forecast Q4 trajectory.",
    attachmentsSpec: [
      {
        kind: "chart_png",
        filename: "q1_q3_revenue_chart.png",
        label: "Chart PNG (640×360)",
      },
    ],
    targetModelId: "gemini-3.6-flash",
    targetModelDisplay: "Vision Analyzer + Gemini 3.6 Flash + Verifier",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 4,
    expectedTaskType: "vision_analysis",
    expectedStrategy: "VISION_MULTIMODAL_REASONING",
    expectedPathway: ["Intake", "Complexity (L4 Vision)", "Router", "Vision Analyzer", "Gemini 3.6 Flash", "Verifier"],
    whySelected:
      "Visual chart/diagram signals plus multi-step analytical projection push continuous complexity score above `0.85` (Level 4), escalating to frontier `gemini-3.6-flash` (`thinking_budget=1024`) with one-tier step-down protection to `gemini-3.5-flash` if daily quota is hit.",
    verificationChecklist: [
      "Classified at `Level 4 (vision_analysis)` with score ~`0.92`.",
      "Active Route highlights `Gemini Advanced` (`gemini-3.6-flash`) or displays explicit `gemini-3.5-flash` failover if 20 RPD is reached.",
      "Internal Tools marks `Vision Analyzer` as `Executed`.",
    ],
  },
  {
    id: "gemini-pro-code-security-audit",
    title: "Deep Code Security Audit & Formal Verification (Level 4)",
    category: "gemini-pro",
    categoryLabel: "Gemini 3.6 Flash (Pro)",
    providerPreference: "auto",
    prompt:
      "Perform an in-depth security vulnerability audit and root cause architectural critique of the following Python algorithm, compare trade-offs and pros and cons of dynamic programming versus memoization step-by-step, evaluate time complexity implications, and verify correctness:\n```python\ndef solve_dp(weights, values, cap):\n    dp = [0] * (cap + 1)\n    for i, w in enumerate(weights):\n        for c in range(cap, w - 1, -1):\n            dp[c] = max(dp[c], dp[c - w] + values[i])\n    return dp[cap]\nprint('Result:', solve_dp([2, 3, 4], [10, 20, 30], 5))\n```\nProvide thorough comparative synthesis, SQL injection surface checks, ethical governance critique, and multi-stage edge-case verification across concurrent workloads and resource limits.",
    attachmentsSpec: [],
    targetModelId: "gemini-3.6-flash",
    targetModelDisplay: "Python Sandbox + Gemini 3.6 Flash + Verifier",
    targetProvider: "Hybrid (Tools + Model)",
    expectedLevel: 4,
    expectedTaskType: "code_analysis",
    expectedStrategy: "MULTI_STAGE_SYNTHESIS_AND_VERIFICATION",
    expectedPathway: ["Intake", "Complexity (L4 >0.95)", "Router", "Python Sandbox", "Gemini 3.6 Flash", "Verifier"],
    whySelected:
      "Dense multi-signal prompt combining executable Python code, security audit terminology, comparative reasoning markers, and long context length pushes `C >= 0.85` (Level 4 Frontier).",
    verificationChecklist: [
      "Complexity displays `Level 4` (`Score > 0.85`).",
      "`Gemini Advanced` (`gemini-3.6-flash`) activates alongside `Python Sandbox`.",
      "Verification node executes multi-signal confidence grading.",
    ],
  },
  {
    id: "gemini-pro-enterprise-governance",
    title: "Enterprise Governance & Contract Risk Evaluation (Level 4)",
    category: "gemini-pro",
    categoryLabel: "Gemini 3.6 Flash (Pro)",
    providerPreference: "auto",
    prompt:
      "Conduct an in-depth comparative architectural critique and ethical evaluation of the attached enterprise security agreement and contract clauses, comparing trade-offs, pros and cons, root cause implications, and step-by-step regulatory synthesis according to the policy document with full citations. Evaluate multi-region failover liability, SOC2 continuous audit compliance, sub-contractor breach indemnification limits, cryptographic key rotation latency impacts, zero-trust tenant isolation boundaries, disaster recovery RTO/RPO trade-offs, and long-term governance synthesis in thorough structured detail across legal and operational dimensions.",
    attachmentsSpec: [
      {
        kind: "txt",
        filename: "compliance_policy.txt",
        label: "Policy Document (TXT)",
        rawContent:
          "Section 9.4 Data Security Breaches: Any sub-contractor failing strict tenant data isolation shall face immediate termination of contract and a mandatory $50,000 regulatory penalty.\nSection 10.2 Audits: Quarterly SOC2 audits are mandatory for all production environments.",
      },
    ],
    targetModelId: "gemini-3.6-flash",
    targetModelDisplay: "Gemini 3.6 Flash + Verifier",
    targetProvider: "Google Gemini",
    expectedLevel: 4,
    expectedTaskType: "document_rag",
    expectedStrategy: "MULTI_STAGE_SYNTHESIS_AND_VERIFICATION",
    expectedPathway: ["Intake", "Complexity (L4)", "Router", "Gemini 3.6 Flash", "Verifier", "Synthesizer"],
    whySelected:
      "Document attachment floor (`0.72`) combined with deep comparative reasoning density and extended prompt complexity crosses the Level 4 threshold (`>= 0.85`), assigning flagship `gemini-3.6-flash` + Verification.",
    verificationChecklist: [
      "Complexity Level reaches `Level 4`.",
      "Active Route selects `Gemini Advanced` (`gemini-3.6-flash`).",
      "Verifier node evaluates grounding and completeness.",
    ],
  },
];
