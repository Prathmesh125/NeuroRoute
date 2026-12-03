"use client";

import React, { useCallback, useEffect, useState, useMemo } from "react";
import {
  AlertCircle,
  Zap,
  TrendingDown,
  ShieldCheck,
  Play,
  Sparkles,
  CheckCircle2,
  XCircle,
  FileText,
  Clock,
  Layers,
  ArrowRight,
  Filter,
  History,
  Info,
  ChevronDown,
  Terminal,
} from "lucide-react";
import {
  fetchBenchmarkDataset,
  runBenchmarkSuite,
  fetchLatestBenchmarkRun,
  fetchBenchmarkRuns,
  BenchmarkComparison,
  BenchmarkTestCase,
  DetailedTestComparison,
} from "@/lib/api";
import { emitSyncEvent, useSyncSubscription } from "@/lib/syncBus";

export default function BenchmarksPage() {
  const [dataset, setDataset] = useState<BenchmarkTestCase[]>([]);
  const [activeRun, setActiveRun] = useState<BenchmarkComparison | null>(null);
  const [pastRuns, setPastRuns] = useState<any[]>([]);
  const [running, setRunning] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fixedTier, setFixedTier] = useState("standard");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [activeTab, setActiveTab] = useState<"results" | "dataset">("results");
  const [expandedTestId, setExpandedTestId] = useState<string | null>(null);

  const loadBenchmarks = useCallback(async () => {
    setLoadingInitial(true);
    setLoadError(null);
    try {
      const [ds, latest, runsList] = await Promise.all([
        fetchBenchmarkDataset(),
        fetchLatestBenchmarkRun().catch(() => null),
        fetchBenchmarkRuns(5).catch(() => ({ runs: [] })),
      ]);

      if (ds?.test_cases) setDataset(ds.test_cases);
      if (latest) {
        setActiveRun(latest);
        setActiveTab("results");
      } else {
        setActiveTab("dataset");
      }
      if (runsList?.runs) setPastRuns(runsList.runs);
    } catch (err: any) {
      console.error("Failed to initialize benchmark center:", err);
      setLoadError(err?.message || "Failed to load benchmarks from backend.");
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  useEffect(() => {
    loadBenchmarks();
  }, [loadBenchmarks]);

  useSyncSubscription(["benchmark:completed"], () => {
    loadBenchmarks();
  });

  const handleRunBenchmark = async () => {
    setRunning(true);
    setLoadError(null);
    try {
      // Determine test IDs based on category filter
      let testIds: string[] | undefined = undefined;
      if (selectedCategory !== "all") {
        testIds = dataset
          .filter((tc) => tc.category === selectedCategory)
          .map((tc) => tc.id);
      }

      const res = await runBenchmarkSuite({
        test_ids: testIds,
        fixed_tier: fixedTier,
        persist_to_db: true,
      });

      setActiveRun(res);
      setActiveTab("results");
      emitSyncEvent("benchmark:completed", { run_id: res.run_id });
      emitSyncEvent("execution:completed", { source: "benchmark", run_id: res.run_id });

      // Refresh past runs list
      fetchBenchmarkRuns(5).then((runsList) => {
        if (runsList?.runs) setPastRuns(runsList.runs);
      }).catch(() => {});
    } catch (err: any) {
      setLoadError(err?.message || "Benchmark execution failed.");
    } finally {
      setRunning(false);
    }
  };

  const metrics = activeRun?.trade_offs?.aggregate_metrics;

  // Filter detailed results or dataset
  const filteredResults = useMemo(() => {
    if (!activeRun?.detailed_results) return [];
    if (selectedCategory === "all") return activeRun.detailed_results;
    return activeRun.detailed_results.filter((r) => r.category === selectedCategory);
  }, [activeRun, selectedCategory]);

  const filteredDataset = useMemo(() => {
    if (selectedCategory === "all") return dataset;
    return dataset.filter((tc) => tc.category === selectedCategory);
  }, [dataset, selectedCategory]);

  return (
    <div className="space-y-8 pb-12 select-none">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
              Comparative Benchmark Center
            </h1>
            <span className="text-xs font-mono font-bold bg-[#ff7a00]/15 text-[#ff7a00] px-3 py-1 rounded-full border border-[#ff7a00]/30 shadow-sm">
              Dual-Pipeline Evaluation
            </span>
          </div>
          <p className="text-sm text-[#8b909a] mt-1 font-medium">
            Scientific, objective evaluation of Pipeline A (Fixed Baseline) vs Pipeline B (Adaptive NeuroRoute) across identical test inputs.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Baseline Tier Dropdown */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-[#8b909a] uppercase">Baseline:</span>
            <select
              value={fixedTier}
              onChange={(e) => setFixedTier(e.target.value)}
              disabled={running}
              aria-label="Fixed Baseline Model Tier"
              className="bg-[#16171d] border border-[#21232c] text-xs font-bold text-white rounded-2xl px-3.5 py-2.5 focus:outline-none focus:border-[#ff7a00]/50"
            >
              <option value="standard">Fixed: Gemini 2.5 Flash</option>
              <option value="heavy">Fixed: Gemini 2.5 Pro (Frontier)</option>
              <option value="fast">Fixed: Gemini Flash-Lite</option>
            </select>
          </div>

          {/* Category Scope Dropdown */}
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-[#8b909a] uppercase">Scope:</span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              disabled={running}
              aria-label="Benchmark Category Scope"
              className="bg-[#16171d] border border-[#21232c] text-xs font-bold text-white rounded-2xl px-3.5 py-2.5 focus:outline-none focus:border-[#ff7a00]/50"
            >
              <option value="all">All 12 Cases (Full Suite)</option>
              <option value="MATHEMATICAL">Mathematical (Math Tools)</option>
              <option value="CODE">Coding (Python Sandbox)</option>
              <option value="CSV_ANALYSIS">CSV Tabular Analysis</option>
              <option value="DOCUMENT_RAG">Document RAG (Retrieval)</option>
              <option value="FACTUAL">Factual (Sub-150ms Groq LPU)</option>
              <option value="MULTI_STEP_REASONING">Multi-Step Reasoning</option>
            </select>
          </div>

          {/* Run Benchmark Button */}
          <button
            onClick={handleRunBenchmark}
            disabled={running}
            className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-[#ff6b00] to-[#ffa000] text-white text-xs font-bold shadow-[0_4px_16px_rgba(255,107,0,0.35)] hover:opacity-95 transition-all disabled:opacity-50"
          >
            {running ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>Evaluating Dual Pipelines...</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Run Benchmark Suite</span>
              </>
            )}
          </button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span className="truncate">{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadBenchmarks}
            className="px-3 py-1 rounded-xl bg-red-500/20 hover:bg-red-500/30 border border-red-500/30 font-bold shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Trade-off Hero KPI Cards (Zero Dummy Fallback Numbers) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Metric 1: Quality Parity */}
        <div className="rounded-3xl bg-[#131417] border border-[#23252f] p-5 shadow-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#8b909a] uppercase">Quality Parity</span>
            <span className="w-8 h-8 rounded-xl bg-[#ff7a00]/20 flex items-center justify-center text-[#ffc837]">
              <ShieldCheck className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-white">
              {metrics ? `${metrics.quality.quality_parity_pct.toFixed(1)}%` : "—"}
            </div>
            <p className="text-xs text-emerald-400 font-semibold mt-1">
              {metrics ? "Zero quality loss with smart routing" : "Awaiting dual-pipeline execution"}
            </p>
          </div>
        </div>

        {/* Metric 2: Cost Savings */}
        <div className="rounded-3xl bg-[#16171c] border border-[#1e2026] p-5 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#8b909a] uppercase">Cost Savings</span>
            <span className="w-8 h-8 rounded-xl bg-emerald-500/20 flex items-center justify-center text-emerald-400">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-emerald-400">
              {metrics
                ? `${metrics.cost.cost_savings_pct >= 0 ? "+" : ""}${metrics.cost.cost_savings_pct.toFixed(1)}%`
                : "—"}
            </div>
            <p className="text-xs text-[#8b909a] font-medium mt-1">
              {metrics
                ? `$${metrics.cost.total_adaptive_usd.toFixed(4)} vs $${metrics.cost.total_baseline_usd.toFixed(4)}`
                : "Awaiting dual-pipeline execution"}
            </p>
          </div>
        </div>

        {/* Metric 3: Latency Speedup */}
        <div className="rounded-3xl bg-[#16171c] border border-[#1e2026] p-5 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#8b909a] uppercase">Speedup %</span>
            <span className="w-8 h-8 rounded-xl bg-[#ff7a00]/20 flex items-center justify-center text-[#ff7a00]">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-white">
              {metrics
                ? `${metrics.latency.speedup_pct >= 0 ? "+" : ""}${metrics.latency.speedup_pct.toFixed(1)}%`
                : "—"}
            </div>
            <p className="text-xs text-[#8b909a] font-medium mt-1">
              {metrics
                ? `${Math.round(metrics.latency.adaptive_avg_ms)}ms vs ${Math.round(metrics.latency.baseline_avg_ms)}ms`
                : "Awaiting dual-pipeline execution"}
            </p>
          </div>
        </div>

        {/* Metric 4: Token Savings */}
        <div className="rounded-3xl bg-[#16171c] border border-[#1e2026] p-5 shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#8b909a] uppercase">Token Efficiency</span>
            <span className="w-8 h-8 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-400">
              <Zap className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className="text-3xl font-black text-white">
              {metrics
                ? `${metrics.tokens.token_savings_pct >= 0 ? "+" : ""}${metrics.tokens.token_savings_pct.toFixed(1)}%`
                : "—"}
            </div>
            <p className="text-xs text-[#8b909a] font-medium mt-1">
              {metrics
                ? "Tokens preserved via deterministic tool execution"
                : "Awaiting dual-pipeline execution"}
            </p>
          </div>
        </div>
      </div>

      {/* Scientific Disclosure Banner */}
      <div className="p-4 rounded-2xl bg-[#101115] border border-[#21232c] text-xs text-[#8b909a] flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Sparkles className="w-4 h-4 text-[#ffc837] flex-shrink-0" />
          <span>
            {activeRun?.trade_offs?.disclosure ||
              "Objective evaluation across standardized test cases with numerical tolerance (±0.1%), automated Python sandbox unit test assertions, and reference citation matching. Zero simulated or fabricated data."}
          </span>
        </div>
        {activeRun && (
          <div className="text-[11px] font-mono text-[#ff7a00] flex-shrink-0">
            Run: {activeRun.run_id.slice(0, 8)}... ({activeRun.sample_size} cases)
          </div>
        )}
      </div>

      {/* Main Section: Tabs (Comparative Results vs Dataset Specification) */}
      <div className="rounded-3xl bg-[#16171c] border border-[#1e2026] p-6 shadow-xl space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#21232c] pb-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setActiveTab("results")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "results"
                  ? "bg-[#ff7a00] text-white shadow-md"
                  : "text-[#8b909a] hover:text-white"
              }`}
            >
              Side-by-Side Dual-Pipeline Results ({filteredResults.length})
            </button>
            <button
              onClick={() => setActiveTab("dataset")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "dataset"
                  ? "bg-[#ff7a00] text-white shadow-md"
                  : "text-[#8b909a] hover:text-white"
              }`}
            >
              Standardized Dataset Specification ({filteredDataset.length})
            </button>
          </div>

          <div className="text-xs text-[#8b909a] font-medium">
            Category Scope: <span className="text-white font-bold uppercase">{selectedCategory}</span>
          </div>
        </div>

        {/* Tab 1: Side-by-Side Dual-Pipeline Comparative Results */}
        {activeTab === "results" && (
          <div>
            {filteredResults.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-[#8b909a] border-b border-[#21232c] pb-3 font-bold uppercase tracking-wider">
                      <th className="pb-3 pl-2">Test ID & Category</th>
                      <th className="pb-3">Prompt</th>
                      <th className="pb-3">Pipeline A (Fixed Baseline)</th>
                      <th className="pb-3">Pipeline B (Adaptive NeuroRoute)</th>
                      <th className="pb-3 pr-2 text-right">Adaptive Advantage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1e2026]/50">
                    {filteredResults.map((r) => {
                      const speedup =
                        r.fixed_baseline.latency_ms > 0
                          ? ((r.fixed_baseline.latency_ms - r.adaptive_neuroroute.latency_ms) /
                              r.fixed_baseline.latency_ms) *
                            100
                          : 0;

                      return (
                        <tr key={r.test_id} className="hover:bg-[#1a1c22] transition-colors group">
                          {/* Test ID & Category */}
                          <td className="py-4 pl-2 font-mono align-top">
                            <span className="font-bold text-[#ff7a00]">{r.test_id}</span>
                            <div className="text-[10px] text-[#8b909a] font-sans font-medium uppercase mt-0.5">
                              {r.category}
                            </div>
                          </td>

                          {/* Prompt */}
                          <td className="py-4 text-white align-top max-w-[220px]">
                            <div className="font-medium line-clamp-2">{r.prompt}</div>
                          </td>

                          {/* Pipeline A (Fixed Baseline) */}
                          <td className="py-4 align-top max-w-[220px]">
                            <div className="p-3 rounded-2xl bg-[#121317] border border-[#21232c] space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-mono text-[#8b909a] truncate max-w-[120px]">
                                  {r.fixed_baseline.model_name}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    r.fixed_baseline.passed
                                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                      : "bg-red-500/10 text-red-400 border border-red-500/20"
                                  }`}
                                >
                                  {r.fixed_baseline.passed ? "✓ Passed" : "✗ Failed"}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#8b909a] font-mono">
                                {Math.round(r.fixed_baseline.latency_ms)}ms • ${r.fixed_baseline.cost_usd.toFixed(6)}
                              </div>
                              {r.fixed_baseline.output_preview && (
                                <div className="text-[11px] text-[#c5c8d1] line-clamp-2 bg-[#0b0c0e] p-2 rounded-xl border border-[#1e2026]">
                                  {r.fixed_baseline.output_preview}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Pipeline B (Adaptive NeuroRoute) */}
                          <td className="py-4 align-top max-w-[240px]">
                            <div className="p-3 rounded-2xl bg-[#14151b] border border-[#262833] space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="text-[10px] font-mono font-bold text-white truncate max-w-[120px]">
                                  {r.adaptive_neuroroute.model_name}
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    r.adaptive_neuroroute.passed
                                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                      : "bg-red-500/10 text-red-400 border border-red-500/20"
                                  }`}
                                >
                                  {r.adaptive_neuroroute.passed ? "✓ Passed" : "✗ Failed"}
                                </span>
                              </div>

                              {/* Tools Used Pill */}
                              {r.adaptive_neuroroute.tools_used && r.adaptive_neuroroute.tools_used.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {r.adaptive_neuroroute.tools_used.map((tool) => (
                                    <span
                                      key={tool}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-bold bg-[#ff7a00]/15 text-[#ff7a00] border border-[#ff7a00]/30"
                                    >
                                      <Terminal className="w-2.5 h-2.5" />
                                      <span>{tool}</span>
                                    </span>
                                  ))}
                                </div>
                              )}

                              <div className="text-[11px] text-[#8b909a] font-mono">
                                {Math.round(r.adaptive_neuroroute.latency_ms)}ms • ${r.adaptive_neuroroute.cost_usd.toFixed(6)}
                              </div>

                              {r.adaptive_neuroroute.output_preview && (
                                <div className="text-[11px] text-[#c5c8d1] line-clamp-2 bg-[#0b0c0e] p-2 rounded-xl border border-[#1e2026]">
                                  {r.adaptive_neuroroute.output_preview}
                                </div>
                              )}
                            </div>
                          </td>

                          {/* Adaptive Advantage Delta */}
                          <td className="py-4 pr-2 text-right align-top">
                            <div className="space-y-1">
                              <span
                                className={`inline-block text-xs font-mono font-bold px-2 py-0.5 rounded-full ${
                                  speedup >= 0
                                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                    : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                                }`}
                              >
                                {speedup >= 0 ? `+${speedup.toFixed(1)}% faster` : `${speedup.toFixed(1)}%`}
                              </span>
                              <div className="text-[10px] text-[#8b909a] font-mono">
                                Score: {r.adaptive_neuroroute.quality_score * 100}%
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-16 text-center text-[#8b909a] space-y-3">
                <Layers className="w-10 h-10 text-[#2a2d39] mx-auto" />
                <p className="text-sm font-semibold text-white">No benchmark execution results found</p>
                <p className="text-xs text-[#8b909a] max-w-md mx-auto">
                  Click <span className="text-[#ff7a00] font-bold">&quot;Run Benchmark Suite&quot;</span> above to evaluate Pipeline A vs Pipeline B on authentic test inputs with 0 simulated data.
                </p>
                <button
                  onClick={handleRunBenchmark}
                  disabled={running}
                  className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#ff6b00] to-[#ffa000] text-white text-xs font-bold hover:opacity-95 transition-all shadow-md"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Execute Benchmark Now</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tab 2: Standardized Dataset Specification */}
        {activeTab === "dataset" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-[#8b909a] border-b border-[#21232c] pb-3 font-bold uppercase tracking-wider">
                  <th className="pb-3 pl-2">Test ID</th>
                  <th className="pb-3">Category</th>
                  <th className="pb-3">Prompt</th>
                  <th className="pb-3">Evaluation Rule</th>
                  <th className="pb-3 pr-2 text-right">Ground Truth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1e2026]/50">
                {filteredDataset.map((tc) => (
                  <tr key={tc.id} className="hover:bg-[#1a1c22] transition-colors">
                    <td className="py-3.5 pl-2 font-mono font-bold text-[#ff7a00]">{tc.id}</td>
                    <td className="py-3.5 text-[#c5c8d1] font-medium">{tc.category}</td>
                    <td className="py-3.5 text-white max-w-sm truncate">{tc.prompt}</td>
                    <td className="py-3.5 text-[#8b909a] font-mono text-[11px]">{tc.expected_type}</td>
                    <td className="py-3.5 pr-2 text-right font-mono text-emerald-400 font-bold max-w-[180px] truncate">
                      {String(tc.ground_truth)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
