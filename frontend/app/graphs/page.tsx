"use client";

import React, { useCallback, useEffect, useState, useMemo, Suspense } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ReactFlow,
  MiniMap,
  Controls,
  Background,
  useNodesState,
  useEdgesState,
  Node,
  Edge,
  Handle,
  Position,
  BackgroundVariant,
} from "@xyflow/react";
import {
  Workflow,
  Cpu,
  Clock,
  CheckCircle2,
  AlertCircle,
  X,
  Sparkles,
  ArrowRight,
  Database,
  Shield,
  Layers,
  Search,
  ChevronDown,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  Play,
  Flame,
  Zap,
  BarChart3,
  HelpCircle,
  Info,
  Sliders,
  DollarSign,
  Activity,
} from "lucide-react";
import {
  fetchExecutionGraph,
  fetchExecutions,
  ExecutionGraphData,
  ExecutionListItem,
} from "@/lib/api";
import { useSyncSubscription } from "@/lib/syncBus";
import { useTheme } from "@/context/ThemeContext";

// Custom Node Component with Quantro/NeuroRoute Styling
function CustomExecutionNode({ data }: { data: any }) {
  const statusColors: Record<string, string> = {
    completed: "border-emerald-500/40 bg-nr-surface hover:border-emerald-500/70 shadow-md dark:shadow-[0_4px_16px_rgba(16,185,129,0.15)]",
    running: "border-[#ff7a00] bg-nr-surface shadow-[0_0_20px_rgba(255,122,0,0.25)] dark:shadow-[0_0_20px_rgba(255,122,0,0.3)] animate-pulse",
    escalated: "border-purple-500/50 bg-purple-50/70 dark:bg-[#17151e] shadow-md dark:shadow-[0_4px_16px_rgba(168,85,247,0.2)]",
    failed: "border-rose-500/50 bg-rose-50/70 dark:bg-[#1c1517] shadow-md dark:shadow-[0_4px_16px_rgba(239,68,68,0.2)]",
    skipped: "border-nr-border bg-nr-subtle opacity-60",
  };

  const status = (data.status || "completed").toLowerCase();
  const colorClass = statusColors[status] || statusColors.completed;

  // Determine component badge style
  const compType = (data.component_type || "").toUpperCase();
  const nodeIdLower = (data.node_id || data.component_id || "").toLowerCase();
  let badgeColor = "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30";
  if (nodeIdLower.includes("vision")) {
    badgeColor = "bg-pink-500/15 text-pink-700 dark:text-pink-400 border-pink-500/30";
  } else if (nodeIdLower.includes("audio")) {
    badgeColor = "bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30";
  } else if (nodeIdLower.includes("cache") || compType.includes("CACHE")) {
    badgeColor = "bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/35 dark:border-emerald-400/40";
  } else if (compType.includes("CONSENSUS")) {
    badgeColor = "bg-amber-500/15 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/35 dark:border-amber-400/40";
  } else if (compType.includes("TOOL") || compType.includes("AST") || compType.includes("SANDBOX") || compType.includes("ANALYZER") || compType.includes("RAG")) {
    badgeColor = "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30";
  } else if (compType.includes("LLM") || compType.includes("MODEL") || compType.includes("PROVIDER")) {
    badgeColor = "bg-[#ff7a00]/15 text-nr-accent border-[#ff7a00]/30";
  } else if (compType.includes("VERIFIER") || compType.includes("SIGNAL")) {
    badgeColor = "bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30";
  } else if (compType.includes("DECISION") || compType.includes("ROUTER")) {
    badgeColor = "bg-amber-500/15 text-amber-800 dark:text-amber-400 border-amber-500/30";
  }

  return (
    <div
      className={`min-w-[210px] max-w-[260px] rounded-2xl border p-3.5 transition-all cursor-pointer select-none ${colorClass}`}
    >
      <Handle type="target" position={Position.Top} className="!bg-[#ff7a00] !w-2.5 !h-2.5 !border-none" />

      <div className="flex items-center justify-between mb-2">
        <span className={`text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${badgeColor}`}>
          {data.component_type || "NODE"}
        </span>
        <span
          className={`w-2.5 h-2.5 rounded-full ${
            status === "completed"
              ? "bg-emerald-500 dark:bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.6)]"
              : status === "running"
              ? "bg-[#ff7a00] animate-ping"
              : status === "escalated"
              ? "bg-purple-500 dark:bg-purple-400"
              : status === "failed"
              ? "bg-rose-500"
              : "bg-slate-400 dark:bg-slate-500"
          }`}
          title={`Status: ${status}`}
        />
      </div>

      <div className="text-sm font-extrabold text-nr-ink tracking-wide truncate">
        {data.label || data.node_id || "Node"}
      </div>

      {data.component_id && data.component_id !== data.node_id && (
        <div className="text-[10px] font-mono text-nr-muted truncate mt-0.5">
          {data.component_id}
        </div>
      )}

      <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-nr-border text-[11px] font-mono text-nr-muted">
        <span className="flex items-center gap-1 font-semibold text-nr-ink">
          <Clock className="w-3 h-3 text-[#ff7a00]" />
          {data.latency_ms !== undefined && data.latency_ms !== null
            ? `${Math.round(data.latency_ms)}ms`
            : "0ms"}
        </span>
        <span className="text-[10px] font-bold uppercase tracking-wider text-nr-secondary">
          {status}
        </span>
      </div>

      <Handle type="source" position={Position.Bottom} className="!bg-[#ff7a00] !w-2.5 !h-2.5 !border-none" />
    </div>
  );
}

