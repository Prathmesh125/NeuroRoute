"use client";

import React, { useCallback, useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  Cpu,
  Wrench,
  CheckCircle2,
  Shield,
  Zap,
  Terminal,
  FileSpreadsheet,
  FileText,
  Clock,
  Coins,
  Layers,
  Sparkles,
  RefreshCw,
  Play,
  Search,
  ArrowRight,
  ExternalLink,
  Activity,
  Check,
  Copy,
  X,
  Sliders,
  Flame,
  Database,
  AlertCircle,
  Filter,
  Code,
  Calculator,
  ChevronRight,
  Info,
} from "lucide-react";
import {
  fetchModels,
  fetchTools,
  fetchHealth,
  executeToolTest,
  resetModelBreaker,
  ModelRegistryItem,
  ToolRegistryItem,
  HealthCheckData,
} from "@/lib/api";
import { emitSyncEvent, useSyncSubscription } from "@/lib/syncBus";

export default function ModelsToolsPage() {
  const [activeTab, setActiveTab] = useState<"models" | "tools">("models");
  const [models, setModels] = useState<ModelRegistryItem[]>([]);
  const [tools, setTools] = useState<ToolRegistryItem[]>([]);
  const [health, setHealth] = useState<HealthCheckData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedProviderFilter, setSelectedProviderFilter] = useState<string>("all");
  const [selectedToolFilter, setSelectedToolFilter] = useState<string>("all");

  // Interactive Tool Test State
  const [testingTool, setTestingTool] = useState<ToolRegistryItem | null>(null);
  const [testInput, setTestInput] = useState<string>("");
  const [testResult, setTestResult] = useState<any | null>(null);
  const [isTesting, setIsTesting] = useState<boolean>(false);
  const [testLatency, setTestLatency] = useState<number | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const [mList, tList, hData] = await Promise.all([
        fetchModels(),
        fetchTools(),
        fetchHealth().catch(() => null),
      ]);
      setModels(mList);
      setTools(tList);
      setHealth(hData);
    } catch (err: any) {
      console.error("Failed to load models and tools:", err);
      setLoadError(err?.message || "Failed to load models and tools telemetry.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useSyncSubscription(["execution:completed", "breaker:reset", "benchmark:completed"], () => {
    loadData();
  });

  // Filtered models
  const filteredModels = useMemo(() => {
    if (selectedProviderFilter === "all") return models;
    return models.filter((m) => m.provider.toLowerCase() === selectedProviderFilter.toLowerCase());
  }, [models, selectedProviderFilter]);

  // Filtered tools
  const filteredTools = useMemo(() => {
    if (selectedToolFilter === "all") return tools;
    return tools.filter((t) => {
      const comp = (t.component_type || "").toUpperCase();
      const tid = (t.tool_id || "").toLowerCase();
      if (selectedToolFilter === "math") return tid.includes("calculator") || comp.includes("MATH");
      if (selectedToolFilter === "sandbox") return tid.includes("python") || comp.includes("SUBPROCESS");
      if (selectedToolFilter === "data") return tid.includes("csv") || tid.includes("rag") || tid.includes("vision") || tid.includes("audio");
      if (selectedToolFilter === "eval") return tid.includes("verifier") || comp.includes("EVALUATOR");
      return true;
    });
  }, [tools, selectedToolFilter]);

  // Launch interactive test drawer
  const handleOpenTestDrawer = (tool: ToolRegistryItem) => {
    setTestingTool(tool);
    setTestResult(null);
    setTestError(null);
    setTestLatency(null);

    // Populate sensible default inputs
    const tid = tool.tool_id;
    if (tid === "calculator") {
      setTestInput("100000 * (1 + 0.08)**3");
    } else if (tid === "python_sandbox") {
      setTestInput("numbers = [10, 25, 40, 85, 110]\nprint('Dataset count:', len(numbers))\nprint('Mean average:', sum(numbers) / len(numbers))\nprint('Max value:', max(numbers))");
    } else if (tid === "csv_analyzer") {
      setTestInput("department,budget,headcount\nEngineering,450000,32\nSales,320000,24\nMarketing,180000,12\nProduct,210000,15");
    } else if (tid === "rag_retrieval") {
      setTestInput("What is the cost reduction and latency speedup achieved by dynamic routing?");
    } else if (tid === "vision_analyzer") {
      setTestInput("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");
    } else if (tid === "audio_transcriber") {
      setTestInput("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=");
    } else if (tid === "verifier") {
      setTestInput("Compound interest on 100,000 at 8% for 3 years produces 125,971.20.");
    }
  };

  const handleRunToolTest = async () => {
    if (!testingTool) return;
    setIsTesting(true);
    setTestError(null);
    setTestResult(null);
    const start = performance.now();

    try {
      const tid = testingTool.tool_id;
      let payload: any = {};
      if (tid === "calculator") {
        payload = { expression: testInput };
      } else if (tid === "python_sandbox") {
        payload = { code: testInput };
      } else if (tid === "csv_analyzer") {
        payload = { csv_content: testInput };
      } else if (tid === "rag_retrieval") {
        payload = { query: testInput };
      } else if (tid === "vision_analyzer") {
        payload = { image_base64: testInput, filename: "test_image.png" };
      } else if (tid === "audio_transcriber") {
        payload = { audio_base64: testInput, filename: "test_audio.wav" };
      } else if (tid === "verifier") {
        payload = { statement: testInput };
      }

      const res = await executeToolTest(tid, payload);
      const elapsed = performance.now() - start;
      setTestLatency(Math.round(elapsed));
      setTestResult(res);
    } catch (err: any) {
      setTestError(err?.message || "Tool execution failed.");
    } finally {
      setIsTesting(false);
    }
  };

  // Provider counters
  const geminiCount = useMemo(() => models.filter((m) => m.provider === "google").length, [models]);
  const groqCount = useMemo(() => models.filter((m) => m.provider === "groq").length, [models]);

  return (
    <div className="space-y-8 pb-16">
      {/* Top Header & Refresh Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight">
              Component & Model Registry
            </h1>
            <span className="text-xs font-mono font-bold bg-[#ff7a00]/15 text-nr-accent px-3 py-1 rounded-full border border-[#ff7a00]/30 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-[#ff7a00]" />
              Live DB Synced
            </span>
          </div>
          <p className="text-sm text-nr-muted mt-1 font-medium">
            Dynamic catalog of registered LLM providers, hardware LPUs, and sandboxed computational engines.
          </p>
        </div>

        <div className="flex items-center gap-3 self-start lg:self-auto">
          <button
            onClick={loadData}
            disabled={isLoading}
            className="flex items-center gap-2 text-xs font-mono text-nr-muted hover:text-nr-ink bg-nr-surface hover:bg-nr-subtle px-3.5 py-2.5 rounded-2xl border border-nr-border transition-colors disabled:opacity-50"
            title="Refresh Live Component Registry"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-[#ff7a00]" : ""}`} />
            <span>Refresh</span>
          </button>

          <Link
            href="/playground"
            className="flex items-center gap-1.5 text-xs font-bold text-white bg-gradient-to-r from-[#ff7a00] to-[#ff9933] hover:brightness-110 px-4 py-2.5 rounded-2xl shadow-lg shadow-[#ff7a00]/20 transition-all"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Playground</span>
          </Link>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-900 dark:text-red-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <span className="truncate">{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-3 py-1 rounded-xl bg-red-100 hover:bg-red-200 dark:bg-red-500/20 dark:hover:bg-red-500/30 border border-red-300 dark:border-red-500/30 font-bold shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Provider Connectivity & System Status Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Google Gemini Status */}
        <div className="p-3.5 rounded-2xl bg-nr-surface border border-nr-border flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-700 dark:text-blue-400 flex items-center justify-center font-bold text-xs border border-blue-500/30">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-nr-ink">Google Gemini API</div>
              <div className="text-[11px] font-mono text-nr-muted">3 Frontier Tiers</div>
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 px-2.5 py-1 rounded-full border border-emerald-500/30">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
            Active
          </span>
        </div>

        {/* Groq LPU Status */}
        <div className="p-3.5 rounded-2xl bg-nr-surface border border-nr-border flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#ff7a00]/15 text-[#ff7a00] flex items-center justify-center font-bold text-xs border border-[#ff7a00]/30">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-nr-ink">Groq LPU Engine</div>
              <div className="text-[11px] font-mono text-nr-muted">2 Hardware LPUs</div>
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-nr-accent bg-[#ff7a00]/15 px-2.5 py-1 rounded-full border border-[#ff7a00]/30">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff7a00] animate-pulse" />
            Sub-150ms
          </span>
        </div>

        {/* Sandboxed Tools Status */}
        <div className="p-3.5 rounded-2xl bg-nr-surface border border-nr-border flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-700 dark:text-purple-400 flex items-center justify-center font-bold text-xs border border-purple-500/30">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-nr-ink">Deterministic Tools</div>
              <div className="text-[11px] font-mono text-nr-muted">{tools.length || 5} Active Engines</div>
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400 bg-purple-500/15 px-2.5 py-1 rounded-full border border-purple-500/30">
            0-Token
          </span>
        </div>

        {/* Database & Vector Store */}
        <div className="p-3.5 rounded-2xl bg-nr-surface border border-nr-border flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold text-xs border border-emerald-500/30">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-bold text-nr-ink">Supabase DB Sync</div>
              <div className="text-[11px] font-mono text-nr-muted">PostgreSQL Schema</div>
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 px-2.5 py-1 rounded-full border border-emerald-500/30">
            Synced
          </span>
        </div>
      </div>

      {/* Main Tab Bar & Filter Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-nr-border pb-4">
        {/* Primary Tabs */}
        <div className="flex items-center p-1 rounded-2xl bg-nr-surface border border-nr-border">
          <button
            onClick={() => setActiveTab("models")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "models"
                ? "bg-[#ff7a00] text-white shadow-lg shadow-[#ff7a00]/25"
                : "text-nr-muted hover:text-nr-ink"
            }`}
          >
            <Cpu className="w-4 h-4" />
            <span>AI Models ({models.length || 5})</span>
          </button>

          <button
            onClick={() => setActiveTab("tools")}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all ${
              activeTab === "tools"
                ? "bg-[#ff7a00] text-white shadow-lg shadow-[#ff7a00]/25"
                : "text-nr-muted hover:text-nr-ink"
            }`}
          >
            <Wrench className="w-4 h-4" />
            <span>Computational Tools ({tools.length || 5})</span>
          </button>
        </div>

        {/* Filter Chips based on Active Tab */}
        {activeTab === "models" ? (
          <div className="flex items-center gap-2 overflow-x-auto text-xs">
            <button
              onClick={() => setSelectedProviderFilter("all")}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                selectedProviderFilter === "all"
                  ? "bg-[#ff7a00]/15 border-[#ff7a00] text-nr-accent font-bold"
                  : "bg-nr-surface border-nr-border text-nr-muted hover:text-nr-ink"
              }`}
            >
              All Providers ({models.length || 5})
            </button>
            <button
              onClick={() => setSelectedProviderFilter("google")}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                selectedProviderFilter === "google"
                  ? "bg-blue-500/15 border-blue-500 text-blue-700 dark:text-blue-400 font-bold"
                  : "bg-nr-surface border-nr-border text-nr-muted hover:text-nr-ink"
              }`}
            >
              Google Gemini ({geminiCount || 3})
            </button>
            <button
              onClick={() => setSelectedProviderFilter("groq")}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                selectedProviderFilter === "groq"
                  ? "bg-amber-500/15 border-amber-500 text-amber-800 dark:text-amber-400 font-bold"
                  : "bg-nr-surface border-nr-border text-nr-muted hover:text-nr-ink"
              }`}
            >
              Groq LPU ({groqCount || 2})
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2 overflow-x-auto text-xs">
            <button
              onClick={() => setSelectedToolFilter("all")}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                selectedToolFilter === "all"
                  ? "bg-[#ff7a00]/15 border-[#ff7a00] text-nr-accent font-bold"
                  : "bg-nr-surface border-nr-border text-nr-muted hover:text-nr-ink"
              }`}
            >
              All Tools ({tools.length || 5})
            </button>
            <button
              onClick={() => setSelectedToolFilter("math")}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                selectedToolFilter === "math"
                  ? "bg-emerald-500/15 border-emerald-500 text-emerald-700 dark:text-emerald-400 font-bold"
                  : "bg-nr-surface border-nr-border text-nr-muted hover:text-nr-ink"
              }`}
            >
              Math (AST)
            </button>
            <button
              onClick={() => setSelectedToolFilter("sandbox")}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                selectedToolFilter === "sandbox"
                  ? "bg-purple-500/15 border-purple-500 text-purple-700 dark:text-purple-400 font-bold"
                  : "bg-nr-surface border-nr-border text-nr-muted hover:text-nr-ink"
              }`}
            >
              Python Subprocess
            </button>
            <button
              onClick={() => setSelectedToolFilter("data")}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                selectedToolFilter === "data"
                  ? "bg-blue-500/15 border-blue-500 text-blue-700 dark:text-blue-400 font-bold"
                  : "bg-nr-surface border-nr-border text-nr-muted hover:text-nr-ink"
              }`}
            >
              CSV & RAG
            </button>
            <button
              onClick={() => setSelectedToolFilter("eval")}
              className={`px-3 py-1.5 rounded-xl border transition-all ${
                selectedToolFilter === "eval"
                  ? "bg-amber-500/15 border-amber-500 text-amber-800 dark:text-amber-400 font-bold"
                  : "bg-nr-surface border-nr-border text-nr-muted hover:text-nr-ink"
              }`}
            >
              Grounding Verifier
            </button>
          </div>
        )}
      </div>

      {/* AI Models Tab Grid */}
      {activeTab === "models" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredModels.map((m) => {
            const isGroq = m.provider === "groq";
            const providerBadgeColor = isGroq
              ? "bg-[#ff7a00]/15 text-nr-accent border-[#ff7a00]/30"
              : "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30";

            return (
              <div
                key={m.model_id}
                className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl flex flex-col justify-between hover:border-[#ff7a00]/50 transition-all hover:shadow-xl dark:hover:shadow-2xl hover:shadow-[#ff7a00]/5"
              >
                <div>
                  {/* Top Badge Bar */}
                  <div className="flex items-center justify-between mb-3.5">
                    <div className="flex items-center gap-2">
                      <span className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${providerBadgeColor}`}>
                        {isGroq ? "Groq LPU" : "Google Gemini"}
                      </span>
                      <span className="text-[10px] font-mono uppercase text-nr-muted px-2 py-0.5 rounded-md bg-nr-subtle border border-nr-border">
                        Tier: {m.tier}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {m.circuit_state === "OPEN" ? (
                        <button
                          type="button"
                          onClick={async () => {
                            await resetModelBreaker(m.model_id).catch(() => {});
                            emitSyncEvent("breaker:reset", { model_id: m.model_id });
                            await loadData();
                          }}
                          className="flex items-center gap-1.5 text-[10px] font-bold text-rose-700 dark:text-rose-300 bg-rose-500/15 border border-rose-500/30 px-2 py-0.5 rounded-full hover:bg-rose-500/25 transition-colors"
                          title={m.open_reason || "Circuit OPEN — click to reset breaker"}
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500 dark:bg-rose-400" />
                          <span>OPEN ({m.cooldown_remaining_s || 0}s) • Reset</span>
                        </button>
                      ) : m.circuit_state === "HALF_OPEN" ? (
                        <span className="flex items-center gap-1 text-[10px] font-bold text-amber-800 dark:text-amber-300 bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-500 dark:bg-amber-400 animate-pulse" />
                          <span>HALF-OPEN</span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                          <span>CLOSED • {m.live_status || "Active"}</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="text-lg font-extrabold text-nr-ink tracking-wide">
                    {m.display_name}
                  </h3>
                  <div className="text-[11px] font-mono text-nr-muted mt-0.5 truncate">
                    {m.model_id}
                  </div>
                  <p className="text-xs text-nr-muted mt-2.5 leading-relaxed min-h-[40px]">
                    {m.description}
                  </p>
                </div>

                <div className="mt-6 pt-4 border-t border-nr-subtleBorder space-y-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-nr-muted">Input Rate:</span>
                    <span className="text-nr-ink font-mono font-bold">
                      ${m.input_cost_per_million.toFixed(3)} / 1M
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-nr-muted">Output Rate:</span>
                    <span className="text-nr-ink font-mono font-bold">
                      ${m.output_cost_per_million.toFixed(2)} / 1M
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-nr-muted">Context Window:</span>
                    <span className="text-amber-700 dark:text-amber-400 font-mono font-bold">
                      {m.context_window >= 1000000
                        ? `${(m.context_window / 1000000).toFixed(0)}M tokens`
                        : `${Math.round(m.context_window / 1000)}K tokens`}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-nr-muted">Measured Latency:</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-mono font-bold flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {m.p95_latency_ms
                        ? `${Math.round(m.p95_latency_ms)}ms P95`
                        : m.avg_latency_ms
                        ? `${Math.round(m.avg_latency_ms)}ms P50`
                        : "140ms P50"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-nr-muted">Quota / Breaker Telemetry:</span>
                    <span className="text-nr-secondary font-mono font-bold">
                      {m.rpm_1m ?? 0} RPM · {m.rpd_count ?? 0} RPD
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-nr-muted">Recorded Queries:</span>
                    <span className="text-nr-secondary font-mono font-bold">
                      {m.total_calls !== undefined ? `${m.total_calls} queries` : "0 queries"}
                    </span>
                  </div>

                  <div className="pt-2 flex flex-wrap gap-1.5">
                    {m.capabilities.map((c) => (
                      <span
                        key={c}
                        className="text-[10px] font-semibold text-nr-muted bg-nr-subtle px-2 py-0.5 rounded-md border border-nr-border"
                      >
                        {c.replace(/_/g, " ")}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Computational Tools Tab Grid */}
      {activeTab === "tools" && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredTools.map((t) => {
            const comp = (t.component_type || "").toUpperCase();
            let badgeStyle = "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30";
            if (comp.includes("SUBPROCESS") || t.tool_id === "python_sandbox") {
              badgeStyle = "bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30";
            } else if (comp.includes("PANDAS") || t.tool_id === "csv_analyzer") {
              badgeStyle = "bg-teal-500/15 text-teal-700 dark:text-teal-400 border-teal-500/30";
            } else if (comp.includes("PGVECTOR") || t.tool_id === "rag_retrieval") {
              badgeStyle = "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30";
            } else if (comp.includes("EVALUATOR") || t.tool_id === "verifier") {
              badgeStyle = "bg-amber-500/15 text-amber-800 dark:text-amber-400 border-amber-500/30";
            }

            return (
              <div
                key={t.tool_id}
                className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl flex flex-col justify-between hover:border-nr-strongBorder transition-all"
              >
                <div>
                  <div className="flex items-center justify-between mb-3.5">
                    <span className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${badgeStyle}`}>
                      {t.component_type || "TOOL"}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[#ff7a00]" />
                        {t.avg_latency_ms !== undefined && t.avg_latency_ms !== null
                          ? `${t.avg_latency_ms < 1 ? t.avg_latency_ms : Math.round(t.avg_latency_ms)}ms`
                          : `${t.estimated_latency_ms}ms`}
                      </span>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]" />
                    </div>
                  </div>

                  <h3 className="text-lg font-extrabold text-nr-ink tracking-wide">
                    {t.name}
                  </h3>
                  <div className="text-[11px] font-mono text-nr-muted mt-0.5">
                    ID: {t.tool_id}
                  </div>
                  <p className="text-xs text-nr-muted mt-2 leading-relaxed min-h-[38px]">
                    {t.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-nr-subtleBorder space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-nr-muted">Token Offload Cost:</span>
                    <span className="text-emerald-700 dark:text-emerald-400 font-mono font-bold">
                      $0.00 (0 tokens)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-nr-muted">Recorded Invocations:</span>
                    <span className="text-nr-ink font-mono font-bold">
                      {t.call_count !== undefined ? `${t.call_count} executions` : "0 executions"}
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] text-nr-muted block font-bold uppercase tracking-wider mb-1">
                      Safety & Isolation Constraints:
                    </span>
                    <div className="p-2.5 rounded-xl bg-nr-subtle border border-nr-border text-[11px] font-mono text-nr-secondary leading-relaxed">
                      {t.safety_rules || "Strict isolation and memory limits."}
                    </div>
                  </div>

                  <div className="pt-2 flex items-center justify-between">
                    <div className="flex flex-wrap gap-1 max-w-[190px]">
                      {t.capabilities.slice(0, 3).map((c) => (
                        <span
                          key={c}
                          className="text-[9px] font-mono font-semibold text-nr-muted bg-nr-subtle px-1.5 py-0.5 rounded border border-nr-border"
                        >
                          {c.replace(/_/g, " ")}
                        </span>
                      ))}
                    </div>

                    <button
                      onClick={() => handleOpenTestDrawer(t)}
                      className="flex items-center gap-1.5 text-xs font-bold text-white bg-[#ff7a00] hover:bg-[#ff9933] px-3.5 py-2 rounded-xl transition-all shadow-md shadow-[#ff7a00]/20"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      <span>Test Tool</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Tool Test Slide-Over Drawer */}
      {testingTool && (
        <div className="fixed inset-0 bg-black/45 dark:bg-black/60 backdrop-blur-sm z-50 flex justify-end animate-in fade-in duration-200">
          <div className="w-full sm:w-[500px] h-full bg-nr-surface border-l border-nr-border p-6 shadow-2xl flex flex-col justify-between overflow-y-auto animate-in slide-in-from-right duration-200">
            <div className="space-y-4">
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-nr-border pb-4">
                <div className="flex items-center gap-2.5">
                  <Wrench className="w-5 h-5 text-[#ff7a00]" />
                  <div>
                    <div className="text-sm font-bold text-nr-ink">Interactive Tool Sandbox</div>
                    <div className="text-[11px] font-mono text-nr-muted">
                      Testing: {testingTool.name} ({testingTool.tool_id})
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setTestingTool(null)}
                  className="p-1.5 rounded-xl text-nr-muted hover:text-nr-ink hover:bg-nr-subtle transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Input Configuration */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold uppercase tracking-wider text-nr-muted">
                    Test Input / Expression
                  </label>
                  <span className="text-[10px] font-mono text-nr-accent">
                    {testingTool.tool_id === "calculator"
                      ? "AST Mathematical Formula"
                      : testingTool.tool_id === "python_sandbox"
                      ? "Python Script"
                      : testingTool.tool_id === "csv_analyzer"
                      ? "CSV Tabular Text"
                      : "Query Text"}
                  </span>
                </div>
                <textarea
                  value={testInput}
                  onChange={(e) => setTestInput(e.target.value)}
                  rows={testingTool.tool_id === "python_sandbox" || testingTool.tool_id === "csv_analyzer" ? 7 : 3}
                  className="w-full rounded-2xl bg-nr-subtle border border-nr-border p-3 text-xs font-mono text-nr-ink placeholder:text-nr-faint focus:outline-none focus:border-[#ff7a00]"
                />
              </div>

              {/* Execute Button */}
              <button
                onClick={handleRunToolTest}
                disabled={isTesting || !testInput.trim()}
                className="w-full flex items-center justify-center gap-2 text-xs font-bold text-white bg-gradient-to-r from-[#ff7a00] to-[#ff9933] hover:brightness-110 py-3 rounded-2xl shadow-lg shadow-[#ff7a00]/25 transition-all disabled:opacity-50"
              >
                {isTesting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Executing Inside Sandbox...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    <span>Run Sandbox Test</span>
                  </>
                )}
              </button>

              {/* Execution Error */}
              {testError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 text-xs text-rose-700 dark:text-rose-400 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4" />
                    Execution Failed
                  </div>
                  <div className="font-mono text-[11px]">{testError}</div>
                </div>
              )}

              {/* Execution Result */}
              {testResult && (
                <div className="space-y-2 pt-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold uppercase tracking-wider text-nr-ink">Execution Result</span>
                    {testLatency !== null && (
                      <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        Elapsed: {testLatency}ms
                      </span>
                    )}
                  </div>
                  <pre className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border text-xs font-mono text-emerald-700 dark:text-emerald-400 max-h-72 overflow-y-auto whitespace-pre-wrap break-words">
                    {typeof testResult === "string"
                      ? testResult
                      : JSON.stringify(testResult, null, 2)}
                  </pre>
                </div>
              )}
            </div>

            {/* Drawer Footer */}
            <div className="pt-4 border-t border-nr-border flex items-center justify-between text-xs text-nr-muted">
              <span>Offloaded deterministic execution</span>
              <button
                onClick={() => setTestingTool(null)}
                className="hover:text-nr-ink"
              >
                Close Drawer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
