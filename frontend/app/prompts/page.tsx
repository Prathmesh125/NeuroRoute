"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Search,
  Sparkles,
  Zap,
  BrainCircuit,
  CheckCircle2,
  Copy,
  Check,
  ArrowRight,
  Play,
  Paperclip,
  Image as ImageIcon,
  Volume2,
  FileSpreadsheet,
  FileText,
  Workflow,
  ShieldCheck,
  Layers,
  ChevronRight,
} from "lucide-react";
import {
  PROMPT_LIBRARY,
  MODEL_CATEGORIES,
  ModelCategoryKey,
  PromptScenario,
} from "@/lib/promptLibrary";

export default function PromptsLibraryPage() {
  const [selectedCategory, setSelectedCategory] = useState<"all" | ModelCategoryKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyPrompt = (id: string, promptText: string) => {
    navigator.clipboard.writeText(promptText);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const filteredScenarios = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return PROMPT_LIBRARY.filter((item) => {
      if (selectedCategory !== "all") {
        // Also surface multimodal scenarios inside multimodal tab if category === 'multimodal' or attachments include image/audio
        if (selectedCategory === "multimodal") {
          const hasMedia = item.attachmentsSpec.some((a) =>
            ["receipt_png", "chart_png", "architecture_png", "factual_wav", "math_wav", "omni_wav"].includes(a.kind)
          );
          if (!hasMedia && item.category !== "multimodal") return false;
        } else if (item.category !== selectedCategory) {
          return false;
        }
      }

      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.prompt.toLowerCase().includes(q) ||
        item.targetModelId.toLowerCase().includes(q) ||
        item.targetModelDisplay.toLowerCase().includes(q) ||
        item.expectedTaskType.toLowerCase().includes(q) ||
        item.expectedStrategy.toLowerCase().includes(q) ||
        item.expectedPathway.some((p) => p.toLowerCase().includes(q))
      );
    });
  }, [selectedCategory, searchQuery]);

  const getCategoryColor = (item: PromptScenario) => {
    if (item.targetModelId.includes("gpt-oss")) {
      return {
        border: "border-cyan-500/35 hover:border-cyan-500/70",
        badge: "bg-cyan-500/10 dark:bg-cyan-500/15 text-cyan-800 dark:text-cyan-300 border-cyan-500/30",
        dot: "bg-cyan-500 dark:bg-cyan-400",
        icon: <Zap className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />,
      };
    }
    if (item.targetModelId.includes("3.6")) {
      return {
        border: "border-purple-500/35 hover:border-purple-500/70",
        badge: "bg-purple-500/10 dark:bg-purple-500/15 text-purple-800 dark:text-purple-300 border-purple-500/35",
        dot: "bg-purple-500 dark:bg-purple-400",
        icon: <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />,
      };
    }
    return {
      border: "border-[#ff7a00]/30 hover:border-[#ff7a00]/65",
      badge: "bg-[#ff7a00]/10 dark:bg-[#ff7a00]/15 text-nr-accent border-[#ff7a00]/30",
      dot: "bg-[#ff7a00]",
      icon: <Sparkles className="w-3.5 h-3.5 text-[#ff7a00]" />,
    };
  };

  return (
    <div className="space-y-7 pb-16">
      {/* Header & Overview */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight">
              Prompt Evaluation Library &amp; Routing Guide
            </h1>
            <span className="text-xs font-mono font-bold bg-[#ff7a00]/15 text-nr-accent px-3 py-1 rounded-full border border-[#ff7a00]/30 flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#ff7a00]" />
              {PROMPT_LIBRARY.length} Verified Scenarios
            </span>
          </div>
          <p className="text-sm text-nr-muted mt-1.5 font-medium max-w-3xl">
            Structured evaluation guide categorized by target model and tool pathway. Pick any scenario below to inspect what inputs trigger it, which pipeline nodes execute, and how to verify adaptive routing in Playground.
          </p>
        </div>

        <Link
          href="/playground"
          className="flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-nr-surface hover:bg-nr-subtle border border-nr-border text-xs font-bold text-nr-ink transition-all self-start lg:self-auto shrink-0 shadow-sm"
        >
          <span>Back to Playground</span>
          <ArrowRight className="w-3.5 h-3.5 text-[#ff7a00]" />
        </Link>
      </div>

      {/* Complexity Routing Quick Legend */}
      <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-4 shadow-md dark:shadow-xl">
        <div className="text-[11px] font-bold uppercase tracking-wider text-nr-muted mb-3 flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-[#ff7a00]" />
          <span>NeuroRoute Dynamic Decision Matrix (Complexity &amp; Modality Triage)</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border">
            <div className="font-bold text-cyan-700 dark:text-cyan-400">Level 1 (&lt; 0.35) · Light</div>
            <div className="text-nr-secondary text-[11px] mt-1 leading-relaxed">
              Simple factual lookups route to <strong className="text-nr-ink">Groq 20B</strong> (Auto) or{" "}
              <strong className="text-nr-ink">Gemini 3.5 Flash-Lite</strong> (OCR / Gemini lock).
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border">
            <div className="font-bold text-nr-accent">Level 2 (0.35–0.64) · Standard</div>
            <div className="text-nr-secondary text-[11px] mt-1 leading-relaxed">
              Math, voice STT, or moderate reasoning route to <strong className="text-nr-ink">AST Calculator</strong>,{" "}
              <strong className="text-nr-ink">Audio Transcriber</strong> &amp; <strong className="text-nr-ink">Gemini 3.5 Flash</strong>.
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border">
            <div className="font-bold text-emerald-700 dark:text-emerald-400">Level 3 (0.65–0.84) · Tool + Verify</div>
            <div className="text-nr-secondary text-[11px] mt-1 leading-relaxed">
              Datasets, code execution &amp; documents engage <strong className="text-nr-ink">Python Sandbox</strong>,{" "}
              <strong className="text-nr-ink">CSV Analyzer</strong>, or <strong className="text-nr-ink">RAG</strong> + Verifier.
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border">
            <div className="font-bold text-purple-700 dark:text-purple-400">Level 4 (&ge; 0.85) · Frontier Pro</div>
            <div className="text-nr-secondary text-[11px] mt-1 leading-relaxed">
              Charts, combined Image+Audio, and high-uncertainty audits escalate to{" "}
              <strong className="text-nr-ink">Gemini 3.6 Flash (Pro)</strong> + Multi-Signal Verifier.
            </div>
          </div>
        </div>
      </div>

      {/* Filter Pills + Search */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-nr-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by model, tool, prompt keyword, or strategy..."
              className="w-full bg-nr-surface border border-nr-border rounded-2xl py-2.5 pl-10 pr-4 text-xs text-nr-ink placeholder:text-nr-faint focus:outline-none focus:border-[#ff7a00]/60 shadow-sm"
            />
          </div>
          <span className="text-xs font-mono text-nr-muted">
            Showing <strong className="text-nr-ink">{filteredScenarios.length}</strong> of {PROMPT_LIBRARY.length} prompts
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {MODEL_CATEGORIES.map((cat) => {
            const isActive = selectedCategory === cat.key;
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setSelectedCategory(cat.key)}
                className={`px-3.5 py-2 rounded-2xl text-xs font-bold border transition-all flex items-center gap-2 ${
                  isActive
                    ? "bg-[#ff7a00] border-[#ff7a00] text-white shadow-[0_0_16px_rgba(255,122,0,0.3)]"
                    : "bg-nr-surface border-nr-border text-nr-secondary hover:text-nr-ink hover:border-nr-strongBorder"
                }`}
                title={cat.description}
              >
                <span>{cat.label}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                    isActive ? "bg-black/20 text-white" : "bg-nr-subtle text-nr-muted"
                  }`}
                >
                  {cat.badge}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scenarios Grid */}
      {filteredScenarios.length === 0 ? (
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-10 text-center space-y-2 shadow-sm">
          <p className="text-sm font-bold text-nr-ink">No matching prompt scenarios found.</p>
          <p className="text-xs text-nr-muted">Try clearing your search query or switching back to All Scenarios.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {filteredScenarios.map((item) => {
            const style = getCategoryColor(item);
            return (
              <div
                key={item.id}
                className={`rounded-3xl bg-nr-surface border p-5 sm:p-6 shadow-md dark:shadow-xl flex flex-col justify-between space-y-5 transition-all ${style.border}`}
              >
                {/* Card Header */}
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`w-2 h-2 rounded-full ${style.dot}`} />
                        <span className="text-[11px] font-mono uppercase tracking-wider text-nr-muted">
                          {item.categoryLabel}
                        </span>
                      </div>
                      <h2 className="text-lg font-extrabold text-nr-ink mt-1">{item.title}</h2>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${style.badge}`}
                      >
                        {style.icon}
                        <span>{item.targetModelId}</span>
                      </span>
                    </div>
                  </div>

                  {/* ========================================================== */}
                  {/* SECTION 1: Input Prompt & Required Attachments             */}
                  {/* ========================================================== */}
                  <div className="rounded-2xl bg-nr-subtle border border-nr-border p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-nr-accent">
                        1. Input Prompt &amp; Attachments
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-nr-surface border border-nr-border text-nr-secondary">
                          Provider:{" "}
                          <strong className="text-nr-ink uppercase">
                            {item.providerPreference === "google"
                              ? "Gemini"
                              : item.providerPreference === "groq"
                              ? "Groq"
                              : "Auto"}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopyPrompt(item.id, item.prompt)}
                          className="text-[11px] font-semibold text-nr-muted hover:text-nr-ink flex items-center gap-1 px-2 py-0.5 rounded-lg bg-nr-surface border border-nr-border"
                          title="Copy prompt text"
                        >
                          {copiedId === item.id ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                              <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="text-xs text-nr-body font-mono leading-relaxed bg-nr-code border border-nr-border rounded-xl p-3 max-h-32 overflow-y-auto whitespace-pre-wrap">
                      {item.prompt}
                    </div>

                    {item.attachmentsSpec.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-[10.5px] font-semibold text-nr-muted flex items-center gap-1">
                          <Paperclip className="w-3 h-3" />
                          Auto-Attached:
                        </span>
                        {item.attachmentsSpec.map((att, idx) => {
                          const isImg = att.kind.includes("png");
                          const isAud = att.kind.includes("wav");
                          const isCsv = att.kind === "csv";
                          return (
                            <span
                              key={idx}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono ${
                                isImg
                                  ? "bg-pink-50 dark:bg-pink-500/10 border-pink-200 dark:border-pink-500/30 text-pink-800 dark:text-pink-300"
                                  : isAud
                                  ? "bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/30 text-cyan-800 dark:text-cyan-300"
                                  : isCsv
                                  ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
                                  : "bg-nr-surface border-nr-strongBorder text-nr-accent"
                              }`}
                            >
                              {isImg ? (
                                <ImageIcon className="w-3 h-3" />
                              ) : isAud ? (
                                <Volume2 className="w-3 h-3" />
                              ) : isCsv ? (
                                <FileSpreadsheet className="w-3 h-3" />
                              ) : (
                                <FileText className="w-3 h-3" />
                              )}
                              <span>{att.label}</span>
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* ========================================================== */}
                  {/* SECTION 2: Expected Model & Pipeline Execution             */}
                  {/* ========================================================== */}
                  <div className="rounded-2xl bg-nr-subtle border border-nr-border p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-cyan-700 dark:text-cyan-400">
                        2. Expected Model &amp; Execution Pathway
                      </span>
                      <span className="text-[10.5px] font-mono text-nr-muted">
                        Level {item.expectedLevel} · {item.expectedTaskType} ·{" "}
                        <span className="text-nr-ink font-semibold">{item.expectedStrategy}</span>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.expectedPathway.map((step, i) => (
                        <React.Fragment key={i}>
                          <span className="px-2.5 py-1 rounded-lg bg-nr-surface border border-nr-border text-[11px] font-semibold text-nr-ink">
                            {step}
                          </span>
                          {i < item.expectedPathway.length - 1 && (
                            <ChevronRight className="w-3.5 h-3.5 text-nr-faint" />
                          )}
                        </React.Fragment>
                      ))}
                    </div>

                    <p className="text-xs text-nr-secondary leading-relaxed">{item.whySelected}</p>
                  </div>

                  {/* ========================================================== */}
                  {/* SECTION 3: Verification Checklist (For Judges)             */}
                  {/* ========================================================== */}
                  <div className="rounded-2xl bg-nr-subtle border border-nr-border p-4 space-y-2">
                    <div className="text-[10.5px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>3. How to Verify It Worked</span>
                    </div>

                    <div className="space-y-1.5">
                      {item.verificationChecklist.map((check, i) => (
                        <div key={i} className="flex items-start gap-2 text-xs text-nr-secondary">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                          <span>{check}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Card Footer CTA */}
                <div className="pt-1 flex items-center justify-between gap-3">
                  <span className="text-[11px] font-mono text-nr-muted">
                    Target: <strong className="text-nr-ink">{item.targetModelDisplay}</strong>
                  </span>
                  <Link
                    href={`/playground?preset=${item.id}`}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#ff6b00] to-[#ff9500] text-white font-bold text-xs shadow-[0_2px_14px_rgba(255,107,0,0.35)] hover:brightness-110 transition-all shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Test in Playground</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