function ExecutionGraphContent() {
  const { isDark } = useTheme();
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryExecId = searchParams.get("id");

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const [selectedNode, setSelectedNode] = useState<any | null>(null);
  const [currentExecId, setCurrentExecId] = useState<string>(queryExecId || "");
  const [executionMeta, setExecutionMeta] = useState<ExecutionGraphData["execution"] | null>(null);
  const [recentExecutions, setRecentExecutions] = useState<ExecutionListItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState<boolean>(false);
  const [searchFilter, setSearchFilter] = useState<string>("");
  const [copied, setCopied] = useState<boolean>(false);
  const [showExplanation, setShowExplanation] = useState<boolean>(false);

  const nodeTypes = useMemo(() => ({ customNode: CustomExecutionNode }), []);

  const loadHistory = useCallback(async () => {
    try {
      const res = await fetchExecutions(40, 0);
      if (res?.executions) {
        setRecentExecutions(res.executions);
      }
    } catch (err: any) {
      console.error("Failed to fetch execution history:", err);
      setError((prev) => prev || err?.message || "Failed to fetch execution list.");
    }
  }, []);

  // Fetch recent executions list once
  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Load execution graph data
  const loadGraph = useCallback(async (targetId: string) => {
    if (!targetId) return;
    setIsLoading(true);
    setError(null);
    setSelectedNode(null);

    try {
      const graphData = await fetchExecutionGraph(targetId);
      setCurrentExecId(graphData.execution_id);
      setExecutionMeta(graphData.execution || null);

      if (graphData.nodes && graphData.nodes.length > 0) {
        const formattedNodes: Node[] = graphData.nodes.map((n: any, idx: number) => ({
          id: n.id,
          type: "customNode",
          position: n.position || {
            x: 280,
            y: 40 + idx * 120,
          },
          data: n.data,
        }));

        const formattedEdges: Edge[] = (graphData.edges || []).map((e: any) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          animated: true,
          style: { stroke: "#ff7a00", strokeWidth: 2 },
        }));

        setNodes(formattedNodes);
        setEdges(formattedEdges);
      } else {
        setNodes([]);
        setEdges([]);
      }
    } catch (err: any) {
      console.error("Failed to load execution graph:", err);
      setError(err?.message || "Failed to load execution graph.");
      setNodes([]);
      setEdges([]);
    } finally {
      setIsLoading(false);
    }
  }, [setNodes, setEdges]);

  // Initial target resolution
  useEffect(() => {
    if (queryExecId) {
      loadGraph(queryExecId);
    } else {
      // Automatically load the latest execution from the database
      loadGraph("latest");
    }
  }, [queryExecId, loadGraph]);

  useSyncSubscription(["execution:completed", "benchmark:completed"], () => {
    loadHistory();
    if (!queryExecId) {
      loadGraph("latest");
    }
  });

  const handleSelectExecution = (execId: string) => {
    setIsDropdownOpen(false);
    setSearchFilter("");
    router.replace(`/graphs?id=${execId}`, { scroll: false });
    loadGraph(execId);
  };

  const handleCopyId = () => {
    if (!currentExecId) return;
    navigator.clipboard.writeText(currentExecId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const onNodeClick = useCallback((_: any, node: Node) => {
    setSelectedNode(node);
  }, []);

  // Filtered recent executions
  const filteredExecutions = useMemo(() => {
    if (!searchFilter.trim()) return recentExecutions;
    const q = searchFilter.toLowerCase();
    return recentExecutions.filter(
      (e) =>
        e.execution_id.toLowerCase().includes(q) ||
        (e.prompt_snippet && e.prompt_snippet.toLowerCase().includes(q)) ||
        (e.strategy && e.strategy.toLowerCase().includes(q)) ||
        (e.task_type && e.task_type.toLowerCase().includes(q))
    );
  }, [recentExecutions, searchFilter]);

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header & Execution Switcher Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight">
              Execution Graph Visualizer
            </h1>
            <span className="text-xs font-mono font-bold bg-[#ff7a00]/15 text-nr-accent px-3 py-1 rounded-full border border-[#ff7a00]/30 flex items-center gap-1.5">
              <Workflow className="w-3.5 h-3.5 text-[#ff7a00]" />
              LangGraph StateGraph
            </span>
            <button
              onClick={() => setShowExplanation(!showExplanation)}
              className="p-1 rounded-lg text-nr-muted hover:text-[#ff7a00] hover:bg-nr-subtle transition-colors"
              title="What is the purpose of this graph?"
            >
              <HelpCircle className="w-4 h-4" />
            </button>
          </div>
          <p className="text-sm text-nr-muted mt-1 font-medium">
            Live interactive DAG topology displaying component states, routing branches, and execution latencies.
          </p>
        </div>

        {/* Query Switcher Dropdown & Actions */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Query Switcher Combobox */}
          <div className="relative">
            <button
              onClick={() => setIsDropdownOpen(!isDropdownOpen)}
              className="flex items-center gap-2 text-xs font-mono bg-nr-surface hover:bg-nr-subtle text-nr-ink px-3.5 py-2.5 rounded-2xl border border-nr-border shadow-sm transition-all w-full sm:w-auto sm:min-w-[260px] sm:max-w-[340px] justify-between"
            >
              <div className="flex items-center gap-2 truncate">
                <Database className="w-3.5 h-3.5 text-[#ff7a00] shrink-0" />
                <span className="truncate text-left">
                  {executionMeta?.prompt
                    ? `"${executionMeta.prompt.slice(0, 32)}..."`
                    : currentExecId
                    ? `Exec: ${currentExecId.slice(0, 12)}...`
                    : "Select Execution Query"}
                </span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-nr-muted shrink-0" />
            </button>

            {/* Dropdown Menu */}
            {isDropdownOpen && (
              <div className="absolute right-0 mt-2 w-[340px] sm:w-[420px] rounded-2xl bg-nr-surface/95 backdrop-blur-2xl border border-nr-strongBorder p-3 shadow-2xl z-50 space-y-2">
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-nr-subtle border border-nr-border">
                  <Search className="w-3.5 h-3.5 text-nr-muted" />
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Search by prompt, strategy, or ID..."
                    className="w-full bg-transparent text-xs text-nr-ink placeholder:text-nr-faint focus:outline-none"
                    autoFocus
                  />
                  {searchFilter && (
                    <button
                      onClick={() => setSearchFilter("")}
                      className="text-nr-muted hover:text-nr-ink"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className="max-h-[320px] overflow-y-auto space-y-1.5 pr-1">
                  {filteredExecutions.length === 0 ? (
                    <div className="py-6 text-center text-xs text-nr-muted">
                      No recorded executions found.
                    </div>
                  ) : (
                    filteredExecutions.map((exec) => {
                      const isSelected = exec.execution_id === currentExecId;
                      return (
                        <button
                          key={exec.execution_id}
                          onClick={() => handleSelectExecution(exec.execution_id)}
                          className={`w-full text-left p-2.5 rounded-xl transition-all border ${
                            isSelected
                              ? "bg-[#ff7a00]/10 border-[#ff7a00]/40 text-nr-ink"
                              : "bg-nr-subtle hover:bg-nr-elevated border-nr-border text-nr-secondary"
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10px] font-mono text-nr-muted truncate max-w-[180px]">
                              {exec.execution_id.slice(0, 16)}...
                            </span>
                            <span className="text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                              {exec.strategy || "DYNAMIC"}
                            </span>
                          </div>
                          <div className="text-xs font-semibold text-nr-ink truncate mb-1.5">
                            {exec.prompt_snippet || "Unnamed query"}
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-mono text-nr-muted">
                            <span>{exec.latency_ms ? `${Math.round(exec.latency_ms)}ms` : "0ms"}</span>
                            <span>${(exec.cost_usd || 0).toFixed(6)}</span>
                            <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                              {exec.confidence ? `${Math.round(exec.confidence * 100)}%` : "95%"}
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Action: Copy ID */}
          {currentExecId && (
            <button
              onClick={handleCopyId}
              className="flex items-center gap-1.5 text-xs font-mono text-nr-muted hover:text-nr-ink bg-nr-surface hover:bg-nr-subtle px-3 py-2.5 rounded-2xl border border-nr-border transition-colors"
              title="Copy Execution UUID"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy ID</span>
                </>
              )}
            </button>
          )}

          {/* Action: Refresh */}
          <button
            onClick={() => loadGraph(currentExecId || "latest")}
            disabled={isLoading}
            className="flex items-center gap-1.5 text-xs font-mono text-nr-muted hover:text-nr-ink bg-nr-surface hover:bg-nr-subtle p-2.5 rounded-2xl border border-nr-border transition-colors disabled:opacity-50"
            title="Reload Execution Graph"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin text-[#ff7a00]" : ""}`} />
          </button>

          {/* Action: Open in Playground */}
          <Link
            href="/playground"
            className="flex items-center gap-1.5 text-xs font-bold text-white bg-gradient-to-r from-[#ff7a00] to-[#ff9933] hover:brightness-110 px-4 py-2.5 rounded-2xl shadow-lg shadow-[#ff7a00]/20 transition-all"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Playground</span>
          </Link>
        </div>
      </div>

      {/* Purpose Explanation Box (Collapsible) */}
      {showExplanation && (
        <div className="p-4 sm:p-5 rounded-3xl bg-nr-surface border border-nr-border shadow-sm space-y-3 animate-in fade-in duration-200">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-nr-ink">
              <Info className="w-4 h-4 text-[#ff7a00]" />
              Purpose of the NeuroRoute Execution Graph
            </div>
            <button
              onClick={() => setShowExplanation(false)}
              className="text-nr-muted hover:text-nr-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-nr-muted leading-relaxed">
            NeuroRoute AI does not run a static LLM pipeline. For every query, it dynamically compiles and executes an optimized Directed Acyclic Graph (DAG) using <strong className="text-nr-ink">LangGraph</strong>:
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
            <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border text-xs">
              <div className="font-bold text-nr-accent mb-1">1. Adaptive Routing Audit</div>
              <div className="text-[11px] text-nr-muted">
                Proves whether a query was answered by a deterministic zero-token tool (AST Math, Python Sandbox, CSV Analyzer) or routed to Groq LPU vs Gemini.
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border text-xs">
              <div className="font-bold text-emerald-700 dark:text-emerald-400 mb-1">2. Latency Bottleneck Isolation</div>
              <div className="text-[11px] text-nr-muted">
                Inspects per-node durations (e.g. Router: 18ms, Tool: 1ms, Model: 320ms, Verifier: 45ms) to immediately pinpoint inference latency sources.
              </div>
            </div>
            <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border text-xs">
              <div className="font-bold text-purple-700 dark:text-purple-400 mb-1">3. Step Telemetry & Payloads</div>
              <div className="text-[11px] text-nr-muted">
                Clicking any node reveals exact input parameters, intermediate tool executions, model prompts, and synthesized outputs for total transparency.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Execution Summary Banner */}
      {executionMeta && (
        <div className="p-4 sm:p-5 rounded-3xl bg-nr-surface border border-nr-border shadow-md dark:shadow-xl space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-nr-border">
            <div className="flex items-start sm:items-center gap-3">
              <div className="w-9 h-9 rounded-2xl bg-[#ff7a00]/15 flex items-center justify-center text-[#ff7a00] shrink-0 border border-[#ff7a00]/30">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30">
                    {executionMeta.task_type || "FACTUAL"}
                  </span>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#ff7a00]/15 text-nr-accent border border-[#ff7a00]/30">
                    Strategy: {executionMeta.strategy || "DYNAMIC"}
                  </span>
                  <span className="text-[10px] font-mono text-nr-muted">
                    ID: {executionMeta.request_id ? executionMeta.request_id.slice(0, 16) : currentExecId.slice(0, 16)}...
                  </span>
                </div>
                <div className="text-sm font-bold text-nr-ink mt-1 line-clamp-2">
                  &ldquo;{executionMeta.prompt}&rdquo;
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start lg:self-auto">
              <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 uppercase tracking-wide flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {executionMeta.status || "COMPLETED"}
              </span>
            </div>
          </div>

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            <div className="p-2.5 rounded-2xl bg-nr-subtle border border-nr-border flex items-center gap-2.5">
              <Clock className="w-4 h-4 text-[#ff7a00] shrink-0" />
              <div>
                <div className="text-[10px] uppercase font-bold text-nr-muted">Total Latency</div>
                <div className="text-xs sm:text-sm font-mono font-bold text-nr-ink">
                  {executionMeta.total_latency_ms ? `${Math.round(executionMeta.total_latency_ms)}ms` : "0ms"}
                </div>
              </div>
            </div>

            <div className="p-2.5 rounded-2xl bg-nr-subtle border border-nr-border flex items-center gap-2.5">
              <DollarSign className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <div className="text-[10px] uppercase font-bold text-nr-muted">Inference Cost</div>
                <div className="text-xs sm:text-sm font-mono font-bold text-emerald-700 dark:text-emerald-400">
                  ${(executionMeta.total_cost_usd || 0).toFixed(6)}
                </div>
              </div>
            </div>

            <div className="p-2.5 rounded-2xl bg-nr-subtle border border-nr-border flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
              <div>
                <div className="text-[10px] uppercase font-bold text-nr-muted">Confidence</div>
                <div className="text-xs sm:text-sm font-mono font-bold text-purple-700 dark:text-purple-400">
                  {executionMeta.confidence_score
                    ? `${Math.round(executionMeta.confidence_score * 100)}%`
                    : "95%"}
                </div>
              </div>
            </div>

            <div className="p-2.5 rounded-2xl bg-nr-subtle border border-nr-border flex items-center gap-2.5">
              <Zap className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <div>
                <div className="text-[10px] uppercase font-bold text-nr-muted">Tokens Processed</div>
                <div className="text-xs sm:text-sm font-mono font-bold text-amber-700 dark:text-amber-400">
                  {executionMeta.total_tokens ? `${executionMeta.total_tokens} tokens` : "0 tokens (Tool)"}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Canvas Area */}
      <div className="relative w-full h-[440px] sm:h-[640px] rounded-3xl bg-nr-subtle border border-nr-border overflow-hidden shadow-md dark:shadow-2xl">
        {isLoading && (
          <div className="absolute inset-0 bg-nr-canvas/85 backdrop-blur-sm z-30 flex flex-col items-center justify-center space-y-3">
            <RefreshCw className="w-8 h-8 text-[#ff7a00] animate-spin" />
            <div className="text-sm font-mono text-nr-muted">Compiling LangGraph DAG Topology...</div>
          </div>
        )}

        {error && !isLoading && (
          <div className="absolute inset-0 bg-nr-canvas/90 z-20 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <AlertCircle className="w-10 h-10 text-rose-500" />
            <div className="text-sm font-bold text-nr-ink">Execution Graph Error</div>
            <div className="text-xs text-nr-muted max-w-md">{error}</div>
            <button
              onClick={() => loadGraph("latest")}
              className="text-xs font-bold text-white bg-[#ff7a00] hover:bg-[#ff9933] px-4 py-2 rounded-xl transition-colors"
            >
              Load Latest Execution
            </button>
          </div>
        )}

        {nodes.length === 0 && !isLoading && !error && (
          <div className="absolute inset-0 bg-nr-canvas/90 z-20 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <Workflow className="w-12 h-12 text-[#ff7a00]/60" />
            <div className="space-y-1">
              <div className="text-base font-bold text-nr-ink">No Executions Found in Database</div>
              <div className="text-xs text-nr-muted max-w-md">
                Run an inference query in the Adaptive Playground to generate and inspect a live execution DAG graph.
              </div>
            </div>
            <Link
              href="/playground"
              className="inline-flex items-center gap-2 text-xs font-bold text-white bg-[#ff7a00] hover:bg-[#ff9933] px-5 py-2.5 rounded-2xl shadow-lg shadow-[#ff7a00]/25 transition-all"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Go to Adaptive Playground
            </Link>
          </div>
        )}

        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={onNodeClick}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.25 }}
          className="bg-nr-subtle"
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1} color={isDark ? "#262833" : "#d5cec0"} />
          <Controls className="!bg-nr-surface !border-nr-border !rounded-xl !text-nr-ink overflow-hidden shadow-xl" />
          <MiniMap
            nodeColor={(node: any) => {
              const st = (node.data?.status || "").toLowerCase();
              if (st === "completed") return "#10b981";
              if (st === "running") return "#ff7a00";
              if (st === "escalated") return "#a855f7";
              if (st === "failed") return "#ef4444";
              return "#3b82f6";
            }}
            maskColor={isDark ? "rgba(11, 12, 14, 0.75)" : "rgba(250, 248, 244, 0.75)"}
            className="!bg-nr-surface !border-nr-border !rounded-2xl overflow-hidden shadow-2xl"
          />
        </ReactFlow>

        {/* Slide-Over Node Inspector Drawer */}
        {selectedNode && (
          <div className="absolute top-4 right-4 w-80 sm:w-96 max-h-[580px] overflow-y-auto rounded-3xl bg-nr-surface/95 backdrop-blur-2xl border border-nr-border p-5 sm:p-6 shadow-2xl z-50 space-y-4 animate-in slide-in-from-right-4 duration-200">
            <div className="flex items-center justify-between border-b border-nr-border pb-3">
              <div className="flex items-center gap-2">
                <Workflow className="w-4 h-4 text-[#ff7a00]" />
                <span className="text-xs font-bold uppercase tracking-wider text-nr-ink">
                  Node Inspector
                </span>
              </div>
              <button
                onClick={() => setSelectedNode(null)}
                className="text-nr-muted hover:text-nr-ink p-1 rounded-lg hover:bg-nr-subtle transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <span className="text-[10px] font-bold text-nr-muted uppercase tracking-wider">
                  Component Identification
                </span>
                <div className="text-sm font-extrabold text-nr-ink mt-0.5">
                  {selectedNode.data?.label || selectedNode.data?.node_id}
                </div>
                {selectedNode.data?.component_id && (
                  <div className="text-[10px] font-mono text-nr-accent mt-0.5">
                    {selectedNode.data.component_id}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-nr-subtle border border-nr-border">
                  <span className="text-[10px] text-nr-muted uppercase font-bold">Category</span>
                  <div className="text-xs font-mono font-bold text-nr-secondary mt-0.5 truncate">
                    {selectedNode.data?.component_type || "NODE"}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-nr-subtle border border-nr-border">
                  <span className="text-[10px] text-nr-muted uppercase font-bold">Latency</span>
                  <div className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {selectedNode.data?.latency_ms !== undefined && selectedNode.data?.latency_ms !== null
                      ? `${Math.round(selectedNode.data.latency_ms)}ms`
                      : "0ms"}
                  </div>
                </div>
              </div>

              <div>
                <span className="text-[10px] font-bold text-nr-muted uppercase tracking-wider">
                  Execution State
                </span>
                <div className="mt-1">
                  <span className="px-3 py-1 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 uppercase tracking-wide inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3 h-3" />
                    {selectedNode.data?.status || "COMPLETED"}
                  </span>
                </div>
              </div>

              {/* Input Summary */}
              <div>
                <span className="text-[10px] font-bold text-nr-muted uppercase tracking-wider">
                  Input Payload / Arguments
                </span>
                <div className="p-3 rounded-xl bg-nr-subtle border border-nr-border text-[11px] font-mono text-nr-secondary mt-1 max-h-28 overflow-y-auto whitespace-pre-wrap break-words">
                  {selectedNode.data?.input_summary || "Context passed from predecessor node"}
                </div>
              </div>

              {/* Output Summary */}
              <div>
                <span className="text-[10px] font-bold text-nr-muted uppercase tracking-wider">
                  Output Payload / Result
                </span>
                <div className="p-3 rounded-xl bg-nr-subtle border border-nr-border text-[11px] font-mono text-emerald-700 dark:text-emerald-400 mt-1 max-h-36 overflow-y-auto whitespace-pre-wrap break-words">
                  {selectedNode.data?.output_summary || "Forwarded to subsequent DAG component"}
                </div>
              </div>

              {/* Telemetry (Tokens / Cost / Errors) */}
              {(selectedNode.data?.input_tokens !== undefined ||
                selectedNode.data?.cost_usd !== undefined ||
                selectedNode.data?.error_message) && (
                <div className="p-3 rounded-xl bg-nr-subtle border border-nr-border text-[11px] font-mono space-y-1">
                  {selectedNode.data?.input_tokens !== undefined && (
                    <div className="flex justify-between text-nr-muted">
                      <span>Prompt Tokens:</span>
                      <span className="text-nr-ink font-bold">{selectedNode.data.input_tokens}</span>
                    </div>
                  )}
                  {selectedNode.data?.output_tokens !== undefined && (
                    <div className="flex justify-between text-nr-muted">
                      <span>Completion Tokens:</span>
                      <span className="text-nr-ink font-bold">{selectedNode.data.output_tokens}</span>
                    </div>
                  )}
                  {selectedNode.data?.cost_usd !== undefined && (
                    <div className="flex justify-between text-nr-muted">
                      <span>Node Cost:</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-bold">${selectedNode.data.cost_usd.toFixed(6)}</span>
                    </div>
                  )}
                  {selectedNode.data?.error_message && (
                    <div className="text-rose-600 dark:text-rose-400 pt-1 text-[10px]">
                      Error: {selectedNode.data.error_message}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ExecutionGraphsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-nr-ink flex items-center gap-3">
          <RefreshCw className="w-5 h-5 text-[#ff7a00] animate-spin" />
          <span>Loading Execution Graph...</span>
        </div>
      }
    >
      <ExecutionGraphContent />
    </Suspense>
  );
}
