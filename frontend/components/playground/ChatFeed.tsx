"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Info,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Volume2,
  Zap,
} from "lucide-react";
import type { ChatMessage } from "@/context/PlaygroundContext";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";

interface ChatFeedProps {
  messages: ChatMessage[];
  loading: boolean;
  isFlowCollapsed: boolean;
  onRateMessage: (messageId: string, executionId: string, rating: 1 | -1) => void;
}

export function ChatFeed({
  messages,
  loading,
  isFlowCollapsed,
  onRateMessage,
}: ChatFeedProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages, loading]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div
      ref={chatContainerRef}
      className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3.5 sm:space-y-4 font-sans text-sm"
    >
      {messages.map((msg) => (
        <div
          key={msg.id}
          className={`flex items-start gap-2.5 sm:gap-3 ${
            msg.role === "user" ? "justify-end" : "justify-start"
          }`}
        >
          {msg.role === "assistant" && (
            <div className="hidden sm:flex w-8 h-8 rounded-xl bg-nr-subtle dark:bg-gradient-to-br dark:from-[#1c1d24] dark:to-[#121317] border border-nr-strongBorder items-center justify-center shrink-0 mt-0.5 shadow-sm dark:shadow-md p-1.5">
              <Image
                src="/logo.png"
                alt="NeuroRoute Logo"
                width={24}
                height={24}
                className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(255,122,0,0.4)]"
              />
            </div>
          )}

          <div
            className={`group relative min-w-0 overflow-hidden rounded-2xl p-3 sm:p-4 leading-relaxed transition-all ${
              isFlowCollapsed
                ? "max-w-[96%] sm:max-w-[88%]"
                : "max-w-[96%] sm:max-w-[80%]"
            } ${
              msg.role === "user"
                ? "bg-nr-user border border-nr-strongBorder text-nr-ink rounded-tr-sm shadow-sm dark:shadow-md"
                : "bg-nr-subtle border border-nr-border text-nr-body rounded-tl-sm shadow-sm dark:shadow-inner"
            }`}
          >
            {msg.role === "assistant" && (
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-nr-subtleBorder">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-nr-ink tracking-wide">
                    NeuroRoute AI
                  </span>
                  {msg.telemetry?.status === "FAILED" || msg.content.startsWith("Execution failed:") ? (
                    <span className="text-[10px] font-bold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-500/25 flex items-center gap-1">
                      <AlertCircle className="w-2.5 h-2.5" />
                      Execution Failed
                    </span>
                  ) : msg.telemetry?.consensus_result?.active ? (
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-400/30 flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                      Consensus · {Math.round((msg.telemetry.consensus_result.agreement_score || 0.85) * 100)}% Agreement
                    </span>
                  ) : msg.telemetry?.cache_hit ? (
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-400/30 flex items-center gap-1">
                      <Zap className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400" />
                      KV-Cache (
                      {msg.telemetry.cache_type === "exact"
                        ? "Exact"
                        : `${Math.round((msg.telemetry.cache_similarity || 0.96) * 100)}% Sim`}{" "}
                      · $0.00)
                    </span>
                  ) : msg.telemetry?.provider_mode === "live_groq_lpu" ? (
                    <span className="text-[10px] font-bold text-cyan-700 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-200 dark:border-cyan-500/20 flex items-center gap-1">
                      <Zap className="w-2.5 h-2.5" />
                      Live Groq LPU
                    </span>
                  ) : msg.telemetry?.provider_mode === "autonomous_fallback" ? (
                    <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-500/20 flex items-center gap-1">
                      <ShieldAlert className="w-2.5 h-2.5" />
                      Autonomous Engine
                    </span>
                  ) : msg.telemetry?.selected_components?.some((c) =>
                      c.toLowerCase().includes("calculator")
                    ) ? (
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/20 flex items-center gap-1">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      AST Calculator
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-200 dark:border-emerald-500/20 flex items-center gap-1">
                      <Sparkles className="w-2.5 h-2.5 text-[#ff7a00]" />
                      Live Gemini API
                    </span>
                  )}

                  {msg.telemetry?.redaction_telemetry &&
                    msg.telemetry.redaction_telemetry.redacted_count > 0 && (
                      <span
                        title={`PII/Secret Firewall masked ${Object.entries(
                          msg.telemetry.redaction_telemetry.categories || {}
                        )
                          .map(([k, v]) => `${v} ${k.replace("_", " ")}`)
                          .join(", ")} in ${(
                          msg.telemetry.redaction_telemetry.sources || ["prompt"]
                        ).join(", ")}`}
                        className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-200 dark:border-amber-500/25 flex items-center gap-1"
                      >
                        <ShieldCheck className="w-2.5 h-2.5 text-amber-600 dark:text-amber-400" />
                        Redacted {msg.telemetry.redaction_telemetry.redacted_count}{" "}
                        {msg.telemetry.redaction_telemetry.redacted_count === 1
                          ? "secret"
                          : "secrets"}
                      </span>
                    )}
                </div>

                <button
                  onClick={() => handleCopy(msg.content, msg.id)}
                  className="opacity-0 group-hover:opacity-100 transition-opacity text-nr-muted hover:text-nr-ink p-1"
                  title="Copy message"
                >
                  {copiedId === msg.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}

            {msg.attachments && msg.attachments.length > 0 && (
              <div className="flex flex-col gap-2 mb-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {msg.attachments.map((att, i) => {
                    const fn = att.filename.toLowerCase();
                    const isPdf = fn.endsWith(".pdf");
                    const isExcel = Boolean(fn.match(/\.(xlsx|xls|csv|tsv)$/));
                    const isImg = Boolean(
                      att.content?.startsWith("data:image/") ||
                        fn.match(/\.(png|jpe?g|webp|gif|bmp)$/)
                    );
                    const isAud = Boolean(
                      att.content?.startsWith("data:audio/") ||
                        fn.match(/\.(mp3|wav|m4a|ogg|webm|flac|aac)$/)
                    );
                    return (
                      <div key={i} className="space-y-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-medium ${
                            isImg
                              ? "bg-pink-50 dark:bg-pink-500/10 border-pink-200 dark:border-pink-500/30 text-pink-700 dark:text-pink-300"
                              : isAud
                              ? "bg-cyan-50 dark:bg-cyan-500/10 border-cyan-200 dark:border-cyan-500/30 text-cyan-700 dark:text-cyan-300"
                              : isPdf
                              ? "bg-red-50 dark:bg-red-500/10 border-red-200 dark:border-red-500/25 text-red-700 dark:text-red-400"
                              : isExcel
                              ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/25 text-emerald-700 dark:text-emerald-400"
                              : "bg-nr-surface border-nr-strongBorder text-nr-accent"
                          }`}
                        >
                          {isImg ? (
                            <ImageIcon className="w-3.5 h-3.5 text-pink-600 dark:text-pink-400" />
                          ) : isAud ? (
                            <Volume2 className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                          ) : isPdf ? (
                            <FileText className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                          ) : isExcel ? (
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-nr-accent" />
                          )}
                          <span>{att.filename}</span>
                        </span>
                        {isImg && att.content && (
                          <img
                            src={att.content}
                            alt={att.filename}
                            className="max-h-44 rounded-xl border border-nr-strongBorder object-contain bg-nr-surface dark:bg-[#0d0e12]"
                          />
                        )}
                        {isAud && att.content && (
                          <audio controls src={att.content} className="h-8 max-w-[260px]" />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {msg.role === "assistant" ? (
              <>
                <MarkdownRenderer content={msg.content} />
                {msg.isStreaming && (
                  <span className="inline-block w-2 h-4 ml-1 align-middle bg-[#ff7a00] animate-pulse rounded-sm" />
                )}
                {msg.telemetry?.consensus_result?.active && !msg.isStreaming && (
                  <details className="mt-3 rounded-xl bg-nr-surface dark:bg-[#14151b] border border-amber-200 dark:border-amber-500/25 p-2.5 text-[11px]">
                    <summary className="cursor-pointer font-bold text-amber-800 dark:text-amber-300 select-none flex items-center justify-between">
                      <span>
                        Inspect Swarm Debate ({msg.telemetry.consensus_result.candidates?.length || 2} Agents ·{" "}
                        {Math.round((msg.telemetry.consensus_result.agreement_score || 0.85) * 100)}% Agreement)
                      </span>
                    </summary>
                    <div className="mt-2.5 space-y-2">
                      {msg.telemetry.consensus_result.contradictions?.length > 0 && (
                        <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-amber-800 dark:text-amber-200">
                          <strong className="block text-[10px] uppercase tracking-wider text-amber-900 dark:text-amber-300 mb-0.5">
                            Contradictions Resolved by Arbiter
                          </strong>
                          <ul className="list-disc pl-4 space-y-0.5">
                            {msg.telemetry.consensus_result.contradictions.map((c, idx) => (
                              <li key={idx}>{c}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {(msg.telemetry.consensus_result.candidates || []).map((cand, i) => (
                          <div key={i} className="p-2 rounded-lg bg-nr-subtle dark:bg-[#0d0e12] border border-nr-border space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-mono">
                              <span className="font-bold text-nr-ink">{cand.agent}</span>
                              <span className="text-nr-muted">{Math.round(cand.latency_ms)}ms</span>
                            </div>
                            <div className="text-[10px] font-mono text-nr-accent truncate">{cand.model_name}</div>
                            <p className="text-[10.5px] text-nr-secondary line-clamp-4">{cand.preview}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </details>
                )}
              </>
            ) : (
              <div className="whitespace-pre-wrap leading-relaxed text-[13.5px] text-nr-ink">
                {msg.content}
              </div>
            )}

            {msg.telemetry?.fallback_triggered ? (
              <div className="mt-2.5 p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <div className="space-y-0.5">
                  <div className="font-bold text-amber-900 dark:text-amber-300">
                    Automatic Failover: {msg.telemetry.intended_model || "gemini-3.6-flash"} →{" "}
                    {msg.telemetry.provider_mode === "autonomous_fallback"
                      ? "Autonomous Engine"
                      : msg.telemetry.selected_components?.find(
                          (c) =>
                            (c.includes("gemini") || c.includes("gpt-oss")) &&
                            c !== msg.telemetry?.intended_model
                        ) ||
                        msg.telemetry.selected_components?.find(
                          (c) => c.includes("gemini") || c.includes("gpt-oss")
                        ) ||
                        "fallback model"}
                  </div>
                  <div className="text-amber-700 dark:text-amber-200/85">
                    {msg.telemetry.auth_notice || msg.telemetry.fallback_reason}
                  </div>
                </div>
              </div>
            ) : msg.telemetry?.auth_notice ? (
              <div className="mt-2.5 p-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{msg.telemetry.auth_notice}</span>
              </div>
            ) : null}

            {msg.telemetry?.persisted === false && (
              <div
                className="mt-2 p-2 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-1.5"
                title={msg.telemetry.persistence_error || undefined}
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  Trace not saved to database — Execution History is currently unavailable.
                  {msg.telemetry.persistence_error ? ` (${msg.telemetry.persistence_error})` : ""}
                </span>
              </div>
            )}

            <div className="mt-2 pt-2 border-t border-nr-subtleBorder flex items-center justify-between gap-2">
              {msg.role === "assistant" && msg.telemetry?.execution_id && !msg.isStreaming ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onRateMessage(msg.id, msg.telemetry!.execution_id!, 1)}
                    title="Accurate answer & optimal route (+Bandit Reward)"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-all cursor-pointer border ${
                      msg.telemetry.user_rating === 1
                        ? "bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40"
                        : "bg-nr-surface text-nr-muted border-nr-border hover:text-emerald-700 dark:hover:text-emerald-300 hover:border-emerald-400/50"
                    }`}
                  >
                    <ThumbsUp className="w-3 h-3" />
                    <span>{msg.telemetry.user_rating === 1 ? "Rated Helpful" : ""}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRateMessage(msg.id, msg.telemetry!.execution_id!, -1)}
                    title="Poor route or inaccurate answer (penalize arm prior)"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-all cursor-pointer border ${
                      msg.telemetry.user_rating === -1
                        ? "bg-rose-50 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-500/40"
                        : "bg-nr-surface text-nr-muted border-nr-border hover:text-rose-700 dark:hover:text-rose-300 hover:border-rose-400/50"
                    }`}
                  >
                    <ThumbsDown className="w-3 h-3" />
                    <span>{msg.telemetry.user_rating === -1 ? "Flagged Poor" : ""}</span>
                  </button>
                  {typeof msg.telemetry.bandit_reward === "number" && (
                    <span className="text-[10px] font-mono text-nr-accent ml-1">
                      R={msg.telemetry.bandit_reward.toFixed(2)}
                    </span>
                  )}
                </div>
              ) : (
                <span />
              )}

              <div
                suppressHydrationWarning
                className="text-[10px] text-nr-faint font-mono"
              >
                {msg.timestamp}
              </div>
            </div>
          </div>
        </div>
      ))}

      {loading && !messages.some((m) => m.isStreaming) && (
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-xl bg-nr-subtle dark:bg-gradient-to-br dark:from-[#1c1d24] dark:to-[#121317] border border-[#ff7a00]/40 flex items-center justify-center shrink-0 mt-0.5 shadow-[0_0_15px_rgba(255,122,0,0.2)] p-1.5">
            <Image
              src="/logo.png"
              alt="NeuroRoute AI Thinking"
              width={24}
              height={24}
              className="w-full h-full object-contain animate-pulse drop-shadow-[0_2px_8px_rgba(255,122,0,0.5)]"
            />
          </div>
          <div className="bg-nr-subtle border border-nr-border text-nr-body rounded-2xl rounded-tl-sm p-4 max-w-[80%] space-y-2">
            <div className="flex items-center gap-2">
              <div className="flex gap-1">
                <span className="w-2 h-2 rounded-full bg-[#ff7a00] animate-bounce" style={{ animationDelay: "0ms" }} />
                <span className="w-2 h-2 rounded-full bg-[#ff7a00] animate-bounce" style={{ animationDelay: "150ms" }} />
                <span className="w-2 h-2 rounded-full bg-[#ff7a00] animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
              <span className="text-xs font-semibold text-nr-secondary">
                Analyzing query & routing across models...
              </span>
            </div>
            <div className="text-[11px] text-nr-muted font-mono">
              Evaluating SLA latency, complexity heuristics & budget allocation
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
