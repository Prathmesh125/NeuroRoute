"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Binary,
  BrainCircuit,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Cpu,
  Sparkles,
  Upload,
  Workflow,
  Zap,
} from "lucide-react";
import type { ExecutionResponse } from "@/lib/api";
import type { StreamEvent } from "@/hooks/useExecutionStream";
import { RoutingRationaleCard } from "./RoutingRationaleCard";
import type {
  ActiveComponentsSummary,
  RoutingRationale,
  SpecificActiveModels,
} from "./routingUtils";
import { useTheme } from "@/context/ThemeContext";

interface ExecutionFlowPanelProps {
  isFlowCollapsed: boolean;
  onToggleFlow: () => void;
  loading: boolean;
  animatingStage: number;
  result: ExecutionResponse | null;
  activeInspectionPillar: "gemini" | "groq" | "tools";
  setActiveInspectionPillar: (pillar: "gemini" | "groq" | "tools") => void;
  activeComponents: ActiveComponentsSummary;
  specificModels: SpecificActiveModels;
  rationale: RoutingRationale;
  events: StreamEvent[];
  isStreaming: boolean;
}

export function ExecutionFlowPanel({
  isFlowCollapsed,
  onToggleFlow,
  loading,
  animatingStage,
  result,
  activeInspectionPillar,
  setActiveInspectionPillar,
  activeComponents,
  specificModels,
  rationale,
  events,
  isStreaming,
}: ExecutionFlowPanelProps) {
  const [showSseStream, setShowSseStream] = useState(false);
  const { isDark } = useTheme();
  const inactiveStroke = isDark ? "#2d3039" : "#cdc6b8";

  const { isGemini, isGroq, isTools, toolName } = activeComponents;
  const { groqModel, geminiModel, activeTool } = specificModels;

  const isFailed = result?.status === "FAILED";
  const isHalted = Boolean(result?.status?.startsWith("TERMINATED"));

  return (
    <div
      id="execution-flow-panel"
      aria-hidden={isFlowCollapsed}
      className={`w-full relative transition-all duration-300 ease-in-out shrink-0 ${isFlowCollapsed
        ? "hidden lg:block lg:w-0 lg:ml-0 lg:h-0 lg:opacity-0 lg:overflow-hidden lg:pointer-events-none"
        : "lg:w-[41.666667%] lg:ml-6 lg:opacity-100 space-y-4"
        }`}
    >
      {!isFlowCollapsed && (
        <button
          type="button"
          onClick={onToggleFlow}
          aria-expanded={true}
          aria-controls="execution-flow-panel"
          aria-label="Collapse Live Execution and Routing Flow"
          title="Collapse Execution Flow (Expand Chat to Full Width)"
          className="hidden lg:flex absolute -left-3.5 top-6 z-20 w-7 h-11 rounded-full bg-nr-surface hover:bg-nr-elevated border border-nr-strongBorder hover:border-[#ff7a00]/70 text-nr-secondary hover:text-nr-ink shadow-md dark:shadow-[0_4px_16px_rgba(0,0,0,0.55)] items-center justify-center transition-all cursor-pointer group"
        >
          <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
        </button>
      )}

      <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-5 sm:p-6 shadow-sm dark:shadow-2xl space-y-5 relative overflow-hidden">
        <div className="flex items-center justify-between pb-3 border-b border-nr-subtleBorder">
          <div className="flex items-center gap-2">
            <Workflow className="w-4 h-4 text-[#ff7a00]" />
            <h3 className="text-sm font-bold text-nr-ink tracking-wide">
              Live Execution & Routing Flow
            </h3>
          </div>
          <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-nr-subtle text-nr-secondary border border-nr-strongBorder">
            <span
              className={`w-1.5 h-1.5 rounded-full ${loading
                ? "bg-[#ff7a00] animate-ping"
                : isFailed
                  ? "bg-rose-500"
                  : isHalted
                    ? "bg-amber-500"
                    : result
                      ? "bg-emerald-500"
                      : "bg-nr-faint"
                }`}
            />
            {loading
              ? `Stage ${animatingStage}: Running`
              : isFailed
                ? "Failed"
                : isHalted
                  ? "Halted"
                  : result
                    ? "Completed"
                    : "Standby"}
          </span>
        </div>

        <div className="space-y-3 relative">
          {/* Stage 1: Input Intake */}
          <div
            className={`p-3.5 rounded-2xl border transition-all ${animatingStage >= 1
              ? "bg-nr-surface dark:bg-[#111216] border-[#ff7a00]/60 shadow-[0_0_15px_rgba(255,122,0,0.12)]"
              : "bg-nr-subtle border-nr-border"
              }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${animatingStage >= 1
                    ? "bg-nr-elevated border-[#ff7a00]/50 text-[#ff7a00]"
                    : "bg-nr-surface border-nr-strongBorder text-nr-faint"
                    }`}
                >
                  <Upload className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-nr-ink">1. Input Intake & Parsing</div>
                  <div className="text-[11px] text-nr-muted">
                    Prompt payload validated & attachments parsed
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${animatingStage >= 1
                  ? "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/20"
                  : "text-nr-faint bg-nr-surface border-nr-strongBorder"
                  }`}
              >
                {animatingStage >= 1 ? "Parsed" : "Standby"}
              </span>
            </div>
          </div>

          <div className="flex justify-center py-0.5">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <line
                x1="12"
                y1="0"
                x2="12"
                y2="24"
                stroke={animatingStage >= 2 ? "#ff7a00" : inactiveStroke}
                strokeWidth="2.5"
                className={loading && animatingStage === 1 ? "animate-flow-beam-orange" : ""}
              />
              <polygon points="9,18 12,24 15,18" fill={animatingStage >= 2 ? "#ff7a00" : inactiveStroke} />
            </svg>
          </div>

          {/* Stage 2: Analyzing */}
          <div
            className={`p-3.5 rounded-2xl border transition-all ${animatingStage >= 2
              ? "bg-nr-surface dark:bg-[#111216] border-cyan-500/60 dark:border-cyan-400/60 shadow-[0_0_15px_rgba(6,182,212,0.12)]"
              : "bg-nr-subtle border-nr-border"
              }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${animatingStage >= 2
                    ? "bg-cyan-50 dark:bg-[#131d24] border-cyan-300 dark:border-cyan-500/40 text-cyan-700 dark:text-cyan-400"
                    : "bg-nr-surface border-nr-strongBorder text-nr-faint"
                    }`}
                >
                  <Cpu className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-nr-ink">2. Analyzing & Heuristics</div>
                  <div className="text-[11px] text-nr-muted">
                    {result
                      ? `Classified: Level ${result.complexity_level} (${result.task_type || "Factual"})`
                      : animatingStage >= 2
                        ? "Extracting AST features, syntax & complexity scale"
                        : "Awaiting incoming request payload"}
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${animatingStage >= 2
                  ? "text-cyan-700 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/20"
                  : "text-nr-faint bg-nr-surface border-nr-strongBorder"
                  }`}
              >
                {result
                  ? `Score ${result.complexity_score.toFixed(2)}`
                  : animatingStage >= 2
                    ? "Analyzing..."
                    : "Standby"}
              </span>
            </div>
          </div>

          <div className="flex justify-center py-0.5">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
              <line
                x1="12"
                y1="0"
                x2="12"
                y2="24"
                stroke={animatingStage >= 3 ? "#ff7a00" : inactiveStroke}
                strokeWidth="2.5"
                className={loading && animatingStage === 2 ? "animate-flow-beam-orange" : ""}
              />
              <polygon points="9,18 12,24 15,18" fill={animatingStage >= 3 ? "#ff7a00" : inactiveStroke} />
            </svg>
          </div>

          {/* Stage 3: Thinking */}
          <div
            className={`p-3.5 rounded-2xl border transition-all ${animatingStage >= 3
              ? "bg-nr-surface dark:bg-[#111216] border-[#ff7a00]/70 shadow-[0_0_20px_rgba(255,122,0,0.16)]"
              : "bg-nr-subtle border-nr-border"
              }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div
                  className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${animatingStage >= 3
                    ? "bg-nr-elevated border-[#ff7a00]/50 text-nr-accent"
                    : "bg-nr-surface border-nr-strongBorder text-nr-faint"
                    }`}
                >
                  <BrainCircuit className="w-3.5 h-3.5" />
                </div>
                <div>
                  <div className="text-xs font-bold text-nr-ink">
                    3. Thinking: Adaptive Routing Decision
                  </div>
                  <div className="text-[11px] text-nr-muted">
                    Evaluating SLA constraints, cost budget & provider assignment
                  </div>
                </div>
              </div>
              <span
                className={`text-[10px] font-mono px-2 py-0.5 rounded-md border font-bold ${animatingStage >= 3
                  ? "text-nr-accent bg-[#ff7a00]/10 border-[#ff7a00]/30"
                  : "text-nr-faint bg-nr-surface border-nr-strongBorder"
                  }`}
              >
                LangGraph DAG
              </span>
            </div>
          </div>

          {/* Branching SVG Tree */}
          <div className="w-full flex justify-center py-1">
            <svg width="100%" height="36" viewBox="0 0 360 36" fill="none" className="overflow-visible">
              <line
                x1="180"
                y1="0"
                x2="180"
                y2="14"
                stroke={animatingStage >= 3 ? "#ff7a00" : inactiveStroke}
                strokeWidth="2.5"
                className={loading ? "animate-flow-beam-orange" : ""}
              />
              <line x1="60" y1="14" x2="300" y2="14" stroke={animatingStage >= 3 ? "#ff7a00" : inactiveStroke} strokeWidth="2" />
              <path
                d="M 180 14 L 60 14 L 60 36"
                stroke={
                  isGemini && animatingStage === 4
                    ? "#ff7a00"
                    : loading && animatingStage >= 3
                      ? "#ff7a00"
                      : inactiveStroke
                }
                strokeWidth={isGemini && animatingStage === 4 ? "3" : "2"}
                fill="none"
                className={
                  loading && animatingStage >= 3
                    ? "animate-flow-beam-orange"
                    : isGemini && animatingStage === 4
                      ? "animate-flow-beam-orange"
                      : ""
                }
              />
              <path
                d="M 180 14 L 180 36"
                stroke={
                  isGroq && animatingStage === 4
                    ? "#06b6d4"
                    : loading && animatingStage >= 3
                      ? "#06b6d4"
                      : inactiveStroke
                }
                strokeWidth={isGroq && animatingStage === 4 ? "3" : "2"}
                fill="none"
                className={
                  loading && animatingStage >= 3
                    ? "animate-flow-beam-cyan"
                    : isGroq && animatingStage === 4
                      ? "animate-flow-beam-cyan"
                      : ""
                }
              />
              <path
                d="M 180 14 L 300 14 L 300 36"
                stroke={
                  isTools && animatingStage === 4
                    ? "#10b981"
                    : loading && animatingStage >= 3
                      ? "#10b981"
                      : inactiveStroke
                }
                strokeWidth={isTools && animatingStage === 4 ? "3" : "2"}
                fill="none"
                className={
                  loading && animatingStage >= 3
                    ? "animate-flow-beam-emerald"
                    : isTools && animatingStage === 4
                      ? "animate-flow-beam-emerald"
                      : ""
                }
              />
            </svg>
          </div>

          {/* 3 Candidate Pillars */}
          <div className="grid grid-cols-3 gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setActiveInspectionPillar("gemini")}
              className={`p-3 rounded-2xl border flex flex-col justify-between transition-all text-left relative ${isGemini && animatingStage === 4
                ? "bg-amber-50 dark:bg-[#16171f] border-[#ff7a00] shadow-[0_0_20px_rgba(255,122,0,0.22)] animate-pulse-glow-amber"
                : activeInspectionPillar === "gemini"
                  ? "bg-nr-surface dark:bg-[#14151b] border-[#ff7a00]/45"
                  : "bg-nr-subtle border-nr-border opacity-75 hover:opacity-100"
                }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Sparkles className={`w-4 h-4 ${isGemini && animatingStage === 4 ? "text-[#ff7a00]" : "text-nr-muted"}`} />
                  <span
                    className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${isGemini && animatingStage === 4
                      ? "bg-[#ff7a00] text-white"
                      : loading && animatingStage >= 3
                        ? "bg-nr-elevated text-nr-secondary"
                        : "bg-nr-surface text-nr-faint border border-nr-subtleBorder"
                      }`}
                  >
                    {isGemini && animatingStage === 4
                      ? isFailed
                        ? "Failed"
                        : result?.fallback_triggered
                          ? "Failover Route"
                          : "Active Route"
                      : loading && animatingStage >= 3
                        ? "Evaluating"
                        : "Bypassed"}
                  </span>
                </div>
                <div className="text-xs font-bold text-nr-ink mt-1">Google Gemini</div>
                <div className="text-[10px] text-nr-accent font-mono leading-tight mt-0.5">
                  {geminiModel || "3 Frontier Models"}
                </div>
              </div>
              <div className="text-[9.5px] text-nr-muted mt-2 font-medium flex items-center justify-between">
                <span>Deep Reasoning</span>
                <span className="text-[9px] text-[#ff7a00]">View ▾</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveInspectionPillar("groq")}
              className={`p-3 rounded-2xl border flex flex-col justify-between transition-all text-left relative ${isGroq && animatingStage === 4
                ? "bg-cyan-50 dark:bg-[#0c1820] border-cyan-500 dark:border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.22)] animate-pulse-glow-cyan"
                : activeInspectionPillar === "groq"
                  ? "bg-cyan-50/50 dark:bg-[#0e161c] border-cyan-500/40"
                  : "bg-nr-subtle border-nr-border opacity-75 hover:opacity-100"
                }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Zap className={`w-4 h-4 ${isGroq && animatingStage === 4 ? "text-cyan-600 dark:text-cyan-400" : "text-nr-muted"}`} />
                  <span
                    className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${isGroq && animatingStage === 4
                      ? "bg-cyan-600 dark:bg-cyan-500 text-white dark:text-black font-extrabold"
                      : loading && animatingStage >= 3
                        ? "bg-nr-elevated text-nr-secondary"
                        : "bg-nr-surface text-nr-faint border border-nr-subtleBorder"
                      }`}
                  >
                    {isGroq && animatingStage === 4
                      ? "Active Route"
                      : loading && animatingStage >= 3
                        ? "Evaluating"
                        : "Bypassed"}
                  </span>
                </div>
                <div className="text-xs font-bold text-nr-ink mt-1">Groq LPU</div>
                <div className="text-[10px] text-cyan-700 dark:text-cyan-400 font-mono leading-tight mt-0.5">
                  {groqModel || "2 LPU Models"}
                </div>
              </div>
              <div className="text-[9.5px] text-nr-muted mt-2 font-medium flex items-center justify-between">
                <span>Sub-150ms Speed</span>
                <span className="text-[9px] text-cyan-600 dark:text-cyan-400">View ▾</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveInspectionPillar("tools")}
              className={`p-3 rounded-2xl border flex flex-col justify-between transition-all text-left relative ${isTools && animatingStage === 4
                ? "bg-emerald-50 dark:bg-[#0d1a16] border-emerald-500 dark:border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.22)] animate-pulse-glow-emerald"
                : activeInspectionPillar === "tools"
                  ? "bg-emerald-50/50 dark:bg-[#0e1714] border-emerald-500/40"
                  : "bg-nr-subtle border-nr-border opacity-75 hover:opacity-100"
                }`}
            >
              <div>
                <div className="flex items-center justify-between mb-1">
                  <Binary className={`w-4 h-4 ${isTools && animatingStage === 4 ? "text-emerald-600 dark:text-emerald-400" : "text-nr-muted"}`} />
                  <span
                    className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${isTools && animatingStage === 4
                      ? "bg-emerald-600 dark:bg-emerald-500 text-white dark:text-black font-extrabold"
                      : loading && animatingStage >= 3
                        ? "bg-nr-elevated text-nr-secondary"
                        : "bg-nr-surface text-nr-faint border border-nr-subtleBorder"
                      }`}
                  >
                    {isTools && animatingStage === 4
                      ? "Active Tool"
                      : loading && animatingStage >= 3
                        ? "Evaluating"
                        : "Bypassed"}
                  </span>
                </div>
                <div className="text-xs font-bold text-nr-ink mt-1">Internal Tools</div>
                <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-mono leading-tight mt-0.5">
                  {toolName || "6 Native Tools"}
                </div>
              </div>
              <div className="text-[9.5px] text-nr-muted mt-2 font-medium flex items-center justify-between">
                <span>0-Token Offload</span>
                <span className="text-[9px] text-emerald-600 dark:text-emerald-400">View ▾</span>
              </div>
            </button>
          </div>

          {/* Expanded Sub-Model & Tool Cards */}
          <div className="rounded-2xl bg-nr-subtle dark:bg-[#0e0f13] border border-nr-border p-3 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-bold text-nr-muted pb-1 border-b border-nr-subtleBorder">
              <span className="uppercase tracking-wider flex items-center gap-1.5">
                {activeInspectionPillar === "groq" ? (
                  <>
                    <Zap className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                    <span className="text-nr-ink">Groq LPU Engine Models</span>
                  </>
                ) : activeInspectionPillar === "gemini" ? (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-[#ff7a00]" />
                    <span className="text-nr-ink">Google Gemini Models</span>
                  </>
                ) : (
                  <>
                    <Binary className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-nr-ink">Internal Computational Tools</span>
                  </>
                )}
              </span>
              <span className="text-[10px] text-nr-faint">
                {activeInspectionPillar === "groq"
                  ? "2 Models Available"
                  : activeInspectionPillar === "gemini"
                    ? "3 Models Available"
                    : "6 Native Tools Available"}
              </span>
            </div>

            {activeInspectionPillar === "groq" && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {[
                  { id: "openai/gpt-oss-20b", label: "GPT-OSS 20B", note: "sub-150ms latency", cost: "$0.075 / 1M" },
                  { id: "openai/gpt-oss-120b", label: "GPT-OSS 120B", note: "~250ms reasoning", cost: "$0.150 / 1M" },
                ].map((m) => {
                  const selected = groqModel === m.id && animatingStage === 4;

                  return (
                    <div
                      key={m.id}
                      className={`p-2.5 rounded-xl border transition-all ${selected
                        ? "bg-cyan-50 dark:bg-[#0b161c] border-cyan-500 dark:border-cyan-400/80 shadow-[0_0_12px_rgba(6,182,212,0.2)]"
                        : "bg-nr-surface dark:bg-[#111216] border-nr-border opacity-85"
                        }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-nr-ink">{m.label}</span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${selected ? "bg-cyan-600 dark:bg-cyan-500 text-white dark:text-black font-extrabold" : "bg-nr-subtle text-nr-faint"
                            }`}
                        >
                          {selected ? "Selected" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[10px] text-nr-muted mt-1 font-mono">{m.id}</div>
                      <div className="text-[10px] text-cyan-700 dark:text-cyan-400 mt-1.5 flex items-center justify-between">
                        <span>{m.note}</span>
                        <span>{m.cost}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {activeInspectionPillar === "gemini" && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {[
                  {
                    title: "Flash-Lite",
                    id: "gemini-3.5-flash-lite",
                    desc: "1M Context • Fast",
                    active:
                      (geminiModel === "gemini-3.5-flash-lite" ||
                        geminiModel === "gemini-3.1-flash-lite" ||
                        Boolean(geminiModel?.includes("lite"))) &&
                      isGemini &&
                      animatingStage === 4,
                  },
                  {
                    title: "Gemini 3.5 Flash",
                    id: "gemini-3.5-flash",
                    desc: "Reasoning & RAG",
                    active:
                      geminiModel === "gemini-3.5-flash" &&
                      !geminiModel?.includes("lite") &&
                      isGemini &&
                      animatingStage === 4,
                  },
                  {
                    title: "Gemini Advanced",
                    id: "gemini-3.6-flash",
                    desc: "Frontier Reasoning",
                    active:
                      (geminiModel === "gemini-3.6-flash" ||
                        geminiModel === "gemini-pro-latest" ||
                        geminiModel === "gemini-pro") &&
                      isGemini &&
                      animatingStage === 4,
                  },
                ].map((m) => (
                  <div
                    key={m.id}
                    className={`p-2 rounded-xl border transition-all ${m.active
                      ? "bg-amber-50 dark:bg-[#17141f] border-[#ff7a00] shadow-[0_0_12px_rgba(255,122,0,0.2)]"
                      : "bg-nr-surface dark:bg-[#111216] border-nr-border opacity-85"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-nr-ink truncate">{m.title}</span>
                      <span
                        className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${m.active ? "bg-[#ff7a00] text-white" : "bg-nr-subtle text-nr-faint"
                          }`}
                      >
                        {m.active ? "Active" : "Standby"}
                      </span>
                    </div>
                    <div className="text-[9px] text-nr-muted mt-1 font-mono truncate">{m.id}</div>
                    <div className="text-[9.5px] text-nr-accent mt-1">{m.desc}</div>
                  </div>
                ))}
              </div>
            )}

            {activeInspectionPillar === "tools" && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                {[
                  {
                    key: "calculator",
                    title: "AST Calculator",
                    desc: "Deterministic Math • 0 Tokens",
                    tone: "emerald",
                    executed: activeTool === "calculator" && animatingStage === 4,
                  },
                  {
                    key: "python_sandbox",
                    title: "Python Sandbox",
                    desc: "Isolated Subprocess Runtime",
                    tone: "emerald",
                    executed: activeTool === "python_sandbox" && animatingStage === 4,
                  },
                  {
                    key: "csv_analyzer",
                    title: "CSV Analyzer",
                    desc: "Tabular Stats & Schemas",
                    tone: "emerald",
                    executed: activeTool === "csv_analyzer" && animatingStage === 4,
                  },
                  {
                    key: "rag_retrieval",
                    title: "RAG Retrieval",
                    desc: "Vector Passages & Citations",
                    tone: "emerald",
                    executed: activeTool === "rag_retrieval" && animatingStage === 4,
                  },
                  {
                    key: "vision_analyzer",
                    title: "Vision Analyzer",
                    desc: "Image OCR & Resolution Triage",
                    tone: "pink",
                    executed:
                      (activeTool === "vision_analyzer" ||
                        Boolean(result?.selected_components?.includes("vision_analyzer"))) &&
                      animatingStage === 4,
                  },
                  {
                    key: "audio_transcriber",
                    title: "Audio Transcriber",
                    desc: "Whisper STT & Acoustic Router",
                    tone: "cyan",
                    executed:
                      (activeTool === "audio_transcriber" ||
                        Boolean(result?.selected_components?.includes("audio_transcriber"))) &&
                      animatingStage === 4,
                  },
                ].map((t) => (
                  <div
                    key={t.key}
                    className={`p-2 rounded-xl border transition-all ${t.executed
                      ? t.tone === "pink"
                        ? "bg-pink-50 dark:bg-[#1a1019] border-pink-500 dark:border-pink-400 shadow-[0_0_12px_rgba(236,72,153,0.2)]"
                        : t.tone === "cyan"
                          ? "bg-cyan-50 dark:bg-[#0c1820] border-cyan-500 dark:border-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.2)]"
                          : "bg-emerald-50 dark:bg-[#0b1812] border-emerald-500 dark:border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.2)]"
                      : "bg-nr-surface dark:bg-[#111216] border-nr-border opacity-85"
                      }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-nr-ink">{t.title}</span>
                      <span
                        className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${t.executed
                          ? t.tone === "pink"
                            ? "bg-pink-600 dark:bg-pink-500 text-white font-extrabold"
                            : t.tone === "cyan"
                              ? "bg-cyan-600 dark:bg-cyan-500 text-white dark:text-black font-extrabold"
                              : "bg-emerald-600 dark:bg-emerald-500 text-white dark:text-black font-extrabold"
                          : "bg-nr-subtle text-nr-faint"
                          }`}
                      >
                        {t.executed ? "Executed" : "Standby"}
                      </span>
                    </div>
                    <div
                      className={`text-[9.5px] mt-1 ${t.tone === "pink"
                        ? "text-pink-700 dark:text-pink-400"
                        : t.tone === "cyan"
                          ? "text-cyan-700 dark:text-cyan-400"
                          : "text-emerald-700 dark:text-emerald-400"
                        }`}
                    >
                      {t.desc}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <RoutingRationaleCard result={result} rationale={rationale} />

        {result && (
          <Link
            href={`/graphs?id=${result.execution_id}`}
            className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-nr-subtle hover:bg-nr-elevated border border-nr-strongBorder text-nr-ink text-xs font-bold transition-all shadow-sm group"
          >
            <Workflow className="w-4 h-4 text-[#ff7a00] group-hover:rotate-12 transition-transform" />
            <span>Inspect React Flow DAG Topology</span>
            <ArrowRight className="w-3.5 h-3.5 ml-auto text-nr-muted group-hover:translate-x-1 transition-transform" />
          </Link>
        )}

        {events.length > 0 && (
          <div className="rounded-2xl bg-nr-subtle border border-nr-border overflow-hidden">
            <button
              type="button"
              onClick={() => setShowSseStream(!showSseStream)}
              className="w-full flex items-center justify-between p-3 text-xs font-bold text-nr-secondary hover:text-nr-ink transition-colors"
            >
              <div className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${isStreaming ? "bg-[#ff7a00] animate-pulse" : "bg-emerald-500"}`} />
                <span>Live SSE Stream ({events.length} events)</span>
              </div>
              {showSseStream ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>

            {showSseStream && (
              <div className="p-3 border-t border-nr-subtleBorder space-y-1.5 max-h-40 overflow-y-auto font-mono text-[11px]">
                {events.map((ev, idx) => (
                  <div
                    key={idx}
                    className="p-1.5 rounded-lg bg-nr-surface border border-nr-subtleBorder flex items-center justify-between"
                  >
                    <span className="text-nr-accent font-bold">[{ev.event_type}]</span>
                    <span className="text-[10px] text-nr-faint">
                      {new Date(ev.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
