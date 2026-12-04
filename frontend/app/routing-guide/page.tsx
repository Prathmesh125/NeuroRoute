"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Coins,
  Cpu,
  Database,
  FileText,
  Gauge,
  GitBranch,
  Layers,
  Lock,
  Radio,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  Workflow,
  Wrench,
  Zap,
} from "lucide-react";
import {
  BenchmarkComparison,
  GovernanceSettingsData,
  ModelRegistryItem,
  fetchGovernanceSettings,
  fetchLatestBenchmarkRun,
  fetchModels,
} from "@/lib/api";
import {
  DEFAULT_RETURN_ROUTE,
  consumeReturnRoute,
  getReturnRouteLabel,
  peekReturnRoute,
} from "@/lib/routingGuideNav";

interface BaselineModelCard {
  model_id: string;
  display_name: string;
  provider: "groq" | "google";
  tier: "light" | "standard" | "advanced";
  context_window: number;
  input_cost_per_million: number;
  output_cost_per_million: number;
  latency_profile: string;
  when_chosen: string[];
  fallback_role: string;
}

const DEFAULT_MODEL_CARDS: BaselineModelCard[] = [
  {
    model_id: "openai/gpt-oss-20b",
    display_name: "Groq LPU GPT-OSS 20B",
    provider: "groq",
    tier: "light",
    context_window: 131072,
    input_cost_per_million: 0.075,
    output_cost_per_million: 0.3,
    latency_profile: "< 150ms (Hardware LPU)",
    when_chosen: [
      "Level 1 simple factual questions and crisp definitions",
      "Simple standalone calculations with minimal explanation needed",
      "When strict sub-600ms latency caps or tight cost ceilings force Light tier",
    ],
    fallback_role: "Automatic speed-preserving step-down when heavier tiers exceed budget caps",
  },
  {
    model_id: "openai/gpt-oss-120b",
    display_name: "Groq LPU GPT-OSS 120B",
    provider: "groq",
    tier: "standard",
    context_window: 131072,
    input_cost_per_million: 0.15,
    output_cost_per_million: 0.6,
    latency_profile: "~250ms (Hardware LPU)",
    when_chosen: [
      "Level 2 & Level 3 queries after deterministic tools (Calculator, CSV, Python, RAG) compute exact ground truth",
      "Explicit Groq provider selection or Bandit policy winner for Standard reasoning",
      "Parallel Partner Worker & Arbiter synthesis inside Level 4 Consensus Debate mode",
    ],
    fallback_role: "Instant failover rescue if Google Gemini Standard/Advanced encounters 429 quota limits or timeouts",
  },
  {
    model_id: "gemini-3.5-flash-lite",
    display_name: "Google Gemini 3.5 Flash-Lite",
    provider: "google",
    tier: "light",
    context_window: 1048576,
    input_cost_per_million: 0.075,
    output_cost_per_million: 0.3,
    latency_profile: "~450ms (1M Context)",
    when_chosen: [
      "Light single-image OCR extraction or quick photo triage (Level 1–2 Vision)",
      "Lightweight spoken audio transcript interpretation",
      "Direct fallback when Groq LPU is unavailable on simple Level 1 tasks",
    ],
    fallback_role: "Final cloud resilience net when both Gemini Advanced and Gemini Standard exhaust quota",
  },
  {
    model_id: "gemini-3.5-flash",
    display_name: "Google Gemini 3.5 Flash",
    provider: "google",
    tier: "standard",
    context_window: 1048576,
    input_cost_per_million: 0.15,
    output_cost_per_million: 0.6,
    latency_profile: "~850ms (1M Context)",
    when_chosen: [
      "Level 2 & Level 3 analytical comparisons and structured reasoning without tool offload",
      "Level 3 single-modality chart/UI analysis requiring strong native vision",
      "Code generation & refactoring prompts inside Auto mode",
    ],
    fallback_role: "Primary graceful step-down target whenever Level 4 Frontier Pro hits its 40s SLA timeout or 20 RPD free-tier cap",
  },
  {
    model_id: "gemini-3.6-flash",
    display_name: "Google Gemini 3.6 Flash / Pro",
    provider: "google",
    tier: "advanced",
    context_window: 2097152,
    input_cost_per_million: 1.25,
    output_cost_per_million: 5.0,
    latency_profile: "1.8s+ (2M Context + Thinking)",
    when_chosen: [
      "Level 4 frontier architecture, multi-constraint compliance audits, and deep synthesis (score >= 0.85)",
      "Combined Image + Audio omni-multimodal workflows and high-res financial chart forecasting",
      "Parallel Gemini Frontier Worker inside Level 4 Swarm Consensus Debate",
    ],
    fallback_role: "Automatically bypassed pre-flight by Circuit Breaker when daily RPD quota is in cooldown",
  },
];

