"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  Database,
  RotateCcw,
  Workflow,
} from "lucide-react";
import { usePlayground } from "@/context/PlaygroundContext";
import { PROMPT_LIBRARY } from "@/lib/promptLibrary";
import { useExecutionStream } from "@/hooks/useExecutionStream";
import { ChatFeed } from "@/components/playground/ChatFeed";
import { ComposerPill } from "@/components/playground/ComposerPill";
import { ExecutionFlowPanel } from "@/components/playground/ExecutionFlowPanel";
import { WorkspaceKbModal } from "@/components/playground/WorkspaceKbModal";
import {
  createSampleChartDataUri,
  determineActiveComponents,
  examplePrompts,
  generateRationale,
  getSpecificActiveModels,
} from "@/components/playground/routingUtils";

export default function PlaygroundPage() {
  const {
    messages,
    prompt,
    setPrompt,
    attachments,
    setAttachments,
    loading,
    animatingStage,
    result,
    activeExecId,
    providerPreference,
    setProviderPreference,
    activeInspectionPillar,
    setActiveInspectionPillar,
    blockNotice,
    setBlockNotice,
    geminiGeoBlocked,
    bypassCache,
    setBypassCache,
    consensusMode,
    setConsensusMode,
    useWorkspaceDocs,
    setUseWorkspaceDocs,
    workspaceDocs,
    unsyncedCount,
    refreshWorkspaceDocs,
    executePrompt,
    stopExecution,
    rateMessage,
    loadPresetSafely,
    clearChat: handleClearChat,
  } = usePlayground();

  const [isFlowCollapsed, setIsFlowCollapsed] = useState(false);
  const [showWorkspaceKbModal, setShowWorkspaceKbModal] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const presetHandledRef = useRef<string | null>(null);

  const { events, isStreaming } = useExecutionStream(activeExecId);

  useEffect(() => {
    try {
      const stored = localStorage.getItem("neuroroute_playground_flow_collapsed_v1");
      if (stored === "true") {
        setIsFlowCollapsed(true);
      }
    } catch {}
  }, []);

  const toggleExecutionFlow = () => {
    setIsFlowCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("neuroroute_playground_flow_collapsed_v1", String(next));
      } catch {}
      return next;
    });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const presetId = params.get("preset");
    const replayPrompt = params.get("prompt");

    if (presetId && presetHandledRef.current !== presetId) {
      presetHandledRef.current = presetId;
      window.history.replaceState(null, "", "/playground");
      const scenario = PROMPT_LIBRARY.find((p) => p.id === presetId);
      if (scenario) {
        loadPresetSafely(scenario).then((loaded) => {
          if (loaded) {
            setTimeout(() => textareaRef.current?.focus(), 120);
          }
        });
      }
    } else if (replayPrompt && presetHandledRef.current !== `p:${replayPrompt}`) {
      presetHandledRef.current = `p:${replayPrompt}`;
      window.history.replaceState(null, "", "/playground");
      if (loading) {
        setBlockNotice("Execution is currently active. Click Stop before loading a new prompt.");
      } else {
        setPrompt(replayPrompt);
      }
    }
  }, [loading, loadPresetSafely, setBlockNotice, setPrompt]);

  const handleSubmit = async (
    e?: React.FormEvent,
    overridePrompt?: string,
    overrideAttachments?: any[]
  ) => {
    if (e) e.preventDefault();
    await executePrompt(overridePrompt, overrideAttachments);
  };

  const handleSelectExample = (ex: (typeof examplePrompts)[0]) => {
    if (loading) {
      setBlockNotice("Execution is currently in progress. Click Stop before loading another scenario.");
      return;
    }
    setBlockNotice(null);
    setPrompt(ex.prompt);
    if (ex.isDynamicVisionPreset) {
      const chartDataUri = createSampleChartDataUri();
      setAttachments([
        {
          filename: "q1_q3_revenue_chart.png",
          content: chartDataUri,
          file_type: "image/png",
          size_bytes: chartDataUri.length,
          media_metadata: { width: 640, height: 360, modality: "image" },
        },
      ]);
    } else if (ex.attachment) {
      setAttachments([ex.attachment]);
    } else {
      setAttachments([]);
    }
    textareaRef.current?.focus();
  };

  const activeComponents = determineActiveComponents(result);
  const specificModels = getSpecificActiveModels(result, activeComponents);
  const rationale = generateRationale(result, providerPreference, activeComponents, specificModels);

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-nr-ink tracking-tight">
          Adaptive Playground
        </h1>
        <p className="text-sm text-nr-muted mt-1 font-medium">
          Test real-time dynamic routing, multi-tool offloading, verification, and live SSE execution tracing.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-start gap-6 lg:gap-0 relative">
        <div className="w-full lg:flex-1 min-w-0 space-y-4 transition-all duration-300 ease-in-out relative">
          <div className="rounded-2xl sm:rounded-3xl bg-nr-surface border border-nr-subtleBorder flex flex-col h-[calc(100dvh-14.5rem)] min-h-[470px] max-h-[650px] sm:h-[670px] sm:max-h-none xl:h-[700px] shadow-md dark:shadow-2xl relative">
            {isFlowCollapsed && (
              <button
                type="button"
                onClick={toggleExecutionFlow}
                aria-expanded={false}
                aria-controls="execution-flow-panel"
                aria-label="Open Live Execution and Routing Flow"
                title="Open Live Execution & Routing Flow"
                className="hidden lg:flex absolute -right-3.5 top-6 z-20 w-7 h-11 rounded-full bg-nr-surface hover:bg-nr-subtle border border-nr-strongBorder hover:border-[#ff7a00]/70 text-nr-secondary hover:text-nr-ink shadow-md dark:shadow-[0_4px_16px_rgba(0,0,0,0.55)] flex-col items-center justify-center gap-0.5 transition-all cursor-pointer group"
              >
                {(loading || result) && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      loading ? "bg-[#ff7a00] animate-ping" : "bg-emerald-500 dark:bg-emerald-400"
                    }`}
                  />
                )}
                <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
              </button>
            )}

            <div className="px-3 sm:px-5 py-2 sm:py-2.5 border-b border-nr-border flex flex-wrap items-center justify-between gap-2 bg-nr-subtle/80 dark:bg-[#121318]/80 backdrop-blur-sm shrink-0 rounded-t-2xl sm:rounded-t-3xl">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span className="text-[11px] font-bold text-nr-muted tracking-wide whitespace-nowrap">
                  Active Session ({messages.length}{" "}
                  <span className="hidden sm:inline">
                    {messages.length === 1 ? "message" : "messages"}
                  </span>
                  <span className="sm:hidden">msgs</span>)
                </span>
                {(result?.memory_turn_count || messages.length > 2) && (
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-full border whitespace-nowrap ${
                      result?.memory_compacted
                        ? "bg-purple-500/10 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30"
                        : "bg-nr-surface text-nr-muted border-nr-border"
                    }`}
                    title="Multi-turn session memory tracks prior messages and uploaded file extractions"
                  >
                    Memory: {result?.memory_turn_count || Math.max(0, messages.length - 1)} turns
                    {result?.memory_compacted ? " · Compacted" : ""}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full">
                <button
                  type="button"
                  onClick={() => setUseWorkspaceDocs((prev) => !prev)}
                  title="Toggle persistent pgvector Workspace Knowledge Base grounding for queries"
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    useWorkspaceDocs
                      ? "bg-[#ff7a00]/15 dark:bg-[#ff7a00]/20 text-nr-accent dark:text-[#ffb066] border-[#ff7a00]/50 shadow-[0_0_12px_rgba(255,122,0,0.16)]"
                      : "bg-nr-surface text-nr-muted border-nr-border hover:text-nr-ink hover:border-nr-strongBorder"
                  }`}
                >
                  <Database className="w-3 h-3 shrink-0" />
                  <span className="sm:hidden">KB: {workspaceDocs.filter((d) => d.enabled).length}</span>
                  <span className="hidden sm:inline">
                    Ground KB: {workspaceDocs.filter((d) => d.enabled).length} docs
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    refreshWorkspaceDocs();
                    setShowWorkspaceKbModal(true);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-nr-surface text-nr-secondary border border-nr-border hover:text-nr-ink hover:border-[#ff7a00]/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title="Manage persistent Workspace Knowledge Base files"
                >
                  <BookOpen className="w-3 h-3 text-[#ff7a00] shrink-0" />
                  <span className="sm:hidden">KB</span>
                  <span className="hidden sm:inline">Manage KB</span>
                </button>

                <button
                  type="button"
                  onClick={toggleExecutionFlow}
                  className="lg:hidden flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-nr-surface text-nr-secondary border border-nr-border hover:text-nr-ink hover:border-[#ff7a00]/40 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  title={isFlowCollapsed ? "Show Execution Flow" : "Hide Execution Flow"}
                >
                  <Workflow className="w-3 h-3 text-[#ff7a00] shrink-0" />
                  <span>{isFlowCollapsed ? "Show Flow" : "Hide Flow"}</span>
                </button>

                {messages.length > 1 && (
                  <button
                    type="button"
                    onClick={handleClearChat}
                    disabled={loading}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold text-nr-muted hover:text-red-600 dark:hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    title={loading ? "Stop current execution before clearing chat" : "Clear conversation and reset session"}
                  >
                    <RotateCcw className="w-3 h-3 shrink-0" />
                    <span className="sm:hidden">Clear</span>
                    <span className="hidden sm:inline">Clear Chat</span>
                  </button>
                )}
              </div>
            </div>

            {unsyncedCount > 0 && (
              <div className="px-4 py-2 bg-amber-50 dark:bg-amber-500/10 border-b border-amber-200 dark:border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-900 dark:text-amber-200">
                <span>
                  {unsyncedCount} local session message(s) are not stored in Execution History (run while DB was offline).
                </span>
                <button
                  type="button"
                  onClick={handleClearChat}
                  disabled={loading}
                  className="px-2.5 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 dark:bg-amber-500/20 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-500/35 font-semibold text-amber-950 dark:text-amber-100 cursor-pointer disabled:opacity-40"
                >
                  Clear Local Session
                </button>
              </div>
            )}

            <ChatFeed
              messages={messages}
              loading={loading}
              isFlowCollapsed={isFlowCollapsed}
              onRateMessage={rateMessage}
            />

            <ComposerPill
              prompt={prompt}
              setPrompt={setPrompt}
              attachments={attachments}
              setAttachments={setAttachments}
              loading={loading}
              blockNotice={blockNotice}
              setBlockNotice={setBlockNotice}
              geminiGeoBlocked={geminiGeoBlocked}
              providerPreference={providerPreference}
              setProviderPreference={setProviderPreference}
              consensusMode={consensusMode}
              setConsensusMode={setConsensusMode}
              bypassCache={bypassCache}
              setBypassCache={setBypassCache}
              textareaRef={textareaRef}
              onSubmit={handleSubmit}
              onStop={stopExecution}
            />
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="text-[11px] font-bold text-nr-muted uppercase tracking-wider">
                Quick Test Scenarios
              </div>
              <Link
                href="/prompts"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#ff7a00]/10 hover:bg-[#ff7a00]/20 border border-[#ff7a00]/35 hover:border-[#ff7a00]/70 text-nr-accent hover:text-nr-ink transition-all shadow-sm"
                title="Browse all 20+ categorized evaluation prompts by model & tool"
              >
                <BookOpen className="w-3 h-3" />
                <span>Explore Full Prompt Library ({PROMPT_LIBRARY.length} Scenarios)</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
            <div className="flex overflow-x-auto no-scrollbar sm:flex-wrap gap-1.5 pb-1">
              {examplePrompts.map((ex) => (
                <button
                  key={ex.label}
                  disabled={loading}
                  onClick={() => handleSelectExample(ex)}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold bg-nr-surface border border-nr-border text-nr-secondary hover:text-nr-ink hover:border-[#ff7a00]/50 hover:bg-nr-subtle transition-all text-left shadow-sm disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  title={loading ? "Stop active execution before switching scenarios" : ex.prompt}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-nr-surface border border-nr-subtleBorder p-4 shadow-sm dark:shadow-xl">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-2.5 rounded-xl bg-nr-subtle border border-nr-border">
                <div className="text-[10px] font-bold text-nr-muted uppercase tracking-wider">Latency</div>
                <div className="text-base font-black text-nr-ink font-mono mt-1">
                  {result ? `${Math.round(result.total_latency * 1000)}ms` : "—"}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-nr-subtle border border-nr-border">
                <div className="text-[10px] font-bold text-nr-muted uppercase tracking-wider">Spend</div>
                <div className="text-base font-black text-emerald-700 dark:text-emerald-400 font-mono mt-1">
                  {result ? `$${result.estimated_cost.toFixed(6)}` : "—"}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-nr-subtle border border-nr-border">
                <div className="text-[10px] font-bold text-nr-muted uppercase tracking-wider">Tokens</div>
                <div className="text-base font-black text-nr-ink font-mono mt-1">
                  {result ? result.total_tokens : "—"}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-nr-subtle border border-nr-border">
                <div className="text-[10px] font-bold text-nr-muted uppercase tracking-wider">Confidence</div>
                <div
                  className={`text-base font-black font-mono mt-1 ${
                    result?.status === "FAILED"
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-nr-accent"
                  }`}
                >
                  {result ? `${(result.confidence_score * 100).toFixed(1)}%` : "—"}
                </div>
              </div>
            </div>
          </div>
        </div>

        <ExecutionFlowPanel
          isFlowCollapsed={isFlowCollapsed}
          onToggleFlow={toggleExecutionFlow}
          loading={loading}
          animatingStage={animatingStage}
          result={result}
          activeInspectionPillar={activeInspectionPillar}
          setActiveInspectionPillar={setActiveInspectionPillar}
          activeComponents={activeComponents}
          specificModels={specificModels}
          rationale={rationale}
          events={events}
          isStreaming={isStreaming}
        />
      </div>

      <WorkspaceKbModal
        isOpen={showWorkspaceKbModal}
        onClose={() => setShowWorkspaceKbModal(false)}
        useWorkspaceDocs={useWorkspaceDocs}
        setUseWorkspaceDocs={setUseWorkspaceDocs}
        workspaceDocs={workspaceDocs}
        refreshWorkspaceDocs={refreshWorkspaceDocs}
      />
    </div>
  );
}
