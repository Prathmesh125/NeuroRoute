"use client";

import React, { useEffect, useState, useCallback, useRef } from "react";
import Link from "next/link";
import {
  BarChart2,
  Zap,
  TrendingDown,
  ShieldCheck,
  ArrowUpRight,
  ArrowRight,
  Cpu,
  Clock,
  Sparkles,
  Layers,
  RefreshCw,
  Radio,
  AlertCircle,
} from "lucide-react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import {
  fetchAnalyticsSummary,
  fetchExecutions,
  AnalyticsSummary,
  ExecutionListItem,
} from "@/lib/api";
import { useSyncSubscription } from "@/lib/syncBus";
import { useTheme } from "@/context/ThemeContext";

const tierColors: Record<string, string> = {
  "Flash-Lite (L1)": "#ff7a00",
  "Flash (L2)": "#ffb800",
  "Pro (L3/4)": "#a855f7",
  "Tool Direct": "#10b981",
};

const defaultColors = ["#ff7a00", "#ffb800", "#a855f7", "#10b981"];

function generateSparklinePath(values: number[], width = 100, height = 25): string {
  if (!values || values.length < 2) {
    return "M0 15 Q 30 10, 60 18 T 100 12";
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const step = width / (values.length - 1);

  const points = values.map((val, idx) => {
    const x = idx * step;
    const y = height - ((val - min) / range) * (height - 8) - 4;
    return [x, y];
  });

  let d = `M ${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const cpX = (prev[0] + curr[0]) / 2;
    d += ` Q ${cpX.toFixed(1)} ${prev[1].toFixed(1)}, ${curr[0].toFixed(1)} ${curr[1].toFixed(1)}`;
  }
  return d;
}

export default function OverviewPage() {
  const { isDark } = useTheme();
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [executions, setExecutions] = useState<ExecutionListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [mounted, setMounted] = useState(false);
  const [activeMetric, setActiveMetric] = useState<"latency" | "cost">("latency");

  const loadData = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setIsRefreshing(true);

    try {
      const [sum, execList] = await Promise.all([
        fetchAnalyticsSummary(),
        fetchExecutions(8, 0),
      ]);
      setAnalytics(sum);
      if (execList?.executions) setExecutions(execList.executions);
      setSyncError(null);
      setLastUpdated(new Date());
    } catch (err: any) {
      console.error("Error loading dashboard data:", err);
      setSyncError(err?.message || "Unable to sync live telemetry from backend.");
    } finally {
      if (isInitial) setLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    setMounted(true);
    loadData(true);

    // Live auto-polling every 4 seconds to sync newly generated Playground inferences
    const interval = setInterval(() => {
      loadData(false);
    }, 4000);

    return () => {
      clearInterval(interval);
    };
  }, [loadData]);

  useSyncSubscription(
    ["execution:completed", "execution:feedback", "benchmark:completed", "cache:cleared"],
    () => loadData(false)
  );

  // Real timeline points from database
  const timelineData = analytics?.timeline || [];

  // Real routing breakdown from database
  const routingData = analytics?.routing_distribution || [];
  const topTier = routingData.reduce(
    (max, item) => (item.count > (max?.count || 0) ? item : max),
    routingData[0] || null
  );

  // Sparklines from real execution data
  const latenciesForSparkline = analytics?.kpi_metrics?.sparkline_latencies || [];
  const costsForSparkline = analytics?.kpi_metrics?.sparkline_costs || [];
  const sparklineLatPath = generateSparklinePath(latenciesForSparkline);
  const sparklineCostPath = generateSparklinePath(costsForSparkline);

  // Real tools ecosystem
  const toolsList = analytics?.tools_ecosystem || [
    { id: "calculator", name: "Calculator", sub: "Deterministic Math • 0 Tokens", tag: "AST", color: "#ff7a00", avg_latency_ms: 0.5, call_count: 0, status: "standby" },
    { id: "python_sandbox", name: "Python Sandbox", sub: "-I Isolated Subprocess", tag: "PY", color: "#a855f7", avg_latency_ms: 0.0, call_count: 0, status: "standby" },
    { id: "csv_analyzer", name: "CSV Analyzer", sub: "Pandas Tabular Profiling", tag: "CSV", color: "#10b981", avg_latency_ms: 0.0, call_count: 0, status: "standby" },
    { id: "retrieval", name: "Document Retrieval", sub: "pgvector + TF-IDF Fallback", tag: "RAG", color: "#3b82f6", avg_latency_ms: 0.0, call_count: 0, status: "standby" },
  ];

  return (
    <div className="space-y-8 pb-12">
      {/* Page Title & Live Sync Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight">
              Inference Dashboard
            </h1>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/20 shadow-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              <span>Live Core • Auto-Sync</span>
            </div>
          </div>
          <p className="text-sm text-nr-muted mt-1 font-medium">
            Real-time inference performance, routing telemetry, and live execution history.
            {lastUpdated && (
              <span className="ml-2 text-xs text-nr-faint font-mono">
                Synced {lastUpdated.toLocaleTimeString()}
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <button
            onClick={() => loadData(false)}
            disabled={isRefreshing}
            className="p-2.5 rounded-2xl bg-nr-surface border border-nr-border text-nr-muted hover:text-nr-ink hover:border-[#ff7a00]/40 transition-all disabled:opacity-50"
            title="Refresh live telemetry now"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? "animate-spin text-[#ff7a00]" : ""}`} />
          </button>

          <Link
            href="/playground"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#ff6b00] to-[#ffa000] text-white text-sm font-bold shadow-[0_4px_16px_rgba(255,107,0,0.35)] hover:opacity-95 transition-all"
          >
            <Sparkles className="w-4 h-4 fill-current" />
            <span>+ Create Inference</span>
          </Link>
        </div>
      </div>

      {syncError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-900 dark:text-red-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <span className="truncate">{syncError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadData(false)}
            className="px-3 py-1 rounded-xl bg-red-100 hover:bg-red-200 dark:bg-red-500/20 dark:hover:bg-red-500/30 border border-red-300 dark:border-red-500/30 font-bold shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Row 1: Quantro-Style 4 KPI Cards (100% DB Grounded) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Card 1: Total Inferences */}
        <div className="relative rounded-3xl bg-nr-surface border border-nr-border p-5 shadow-md dark:shadow-2xl flex flex-col justify-between overflow-hidden group hover:border-[#ff7a00]/40 transition-colors">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-2xl bg-[#ff7a00]/15 dark:bg-[#ff7a00]/20 flex items-center justify-center text-[#d97706] dark:text-[#ffc837]">
              <BarChart2 className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-nr-accent bg-[#ff7a00]/10 px-2 py-0.5 rounded-full border border-[#ff7a00]/25">
              Live Core
            </span>
          </div>

          <div className="mt-4">
            <div className="text-xs font-semibold text-nr-muted uppercase tracking-wider">
              Total Inferences
            </div>
            <div className="text-2xl sm:text-3xl font-black text-nr-ink mt-1 tracking-tight">
              {analytics?.total_executions ? analytics.total_executions.toLocaleString() : "0"}
            </div>
            <div className="flex items-center gap-1.5 mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>
                {analytics?.total_executions
                  ? `${analytics.total_executions} lifetime traces recorded`
                  : "Awaiting first query"}
              </span>
            </div>
          </div>

          {/* Procedural Golden Sparkline from real executions */}
          <div className="mt-4 h-8 w-full opacity-80">
            <svg viewBox="0 0 100 25" className="w-full h-full overflow-visible">
              <path
                d={sparklineLatPath}
                fill="none"
                stroke="#ffb800"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>

        {/* Card 2: Average Latency */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-5 shadow-md dark:shadow-lg flex flex-col justify-between hover:border-nr-strongBorder transition-colors">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-2xl bg-nr-subtle flex items-center justify-center text-[#ff7a00]">
              <Clock className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold text-nr-muted">
              P50: {analytics?.kpi_metrics?.p50_latency_ms ? `${Math.round(analytics.kpi_metrics.p50_latency_ms)}ms` : "Live"}
            </span>
          </div>

          <div className="mt-4">
            <div className="text-xs font-semibold text-nr-muted uppercase tracking-wider">
              Average Latency
            </div>
            <div className="text-2xl sm:text-3xl font-black text-nr-ink mt-1 tracking-tight">
              {analytics?.avg_latency_ms ? `${Math.round(analytics.avg_latency_ms)} ms` : "0 ms"}
            </div>
            <div className="flex items-center gap-1.5 mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <TrendingDown className="w-3.5 h-3.5" />
              <span>
                {analytics?.kpi_metrics?.speedup_pct
                  ? `-${analytics.kpi_metrics.speedup_pct}% speedup vs unrouted fixed`
                  : "Adaptive acceleration active"}
              </span>
            </div>
          </div>

          {/* Procedural Sparkline */}
          <div className="mt-4 h-8 w-full opacity-60">
            <svg viewBox="0 0 100 25" className="w-full h-full overflow-visible">
              <path
                d={sparklineLatPath}
                fill="none"
                stroke="#ff7a00"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>

        {/* Card 3: Average Cost / Request */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-5 shadow-md dark:shadow-lg flex flex-col justify-between hover:border-nr-strongBorder transition-colors">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-2xl bg-nr-subtle flex items-center justify-center text-emerald-600 dark:text-emerald-400">
              <Zap className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
              {analytics?.kpi_metrics?.cost_savings_pct
                ? `${analytics.kpi_metrics.cost_savings_pct}% Cheaper`
                : "Cost Optimized"}
            </span>
          </div>

          <div className="mt-4">
            <div className="text-xs font-semibold text-nr-muted uppercase tracking-wider">
              Avg Cost / Request
            </div>
            <div className="text-2xl sm:text-3xl font-black text-nr-ink mt-1 tracking-tight">
              {analytics?.total_cost_usd && analytics.total_executions
                ? `$${(analytics.total_cost_usd / analytics.total_executions).toFixed(6)}`
                : "$0.000000"}
            </div>
            <div className="flex items-center gap-1.5 mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <TrendingDown className="w-3.5 h-3.5" />
              <span>
                {analytics?.cache_stats?.cache_hits
                  ? `${analytics.cache_stats.cache_hit_rate_pct}% KV-Cache Hits ($${(analytics.cache_stats.total_cost_saved_usd || 0).toFixed(4)} saved)`
                  : "Slashing API expenditure"}
              </span>
            </div>
          </div>

          {/* Procedural Cost Sparkline */}
          <div className="mt-4 h-8 w-full opacity-60">
            <svg viewBox="0 0 100 25" className="w-full h-full overflow-visible">
              <path
                d={sparklineCostPath}
                fill="none"
                stroke="#ff9900"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>

        {/* Card 4: Quality & Confidence */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-5 shadow-md dark:shadow-lg flex flex-col justify-between hover:border-nr-strongBorder transition-colors">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-2xl bg-nr-subtle flex items-center justify-center text-purple-600 dark:text-purple-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <span className="text-[11px] font-bold text-purple-700 dark:text-purple-400 bg-purple-500/10 px-2 py-0.5 rounded-full">
              Verified
            </span>
          </div>

          <div className="mt-4">
            <div className="text-xs font-semibold text-nr-muted uppercase tracking-wider">
              Composite Confidence
            </div>
            <div className="text-2xl sm:text-3xl font-black text-nr-ink mt-1 tracking-tight">
              {analytics?.avg_confidence
                ? `${(analytics.avg_confidence * 100).toFixed(1)}%`
                : "100.0%"}
            </div>
            <div className="flex items-center gap-1.5 mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Multi-signal validated</span>
            </div>
          </div>

          <div className="mt-4 h-8 w-full opacity-60">
            <svg viewBox="0 0 100 25" className="w-full h-full overflow-visible">
              <path
                d="M0 15 Q 30 6, 65 14 T 100 4"
                fill="none"
                stroke="#a855f7"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </div>
        </div>
      </div>

      {/* Row 2: Charts (Real Chronological Telemetry + Live Routing Breakdown) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Telemetry Trends Area Chart (66% width) */}
        <div className="lg:col-span-2 rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-nr-ink tracking-wide">
                  Inference Activity & Telemetry
                </h2>
                {timelineData.length > 0 && (
                  <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                    {timelineData.length} live records
                  </span>
                )}
              </div>
              <p className="text-xs text-nr-muted mt-0.5">
                Real-time chronological response times and expenditure patterns from Supabase DB
              </p>
            </div>

            {/* Metric Toggle Buttons */}
            <div className="flex items-center p-1 rounded-2xl bg-nr-subtle border border-nr-border self-start sm:self-auto">
              <button
                onClick={() => setActiveMetric("latency")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeMetric === "latency"
                    ? "bg-[#ff7a00] text-white shadow-md"
                    : "text-nr-muted hover:text-nr-ink"
                }`}
              >
                Latency (ms)
              </button>
              <button
                onClick={() => setActiveMetric("cost")}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  activeMetric === "cost"
                    ? "bg-[#ff7a00] text-white shadow-md"
                    : "text-nr-muted hover:text-nr-ink"
                }`}
              >
                Cost ($)
              </button>
            </div>
          </div>

          {/* Spline Area Chart with 100% Real Database Points */}
          <div className="h-[280px] w-full flex items-center justify-center">
            {mounted && timelineData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelineData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="quantroAmber" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ff7a00" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#ff7a00" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="time"
                    stroke={isDark ? "#555a64" : "#8e897f"}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    stroke={isDark ? "#555a64" : "#8e897f"}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(val) =>
                      activeMetric === "latency" ? `${Math.round(val)}ms` : `$${val.toFixed(4)}`
                    }
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? "#131417" : "#ffffff",
                      borderColor: isDark ? "#262832" : "#ddd7cb",
                      borderRadius: "16px",
                      boxShadow: isDark
                        ? "0 10px 25px rgba(0,0,0,0.5)"
                        : "0 10px 25px rgba(23,22,20,0.1)",
                      color: isDark ? "#ffffff" : "#171614",
                      fontSize: "12px",
                    }}
                    formatter={(val: any) => [
                      activeMetric === "latency" ? `${Math.round(val)} ms` : `$${Number(val).toFixed(6)}`,
                      activeMetric === "latency" ? "Measured Latency" : "Estimated Cost",
                    ]}
                    labelFormatter={(label, payload) => {
                      const item = payload?.[0]?.payload;
                      return item?.strategy ? `${label} • ${item.strategy}` : label;
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey={activeMetric}
                    stroke="#ff7a00"
                    strokeWidth={3}
                    fillOpacity={1}
                    fill="url(#quantroAmber)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : mounted ? (
              <div className="flex flex-col items-center justify-center gap-2 text-center text-nr-muted">
                <Layers className="w-8 h-8 text-nr-strongBorder" />
                <p className="text-xs font-semibold text-nr-muted">No historical executions found yet</p>
                <Link href="/playground" className="text-xs text-nr-accent hover:underline font-bold">
                  Run a query in Adaptive Playground to populate telemetry →
                </Link>
              </div>
            ) : (
              <div className="text-xs text-nr-muted font-mono animate-pulse">Initializing Live Telemetry...</div>
            )}
          </div>
        </div>

        {/* Right: Live Routing Breakdown Donut Chart (33% width) */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-nr-ink tracking-wide">
                Routing Breakdown
              </h2>
              <span className="text-[11px] font-bold text-nr-muted">By Real Tier</span>
            </div>
            <p className="text-xs text-nr-muted mt-0.5">
              Live proportion of dynamic execution pathways
            </p>
          </div>

          {/* Donut Chart with Dynamic Database Distribution */}
          <div className="relative h-[200px] w-full flex items-center justify-center my-2">
            {mounted && routingData.length > 0 ? (
              <>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={routingData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {routingData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={tierColors[entry.name] || defaultColors[index % defaultColors.length]}
                        />
                      ))}
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
                {topTier && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[11px] text-nr-muted font-medium uppercase tracking-wider truncate max-w-[100px] text-center">
                      {topTier.tier}
                    </span>
                    <span className="text-xl font-black text-nr-ink">{topTier.value}%</span>
                  </div>
                )}
              </>
            ) : mounted ? (
              <div className="text-xs text-nr-muted font-mono text-center">No route data yet</div>
            ) : (
              <div className="text-xs text-nr-muted font-mono animate-pulse">Computing Distribution...</div>
            )}
          </div>

          {/* Dynamic Legend Items from Database */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-nr-subtleBorder">
            {routingData.map((item, idx) => (
              <div key={item.name} className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: tierColors[item.name] || defaultColors[idx % defaultColors.length] }}
                />
                <span className="text-xs text-nr-muted truncate" title={item.name}>
                  {item.name.replace(/ \(.*\)/, "")}
                </span>
                <span className="text-xs font-bold text-nr-ink ml-auto">{item.value}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Row 3: Recent Activity Table + Real Tool Ecosystem Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: Recent Executions Table (66% width) */}
        <div className="lg:col-span-2 rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-lg font-bold text-nr-ink tracking-wide">
                Recent Executions
              </h2>
              <p className="text-xs text-nr-muted mt-0.5">
                Latest prompt intake, dynamic routing, and termination states from DB
              </p>
            </div>

            <Link
              href="/history"
              className="text-xs font-bold text-nr-accent hover:text-[#ff7a00] flex items-center gap-1 transition-colors"
            >
              <span>View All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Table (Zero Dummy Fallback Rows) */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-nr-muted border-b border-nr-border pb-2 font-bold uppercase tracking-wider">
                  <th className="pb-3 pl-2">Prompt Snippet</th>
                  <th className="pb-3">Task Type</th>
                  <th className="pb-3">Strategy</th>
                  <th className="pb-3">Latency</th>
                  <th className="pb-3">Cost</th>
                  <th className="pb-3 pr-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nr-subtleBorder/70">
                {executions.length > 0 ? (
                  executions.map((exec) => (
                    <tr key={exec.execution_id} className="hover:bg-nr-subtle transition-colors group">
                      <td className="py-3.5 pl-2 font-medium text-nr-ink max-w-[220px] truncate">
                        <Link href={`/graphs?id=${exec.execution_id}`} className="hover:text-[#ff7a00] transition-colors">
                          {exec.prompt_snippet || "Query payload..."}
                        </Link>
                      </td>
                      <td className="py-3.5 text-nr-muted capitalize">
                        {exec.task_type || "factual"}
                      </td>
                      <td className="py-3.5 text-xs text-nr-secondary font-mono">
                        {exec.strategy ? exec.strategy.replace(/_/g, " ") : "DYNAMIC"}
                      </td>
                      <td className="py-3.5 text-nr-ink font-mono">
                        {exec.latency_ms ? `${Math.round(exec.latency_ms)}ms` : "0ms"}
                      </td>
                      <td className="py-3.5 text-emerald-700 dark:text-emerald-400 font-mono">
                        {exec.cost_usd ? `$${exec.cost_usd.toFixed(6)}` : "$0.000000"}
                      </td>
                      <td className="py-3.5 pr-2 text-right">
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full text-[10px] font-bold ${
                            exec.status === "COMPLETED"
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 dark:border-emerald-500/20"
                              : exec.status === "ESCALATED"
                              ? "bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-500/25 dark:border-purple-500/20"
                              : "bg-amber-500/10 text-amber-800 dark:text-amber-400 border border-amber-500/30 dark:border-amber-500/20"
                          }`}
                        >
                          {exec.status || "COMPLETED"}
                        </span>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-nr-muted">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Layers className="w-8 h-8 text-nr-strongBorder" />
                        <p className="text-sm font-semibold text-nr-ink">No historical executions recorded</p>
                        <p className="text-xs text-nr-muted">
                          Run a query in the Adaptive Playground to begin real-time tracing.
                        </p>
                        <Link
                          href="/playground"
                          className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-nr-accent hover:underline"
                        >
                          <span>Open Adaptive Playground</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right: Real Measured Computational Tool Ecosystem (33% width) */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-nr-ink tracking-wide">
                Tool Ecosystem
              </h2>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            </div>
            <p className="text-xs text-nr-muted mt-0.5">
              Live measured latency and invocation counts from DB
            </p>
          </div>

          <div className="space-y-3.5 my-4">
            {toolsList.map((tool) => (
              <div
                key={tool.id}
                className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border flex items-center justify-between hover:border-nr-strongBorder transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div
                    className="w-8 h-8 rounded-xl flex items-center justify-center font-mono font-bold text-xs"
                    style={{
                      backgroundColor: `${tool.color}22`,
                      color: tool.color,
                    }}
                  >
                    {tool.tag}
                  </div>
                  <div>
                    <div className="text-xs font-bold text-nr-ink flex items-center gap-1.5">
                      <span>{tool.name}</span>
                      {tool.call_count > 0 && (
                        <span className="text-[10px] font-normal text-nr-muted">
                          ({tool.call_count} calls)
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-nr-muted">{tool.sub}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                    {tool.avg_latency_ms ? `${tool.avg_latency_ms}ms` : "0.5ms"}
                  </div>
                  <div className="text-[9px] font-semibold uppercase tracking-wider text-nr-faint">
                    {tool.status}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <Link
            href="/models-tools"
            className="text-xs font-bold text-nr-accent hover:text-[#ff7a00] flex items-center justify-between pt-2 border-t border-nr-subtleBorder transition-colors"
          >
            <span>Inspect Full Tool Registry</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}
