"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  Filter,
  History,
  Info,
  Layers,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Terminal,
  TrendingDown,
  Workflow,
  XCircle,
  Zap,
} from "lucide-react";
import {
  BaselineTierOption,
  BenchmarkComparison,
  BenchmarkRunSummary,
  BenchmarkTestCase,
  fetchBenchmarkDataset,
  fetchBenchmarkRunDetails,
  fetchBenchmarkRuns,
  fetchLatestBenchmarkRun,
  runBenchmarkSuite,
} from "@/lib/api";
import {
  DEFAULT_BASELINE_OPTIONS,
  formatCategoryLabel,
  formatSignedPercent,
  getParityTone,
  getSavingsTone,
} from "@/lib/benchmarkUtils";
import { emitSyncEvent, useSyncSubscription } from "@/lib/syncBus";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";

export default function BenchmarksPage() {
  const [dataset, setDataset] = useState<BenchmarkTestCase[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [baselineOptions, setBaselineOptions] = useState<BaselineTierOption[]>(DEFAULT_BASELINE_OPTIONS);
  const [activeRun, setActiveRun] = useState<BenchmarkComparison | null>(null);
  const [pastRuns, setPastRuns] = useState<BenchmarkRunSummary[]>([]);
  const [running, setRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingRunId, setLoadingRunId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [fixedTier, setFixedTier] = useState("standard");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [activeTab, setActiveTab] = useState<"results" | "dataset">("results");
  const [expandedTestId, setExpandedTestId] = useState<string | null>(null);

  // Elapsed timer while a benchmark suite is actively executing
  useEffect(() => {
    if (!running) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [running]);

  const loadBenchmarks = useCallback(async () => {
    setLoadingInitial(true);
    setLoadError(null);
    try {
      const [ds, latest, runsList] = await Promise.all([
        fetchBenchmarkDataset(),
        fetchLatestBenchmarkRun().catch(() => null),
        fetchBenchmarkRuns(10).catch(() => ({ count: 0, runs: [] })),
      ]);

      if (ds?.test_cases) setDataset(ds.test_cases);
      if (ds?.categories && ds.categories.length > 0) setCategories(ds.categories);
      if (ds?.baseline_options && ds.baseline_options.length > 0) {
        setBaselineOptions(ds.baseline_options);
      }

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

  const handleSelectPastRun = async (runId: string) => {
    if (!runId || runId === activeRun?.run_id) return;
    setLoadingRunId(runId);
    setLoadError(null);
    setExpandedTestId(null);
    try {
      const detail = await fetchBenchmarkRunDetails(runId);
      setActiveRun(detail);
      setActiveTab("results");
    } catch (err: any) {
      setLoadError(err?.message || "Failed to load selected benchmark run.");
    } finally {
      setLoadingRunId(null);
    }
  };

  const handleRunBenchmark = async () => {
    setRunning(true);
    setLoadError(null);
    setExpandedTestId(null);
    try {
      let testIds: string[] | undefined = undefined;
      if (selectedCategory !== "all") {
        testIds = dataset
          .filter((tc) => tc.category === selectedCategory)
          .map((tc) => tc.id);
      }

      const res = await runBenchmarkSuite({
        test_ids: testIds,
        fixed_tier: fixedTier,
        bypass_cache: true,
        persist_to_db: true,
      });

      setActiveRun(res);
      setActiveTab("results");
      emitSyncEvent("benchmark:completed", { run_id: res.run_id });
      emitSyncEvent("execution:completed", { source: "benchmark", run_id: res.run_id });

      fetchBenchmarkRuns(10)
        .then((runsList) => {
          if (runsList?.runs) setPastRuns(runsList.runs);
        })
        .catch(() => {});
    } catch (err: any) {
      setLoadError(err?.message || "Benchmark execution failed.");
    } finally {
      setRunning(false);
    }
  };

  const selectedBaselineOption = useMemo(
    () => baselineOptions.find((o) => o.tier_value === fixedTier) || baselineOptions[0],
    [baselineOptions, fixedTier]
  );

  const metrics = activeRun?.trade_offs?.aggregate_metrics;
  const categoryBreakdown = activeRun?.trade_offs?.category_breakdown || {};
  const availableCategories = useMemo(
    () => (categories.length > 0 ? categories : Array.from(new Set(dataset.map((d) => d.category)))),
    [categories, dataset]
  );

  const filteredResults = useMemo(() => {
    if (!activeRun?.detailed_results) return [];
    if (selectedCategory === "all") return activeRun.detailed_results;
    return activeRun.detailed_results.filter((r) => r.category === selectedCategory);
  }, [activeRun, selectedCategory]);

  const filteredDataset = useMemo(() => {
    if (selectedCategory === "all") return dataset;
    return dataset.filter((tc) => tc.category === selectedCategory);
  }, [dataset, selectedCategory]);

  const parityPct = metrics?.quality?.quality_parity_pct ?? 0;
  const parityTone = getParityTone(
    parityPct,
    metrics?.reliability?.adaptive_pass_count,
    metrics?.reliability?.baseline_pass_count,
    activeRun?.sample_size
  );

  const costSavingsPct = metrics?.cost?.cost_savings_pct ?? 0;
  const costTone = getSavingsTone(costSavingsPct);

  const speedupPct = metrics?.latency?.speedup_pct ?? 0;
  const speedTone = getSavingsTone(speedupPct);

  const tokenSavingsPct = metrics?.tokens?.token_savings_pct ?? 0;
  const tokenTone = getSavingsTone(tokenSavingsPct);

  const activeRunBaselineModel =
    activeRun?.baseline_model_name ||
    activeRun?.trade_offs?.baseline_model_name ||
    selectedBaselineOption?.model_id ||
    "gemini-3.5-flash";

  const isPartialHistoricalRun =
    Boolean(activeRun) &&
    dataset.length > 0 &&
    (activeRun?.sample_size || 0) < dataset.length &&
    selectedCategory === "all";

  return (
    <div className="space-y-6 pb-14">
      {/* Row 1: Clean Title, Single-Line Badge & Run History Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight">
              Comparative Benchmark Center
            </h1>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#ff7a00]/12 dark:bg-[#ff7a00]/15 text-nr-accent border border-[#ff7a00]/30 whitespace-nowrap shrink-0">
              <Zap className="w-3 h-3 text-[#ff7a00]" />
              Dual-Pipeline Evaluation
            </span>
          </div>
          <p className="text-sm text-nr-muted font-medium max-w-3xl">
            Objective head-to-head evaluation comparing Pipeline A (Monolithic Fixed Baseline) vs Pipeline B
            (NeuroRoute Dynamic Routing + Zero-Token Tools) across standardized ground-truth test cases.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {pastRuns.length > 0 && (
            <div className="flex items-center gap-2 bg-nr-surface border border-nr-border rounded-xl px-3 py-2 shadow-sm">
              <History className="w-3.5 h-3.5 text-[#ff7a00] shrink-0" />
              <select
                aria-label="Load historical benchmark run"
                value={activeRun?.run_id || ""}
                disabled={running || Boolean(loadingRunId)}
                onChange={(e) => handleSelectPastRun(e.target.value)}
                className="bg-transparent text-xs font-semibold text-nr-ink focus:outline-none cursor-pointer max-w-[230px]"
              >
                {pastRuns.map((r) => {
                  const idShort = (r.run_id || r.id).slice(0, 8);
                  const parity = r.quality_parity_pct != null ? `${r.quality_parity_pct.toFixed(0)}% parity` : r.status;
                  return (
                    <option key={r.id} value={r.id}>
                      Run {idShort} · {r.sample_size} cases · {r.baseline_tier} ({parity})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <button
            type="button"
            onClick={loadBenchmarks}
            disabled={loadingInitial || running}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-nr-surface hover:bg-nr-subtle border border-nr-border text-xs font-semibold text-nr-secondary hover:text-nr-ink transition-colors disabled:opacity-50 shadow-sm cursor-pointer"
            title="Refresh dataset and saved benchmark runs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingInitial || loadingRunId ? "animate-spin text-[#ff7a00]" : ""}`} />
            <span>Refresh</span>
          </button>

          <Link
            href="/routing-guide"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-nr-surface hover:bg-nr-subtle border border-nr-border text-xs font-semibold text-nr-secondary hover:text-nr-ink transition-colors shadow-sm"
          >
            <Info className="w-3.5 h-3.5 text-[#ff7a00]" />
            <span>Methodology</span>
          </Link>
        </div>
      </div>

      {/* Row 2: Dedicated Unified Execution Toolbar (Flush Alignment, Zero Button Wrapping) */}
      <div className="rounded-2xl bg-nr-surface border border-nr-border p-3.5 sm:p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
          {/* Baseline Model Selector */}
          <div className="flex flex-col gap-1 min-w-0 sm:min-w-[260px]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-nr-muted flex items-center gap-1">
                <Cpu className="w-3 h-3 text-[#ff7a00]" />
                Pipeline A Baseline Model
              </span>
              {selectedBaselineOption && (
                <span className="text-[10px] font-mono text-nr-accent font-semibold truncate">
                  {selectedBaselineOption.model_id}
                </span>
              )}
            </div>
            <select
              value={fixedTier}
              onChange={(e) => setFixedTier(e.target.value)}
              disabled={running}
              aria-label="Fixed Baseline Model Tier"
              className="w-full bg-nr-subtle border border-nr-border hover:border-nr-strongBorder text-xs font-bold text-nr-ink rounded-xl px-3 py-2 focus:outline-none focus:border-[#ff7a00]/60 cursor-pointer"
            >
              {baselineOptions.map((opt) => (
                <option key={opt.tier_value} value={opt.tier_value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="hidden lg:block w-px h-10 bg-nr-border shrink-0" />

          {/* Scope Selector */}
          <div className="flex flex-col gap-1 min-w-0 sm:min-w-[230px]">
            <span className="text-[10px] font-bold uppercase tracking-wider text-nr-muted flex items-center gap-1">
              <Filter className="w-3 h-3 text-[#ff7a00]" />
              Evaluation Suite Scope
            </span>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              disabled={running}
              aria-label="Benchmark Category Scope"
              className="w-full bg-nr-subtle border border-nr-border hover:border-nr-strongBorder text-xs font-bold text-nr-ink rounded-xl px-3 py-2 focus:outline-none focus:border-[#ff7a00]/60 cursor-pointer"
            >
              <option value="all">All {dataset.length || 12} Cases (Full Suite)</option>
              {availableCategories.map((cat) => {
                const count = dataset.filter((d) => d.category === cat).length;
                return (
                  <option key={cat} value={cat}>
                    {formatCategoryLabel(cat)} ({count})
                  </option>
                );
              })}
            </select>
          </div>
        </div>

        {/* Flush Primary Run CTA */}
        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 lg:pt-0">
          <div className="hidden xl:flex flex-col text-right pr-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-nr-muted">
              Pipeline B
            </span>
            <span className="text-xs font-bold text-nr-ink">
              Auto Adaptive Router
            </span>
          </div>

          <button
            type="button"
            onClick={handleRunBenchmark}
            disabled={running || dataset.length === 0}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#ff6b00] to-[#ffa000] text-white text-xs font-bold shadow-[0_4px_16px_rgba(255,107,0,0.3)] hover:brightness-105 transition-all disabled:opacity-55 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {running ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                <span>
                  Running {filteredDataset.length || 12} Cases ({elapsedSec}s)...
                </span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>
                  {selectedCategory === "all"
                    ? "Run Benchmark Suite"
                    : `Run ${filteredDataset.length} ${formatCategoryLabel(selectedCategory, true)} Cases`}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Live Execution Progress Strip */}
      {running && (
        <div className="rounded-2xl bg-[#ff7a00]/10 border border-[#ff7a00]/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ff7a00] animate-ping shrink-0" />
            <span className="font-semibold text-nr-ink">
              Executing Dual-Pipeline Evaluation ({filteredDataset.length} test cases × 2 pipelines, cache bypassed)...
            </span>
          </div>
          <span className="font-mono text-nr-accent font-bold">
            Baseline: {selectedBaselineOption?.model_id} · Elapsed: {elapsedSec}s
          </span>
        </div>
      )}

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
            onClick={loadBenchmarks}
            className="px-3 py-1 rounded-xl bg-red-100 hover:bg-red-200 dark:bg-red-500/20 dark:hover:bg-red-500/30 border border-red-300 dark:border-red-500/30 font-bold shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* 4-Card Honest KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
        {/* KPI 1: Quality Parity */}
        <div className="rounded-3xl bg-nr-surface border border-nr-border p-5 shadow-md dark:shadow-2xl flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-nr-muted uppercase tracking-wider">Quality Parity</span>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${parityTone.badgeClass}`}>
              {metrics ? parityTone.badgeLabel : "Standby"}
            </span>
          </div>
          <div className="mt-3 flex items-baseline justify-between gap-2">
            <div className={`text-3xl font-black ${metrics ? parityTone.valueClass : "text-nr-ink"}`}>
              {metrics ? `${parityPct.toFixed(1)}%` : "—"}
            </div>
            <ShieldCheck className="w-4 h-4 text-[#ff7a00] shrink-0" />
          </div>
          <p className={`text-xs font-semibold mt-2 ${metrics ? parityTone.subtitleClass : "text-nr-muted"}`}>
            {metrics ? parityTone.subtitle : "Awaiting dual-pipeline execution"}
          </p>
        </div>

        {/* KPI 2: Cost Savings */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-5 shadow-md dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-nr-muted uppercase tracking-wider">Cost Savings</span>
            <span className="w-8 h-8 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className={`text-3xl font-black ${metrics ? costTone.valueClass : "text-nr-ink"}`}>
              {metrics ? formatSignedPercent(costSavingsPct) : "—"}
            </div>
            <p className="text-xs text-nr-muted font-medium mt-2">
              {metrics
                ? `$${metrics.cost.total_adaptive_usd.toFixed(4)} adaptive vs $${metrics.cost.total_baseline_usd.toFixed(4)} baseline`
                : "Awaiting dual-pipeline execution"}
            </p>
          </div>
        </div>

        {/* KPI 3: Speedup % */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-5 shadow-md dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-nr-muted uppercase tracking-wider">Latency Speedup</span>
            <span className="w-8 h-8 rounded-xl bg-[#ff7a00]/15 dark:bg-[#ff7a00]/20 flex items-center justify-center text-[#ff7a00]">
              <Clock className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className={`text-3xl font-black ${metrics ? speedTone.valueClass : "text-nr-ink"}`}>
              {metrics ? formatSignedPercent(speedupPct) : "—"}
            </div>
            <p className="text-xs text-nr-muted font-medium mt-2">
              {metrics
                ? `${Math.round(metrics.latency.adaptive_avg_ms)}ms vs ${Math.round(metrics.latency.baseline_avg_ms)}ms avg/case`
                : "Awaiting dual-pipeline execution"}
            </p>
          </div>
        </div>

        {/* KPI 4: Token Efficiency */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-5 shadow-md dark:shadow-lg flex flex-col justify-between">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-nr-muted uppercase tracking-wider">Token Efficiency</span>
            <span className="w-8 h-8 rounded-xl bg-purple-500/15 dark:bg-purple-500/20 flex items-center justify-center text-purple-700 dark:text-purple-400">
              <Zap className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-3">
            <div className={`text-3xl font-black ${metrics ? tokenTone.valueClass : "text-nr-ink"}`}>
              {metrics ? formatSignedPercent(tokenSavingsPct) : "—"}
            </div>
            <p className="text-xs text-nr-muted font-medium mt-2">
              {metrics
                ? `${Math.round(metrics.tokens.adaptive_avg_tokens)} vs ${Math.round(metrics.tokens.baseline_avg_tokens)} avg tokens`
                : "Awaiting dual-pipeline execution"}
            </p>
          </div>
        </div>
      </div>

      {/* Category Performance Breakdown Strip */}
      {activeRun && Object.keys(categoryBreakdown).length > 0 && (
        <div className="rounded-3xl bg-nr-surface border border-nr-border p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#ff7a00]" />
              <h2 className="text-sm font-extrabold text-nr-ink tracking-wide">
                Per-Category Trade-off Breakdown
              </h2>
            </div>
            <span className="text-[11px] text-nr-muted font-medium">
              Click any category tile to filter the dual-pipeline table below
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {Object.entries(categoryBreakdown).map(([cat, stat]) => {
              const isSelected = selectedCategory === cat;
              const catSpeed = stat.speedup_pct ?? 0;
              const catCostSav = stat.cost_savings_pct ?? 0;
              const adaptPct = Math.round((stat.adaptive_quality ?? 0) * 100);
              const basePct = Math.round((stat.baseline_quality ?? 0) * 100);

              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory((prev) => (prev === cat ? "all" : cat))}
                  className={`text-left p-3 rounded-2xl border transition-all cursor-pointer ${
                    isSelected
                      ? "bg-[#ff7a00]/10 border-[#ff7a00] shadow-sm"
                      : "bg-nr-subtle border-nr-border hover:border-nr-strongBorder"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-nr-ink truncate">
                      {formatCategoryLabel(cat, true)}
                    </span>
                    <span className="text-[10px] font-mono text-nr-muted">({stat.count})</span>
                  </div>
                  <div className="mt-2 flex items-baseline justify-between text-xs font-mono">
                    <span className="text-nr-ink font-bold">{adaptPct}%</span>
                    <span className="text-[10px] text-nr-muted">vs {basePct}%</span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] font-mono">
                    <span className={catCostSav >= 0 ? "text-emerald-700 dark:text-emerald-400 font-bold" : "text-rose-700 dark:text-rose-400 font-bold"}>
                      {formatSignedPercent(catCostSav)} $
                    </span>
                    {stat.speedup_pct !== undefined && (
                      <span className={catSpeed >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}>
                        {formatSignedPercent(catSpeed)} ms
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Disclosure & Run Context Banner */}
      <div className="p-4 rounded-2xl bg-nr-subtle border border-nr-border text-xs text-nr-muted flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <Sparkles className="w-4 h-4 text-[#d97706] dark:text-[#ffc837] shrink-0 mt-0.5 sm:mt-0" />
          <div className="space-y-0.5">
            <div>
              {activeRun?.trade_offs?.disclosure ||
                "Objective evaluation across standardized test cases with numerical tolerance (±0.1%), isolated Python sandbox unit tests, and reference citation checks. Zero simulated or fabricated data."}
            </div>
            {isPartialHistoricalRun && (
              <div className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                Showing a partial historical run ({activeRun?.sample_size} of {dataset.length} cases). Click{" "}
                <strong className="underline">Run Benchmark Suite</strong> above to evaluate all {dataset.length} cases cleanly.
              </div>
            )}
          </div>
        </div>

        {activeRun && (
          <div className="flex flex-wrap items-center gap-2 shrink-0 text-[11px] font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-nr-surface border border-nr-border text-nr-secondary">
              Baseline: <strong className="text-nr-ink">{activeRunBaselineModel}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-nr-surface border border-nr-border text-nr-accent font-bold">
              Run: {activeRun.run_id.slice(0, 8)} ({activeRun.sample_size} cases)
            </span>
          </div>
        )}
      </div>

      {/* Main Results & Dataset Section */}
      <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-5 sm:p-6 shadow-md dark:shadow-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-nr-border pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("results")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === "results"
                  ? "bg-[#ff7a00] text-white shadow-md"
                  : "bg-nr-subtle text-nr-muted hover:text-nr-ink"
              }`}
            >
              Side-by-Side Dual-Pipeline Results ({filteredResults.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("dataset")}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === "dataset"
                  ? "bg-[#ff7a00] text-white shadow-md"
                  : "bg-nr-subtle text-nr-muted hover:text-nr-ink"
              }`}
            >
              Standardized Dataset Specification ({filteredDataset.length})
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-nr-muted font-medium">
            <span>
              Scope:{" "}
              <strong className="text-nr-ink uppercase">
                {selectedCategory === "all" ? "ALL CATEGORIES" : formatCategoryLabel(selectedCategory, true)}
              </strong>
            </span>
            {selectedCategory !== "all" && (
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className="text-[11px] font-bold text-nr-accent hover:underline cursor-pointer"
              >
                Reset Filter
              </button>
            )}
          </div>
        </div>

        {/* Tab 1: Dual-Pipeline Comparative Results */}
        {activeTab === "results" && (
          <div>
            {filteredResults.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="text-nr-muted border-b border-nr-border font-bold uppercase tracking-wider text-[11px]">
                      <th className="pb-3 pl-2 w-[110px]">Test ID</th>
                      <th className="pb-3 min-w-[200px]">Prompt</th>
                      <th className="pb-3 min-w-[240px]">Pipeline A · Fixed Baseline</th>
                      <th className="pb-3 min-w-[260px]">Pipeline B · Adaptive NeuroRoute</th>
                      <th className="pb-3 pr-2 text-right w-[140px]">Advantage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nr-subtleBorder/80">
                    {filteredResults.map((r) => {
                      const speedup =
                        r.fixed_baseline.latency_ms > 0
                          ? ((r.fixed_baseline.latency_ms - r.adaptive_neuroroute.latency_ms) /
                              r.fixed_baseline.latency_ms) *
                            100
                          : 0;
                      const isExpanded = expandedTestId === r.test_id;

                      return (
                        <React.Fragment key={r.test_id}>
                          <tr className="hover:bg-nr-subtle/50 transition-colors">
                            {/* Test ID & Category */}
                            <td className="py-4 pl-2 font-mono align-top">
                              <span className="font-bold text-nr-accent">{r.test_id}</span>
                              <div className="text-[10px] text-nr-muted font-sans font-semibold uppercase mt-1">
                                {formatCategoryLabel(r.category, true)}
                              </div>
                            </td>

                            {/* Prompt */}
                            <td className="py-4 pr-3 text-nr-ink align-top max-w-[260px]">
                              <div className="font-medium leading-relaxed line-clamp-3" title={r.prompt}>
                                {r.prompt}
                              </div>
                              <button
                                type="button"
                                onClick={() => setExpandedTestId(isExpanded ? null : r.test_id)}
                                className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-nr-accent hover:underline cursor-pointer"
                              >
                                {isExpanded ? (
                                  <>
                                    <ChevronUp className="w-3.5 h-3.5" />
                                    <span>Hide Verdict &amp; Output</span>
                                  </>
                                ) : (
                                  <>
                                    <ChevronDown className="w-3.5 h-3.5" />
                                    <span>Inspect Verdict &amp; Output</span>
                                  </>
                                )}
                              </button>
                            </td>

                            {/* Pipeline A (Fixed Baseline) */}
                            <td className="py-4 pr-3 align-top max-w-[270px]">
                              <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-mono font-semibold text-nr-secondary truncate max-w-[145px]">
                                    {r.fixed_baseline.model_name}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                      r.fixed_baseline.passed
                                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25"
                                        : "bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/25"
                                    }`}
                                  >
                                    {r.fixed_baseline.passed ? (
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                    ) : (
                                      <XCircle className="w-2.5 h-2.5" />
                                    )}
                                    <span>{r.fixed_baseline.passed ? "Passed" : "Failed"}</span>
                                  </span>
                                </div>
                                <div className="text-[11px] text-nr-muted font-mono flex flex-wrap items-center gap-x-2">
                                  <span>{Math.round(r.fixed_baseline.latency_ms)}ms</span>
                                  <span>·</span>
                                  <span>${r.fixed_baseline.cost_usd.toFixed(6)}</span>
                                  <span>·</span>
                                  <span>{r.fixed_baseline.tokens} tok</span>
                                </div>
                                {r.fixed_baseline.output_preview && (
                                  <div className="text-[11px] text-nr-secondary line-clamp-2 bg-nr-surface p-2 rounded-xl border border-nr-subtleBorder">
                                    {r.fixed_baseline.output_preview}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Pipeline B (Adaptive NeuroRoute) */}
                            <td className="py-4 pr-3 align-top max-w-[290px]">
                              <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-strongBorder/70 space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-mono font-bold text-nr-ink truncate max-w-[155px]">
                                    {r.adaptive_neuroroute.model_name}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                                      r.adaptive_neuroroute.passed
                                        ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25"
                                        : "bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/25"
                                    }`}
                                  >
                                    {r.adaptive_neuroroute.passed ? (
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                    ) : (
                                      <XCircle className="w-2.5 h-2.5" />
                                    )}
                                    <span>{r.adaptive_neuroroute.passed ? "Passed" : "Failed"}</span>
                                  </span>
                                </div>

                                {/* Tools, Confidence & Escalation Chips */}
                                <div className="flex flex-wrap items-center gap-1">
                                  {r.adaptive_neuroroute.tools_used?.map((tool) => (
                                    <span
                                      key={tool}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[9px] font-bold bg-[#ff7a00]/12 text-nr-accent border border-[#ff7a00]/30"
                                    >
                                      <Terminal className="w-2.5 h-2.5" />
                                      <span>{tool}</span>
                                    </span>
                                  ))}
                                  {r.adaptive_neuroroute.escalated && (
                                    <span className="px-2 py-0.5 rounded-md text-[9px] font-bold bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-500/30">
                                      Escalated
                                    </span>
                                  )}
                                </div>

                                <div className="text-[11px] text-nr-muted font-mono flex flex-wrap items-center gap-x-2">
                                  <span>{Math.round(r.adaptive_neuroroute.latency_ms)}ms</span>
                                  <span>·</span>
                                  <span>${r.adaptive_neuroroute.cost_usd.toFixed(6)}</span>
                                  <span>·</span>
                                  <span>{r.adaptive_neuroroute.tokens} tok</span>
                                </div>

                                {r.adaptive_neuroroute.output_preview && (
                                  <div className="text-[11px] text-nr-secondary line-clamp-2 bg-nr-surface p-2 rounded-xl border border-nr-subtleBorder">
                                    {r.adaptive_neuroroute.output_preview}
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Adaptive Advantage Delta */}
                            <td className="py-4 pr-2 text-right align-top">
                              <div className="space-y-1.5">
                                <span
                                  className={`inline-block text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                                    speedup >= 0
                                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25"
                                      : "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25"
                                  }`}
                                >
                                  {formatSignedPercent(speedup, speedup >= 0 ? "faster" : "slower")}
                                </span>
                                <div className="text-[10px] text-nr-muted font-mono">
                                  Adapt: {Math.round(r.adaptive_neuroroute.quality_score * 100)}% · Base:{" "}
                                  {Math.round(r.fixed_baseline.quality_score * 100)}%
                                </div>
                                {r.adaptive_neuroroute.execution_id && (
                                  <Link
                                    href={`/graphs?id=${r.adaptive_neuroroute.execution_id}`}
                                    className="inline-flex items-center gap-1 text-[10px] font-bold text-nr-accent hover:underline"
                                  >
                                    <Workflow className="w-3 h-3" />
                                    <span>DAG Trace</span>
                                  </Link>
                                )}
                              </div>
                            </td>
                          </tr>

                          {/* Expanded Verdict & Full Output Drawer */}
                          {isExpanded && (
                            <tr className="bg-nr-subtle/40">
                              <td colSpan={5} className="p-4">
                                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                                  {/* Pipeline A Full Inspection */}
                                  <div className="rounded-2xl bg-nr-surface border border-nr-border p-4 space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-bold uppercase tracking-wider text-nr-secondary">
                                        Pipeline A Output ({r.fixed_baseline.model_name})
                                      </span>
                                      <span className="text-[10px] font-mono text-nr-muted">
                                        Score: {(r.fixed_baseline.quality_score * 100).toFixed(0)}%
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono px-2.5 py-1.5 rounded-lg bg-nr-subtle border border-nr-border text-nr-secondary">
                                      Verdict: {r.fixed_baseline.eval_details}
                                    </div>
                                    <div className="max-h-60 overflow-y-auto p-3 rounded-xl bg-nr-code border border-nr-border text-xs">
                                      <MarkdownRenderer
                                        content={r.fixed_baseline.output_full || r.fixed_baseline.output_preview || "No output captured."}
                                      />
                                    </div>
                                  </div>

                                  {/* Pipeline B Full Inspection */}
                                  <div className="rounded-2xl bg-nr-surface border border-[#ff7a00]/30 p-4 space-y-2.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[11px] font-bold uppercase tracking-wider text-nr-accent">
                                        Pipeline B Output ({r.adaptive_neuroroute.model_name})
                                      </span>
                                      <span className="text-[10px] font-mono text-nr-muted">
                                        Conf: {Math.round((r.adaptive_neuroroute.confidence_score || 0) * 100)}%
                                        {r.adaptive_neuroroute.routing_strategy
                                          ? ` · ${r.adaptive_neuroroute.routing_strategy}`
                                          : ""}
                                      </span>
                                    </div>
                                    <div className="text-[11px] font-mono px-2.5 py-1.5 rounded-lg bg-nr-subtle border border-nr-border text-nr-secondary">
                                      Verdict: {r.adaptive_neuroroute.eval_details}
                                    </div>
                                    <div className="max-h-60 overflow-y-auto p-3 rounded-xl bg-nr-code border border-nr-border text-xs">
                                      <MarkdownRenderer
                                        content={r.adaptive_neuroroute.output_full || r.adaptive_neuroroute.output_preview || "No output captured."}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="py-16 text-center text-nr-muted space-y-3">
                <Layers className="w-10 h-10 text-nr-strongBorder mx-auto" />
                <p className="text-sm font-semibold text-nr-ink">
                  {activeRun ? "No results in this category for the selected run" : "No benchmark execution results found"}
                </p>
                <p className="text-xs text-nr-muted max-w-md mx-auto">
                  Click <span className="text-nr-accent font-bold">&quot;Run Benchmark Suite&quot;</span> above to evaluate Pipeline A vs Pipeline B on authentic test inputs.
                </p>
                <button
                  type="button"
                  onClick={handleRunBenchmark}
                  disabled={running}
                  className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#ff6b00] to-[#ffa000] text-white text-xs font-bold hover:opacity-95 transition-all shadow-md cursor-pointer"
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
                <tr className="text-nr-muted border-b border-nr-border pb-3 font-bold uppercase tracking-wider text-[11px]">
                  <th className="pb-3 pl-2">Test ID</th>
                  <th className="pb-3">Category</th>
                  <th className="pb-3">Prompt</th>
                  <th className="pb-3">Attachment</th>
                  <th className="pb-3">Evaluation Rule</th>
                  <th className="pb-3 pr-2 text-right">Ground Truth</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-nr-subtleBorder/70">
                {filteredDataset.map((tc) => (
                  <tr key={tc.id} className="hover:bg-nr-subtle transition-colors">
                    <td className="py-3.5 pl-2 font-mono font-bold text-nr-accent">{tc.id}</td>
                    <td className="py-3.5 text-nr-secondary font-medium">{formatCategoryLabel(tc.category, true)}</td>
                    <td className="py-3.5 text-nr-ink max-w-sm truncate" title={tc.prompt}>
                      {tc.prompt}
                    </td>
                    <td className="py-3.5 text-nr-muted text-[11px]">
                      {tc.has_attachments ? (
                        <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/25 font-semibold">
                          Attached
                        </span>
                      ) : (
                        <span>Text Only</span>
                      )}
                    </td>
                    <td className="py-3.5 text-nr-muted font-mono text-[11px]">{tc.expected_type}</td>
                    <td className="py-3.5 pr-2 text-right font-mono text-emerald-700 dark:text-emerald-400 font-bold max-w-[200px] truncate">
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