const COMPLEXITY_LEVELS = [
  {
    level: "Level 1",
    name: "Lightweight Factual",
    score: "0.00 – 0.34",
    color: "text-cyan-800 dark:text-cyan-300 border-cyan-500/35 dark:border-cyan-500/30 bg-cyan-500/10",
    defaultModel: "Groq GPT-OSS 20B (or Gemini 3.5 Flash-Lite for light OCR)",
    tools: "None (or Vision Inspector for simple image OCR)",
    budget: "2 steps · 1 model call · up to 4,000 tokens · $0.005 cap",
    examples: "Capital cities, quick definitions, direct yes/no or concise factual facts",
  },
  {
    level: "Level 2",
    name: "Standard & Deterministic Math",
    score: "0.35 – 0.64",
    color: "text-emerald-800 dark:text-emerald-300 border-emerald-500/35 dark:border-emerald-500/30 bg-emerald-500/10",
    defaultModel: "Gemini 3.5 Flash (or Groq 120B when Calculator/Audio tools execute first)",
    tools: "AST Calculator (0 tokens), Audio Transcriber, Vision Inspector",
    budget: "4 steps · 2 calls · up to 8,000 tokens · $0.020 cap",
    examples: "Compound interest formulas, quadratic equations, structured multi-point comparisons",
  },
  {
    level: "Level 3",
    name: "Complex Tools, Data, Code & RAG",
    score: "0.65 – 0.84",
    color: "text-nr-accent dark:text-[#ff9933] border-[#ff7a00]/35 bg-[#ff7a00]/10",
    defaultModel: "Groq GPT-OSS 120B (tool synthesis) / Gemini 3.5 Flash (vision/coding) + Verifier",
    tools: "Python Sandbox, CSV Analyzer, Workspace & PDF RAG Retrieval, Calculator, Verifier",
    budget: "7 steps · 3 calls · up to 14,000 tokens · $0.080 cap",
    examples: "CSV sales correlations, Python algorithms, Workspace KB document audits, chart analysis",
  },
  {
    level: "Level 4",
    name: "Frontier Reasoning & Omni-Multimodal",
    score: "0.85 – 1.00",
    color: "text-purple-800 dark:text-purple-300 border-purple-500/35 bg-purple-500/10",
    defaultModel: "Gemini 3.6 Flash Pro (steps down cleanly to Gemini 3.5 Flash / Groq 120B if capped)",
    tools: "Full Multimodal Chaining (Vision + Audio), Sandbox Tools, Mandatory Verifier / Optional Swarm Consensus",
    budget: "10 steps · 5 calls · up to 25,000 tokens · $0.200 cap",
    examples: "Architecture diagram + voice walkthrough cross-audit, security compliance trade-offs, Consensus Debate",
  },
];

const BENCHMARK_SUITES = [
  {
    category: "Factual Knowledge",
    check: "Entity Presence & Semantic Reference Match",
    advantage: "Deflects simple queries away from heavy Pro tiers to sub-150ms Light LPU inference while maintaining 100% factual accuracy.",
  },
  {
    category: "Mathematical Precision",
    check: "Strict Numerical Tolerance (±0.1% to ±0.5%)",
    advantage: "Offloads formulas (roots, powers, compound interest) to the zero-token AST Calculator so arithmetic never relies on probabilistic token prediction.",
  },
  {
    category: "Executable Code",
    check: "Isolated Subprocess Automated Unit Tests",
    advantage: "Validates real return values and edge cases inside a sandboxed Python runtime rather than guessing correctness visually.",
  },
  {
    category: "Tabular & CSV Data",
    check: "Exact Mean, Variance, Correlation & Trend Stats",
    advantage: "Computes exact summary statistics across every column in memory before handing concise verified metrics to the LLM.",
  },
  {
    category: "Document Retrieval (RAG)",
    check: "Hybrid Vector + Lexical Grounding & Page Citations",
    advantage: "Retrieves exact top-K passages with explicit [Document, Page N] citations, preventing hallucinated policy claims.",
  },
  {
    category: "Multi-Step Reasoning",
    check: "Rubric Key Concept & Trade-Off Coverage",
    advantage: "Escalates depth selectively to Standard/Frontier tiers paired with 6-signal Verification instead of over-spending on simple tasks.",
  },
];

