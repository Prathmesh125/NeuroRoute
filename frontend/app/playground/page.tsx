"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ChevronLeft,
  Database,
  Info,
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
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
          Adaptive Playground
        </h1>
        <p className="text-sm text-[#8b909a] mt-1 font-medium">
          Test real-time dynamic routing, multi-tool offloading, verification, and live SSE execution tracing.
        </p>
      </div>

      <div className="flex flex-col lg:flex-row lg:items-start gap-6 lg:gap-0 relative">
        <div className="w-full lg:flex-1 min-w-0 space-y-4 transition-all duration-300 ease-in-out relative">
          <div className="rounded-3xl bg-[#16171c] border border-[#1e2026] flex flex-col h-[640px] sm:h-[670px] xl:h-[700px] shadow-2xl relative">
            {isFlowCollapsed && (
              <button
                type="button"
                onClick={toggleExecutionFlow}
                aria-expanded={false}
                aria-controls="execution-flow-panel"
                aria-label="Open Live Execution and Routing Flow"
                title="Open Live Execution & Routing Flow"
                className="hidden lg:flex absolute -right-3.5 top-6 z-20 w-7 h-11 rounded-full bg-[#1b1c22] hover:bg-[#23252e] border border-[#2d303c] hover:border-[#ff7a00]/70 text-[#c5c8d1] hover:text-white shadow-[0_4px_16px_rgba(0,0,0,0.55)] flex-col items-center justify-center gap-0.5 transition-all cursor-pointer group"
              >
                {(loading || result) && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      loading ? "bg-[#ff7a00] animate-ping" : "bg-emerald-400"
                    }`}
                  />
                )}
                <ChevronLeft className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
              </button>
            )}

            <div className="px-5 py-2.5 border-b border-[#21232c] flex flex-wrap items-center justify-between gap-2 bg-[#121318]/80 backdrop-blur-sm shrink-0 rounded-t-3xl">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[11px] font-bold text-[#8b909a] tracking-wide">
                  Active Session ({messages.length} {messages.length === 1 ? "message" : "messages"})
                </span>
                {(result?.memory_turn_count || messages.length > 2) && (
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-full border ${
                      result?.memory_compacted
                        ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                        : "bg-[#1a1c24] text-[#8b909a] border-[#262934]"
                    }`}
                    title="Multi-turn session memory tracks prior messages and uploaded file extractions"
                  >
                    Memory: {result?.memory_turn_count || Math.max(0, messages.length - 1)} turns
                    {result?.memory_compacted ? " · Compacted" : ""}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUseWorkspaceDocs((prev) => !prev)}
                  title="Toggle persistent pgvector Workspace Knowledge Base grounding for queries"
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all cursor-pointer ${
                    useWorkspaceDocs
                      ? "bg-[#ff7a00]/20 text-[#ffb066] border-[#ff7a00]/50 shadow-[0_0_12px_rgba(255,122,0,0.2)]"
                      : "bg-[#16171d] text-[#9da3af] border-[#262834] hover:text-white hover:border-[#373a48]"
                  }`}
                >
                  <Database className="w-3 h-3" />
                  <span>Ground KB: {workspaceDocs.filter((d) => d.enabled).length} docs</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    refreshWorkspaceDocs();
                    setShowWorkspaceKbModal(true);
                  }}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#16171d] text-[#c5c8d1] border border-[#262834] hover:text-white hover:border-[#ff7a00]/40 transition-colors cursor-pointer"
                  title="Manage persistent Workspace Knowledge Base files"
                >
                  <BookOpen className="w-3 h-3 text-[#ff7a00]" />
                  <span>Manage KB</span>
                </button>

                <button
                  type="button"
                  onClick={toggleExecutionFlow}
                  className="lg:hidden flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#16171d] text-[#c5c8d1] border border-[#262834] hover:text-white hover:border-[#ff7a00]/40 transition-colors cursor-pointer"
                  title={isFlowCollapsed ? "Show Execution Flow" : "Hide Execution Flow"}
                >
                  <Workflow className="w-3 h-3 text-[#ff7a00]" />
                  <span>{isFlowCollapsed ? "Show Flow" : "Hide Flow"}</span>
                </button>

                {messages.length > 1 && (
                  <button
                    type="button"
                    onClick={handleClearChat}
                    disabled={loading}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-[#8b909a] hover:text-red-400 hover:bg-red-500/10 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    title={loading ? "Stop current execution before clearing chat" : "Clear conversation and reset session"}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Clear Chat</span>
                  </button>
                )}
              </div>
            </div>

            {unsyncedCount > 0 && (
              <div className="px-4 py-2 bg-amber-500/10 border-b border-amber-500/25 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
                <span>
                  {unsyncedCount} local session message(s) are not stored in Execution History (run while DB was offline).
                </span>
                <button
                  type="button"
                  onClick={handleClearChat}
                  disabled={loading}
                  className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/35 font-semibold text-amber-100 cursor-pointer disabled:opacity-40"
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
              <div className="text-[11px] font-bold text-[#8b909a] uppercase tracking-wider">
                Quick Test Scenarios
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href="/routing-guide"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10.5px] font-semibold bg-[#16171c] hover:bg-[#1e2028] border border-[#2a2d38] hover:border-[#ff7a00]/50 text-[#c5c8d1] hover:text-white transition-all shadow-sm"
                  title="Understand how NeuroRoute scores queries, chooses models, and evaluates benchmarks"
                >
                  <Info className="w-3 h-3 text-[#ff7a00]" />
                  <span>How Routing Works</span>
                </Link>
                <Link
                  href="/prompts"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[#ff7a00]/10 hover:bg-[#ff7a00]/20 border border-[#ff7a00]/35 hover:border-[#ff7a00]/70 text-[#ff9933] hover:text-white transition-all shadow-sm"
                  title="Browse all 20+ categorized evaluation prompts by model & tool"
                >
                  <BookOpen className="w-3 h-3" />
                  <span>Explore Full Prompt Library ({PROMPT_LIBRARY.length} Scenarios)</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {examplePrompts.map((ex) => (
                <button
                  key={ex.label}
                  disabled={loading}
                  onClick={() => handleSelectExample(ex)}
                  className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[#16171c] border border-[#21232c] text-[#c5c8d1] hover:text-white hover:border-[#ff7a00]/50 hover:bg-[#1a1b22] transition-all text-left shadow-sm disabled:opacity-45 disabled:cursor-not-allowed"
                  title={loading ? "Stop active execution before switching scenarios" : ex.prompt}
                >
                  {ex.label}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-[#16171c] border border-[#1e2026] p-4 shadow-xl">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-2.5 rounded-xl bg-[#101115] border border-[#21232c]">
                <div className="text-[10px] font-bold text-[#8b909a] uppercase tracking-wider">Latency</div>
                <div className="text-base font-black text-white font-mono mt-1">
                  {result ? `${Math.round(result.total_latency * 1000)}ms` : "—"}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-[#101115] border border-[#21232c]">
                <div className="text-[10px] font-bold text-[#8b909a] uppercase tracking-wider">Spend</div>
                <div className="text-base font-black text-emerald-400 font-mono mt-1">
                  {result ? `$${result.estimated_cost.toFixed(6)}` : "—"}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-[#101115] border border-[#21232c]">
                <div className="text-[10px] font-bold text-[#8b909a] uppercase tracking-wider">Tokens</div>
                <div className="text-base font-black text-white font-mono mt-1">
                  {result ? result.total_tokens : "—"}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-[#101115] border border-[#21232c]">
                <div className="text-[10px] font-bold text-[#8b909a] uppercase tracking-wider">Confidence</div>
                <div className="text-base font-black text-[#ff7a00] font-mono mt-1">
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
