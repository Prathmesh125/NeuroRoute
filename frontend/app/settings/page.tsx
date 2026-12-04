"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Database,
  Cpu,
  ShieldCheck,
  CheckCircle2,
  Lock,
  RefreshCw,
  Sparkles,
  Zap,
  Activity,
  Terminal,
  Key,
  DollarSign,
  Layers,
  AlertCircle,
  Table,
  Check,
  Copy,
  Clock,
  Radio,
} from "lucide-react";
import {
  API_BASE_URL,
  fetchSystemStatus,
  pingSystemConnections,
  resetModelBreaker,
  fetchCacheStats,
  clearSemanticCache,
  fetchGovernanceSettings,
  updateGovernanceSettings,
  resetGovernanceSettings,
  SystemStatusData,
  PingResponseData,
  GovernanceSettingsData,
} from "@/lib/api";
import { emitSyncEvent, useSyncSubscription } from "@/lib/syncBus";

export default function SettingsPage() {
  const [status, setStatus] = useState<SystemStatusData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Editable Governance Settings State (PostgreSQL-backed)
  const [govForm, setGovForm] = useState<GovernanceSettingsData>({
    max_escalations: 2,
    execution_timeout_sec: 60,
    python_sandbox_timeout_sec: 5,
    token_ceiling: 30000,
    max_cost_per_request_usd: 0.5,
    max_model_calls: 5,
    max_tool_calls: 8,
    pii_firewall_enabled: true,
    pii_mask_emails: true,
    pii_mask_phones: true,
    pii_strict_block: false,
    allow_auto_escalation: true,
    enable_semantic_cache: true,
    enable_bandit_routing: true,
  });
  const [govSavedSnapshot, setGovSavedSnapshot] = useState<string>("");
  const [savingGov, setSavingGov] = useState(false);
  const [govSaveNotice, setGovSaveNotice] = useState<string | null>(null);

  // Diagnostic Ping & Cache state
  const [pingResult, setPingResult] = useState<PingResponseData | null>(null);
  const [pinging, setPinging] = useState(false);
  const [cacheStats, setCacheStats] = useState<{ entries: number; total_hits: number; total_cost_saved_usd: number; backend: string } | null>(null);
  const [gatewayTab, setGatewayTab] = useState<"curl" | "python" | "langchain" | "cursor">("curl");
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [data, cStats, govData] = await Promise.all([
        fetchSystemStatus(),
        fetchCacheStats().catch(() => null),
        fetchGovernanceSettings().catch(() => null),
      ]);
      setStatus(data);
      if (cStats) setCacheStats(cStats);
      if (govData) {
        setGovForm(govData);
        setGovSavedSnapshot(JSON.stringify({ ...govData, updated_at: undefined }));
      }
    } catch (err: any) {
      console.error("System status error:", err);
      setError(err?.message || "Failed to load system status from backend.");
    } finally {
      setLoading(false);
    }
  }, []);

  const isGovDirty =
    Boolean(govSavedSnapshot) &&
    JSON.stringify({ ...govForm, updated_at: undefined }) !== govSavedSnapshot;

  async function handleSaveGovernance() {
    setSavingGov(true);
    setGovSaveNotice(null);
    try {
      const { updated_at: _omit, ...payload } = govForm;
      const updated = await updateGovernanceSettings(payload);
      setGovForm(updated);
      setGovSavedSnapshot(JSON.stringify({ ...updated, updated_at: undefined }));
      setGovSaveNotice("Saved to PostgreSQL & active immediately");
      emitSyncEvent("settings:updated");
      await loadData();
    } catch (err: any) {
      setGovSaveNotice(`Error: ${err?.message || "Failed to save settings"}`);
    } finally {
      setSavingGov(false);
    }
  }

  async function handleResetGovernance() {
    setSavingGov(true);
    setGovSaveNotice(null);
    try {
      const reset = await resetGovernanceSettings();
      setGovForm(reset);
      setGovSavedSnapshot(JSON.stringify({ ...reset, updated_at: undefined }));
      setGovSaveNotice("Restored environment defaults");
      emitSyncEvent("settings:updated");
      await loadData();
    } catch (err: any) {
      setGovSaveNotice(`Error: ${err?.message || "Failed to reset settings"}`);
    } finally {
      setSavingGov(false);
    }
  }

  async function runPing() {
    setPinging(true);
    try {
      const res = await pingSystemConnections();
      setPingResult(res);
    } catch (err: any) {
      console.error("Ping error:", err);
    } finally {
      setPinging(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [loadData]);

  useSyncSubscription(
    ["execution:completed", "execution:feedback", "benchmark:completed", "kb:updated", "cache:cleared", "breaker:reset"],
    () => {
      loadData();
    }
  );

  return (
    <div className="space-y-8 pb-12">
      {/* Header and Live Diagnostics Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight">
              System Settings & Status
            </h1>
            <span className="text-xs font-mono px-2.5 py-0.5 rounded-full bg-nr-subtle text-nr-muted border border-nr-border">
              v{status?.version || "1.0.0"} · {status?.environment || "production"}
            </span>
          </div>
          <p className="text-sm text-nr-muted mt-1 font-medium">
            Inspect backend database connectivity, Gemini model configuration, and execution guardrail budgets.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={runPing}
            disabled={pinging}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#ff7a00]/10 border border-[#ff7a00]/30 text-nr-accent hover:bg-[#ff7a00]/20 hover:border-[#ff7a00]/50 transition-all text-xs font-bold shadow-sm disabled:opacity-50"
          >
            <Radio className={`w-3.5 h-3.5 text-[#ff7a00] ${pinging ? "animate-spin" : ""}`} />
            <span>{pinging ? "Testing Latencies..." : "Test Connections / Ping"}</span>
          </button>

          <button
            onClick={loadData}
            disabled={loading}
            className="flex items-center gap-2 px-3 py-2 rounded-xl bg-nr-surface border border-nr-border text-nr-secondary hover:text-nr-ink hover:border-nr-strongBorder transition-all text-xs font-medium"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#ff7a00]" : ""}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-300 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-4 py-3 flex items-center justify-between gap-3 text-xs text-red-900 dark:text-red-200"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <span className="truncate">{error}</span>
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

      {/* Ping Results Notification Bar */}
      {pingResult && (
        <div className="p-4 rounded-2xl bg-nr-surface border border-nr-border shadow-md dark:shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-nr-border">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span className="text-xs font-bold text-nr-ink uppercase tracking-wider">
                Live Round-Trip Diagnostic Pings
              </span>
            </div>
            <span className="text-[11px] font-mono text-nr-muted">
              Tested at {new Date(pingResult.timestamp).toLocaleTimeString()}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3">
            <div className="p-3 rounded-xl bg-nr-subtle border border-nr-border flex items-center justify-between">
              <div>
                <span className="text-[11px] text-nr-muted block font-mono">DATABASE</span>
                <span className="text-xs font-bold text-nr-ink uppercase">
                  {pingResult.database_status}
                </span>
              </div>
              <span className="text-sm font-bold font-mono text-emerald-700 dark:text-emerald-400">
                {pingResult.database_ping_ms}ms
              </span>
            </div>

            <div className="p-3 rounded-xl bg-nr-subtle border border-nr-border flex items-center justify-between">
              <div>
                <span className="text-[11px] text-nr-muted block font-mono">GOOGLE GEMINI</span>
                <span className="text-xs font-bold text-nr-ink uppercase">
                  {pingResult.gemini_status}
                </span>
              </div>
              <span className="text-sm font-bold font-mono text-nr-accent">
                {pingResult.gemini_ping_ms > 0 ? `${pingResult.gemini_ping_ms}ms` : "Offline"}
              </span>
            </div>

            <div className="p-3 rounded-xl bg-nr-subtle border border-nr-border flex items-center justify-between">
              <div>
                <span className="text-[11px] text-nr-muted block font-mono">GROQ LPU</span>
                <span className="text-xs font-bold text-nr-ink uppercase">
                  {pingResult.groq_status}
                </span>
              </div>
              <span className="text-sm font-bold font-mono text-cyan-700 dark:text-cyan-400">
                {pingResult.groq_ping_ms > 0 ? `${pingResult.groq_ping_ms}ms` : "Standby"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Grid: 2 Columns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Card 1: Database Engine & All 9 Synchronized Tables */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 dark:bg-emerald-500/20 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <Database className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-nr-ink">Database Engine</h3>
                <p className="text-xs text-nr-muted">
                  {status?.database?.engine || "PostgreSQL 15 + pgvector"}
                </p>
              </div>
            </div>

            <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/25 dark:border-emerald-500/20">
              <span className="w-2 h-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
              <span className="capitalize">{status?.database?.status || "Operational"}</span>
            </span>
          </div>

          <p className="text-xs text-nr-muted leading-relaxed">
            Connected to {status?.database?.host_type || "cloud database instance"}. All{" "}
            <strong className="text-nr-ink font-semibold">
              {status?.database?.tables?.length || 9} core tables
            </strong>{" "}
            actively synchronized with total{" "}
            <strong className="text-emerald-700 dark:text-emerald-400 font-mono">
              {status?.database?.total_records?.toLocaleString() ?? 0}
            </strong>{" "}
            persisted records.
          </p>

          {/* Synchronized Tables Matrix */}
          <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border space-y-2.5">
            <div className="flex items-center justify-between text-xs text-nr-muted font-mono pb-1 border-b border-nr-subtleBorder">
              <span>Synchronized Table</span>
              <span>Row Count</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {status?.database?.tables?.map((tbl) => (
                <div
                  key={tbl.name}
                  className="p-2 rounded-xl bg-nr-surface border border-nr-border flex items-center justify-between"
                >
                  <span className="text-[11px] font-mono text-nr-secondary truncate" title={tbl.name}>
                    {tbl.name}
                  </span>
                  <span className="text-xs font-mono font-bold text-nr-accent ml-2">
                    {tbl.count.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border text-xs font-mono space-y-1 text-nr-secondary">
            <div className="flex justify-between">
              <span className="text-nr-muted">Driver:</span>
              <span className="text-nr-ink font-semibold">{status?.database?.engine || "PostgreSQL AsyncPG"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-nr-muted">Host Profile:</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">{status?.database?.host_type || "PostgreSQL"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-nr-muted">Isolation:</span>
              <span>Strict Subprocess & In-Memory Fallback</span>
            </div>
          </div>
        </div>

        {/* Card 2: AI Provider & Google Gemini Integration */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#ff7a00]/15 dark:bg-[#ff7a00]/20 flex items-center justify-center text-[#ff7a00]">
                <Cpu className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-nr-ink">Google Gemini Integration</h3>
                <p className="text-xs text-nr-muted">
                  {status?.providers?.gemini?.provider_name || "Official google-genai SDK"}
                </p>
              </div>
            </div>

            <span className="flex items-center gap-1.5 text-xs font-bold text-nr-accent bg-[#ff7a00]/10 px-3 py-1 rounded-full border border-[#ff7a00]/25">
              <Sparkles className="w-3.5 h-3.5 text-[#ff7a00]" />
              <span>
                {status?.providers?.gemini?.models_configured?.length || 3} Tiers Loaded
              </span>
            </span>
          </div>

          <p className="text-xs text-nr-muted leading-relaxed">
            Dynamic model tiering active across{" "}
            {status?.providers?.gemini?.models_configured?.map((m) => (
              <code key={m} className="text-nr-accent mr-1">
                {m}
              </code>
            ))}
            . Autonomous fallback engine active.
          </p>

          <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border text-xs font-mono space-y-2 text-nr-secondary">
            <div className="flex items-center justify-between">
              <span className="text-nr-muted">Provider:</span>
              <span className="text-nr-ink font-semibold">
                {status?.providers?.gemini?.provider_name || "Google GenAI SDK"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-nr-muted">Credential Masked:</span>
              <span className="text-nr-ink font-semibold">
                {status?.providers?.gemini?.key_masked || "Configured"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-nr-muted">Key Format:</span>
              <span className="text-nr-accent font-semibold">
                {status?.providers?.gemini?.key_format || "Custom Key"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-nr-muted">P50 Benchmark:</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                {status?.providers?.gemini?.p50_latency_estimate || "180ms - 280ms"}
              </span>
            </div>
          </div>

          {status?.providers?.gemini?.notice && (
            <div className="p-3 rounded-2xl bg-nr-subtle/80 border border-nr-border text-xs text-nr-muted leading-relaxed">
              <span className="text-nr-ink font-semibold block mb-1">Provider Advisory:</span>
              {status.providers.gemini.notice}
            </div>
          )}
        </div>

        {/* Card 3: Groq LPU Ultra-Fast Inference */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-cyan-500/15 dark:bg-cyan-500/20 flex items-center justify-center text-cyan-700 dark:text-cyan-400">
                <Zap className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-nr-ink">Groq LPU Inference</h3>
                <p className="text-xs text-nr-muted">
                  {status?.providers?.groq?.provider_name || "Ultra-Fast Hardware LPU Engine"}
                </p>
              </div>
            </div>

            <span className="flex items-center gap-1.5 text-xs font-bold text-cyan-700 dark:text-cyan-400 bg-cyan-500/10 px-3 py-1 rounded-full border border-cyan-500/25 dark:border-cyan-500/20">
              <span className="w-2 h-2 rounded-full bg-cyan-500 dark:bg-cyan-400 animate-pulse" />
              <span className="capitalize">{status?.providers?.groq?.status || "Active"}</span>
            </span>
          </div>

          <p className="text-xs text-nr-muted leading-relaxed">
            Ultra-fast hardware Language Processing Unit (LPU) inference powering{" "}
            {status?.providers?.groq?.models_configured?.map((m) => (
              <code key={m} className="text-cyan-700 dark:text-cyan-400 mr-1">
                {m}
              </code>
            ))}
            . Configured as live primary high-speed tier and automatic failover target.
          </p>

          <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border text-xs font-mono space-y-2 text-nr-secondary">
            <div className="flex items-center justify-between">
              <span className="text-nr-muted">Provider:</span>
              <span className="text-nr-ink font-semibold">
                {status?.providers?.groq?.provider_name || "GroqCloud OpenAI-Compatible"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-nr-muted">Credential Masked:</span>
              <span className="text-cyan-700 dark:text-cyan-400 font-semibold">
                {status?.providers?.groq?.key_masked || "Configured"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-nr-muted">Key Format:</span>
              <span className="text-nr-ink font-semibold">
                {status?.providers?.groq?.key_format || "gsk_... (GroqCloud LPU Key)"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-nr-muted">P50 Latency:</span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                {status?.providers?.groq?.p50_latency_estimate || "120ms - 150ms"}
              </span>
            </div>
          </div>

          {status?.providers?.groq?.notice && (
            <div className="p-3 rounded-2xl bg-nr-subtle/80 border border-nr-border text-xs text-nr-muted leading-relaxed">
              <span className="text-nr-ink font-semibold block mb-1">Architecture Benefit:</span>
              {status.providers.groq.notice}
            </div>
          )}
        </div>

        {/* Card 4: Editable Execution Guardrails & Budget Ceilings */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-purple-500/15 dark:bg-purple-500/20 flex items-center justify-center text-purple-700 dark:text-purple-400">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-nr-ink">Editable Budget Guardrails</h3>
                <p className="text-xs text-nr-muted">
                  Persisted in PostgreSQL · enforces live ceilings across requests
                </p>
              </div>
            </div>
            {isGovDirty && (
              <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 self-start">
                Unsaved edits
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <label className="p-3 rounded-2xl bg-nr-subtle border border-nr-border block">
              <span className="text-nr-muted block mb-1">Max Escalations (0–5)</span>
              <input
                type="number"
                min={0}
                max={5}
                value={govForm.max_escalations}
                onChange={(e) =>
                  setGovForm((prev) => ({ ...prev, max_escalations: Math.max(0, Math.min(5, Number(e.target.value) || 0)) }))
                }
                className="w-full bg-nr-surface border border-nr-strongBorder focus:border-[#ff7a00] rounded-lg px-2.5 py-1.5 text-sm font-bold text-nr-ink font-mono outline-none"
              />
            </label>
            <label className="p-3 rounded-2xl bg-nr-subtle border border-nr-border block">
              <span className="text-nr-muted block mb-1">Execution Timeout (s)</span>
              <input
                type="number"
                min={2}
                max={300}
                step={1}
                value={govForm.execution_timeout_sec}
                onChange={(e) =>
                  setGovForm((prev) => ({
                    ...prev,
                    execution_timeout_sec: Math.max(2, Math.min(300, Number(e.target.value) || 60)),
                  }))
                }
                className="w-full bg-nr-surface border border-nr-strongBorder focus:border-[#ff7a00] rounded-lg px-2.5 py-1.5 text-sm font-bold text-nr-ink font-mono outline-none"
              />
            </label>
            <label className="p-3 rounded-2xl bg-nr-subtle border border-nr-border block">
              <span className="text-nr-muted block mb-1">Token Ceiling</span>
              <input
                type="number"
                min={256}
                max={500000}
                step={256}
                value={govForm.token_ceiling}
                onChange={(e) =>
                  setGovForm((prev) => ({
                    ...prev,
                    token_ceiling: Math.max(256, Math.min(500000, Number(e.target.value) || 30000)),
                  }))
                }
                className="w-full bg-nr-surface border border-nr-strongBorder focus:border-[#ff7a00] rounded-lg px-2.5 py-1.5 text-sm font-bold text-nr-ink font-mono outline-none"
              />
            </label>
            <label className="p-3 rounded-2xl bg-nr-subtle border border-nr-border block">
              <span className="text-nr-muted block mb-1">Max Cost / Req (USD)</span>
              <input
                type="number"
                min={0.0001}
                max={50}
                step={0.01}
                value={govForm.max_cost_per_request_usd}
                onChange={(e) =>
                  setGovForm((prev) => ({
                    ...prev,
                    max_cost_per_request_usd: Math.max(0.0001, Math.min(50, Number(e.target.value) || 0.5)),
                  }))
                }
                className="w-full bg-nr-surface border border-nr-strongBorder focus:border-[#ff7a00] rounded-lg px-2.5 py-1.5 text-sm font-bold text-emerald-700 dark:text-emerald-400 font-mono outline-none"
              />
            </label>
            <label className="p-3 rounded-2xl bg-nr-subtle border border-nr-border block">
              <span className="text-nr-muted block mb-1">Python Sandbox Cap (s)</span>
              <input
                type="number"
                min={0.5}
                max={30}
                step={0.5}
                value={govForm.python_sandbox_timeout_sec}
                onChange={(e) =>
                  setGovForm((prev) => ({
                    ...prev,
                    python_sandbox_timeout_sec: Math.max(0.5, Math.min(30, Number(e.target.value) || 5)),
                  }))
                }
                className="w-full bg-nr-surface border border-nr-strongBorder focus:border-[#ff7a00] rounded-lg px-2.5 py-1.5 text-sm font-bold text-cyan-700 dark:text-cyan-400 font-mono outline-none"
              />
            </label>
            <label className="p-3 rounded-2xl bg-nr-subtle border border-nr-border block">
              <span className="text-nr-muted block mb-1">Max Tool Calls / Req</span>
              <input
                type="number"
                min={0}
                max={20}
                value={govForm.max_tool_calls}
                onChange={(e) =>
                  setGovForm((prev) => ({
                    ...prev,
                    max_tool_calls: Math.max(0, Math.min(20, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full bg-nr-surface border border-nr-strongBorder focus:border-[#ff7a00] rounded-lg px-2.5 py-1.5 text-sm font-bold text-nr-accent font-mono outline-none"
              />
            </label>
          </div>

          {/* Runtime Policy & PII Firewall Switches */}
          <div className="p-3.5 rounded-2xl bg-nr-subtle border border-nr-border space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-nr-muted">
              Security Firewall &amp; Routing Policy Toggles
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                { key: "pii_firewall_enabled" as const, label: "PII / Secret Firewall" },
                { key: "pii_mask_emails" as const, label: "Mask Emails" },
                { key: "pii_mask_phones" as const, label: "Mask Phone Numbers" },
                { key: "pii_strict_block" as const, label: "Block Critical Secrets" },
                { key: "allow_auto_escalation" as const, label: "Auto Quality Escalation" },
                { key: "enable_semantic_cache" as const, label: "Semantic KV-Cache" },
                { key: "enable_bandit_routing" as const, label: "Bandit Routing Policy" },
              ].map((item) => {
                const enabled = Boolean(govForm[item.key]);
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setGovForm((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-nr-surface border border-nr-border hover:border-nr-strongBorder transition-colors cursor-pointer"
                  >
                    <span className="text-nr-body font-medium truncate">{item.label}</span>
                    <span
                      className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                        enabled ? "bg-[#ff7a00] justify-end" : "bg-[#d6cfc2] dark:bg-[#2e313d] justify-start"
                      }`}
                    >
                      <span className="w-3 h-3 rounded-full bg-white shadow-sm" />
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="text-[11px] font-mono text-nr-muted">
              {govSaveNotice ? (
                <span className={govSaveNotice.startsWith("Error") ? "text-rose-600 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"}>
                  {govSaveNotice}
                </span>
              ) : govForm.updated_at ? (
                <span>Synced: {new Date(govForm.updated_at).toLocaleTimeString()}</span>
              ) : (
                <span>Persisted on Save</span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={savingGov}
                onClick={handleResetGovernance}
                className="px-3 py-1.5 rounded-xl bg-nr-subtle border border-nr-border hover:border-nr-strongBorder text-xs font-semibold text-nr-secondary hover:text-nr-ink disabled:opacity-50 cursor-pointer"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                disabled={savingGov}
                onClick={handleSaveGovernance}
                className="px-4 py-1.5 rounded-xl bg-[#ff7a00] hover:bg-[#ff8c1a] text-xs font-bold text-white shadow-lg shadow-[#ff7a00]/15 disabled:opacity-50 cursor-pointer"
              >
                {savingGov ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </div>
        </div>

        {/* Card 5: Live Configured Pricing Matrix */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 dark:bg-amber-500/20 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <DollarSign className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-nr-ink">Token Pricing Rates</h3>
              <p className="text-xs text-nr-muted">Standardized per 1,000,000 tokens</p>
            </div>
          </div>

          <div className="space-y-3 text-xs">
            {/* Google Gemini Rates */}
            <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
              <div className="flex items-center justify-between text-nr-accent font-bold font-mono">
                <span>Google Gemini Models</span>
                <span className="text-[10px] text-nr-muted">Input / Output per 1M</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded-xl bg-nr-surface border border-nr-subtleBorder">
                  <span className="text-[10px] text-nr-muted block">Flash-Lite</span>
                  <span className="font-mono text-nr-ink font-bold block mt-0.5">
                    ${status?.pricing?.google?.light?.input_usd_per_million ?? 0.075} / $
                    {status?.pricing?.google?.light?.output_usd_per_million ?? 0.3}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-nr-surface border border-nr-subtleBorder">
                  <span className="text-[10px] text-nr-muted block">3.5 Flash</span>
                  <span className="font-mono text-nr-ink font-bold block mt-0.5">
                    ${status?.pricing?.google?.standard?.input_usd_per_million ?? 0.15} / $
                    {status?.pricing?.google?.standard?.output_usd_per_million ?? 0.6}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-nr-surface border border-nr-subtleBorder">
                  <span className="text-[10px] text-nr-muted block">3.6 Flash</span>
                  <span className="font-mono text-nr-ink font-bold block mt-0.5">
                    ${status?.pricing?.google?.advanced?.input_usd_per_million ?? 1.25} / $
                    {status?.pricing?.google?.advanced?.output_usd_per_million ?? 5.0}
                  </span>
                </div>
              </div>
            </div>

            {/* Groq Rates */}
            <div className="p-3 rounded-2xl bg-nr-subtle border border-nr-border space-y-2">
              <div className="flex items-center justify-between text-cyan-700 dark:text-cyan-400 font-bold font-mono">
                <span>Groq LPU Models</span>
                <span className="text-[10px] text-nr-muted">Input / Output per 1M</span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="p-2 rounded-xl bg-nr-surface border border-nr-subtleBorder">
                  <span className="text-[10px] text-nr-muted block">GPT-OSS 20B</span>
                  <span className="font-mono text-nr-ink font-bold block mt-0.5">
                    ${status?.pricing?.groq?.light?.input_usd_per_million ?? 0.075} / $
                    {status?.pricing?.groq?.light?.output_usd_per_million ?? 0.3}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-nr-surface border border-nr-subtleBorder">
                  <span className="text-[10px] text-nr-muted block">GPT-OSS 120B</span>
                  <span className="font-mono text-nr-ink font-bold block mt-0.5">
                    ${status?.pricing?.groq?.standard?.input_usd_per_million ?? 0.15} / $
                    {status?.pricing?.groq?.standard?.output_usd_per_million ?? 0.6}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Card 6: Security & Environment Boundaries */}
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/15 dark:bg-blue-500/20 flex items-center justify-center text-blue-700 dark:text-blue-400">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-nr-ink">Security & Environment</h3>
              <p className="text-xs text-nr-muted">Sandboxed code execution</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs text-nr-secondary">
            {status?.security_boundaries ? (
              status.security_boundaries.map((sb, idx) => (
                <div key={idx} className="flex items-start gap-2.5 p-2 rounded-xl bg-nr-subtle border border-nr-subtleBorder">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                  <div>
                    <span className="text-nr-ink font-semibold block">{sb.name}</span>
                    <span className="text-nr-muted text-[11px] leading-relaxed">{sb.rule}</span>
                  </div>
                </div>
              ))
            ) : (
              <>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span>Python Executor operates in `-I` isolated subprocess</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span>Calculator parses AST without `eval()` vulnerabilities</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
                  <span>Airtight `.gitignore` protects all `.env` files and credentials</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Live Circuit Breakers & Proactive Quota Monitor */}
      {status?.circuit_breakers && (
        <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[#ff7a00]/15 flex items-center justify-center text-[#ff7a00]">
                <Activity className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-nr-ink">Proactive Model Circuit Breakers</h3>
                <p className="text-xs text-nr-muted">
                  Live per-model CLOSED / OPEN / HALF_OPEN health, trailing P95 latency, and quota cooldowns
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                await resetModelBreaker().catch(() => {});
                emitSyncEvent("breaker:reset");
                await loadData();
              }}
              className="px-3.5 py-2 rounded-xl bg-nr-subtle border border-nr-border hover:border-[#ff7a00]/40 text-xs font-bold text-nr-secondary hover:text-nr-ink transition-all self-start sm:self-auto"
            >
              Reset All Breakers
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {Object.entries(status.circuit_breakers).map(([mid, cb]: [string, any]) => {
              const isOpen = cb?.circuit_state === "OPEN";
              const isHalf = cb?.circuit_state === "HALF_OPEN";
              return (
                <div
                  key={mid}
                  className={`p-3.5 rounded-2xl border space-y-2 ${
                    isOpen
                      ? "bg-rose-50 dark:bg-rose-500/5 border-rose-200 dark:border-rose-500/30"
                      : isHalf
                      ? "bg-amber-50 dark:bg-amber-500/5 border-amber-200 dark:border-amber-500/30"
                      : "bg-nr-subtle border-nr-border"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold text-nr-ink truncate">{mid}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        isOpen
                          ? "bg-rose-100 dark:bg-rose-500/20 text-rose-800 dark:text-rose-300"
                          : isHalf
                          ? "bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300"
                          : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                      }`}
                    >
                      {cb?.circuit_state || "CLOSED"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-mono text-nr-muted">
                    <span>RPM: {cb?.rpm_1m ?? 0} · RPD: {cb?.rpd_count ?? 0}</span>
                    <span>P95: {cb?.p95_latency_ms ? `${Math.round(cb.p95_latency_ms)}ms` : "—"}</span>
                  </div>
                  {isOpen && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[10px] text-rose-700 dark:text-rose-300 truncate">
                        {cb?.open_reason || "Cooldown active"} ({cb?.cooldown_remaining_s || 0}s)
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          await resetModelBreaker(mid).catch(() => {});
                          emitSyncEvent("breaker:reset", { model_id: mid });
                          await loadData();
                        }}
                        className="text-[10px] font-bold text-rose-800 dark:text-rose-200 underline shrink-0"
                      >
                        Reset
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Semantic KV-Cache Management Card */}
      <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-nr-ink">Semantic KV-Cache ({cacheStats?.backend || "pgvector"})</h3>
            <p className="text-xs text-nr-muted">
              {cacheStats?.entries ?? 0} cached entries · {cacheStats?.total_hits ?? 0} instant hits · $
              {(cacheStats?.total_cost_saved_usd ?? 0).toFixed(4)} saved
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            await clearSemanticCache().catch(() => {});
            emitSyncEvent("cache:cleared");
            await loadData();
          }}
          className="px-4 py-2 rounded-xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 hover:bg-rose-100 dark:hover:bg-rose-500/20 text-xs font-bold text-rose-700 dark:text-rose-300 transition-all self-start sm:self-auto"
        >
          Clear Semantic Cache
        </button>
      </div>

      {/* OpenAI-Compatible Router Gateway & Quickstart Snippets */}
      {(() => {
        const baseV1 = `${API_BASE_URL.replace(/\/$/, "")}/v1`;
        const snippets: Record<string, string> = {
          curl: `curl -i ${baseV1}/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer neuroroute-dev" \\
  -d '{
    "model": "neuroroute-auto",
    "messages": [
      {"role": "user", "content": "Explain consistent hashing concisely."}
    ]
  }'`,
          python: `from openai import OpenAI

client = OpenAI(
    base_url="${baseV1}",
    api_key="neuroroute-dev",
)

resp = client.chat.completions.with_raw_response.create(
    model="neuroroute-auto",  # or neuroroute-fast / neuroroute-google / neuroroute-groq
    messages=[{"role": "user", "content": "Write a binary search function in Python."}],
)
print("Chosen Model:", resp.headers.get("X-NeuroRoute-Model"))
print("Cost (USD):  ", resp.headers.get("X-NeuroRoute-Cost-USD"))
print("Complexity:  ", resp.headers.get("X-NeuroRoute-Complexity"))
print(resp.parse().choices[0].message.content)`,
          langchain: `from langchain_openai import ChatOpenAI

llm = ChatOpenAI(
    base_url="${baseV1}",
    api_key="neuroroute-dev",
    model="neuroroute-auto",
    streaming=True,
)

for chunk in llm.stream("Compare B-Trees vs LSM-Trees for write-heavy telemetry"):
    print(chunk.content, end="", flush=True)`,
          cursor: `Cursor IDE / Continue.dev Custom Model Config:
1. Open Cursor Settings -> Models -> Override OpenAI Base URL
2. Base URL:   ${baseV1}
3. API Key:    neuroroute-dev
4. Model Name: neuroroute-auto  (or neuroroute-consensus)`,
        };
        const activeCode = snippets[gatewayTab];

        return (
          <div className="rounded-3xl bg-nr-surface border border-nr-subtleBorder p-6 shadow-md dark:shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#ff7a00]/15 flex items-center justify-center text-[#ff7a00]">
                  <Terminal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-nr-ink">
                    OpenAI-Compatible Router Gateway (<code className="text-nr-accent">/v1/chat/completions</code>)
                  </h3>
                  <p className="text-xs text-nr-muted">
                    Drop-in inference proxy returning <code className="text-nr-secondary">X-NeuroRoute-Model</code>,{" "}
                    <code className="text-nr-secondary">X-NeuroRoute-Cost-USD</code> &amp;{" "}
                    <code className="text-nr-secondary">X-NeuroRoute-Complexity</code> headers
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 bg-nr-subtle border border-nr-border p-1 rounded-xl self-start sm:self-auto">
                {(["curl", "python", "langchain", "cursor"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setGatewayTab(t)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase transition-colors ${
                      gatewayTab === t
                        ? "bg-[#ff7a00] text-white"
                        : "text-nr-muted hover:text-nr-ink"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative rounded-2xl bg-nr-code border border-nr-border p-4 font-mono text-xs text-nr-body overflow-x-auto">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(activeCode);
                  setCopiedSnippet(true);
                  setTimeout(() => setCopiedSnippet(false), 1800);
                }}
                className="absolute top-3 right-3 flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-nr-surface hover:bg-nr-subtle text-[11px] font-sans font-semibold text-nr-secondary border border-nr-border"
              >
                {copiedSnippet ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSnippet ? "Copied" : "Copy"}</span>
              </button>
              <pre className="whitespace-pre pr-20">{activeCode}</pre>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
