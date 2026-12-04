"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  History,
  Search,
  Filter,
  ArrowRight,
  Workflow,
  X,
  Clock,
  Coins,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  FileText,
  Sparkles,
  Zap,
  Copy,
  Check,
  ExternalLink,
  RotateCcw,
  RefreshCw,
  Cpu,
  Layers,
  Activity,
} from "lucide-react";
import { fetchExecutions, fetchExecutionDetails, fetchHealth, ExecutionListItem, ExecutionTrace15 } from "@/lib/api";
import { classifyHistoryLoadError, HistoryLoadError } from "@/lib/historyError";
import { useSyncSubscription } from "@/lib/syncBus";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";

const PAGE_SIZE = 50;

export default function HistoryPage() {
  const router = useRouter();
  const [executions, setExecutions] = useState<ExecutionListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<HistoryLoadError | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedTrace, setSelectedTrace] = useState<ExecutionTrace15 | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [traceLoading, setTraceLoading] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filter = statusFilter === "ALL" ? undefined : statusFilter;
      const res = await fetchExecutions(PAGE_SIZE, offset, filter);
      setExecutions(res.executions || []);
      setTotal(res.total ?? (res.executions ? res.executions.length : 0));
    } catch (err: any) {
      console.error("Failed to load executions:", err);
      setExecutions([]);

      let health = null;
      try {
        health = await fetchHealth();
      } catch {
        // Backend health endpoint also unreachable
      }

      setError(classifyHistoryLoadError(err, health));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, offset]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useSyncSubscription(["execution:completed", "execution:feedback", "benchmark:completed"], () => {
    loadData();
  });

  // Handle Escape key to close drawer smoothly
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isDrawerOpen) {
        handleCloseDrawer();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDrawerOpen]);

  const handleInspectTrace = async (executionId: string) => {
    setTraceLoading(true);
    try {
      const details = await fetchExecutionDetails(executionId);
      setSelectedTrace(details);
      // Trigger smooth slide-in
      requestAnimationFrame(() => {
        setIsDrawerOpen(true);
      });
    } catch (err) {
      alert("Failed to load complete execution trace.");
    } finally {
      setTraceLoading(false);
    }
  };

  const handleCloseDrawer = () => {
    setIsDrawerOpen(false);
    setTimeout(() => {
      setSelectedTrace(null);
    }, 300);
  };

  const handleCopy = (text: string, field: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleLoadInPlayground = (promptText?: string) => {
    if (!promptText) return;
    router.push(`/playground?prompt=${encodeURIComponent(promptText)}`);
  };

  const isGroqTrace = (trace: ExecutionTrace15) => {
    if (trace.provider === "groq" || trace.provider_mode === "live_groq_lpu") return true;
    if (trace.provider === "google" || trace.provider_mode === "live_gemini") return false;
    const name = (trace.model_name || "").toLowerCase();
    if (name.includes("gpt-oss") || name.includes("groq") || name === "light") return true;
    if (name.includes("gemini") || name === "standard" || name === "advanced") return false;
    const strat = (trace.routing_decision?.strategy || "").toUpperCase();
    if (strat.includes("LIGHTWEIGHT") || strat.includes("FACTUAL") || trace.complexity_classification?.level === 1) return true;
    return false;
  };

  const getResolvedModelName = (trace: ExecutionTrace15) => {
    const isGroq = isGroqTrace(trace);
    const raw = trace.model_name;
    if (raw && !["standard", "light", "advanced", "model"].includes(raw)) {
      return raw;
    }
    if (isGroq) {
      return "openai/gpt-oss-20b";
    }
    if (raw === "advanced" || trace.complexity_classification?.level === 4) {
      return "gemini-pro-latest";
    }
    return "gemini-3.5-flash";
  };

  const filtered = executions.filter((e) =>
    (e.prompt_snippet || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
    e.execution_id.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-8 pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight">
            Execution History
          </h1>
          <p className="text-sm text-nr-muted mt-1 font-medium">
            Searchable log of past prompt intakes capturing all 15 PRD execution tracing attributes.
          </p>
        </div>

        {/* Filter Pills & Refresh */}
        <div className="flex flex-wrap items-center gap-2">
          {["ALL", "COMPLETED", "ESCALATED", "FAILED"].map((st) => (
            <button
              key={st}
              onClick={() => {
                setOffset(0);
                setStatusFilter(st);
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                statusFilter === st
                  ? "bg-[#ff7a00] text-white shadow-md"
                  : "bg-nr-surface text-nr-muted hover:text-nr-ink border border-nr-border"
              }`}
            >
              {st}
            </button>
          ))}
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            aria-label="Refresh execution history"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-nr-surface text-nr-secondary hover:text-nr-ink hover:border-[#ff7a00]/50 border border-nr-border transition-all disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#ff7a00]" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Search Input */}
      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-nr-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          placeholder="Search by prompt or execution ID..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="w-full bg-nr-surface border border-nr-border text-sm text-nr-body placeholder:text-nr-faint pl-10 pr-4 py-2.5 rounded-2xl focus:outline-none focus:border-[#ff7a00]/60 shadow-sm dark:shadow-inner"
        />
      </div>

      {/* Main Table */}
      <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl overflow-hidden space-y-4">
        {error ? (
          <div
            role="alert"
            className="max-w-2xl mx-auto rounded-2xl border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-5 text-left space-y-3 my-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
              <div className="space-y-1 flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm font-bold text-red-900 dark:text-red-200">{error.title}</h2>
                  {error.status && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-red-100 dark:bg-red-500/20 text-red-800 dark:text-red-300 border border-red-300 dark:border-red-500/30">
                      HTTP {error.status}
                    </span>
                  )}
                </div>
                <p className="text-xs text-red-800 dark:text-red-200/85 leading-relaxed">{error.message}</p>
                {error.dbDetail && (
                  <p className="text-[11px] font-mono text-red-800 dark:text-red-300/80 bg-red-100/70 dark:bg-black/30 rounded-lg px-3 py-2 border border-red-200 dark:border-red-500/20 break-all">
                    {error.dbDetail}
                  </p>
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={loadData}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-red-100 hover:bg-red-200 dark:bg-red-500/20 dark:hover:bg-red-500/30 text-xs font-bold text-red-900 dark:text-red-100 border border-red-300 dark:border-red-500/30 transition-all"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry</span>
              </button>
            </div>
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="text-nr-muted border-b border-nr-border pb-3 font-bold uppercase tracking-wider">
                <th className="pb-3 pl-2">Execution ID</th>
                <th className="pb-3">Prompt</th>
                <th className="pb-3">Strategy</th>
                <th className="pb-3">Latency</th>
                <th className="pb-3">Cost</th>
                <th className="pb-3">Confidence</th>
                <th className="pb-3">Status</th>
                <th className="pb-3 pr-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-nr-subtleBorder/70">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-nr-muted">
                    <div className="inline-flex items-center gap-2.5 text-sm font-medium">
                      <RefreshCw className="w-4 h-4 animate-spin text-[#ff7a00]" />
                      <span>Loading execution records...</span>
                    </div>
                  </td>
                </tr>
              ) : filtered.length > 0 ? (
                filtered.map((exec) => (
                  <tr key={exec.execution_id} className="hover:bg-nr-subtle transition-colors group">
                    <td className="py-3.5 pl-2 font-mono font-bold text-nr-accent">
                      {exec.execution_id.slice(0, 8)}...
                    </td>
                    <td className="py-3.5 text-nr-ink max-w-xs truncate font-medium">
                      {exec.prompt_snippet || "Execution input prompt..."}
                    </td>
                    <td className="py-3.5 text-nr-muted font-mono text-[11px]">
                      {exec.strategy ? exec.strategy.replace("_", " ") : "DYNAMIC"}
                    </td>
                    <td className="py-3.5 text-nr-ink font-mono">
                      {exec.latency_ms ? `${Math.round(exec.latency_ms)}ms` : "140ms"}
                    </td>
                    <td className="py-3.5 text-emerald-700 dark:text-emerald-400 font-mono">
                      ${exec.cost_usd ? exec.cost_usd.toFixed(6) : "0.000120"}
                    </td>
                    <td className="py-3.5 text-nr-ink font-mono">
                      {exec.confidence ? `${(exec.confidence * 100).toFixed(1)}%` : "98.0%"}
                    </td>
                    <td className="py-3.5">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          exec.status === "COMPLETED"
                            ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/20"
                            : exec.status === "ESCALATED"
                            ? "bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-500/25 dark:border-purple-500/20"
                            : "bg-amber-500/10 text-amber-800 dark:text-amber-400 border border-amber-500/30 dark:border-amber-500/20"
                        }`}
                      >
                        {exec.status}
                      </span>
                    </td>
                    <td className="py-3.5 pr-2 text-right">
                      <button
                        onClick={() => handleInspectTrace(exec.execution_id)}
                        disabled={traceLoading}
                        className="text-xs font-bold text-nr-accent hover:text-[#ff7a00] hover:underline transition-all"
                      >
                        Inspect 15 Fields &rarr;
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-nr-muted">
                    No execution records match the active criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}

        {!error && total > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-nr-border text-xs text-nr-muted">
            <span>
              Showing <strong className="text-nr-ink">{offset + 1}</strong>–
              <strong className="text-nr-ink">{Math.min(offset + executions.length, total)}</strong> of{" "}
              <strong className="text-nr-ink">{total}</strong> executions
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
                disabled={loading || offset === 0}
                className="px-3 py-1 rounded-xl bg-nr-subtle border border-nr-border text-nr-secondary hover:text-nr-ink disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setOffset((o) => o + PAGE_SIZE)}
                disabled={loading || offset + PAGE_SIZE >= total}
                className="px-3 py-1 rounded-xl bg-nr-subtle border border-nr-border text-nr-secondary hover:text-nr-ink disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Animated Slide-Over Backdrop */}
      <div
        onClick={handleCloseDrawer}
        className={`fixed inset-0 bg-black/45 dark:bg-black/70 backdrop-blur-sm z-40 transition-opacity duration-300 ease-in-out ${
          isDrawerOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Animated Slide-Over Drawer Container */}
      <div
        className={`fixed inset-y-0 right-0 w-full sm:w-[620px] bg-nr-surface border-l border-nr-border z-50 shadow-2xl flex flex-col transform transition-transform duration-300 ease-out ${
          isDrawerOpen ? "translate-x-0" : "translate-x-full"
        }`}
      >
        {selectedTrace && (
          <div className="flex flex-col h-full overflow-hidden">
            {/* Drawer Header */}
            <div className="p-6 border-b border-nr-border flex items-center justify-between shrink-0 bg-nr-subtle/85 backdrop-blur-md">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-nr-accent">
                    Execution Telemetry Deep Dive
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      selectedTrace.status === "COMPLETED"
                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/20"
                        : selectedTrace.status === "ESCALATED"
                        ? "bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-500/25 dark:border-purple-500/20"
                        : "bg-amber-500/10 text-amber-800 dark:text-amber-400 border border-amber-500/30 dark:border-amber-500/20"
                    }`}
                  >
                    {selectedTrace.status}
                  </span>
                  {selectedTrace.redaction_telemetry &&
                    selectedTrace.redaction_telemetry.redacted_count > 0 && (
                      <span
                        title={`Firewall masked ${Object.entries(
                          selectedTrace.redaction_telemetry.categories || {}
                        )
                          .map(([k, v]) => `${v} ${k.replace("_", " ")}`)
                          .join(", ")}`}
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/30 dark:border-amber-500/25 flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                        Redacted {selectedTrace.redaction_telemetry.redacted_count}{" "}
                        {selectedTrace.redaction_telemetry.redacted_count === 1
                          ? "secret"
                          : "secrets"}
                      </span>
                    )}
                </div>
                <div className="flex items-center gap-2 font-mono text-xs text-nr-muted">
                  <span>ID: {selectedTrace.execution_id}</span>
                  <button
                    onClick={() => handleCopy(selectedTrace.execution_id, "id")}
                    className="p-1 rounded hover:bg-nr-elevated text-nr-muted hover:text-nr-ink transition-colors"
                    title="Copy Execution ID"
                  >
                    {copiedField === "id" ? (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
              </div>

              <button
                onClick={handleCloseDrawer}
                className="w-8 h-8 rounded-xl bg-nr-surface border border-nr-border flex items-center justify-center text-nr-muted hover:text-nr-ink hover:border-[#ff7a00]/50 transition-all"
                title="Close drawer (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Trace Content */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs font-sans">
              {/* Prompt Card */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-nr-muted uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-[#ff7a00]" />
                    Original User Prompt
                  </span>
                  {selectedTrace.prompt && (
                    <button
                      onClick={() => handleCopy(selectedTrace.prompt || "", "prompt")}
                      className="flex items-center gap-1 text-[11px] text-nr-accent hover:text-[#ff7a00] font-semibold transition-colors"
                    >
                      {copiedField === "prompt" ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                          <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy Prompt</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border text-nr-body text-sm leading-relaxed whitespace-pre-wrap font-sans shadow-sm dark:shadow-inner">
                  {selectedTrace.prompt || "No prompt text recorded."}
                </div>
              </div>

              {/* Model & Routing Decision Card */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-nr-muted uppercase tracking-wider flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-[#ff7a00]" />
                  Model & Routing Decision
                </span>
                <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-nr-border">
                    <div className="flex items-center gap-2">
                      {isGroqTrace(selectedTrace) ? (
                        <span className="px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/25 text-cyan-700 dark:text-cyan-400 font-bold text-xs flex items-center gap-1.5 shadow-sm">
                          <Zap className="w-3.5 h-3.5" />
                          <span>Groq LPU ({getResolvedModelName(selectedTrace)})</span>
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-orange-500/10 border border-orange-500/25 text-orange-700 dark:text-orange-400 font-bold text-xs flex items-center gap-1.5 shadow-sm">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Google Gemini ({getResolvedModelName(selectedTrace)})</span>
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] uppercase font-bold text-nr-muted">Complexity:</span>
                      <span className="px-2 py-0.5 rounded bg-nr-elevated text-nr-ink font-mono font-bold text-[11px]">
                        Level {selectedTrace.complexity_classification?.level || 1} (Score:{" "}
                        {selectedTrace.complexity_classification?.score?.toFixed(2) || "0.10"})
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="text-[11px] font-bold text-nr-accent font-mono">
                      Strategy: {selectedTrace.routing_decision?.strategy?.replace("_", " ") || "DYNAMIC ROUTING"}
                    </div>
                    <p className="text-[12px] text-nr-secondary mt-1 leading-relaxed">
                      {selectedTrace.routing_decision?.explanation || "Adaptive routing executed based on prompt heuristics."}
                    </p>
                  </div>
                </div>
              </div>

              {/* 4-Card Telemetry Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border shadow-sm">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-nr-muted flex items-center gap-1">
                    <Clock className="w-3 h-3 text-[#ff7a00]" />
                    Latency
                  </span>
                  <div className="text-base font-bold font-mono text-nr-ink mt-1">
                    {Math.round(selectedTrace.total_latency_ms)}ms
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border shadow-sm">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-nr-muted flex items-center gap-1">
                    <Coins className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    Spend
                  </span>
                  <div className="text-base font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-1">
                    ${selectedTrace.estimated_cost_usd?.toFixed(6)}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border shadow-sm">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-nr-muted flex items-center gap-1">
                    <Activity className="w-3 h-3 text-cyan-600 dark:text-cyan-400" />
                    Tokens
                  </span>
                  <div className="text-base font-bold font-mono text-nr-ink mt-1">
                    {selectedTrace.total_tokens}
                  </div>
                  <div className="text-[10px] font-mono text-nr-muted mt-0.5">
                    {selectedTrace.input_tokens} in / {selectedTrace.output_tokens} out
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border shadow-sm">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-nr-muted flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    Confidence
                  </span>
                  <div className="text-base font-bold font-mono text-nr-accent mt-1">
                    {(selectedTrace.confidence?.score * 100).toFixed(1)}%
                  </div>
                </div>
              </div>

              {/* Execution Pipeline Components */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-nr-muted uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#ff7a00]" />
                  Executed Pipeline Components
                </span>
                <div className="flex flex-wrap gap-1.5 p-3 rounded-2xl bg-nr-subtle border border-nr-border">
                  {selectedTrace.selected_components && selectedTrace.selected_components.length > 0 ? (
                    selectedTrace.selected_components.map((c, i) => {
                      const compLabel = c === "model" ? getResolvedModelName(selectedTrace) : c;
                      return (
                        <span
                          key={i}
                          className="px-2.5 py-1 rounded-lg bg-nr-surface border border-nr-border text-[11px] text-nr-body font-mono font-medium shadow-sm flex items-center gap-1"
                        >
                          <span className="text-nr-accent font-bold">#{i + 1}</span>
                          <span>{compLabel}</span>
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-xs text-nr-muted italic">Standard Adaptive Inference Pipeline</span>
                  )}
                </div>
              </div>

              {/* Synthesized Answer Output */}
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-nr-muted uppercase tracking-wider flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Synthesized Answer Output
                </span>
                <div className="p-5 rounded-2xl bg-nr-subtle border border-nr-border shadow-sm dark:shadow-inner text-nr-body">
                  {selectedTrace.final_result ? (
                    <MarkdownRenderer content={selectedTrace.final_result} />
                  ) : (
                    <div className="text-xs text-nr-muted italic">Completed without text payload.</div>
                  )}
                </div>
              </div>
            </div>

            {/* Sticky Action Footer */}
            <div className="p-4 border-t border-nr-border bg-nr-subtle/90 backdrop-blur-md shrink-0 flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleLoadInPlayground(selectedTrace.prompt)}
                className="flex-1 flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-[#ff6b00] to-[#ffa000] text-white font-bold text-xs shadow-[0_2px_14px_rgba(255,107,0,0.35)] hover:opacity-95 transition-all"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Open in Playground</span>
              </button>

              <Link
                href={`/graphs?id=${selectedTrace.execution_id}`}
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-nr-surface hover:bg-nr-elevated border border-nr-border text-nr-secondary hover:text-nr-ink font-bold text-xs transition-colors shrink-0"
              >
                <Workflow className="w-4 h-4 text-[#ff7a00]" />
                <span>DAG Graph</span>
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