type DomainKey = "MATHEMATICAL" | "CODE_ANALYSIS" | "DOCUMENT_RAG" | "DATA_ANALYSIS" | "DEFAULT";

const WEIGHT_MATRICES: Record<DomainKey, { label: string; weights: Array<{ signal: string; pct: number }> }> = {
  MATHEMATICAL: {
    label: "Mathematical Queries",
    weights: [
      { signal: "Tool Validity", pct: 30 },
      { signal: "Logical Consistency", pct: 25 },
      { signal: "Completeness", pct: 20 },
      { signal: "Relevance", pct: 15 },
      { signal: "Format Validity", pct: 5 },
      { signal: "Evidence Support", pct: 5 },
    ],
  },
  CODE_ANALYSIS: {
    label: "Code & Security Audits",
    weights: [
      { signal: "Tool Validity", pct: 30 },
      { signal: "Format Validity", pct: 25 },
      { signal: "Relevance", pct: 20 },
      { signal: "Completeness", pct: 15 },
      { signal: "Logical Consistency", pct: 10 },
      { signal: "Evidence Support", pct: 0 },
    ],
  },
  DOCUMENT_RAG: {
    label: "Document & Knowledge Base RAG",
    weights: [
      { signal: "Evidence Support", pct: 35 },
      { signal: "Relevance", pct: 25 },
      { signal: "Completeness", pct: 20 },
      { signal: "Logical Consistency", pct: 10 },
      { signal: "Tool Validity", pct: 5 },
      { signal: "Format Validity", pct: 5 },
    ],
  },
  DATA_ANALYSIS: {
    label: "CSV & Tabular Analytics",
    weights: [
      { signal: "Tool Validity", pct: 30 },
      { signal: "Logical Consistency", pct: 25 },
      { signal: "Evidence Support", pct: 15 },
      { signal: "Completeness", pct: 15 },
      { signal: "Relevance", pct: 10 },
      { signal: "Format Validity", pct: 5 },
    ],
  },
  DEFAULT: {
    label: "General Factual & Reasoning",
    weights: [
      { signal: "Relevance", pct: 35 },
      { signal: "Completeness", pct: 25 },
      { signal: "Logical Consistency", pct: 20 },
      { signal: "Evidence Support", pct: 10 },
      { signal: "Tool Validity", pct: 5 },
      { signal: "Format Validity", pct: 5 },
    ],
  },
};

export default function RoutingGuidePage() {
  const [liveModels, setLiveModels] = useState<ModelRegistryItem[]>([]);
  const [govSettings, setGovSettings] = useState<GovernanceSettingsData | null>(null);
  const [latestBench, setLatestBench] = useState<BenchmarkComparison | null>(null);
  const [selectedDomain, setSelectedDomain] = useState<DomainKey>("DOCUMENT_RAG");
  const [onlineSynced, setOnlineSynced] = useState(false);
  const [returnRoute, setReturnRoute] = useState<string>(DEFAULT_RETURN_ROUTE);

  useEffect(() => {
    let active = true;
    setReturnRoute(peekReturnRoute());
    Promise.all([
      fetchModels().catch(() => []),
      fetchGovernanceSettings().catch(() => null),
      fetchLatestBenchmarkRun().catch(() => null),
    ]).then(([models, gov, bench]) => {
      if (!active) return;
      if (models.length > 0) {
        setLiveModels(models);
        setOnlineSynced(true);
      }
      if (gov) setGovSettings(gov);
      if (bench) setLatestBench(bench);
    });
    return () => {
      active = false;
    };
  }, []);

  const mergeModelCard = (base: BaselineModelCard) => {
    const live = liveModels.find((m) => m.model_id === base.model_id);
    return {
      ...base,
      input_cost_per_million: live?.input_cost_per_million ?? base.input_cost_per_million,
      output_cost_per_million: live?.output_cost_per_million ?? base.output_cost_per_million,
      context_window: live?.context_window ?? base.context_window,
      circuit_state: live?.circuit_state ?? "CLOSED",
      enabled: live?.enabled ?? true,
    };
  };

  const benchAgg = latestBench?.trade_offs?.aggregate_metrics;
  const activeDomainMatrix = WEIGHT_MATRICES[selectedDomain] ?? WEIGHT_MATRICES.DOCUMENT_RAG;

  return (
    <div className="space-y-8 pb-16">
      {/* Top Header & Navigation */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={returnRoute}
              onClick={() => consumeReturnRoute()}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-nr-surface hover:bg-nr-subtle border border-nr-border hover:border-[#ff7a00]/50 text-nr-secondary hover:text-nr-ink transition-all shadow-sm"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#ff7a00]" />
              <span>{getReturnRouteLabel(returnRoute)}</span>
            </Link>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                onlineSynced
                  ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                  : "bg-nr-subtle text-nr-muted border-nr-border"
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${onlineSynced ? "bg-emerald-500 dark:bg-emerald-400" : "bg-nr-faint"}`} />
              {onlineSynced ? "Live System Specs Synced" : "Architecture Reference"}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight pt-1">
            How NeuroRoute Chooses Models, Tools &amp; Benchmarks
          </h1>
          <p className="text-sm text-nr-secondary max-w-3xl leading-relaxed">
            A transparent breakdown of how every incoming query is inspected, protected, offloaded to deterministic
            engines, routed across Groq LPUs and Google Gemini tiers, verified for quality, and benchmarked against fixed single-model baselines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/benchmarks"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-nr-surface hover:bg-nr-subtle border border-nr-border hover:border-[#ff7a00]/50 text-nr-ink transition-all shadow-sm"
          >
            <BarChart3 className="w-3.5 h-3.5 text-[#ff7a00]" />
            <span>Live Benchmarks</span>
          </Link>
          <Link
            href="/models-tools"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#ff7a00]/15 hover:bg-[#ff7a00]/25 border border-[#ff7a00]/40 text-nr-accent hover:text-nr-ink transition-all"
          >
            <Cpu className="w-3.5 h-3.5 text-[#ff7a00]" />
            <span>Models &amp; Tools Registry</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* Section A: End-to-End 6-Stage Decision Pipeline */}
      <section className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-nr-border">
          <div className="flex items-center gap-2.5">
            <Workflow className="w-5 h-5 text-[#ff7a00]" />
            <div>
              <h2 className="text-lg font-extrabold text-nr-ink">End-to-End Inference Decision Lifecycle</h2>
              <p className="text-xs text-nr-muted">
                Every request passes sequentially through six lightweight guard and intelligence gates in milliseconds.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold text-nr-accent bg-[#ff7a00]/10 px-3 py-1 rounded-full border border-[#ff7a00]/25 self-start sm:self-auto">
            Adaptive Cost + Latency Optimization
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[
            {
              step: "Stage 1",
              title: "Zero-Leak Privacy & Secret Firewall",
              icon: Lock,
              accent: "text-amber-800 dark:text-amber-400 bg-amber-500/10 border-amber-500/25",
              desc: "Scans prompts, CSV attachments, extracted document text, and prior conversation history locally before any external call. Automatically masks API keys, database credentials, JWTs, emails, SSNs, cards, and phone numbers.",
            },
            {
              step: "Stage 2",
              title: "Two-Stage Semantic KV-Cache",
              icon: Zap,
              accent: "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25",
              desc: "Checks exact normalized query match (<2ms) followed by 768-dimension vector cosine similarity (>= 96%) against prior high-confidence (>= 85%) answers—serving instant cached responses at $0.00 cost.",
            },
            {
              step: "Stage 3",
              title: "Continuous Complexity Triage (0.0 – 1.0)",
              icon: Gauge,
              accent: "text-nr-accent bg-[#ff7a00]/10 border-[#ff7a00]/25",
              desc: "Combines domain heuristic density (50%), reasoning depth (35%), and prompt length (15%) into Complexity Levels 1–4. Uncertain boundary prompts trigger a rapid lightweight tie-breaker classification.",
            },
            {
              step: "Stage 4",
              title: "Zero-Token Deterministic Tool Offload",
              icon: Wrench,
              accent: "text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 border-cyan-500/25",
              desc: "Executes exact math via AST Calculator, code in isolated Python sandboxes, spreadsheet stats in memory, hybrid Workspace RAG retrieval, Image inspection, and Whisper/Gemini Audio transcription before LLM generation.",
            },
            {
              step: "Stage 5",
              title: "Budget, Circuit Breaker & Bandit Selection",
              icon: BrainCircuit,
              accent: "text-purple-700 dark:text-purple-400 bg-purple-500/10 border-purple-500/25",
              desc: "Applies user overrides, stricter system cost/latency ceilings, tool limits, live circuit-breaker health checks (skipping cooled-down models pre-flight), and Thompson Sampling rewards learned from human 👍/👎 ratings.",
            },
            {
              step: "Stage 6",
              title: "Six-Signal Verification & Step-Down Resilience",
              icon: ShieldCheck,
              accent: "text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/25",
              desc: "Evaluates domain-calibrated confidence across 6 signals. If confidence drops below 70%, escalates tier/tools automatically; if an API hits 429 quota or SLA timeout, steps down cleanly without losing tool evidence.",
            },
          ].map((item) => {
            const IconComp = item.icon;
            return (
              <div
                key={item.step}
                className="p-4 rounded-2xl bg-nr-subtle border border-nr-border hover:border-nr-strongBorder transition-colors space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${item.accent}`}>
                    {item.step}
                  </span>
                  <IconComp className="w-4 h-4 text-nr-muted" />
                </div>
                <h3 className="text-sm font-bold text-nr-ink">{item.title}</h3>
                <p className="text-xs text-nr-secondary leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section B: Complexity Scoring Basis & Levels 1-4 */}
      <section className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-2xl space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-nr-border">
          <div className="flex items-center gap-2.5">
            <Layers className="w-5 h-5 text-[#ff7a00]" />
            <div>
              <h2 className="text-lg font-extrabold text-nr-ink">Complexity Scoring Basis &amp; Capability Levels 1–4</h2>
              <p className="text-xs text-nr-muted">
                How queries are scored continuously from 0.00 to 1.00 and mapped to exact compute tiers and tools.
              </p>
            </div>
          </div>
        </div>

        {/* Formula & Safety Floors Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-2.5">
            <div className="text-xs font-bold text-nr-ink flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#ff7a00]" />
              Continuous Scoring Weights &amp; Boundary Tie-Breaker
            </div>
            <p className="text-xs text-nr-secondary leading-relaxed">
              Every query receives signal densities across math, code, spreadsheets, documents, vision, audio, and reasoning.
              The base score blends <strong className="text-nr-ink">50% strongest domain signal</strong>,{" "}
              <strong className="text-nr-ink">35% analytical reasoning depth</strong>, and{" "}
              <strong className="text-nr-ink">15% prompt length complexity</strong>.
            </p>
            <div className="p-2.5 rounded-xl bg-nr-surface border border-nr-border text-[11px] text-nr-secondary">
              <strong className="text-nr-accent">Ambiguity Guard:</strong> Pure-text prompts landing in uncertain boundary
              zones (<strong>0.31–0.38</strong> between Level 1/2 or <strong>0.61–0.68</strong> between Level 2/3) run a rapid lightweight classification check so borderline reasoning prompts are never under-routed.
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-2.5">
            <div className="text-xs font-bold text-nr-ink flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Mandatory Domain Complexity Floors
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="p-2 rounded-lg bg-nr-surface border border-nr-border text-nr-secondary">
                <strong className="text-purple-700 dark:text-purple-300">Image + Audio Together:</strong> Locked to Level 4 (score ≥ 0.86)
              </div>
              <div className="p-2 rounded-lg bg-nr-surface border border-nr-border text-nr-secondary">
                <strong className="text-nr-accent">CSV / PDF / Workspace KB:</strong> Locked to Level 3+ (score ≥ 0.72)
              </div>
              <div className="p-2 rounded-lg bg-nr-surface border border-nr-border text-nr-secondary">
                <strong className="text-nr-accent">Charts / Hi-Res Vision:</strong> Score ≥ 0.70 (Light OCR stays 0.40)
              </div>
              <div className="p-2 rounded-lg bg-nr-surface border border-nr-border text-nr-secondary">
                <strong className="text-cyan-700 dark:text-cyan-300">Code Security / Math:</strong> Code ≥ 0.68 (L3) · Math ≥ 0.48 (L2)
              </div>
            </div>
          </div>
        </div>

        {/* 4-Level Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {COMPLEXITY_LEVELS.map((lvl) => (
            <div key={lvl.level} className="p-5 rounded-2xl bg-nr-subtle border border-nr-border space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className={`px-2.5 py-0.5 rounded-full text-xs font-extrabold border ${lvl.color}`}>
                    {lvl.level}
                  </span>
                  <h3 className="text-sm font-bold text-nr-ink">{lvl.name}</h3>
                </div>
                <span className="text-[11px] font-bold text-nr-muted">Score {lvl.score}</span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div>
                  <span className="text-nr-muted">Primary Model Target: </span>
                  <span className="text-nr-ink font-semibold">{lvl.defaultModel}</span>
                </div>
                <div>
                  <span className="text-nr-muted">Tools Scheduled: </span>
                  <span className="text-emerald-700 dark:text-emerald-300 font-medium">{lvl.tools}</span>
                </div>
                <div>
                  <span className="text-nr-muted">Allocated Budget: </span>
                  <span className="text-nr-secondary">{lvl.budget}</span>
                </div>
                <div className="pt-1 border-t border-nr-subtleBorder text-[11px] text-nr-muted">
                  <strong className="text-nr-ink">Example Queries:</strong> {lvl.examples}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section C: 5-Model Portfolio & Selection Rules */}
      <section className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-nr-border">
          <div className="flex items-center gap-2.5">
            <Cpu className="w-5 h-5 text-[#ff7a00]" />
            <div>
              <h2 className="text-lg font-extrabold text-nr-ink">Model Portfolio &amp; Exact Selection Criteria</h2>
              <p className="text-xs text-nr-muted">
                Why each of the 5 models across Groq LPU and Google Gemini is chosen, bypassed, or used as failover.
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {DEFAULT_MODEL_CARDS.map((baseCard) => {
            const card = mergeModelCard(baseCard);
            const isGroq = card.provider === "groq";
            return (
              <div
                key={card.model_id}
                className={`p-5 rounded-2xl bg-nr-subtle border space-y-3 ${
                  isGroq ? "border-cyan-500/30 dark:border-cyan-500/25" : "border-[#ff7a00]/30 dark:border-[#ff7a00]/25"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isGroq ? (
                      <Zap className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                    ) : (
                      <Sparkles className="w-4 h-4 text-[#ff7a00]" />
                    )}
                    <h3 className="text-sm font-bold text-nr-ink">{card.display_name}</h3>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        card.tier === "light"
                          ? "bg-cyan-500/15 text-cyan-800 dark:text-cyan-300"
                          : card.tier === "standard"
                          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
                          : "bg-purple-500/15 text-purple-800 dark:text-purple-300"
                      }`}
                    >
                      {card.tier} tier
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        card.circuit_state === "OPEN"
                          ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      Circuit: {card.circuit_state}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center text-[11px] p-2.5 rounded-xl bg-nr-surface border border-nr-border">
                  <div>
                    <div className="text-nr-muted">Latency</div>
                    <div className="text-nr-ink font-bold mt-0.5">{card.latency_profile}</div>
                  </div>
                  <div>
                    <div className="text-nr-muted">Context Window</div>
                    <div className="text-nr-ink font-bold mt-0.5">{(card.context_window / 1000).toFixed(0)}K tokens</div>
                  </div>
                  <div>
                    <div className="text-nr-muted">In / Out per 1M</div>
                    <div className="text-emerald-700 dark:text-emerald-400 font-bold mt-0.5">
                      ${card.input_cost_per_million} / ${card.output_cost_per_million}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-nr-muted">
                    Selected When
                  </div>
                  <ul className="space-y-1 text-xs text-nr-secondary">
                    {card.when_chosen.map((reason) => (
                      <li key={reason} className="flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <span>{reason}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2 border-t border-nr-subtleBorder text-[11px] text-nr-muted">
                  <strong className="text-nr-ink">Failover Behavior:</strong> {card.fallback_role}
                </div>
              </div>
            );
          })}
        </div>

        {/* Special Routing Rules: Tool Synthesis Switch, Vision Bridging, Consensus */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-1.5">
            <div className="text-xs font-bold text-cyan-700 dark:text-cyan-300">Tool-Grounded Speed Switch</div>
            <p className="text-xs text-nr-secondary leading-relaxed">
              When internal deterministic tools (Calculator, Python Sandbox, CSV Analyzer, or RAG) already compute exact facts at Level 2 or Level 3, NeuroRoute automatically shifts final text synthesis to sub-250ms Groq GPT-OSS 120B instead of waiting on heavier cloud generation.
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-1.5">
            <div className="text-xs font-bold text-nr-accent">Multimodal Vision Bridging</div>
            <p className="text-xs text-nr-secondary leading-relaxed">
              Images under Automatic mode route natively to Google Gemini vision models. If you explicitly lock Groq LPU on an image prompt, the internal Vision Inspector extracts a structured OCR and layout transcript first so Groq still answers accurately.
            </p>
          </div>
          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-1.5">
            <div className="text-xs font-bold text-amber-700 dark:text-amber-300">Swarm Consensus Debate Mode</div>
            <p className="text-xs text-nr-secondary leading-relaxed">
              For critical architecture, compliance, or security prompts, toggling Consensus Debate runs Google Gemini Frontier and Groq 120B concurrently in parallel, computes an Agreement Score, and resolves contradictions via an Arbiter step.
            </p>
          </div>
        </div>
      </section>

      {/* Section D: Benchmark Criteria & Head-to-Head Evaluation */}
      <section className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-nr-border">
          <div className="flex items-center gap-2.5">
            <BarChart3 className="w-5 h-5 text-[#ff7a00]" />
            <div>
              <h2 className="text-lg font-extrabold text-nr-ink">Benchmark Suites &amp; Evaluation Methodology</h2>
              <p className="text-xs text-nr-muted">
                Every benchmark tests NeuroRoute Adaptive Pipeline head-to-head against a monolithic Fixed Baseline (single standard model, zero tools).
              </p>
            </div>
          </div>
          {benchAgg?.quality && benchAgg?.cost && benchAgg?.latency && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                Latest Quality Parity: {Number(benchAgg.quality.quality_parity_pct ?? 0).toFixed(1)}%
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#ff7a00]/15 text-nr-accent border border-[#ff7a00]/30">
                Cost Saved: {Number(benchAgg.cost.cost_savings_pct ?? 0).toFixed(1)}%
              </span>
              <span className="px-2.5 py-1 rounded-full bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border border-cyan-500/30">
                Speedup: {Number(benchAgg.latency.speedup_pct ?? 0).toFixed(1)}%
              </span>
            </div>
          )}
        </div>

        {/* 4 Headline Tradeoff KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            {
              icon: CheckCircle2,
              color: "text-emerald-600 dark:text-emerald-400",
              title: "Quality Parity (%)",
              desc: "Measures adaptive objective accuracy divided by fixed monolithic baseline accuracy—targeting ≥ 95% parity.",
            },
            {
              icon: Coins,
              color: "text-[#ff7a00]",
              title: "Cost Savings (%)",
              desc: "Dollar savings achieved by deflecting Level 1 traffic to Light LPUs, running zero-token tools, and KV-caching.",
            },
            {
              icon: Clock,
              color: "text-cyan-600 dark:text-cyan-400",
              title: "Execution Speedup (%)",
              desc: "End-to-end wall-clock speedup from sub-200ms Groq hardware LPUs and concurrent tool execution.",
            },
            {
              icon: FileText,
              color: "text-purple-600 dark:text-purple-400",
              title: "Token Reduction (%)",
              desc: "Fewer wasted reasoning and context tokens via deterministic tool pre-computation and cache hits.",
            },
          ].map((kpi) => {
            const IconComp = kpi.icon;
            return (
              <div key={kpi.title} className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-1.5">
                <div className="flex items-center gap-2">
                  <IconComp className={`w-4 h-4 ${kpi.color}`} />
                  <span className="text-xs font-bold text-nr-ink">{kpi.title}</span>
                </div>
                <p className="text-[11px] text-nr-secondary leading-relaxed">{kpi.desc}</p>
              </div>
            );
          })}
        </div>

        {/* 6 Objective Benchmark Suites */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {BENCHMARK_SUITES.map((suite) => (
            <div key={suite.category} className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
              <div className="text-xs font-extrabold text-nr-ink">{suite.category}</div>
              <div className="text-[11px] font-semibold text-nr-accent">Pass Check: {suite.check}</div>
              <p className="text-xs text-nr-secondary leading-relaxed">{suite.advantage}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Section E: Six-Signal Confidence Verification */}
      <section className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nr-border">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h2 className="text-lg font-extrabold text-nr-ink">Six-Signal Confidence Verification &amp; Auto-Escalation</h2>
              <p className="text-xs text-nr-muted">
                Every Level 3–4 or verified reply is scored across six evaluators weighted specifically for the query domain.
                Scores below 70% trigger automatic escalation if budget permits.
              </p>
            </div>
          </div>
        </div>

        {/* Domain Selector Pills */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Verification domain weights">
            {(Object.keys(WEIGHT_MATRICES) as DomainKey[]).map((domainKey) => {
              const val = WEIGHT_MATRICES[domainKey];
              const isSelected = selectedDomain === domainKey;
              return (
                <button
                  key={domainKey}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedDomain(domainKey)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#ff7a00] text-white border-[#ff7a00] shadow-[0_0_12px_rgba(255,122,0,0.3)]"
                      : "bg-nr-subtle text-nr-secondary border-nr-border hover:text-nr-ink hover:border-nr-strongBorder"
                  }`}
                >
                  {val.label}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] font-mono text-nr-accent">
            Showing: {activeDomainMatrix.label}
          </span>
        </div>

        {/* Weight Bars */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {activeDomainMatrix.weights.map((item) => (
            <div key={item.signal} className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-nr-ink">{item.signal}</span>
                <span className="font-extrabold text-nr-accent">{item.pct}%</span>
              </div>
              <div className="h-2 rounded-full bg-nr-elevated overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#ff7a00] to-amber-400 transition-all duration-300"
                  style={{ width: `${item.pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section F: Self-Learning, Circuit Breakers & Live Governance Guardrails */}
      <section className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-2xl space-y-5">
        <div className="flex items-center gap-2.5 pb-3 border-b border-nr-border">
          <GitBranch className="w-5 h-5 text-[#ff7a00]" />
          <div>
            <h2 className="text-lg font-extrabold text-nr-ink">Production Resilience, Self-Learning &amp; Governance Safeguards</h2>
            <p className="text-xs text-nr-muted">
              Real-time reliability and user-editable guardrails enforced directly inside live routing.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-nr-ink">
              <Radio className="w-4 h-4 text-rose-600 dark:text-rose-400" />
              Proactive Circuit Breakers &amp; SLA Step-Down
            </div>
            <p className="text-xs text-nr-secondary leading-relaxed">
              Tracks sliding 95th-percentile latency, requests per minute, and daily free-tier RPD limits across Closed, Open, and Half-Open states. When Gemini Pro hits its 40s SLA timeout or 20 RPD quota cap, the breaker opens automatically so subsequent requests bypass the doomed wait pre-flight and execute cleanly on Flash or Groq 120B.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-nr-ink">
              <ThumbsUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Online Contextual Bandit Learning
            </div>
            <p className="text-xs text-nr-secondary leading-relaxed">
              Your 👍 and 👎 feedback votes in Playground combine with confidence score, lower dollar cost, and faster latency into a continuous reward per context bucket (complexity level + task type). After sufficient pulls, higher-performing models naturally win greater routing share under Automatic mode.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-nr-ink">
              <Database className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              Persistent Governance &amp; Budget Guardrails
            </div>
            <p className="text-xs text-nr-secondary leading-relaxed">
              Editable ceilings in Settings are stored in PostgreSQL and enforce hard bounds across every request:{" "}
              <strong className="text-nr-ink">
                ${govSettings?.max_cost_per_request_usd?.toFixed(2) ?? "0.50"} max cost/req
              </strong>
              ,{" "}
              <strong className="text-nr-ink">
                {govSettings?.token_ceiling?.toLocaleString() ?? "30,000"} token ceiling
              </strong>
              ,{" "}
              <strong className="text-nr-ink">{govSettings?.execution_timeout_sec ?? 60}s wall-clock cap</strong>
              , and up to <strong className="text-nr-ink">{govSettings?.max_escalations ?? 2}</strong> escalations.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
            <div className="flex items-center gap-2 text-sm font-bold text-nr-ink">
              <ShieldCheck className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Zero-Leak Secret &amp; PII Firewall
            </div>
            <p className="text-xs text-nr-secondary leading-relaxed">
              Currently{" "}
              <strong className="text-emerald-700 dark:text-emerald-300">
                {govSettings ? (govSettings.pii_firewall_enabled ? "Enabled" : "Paused") : "Enabled"}
              </strong>
              . Automatically detects API keys, PEM private keys, credentialed DB URIs, JWTs, SSNs, Luhn-valid cards, emails, and phones—preserving CSV column formatting cleanly while surfacing subtle redaction telemetry pills in Playground and Execution History.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
