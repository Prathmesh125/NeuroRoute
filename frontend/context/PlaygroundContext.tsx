"use client";

import React, { createContext, useContext, useState, useRef, useEffect, useCallback } from "react";
import {
  submitInferenceStreamRequest,
  submitExecutionFeedback,
  fetchExecutionDetails,
  fetchWorkspaceDocuments,
  fetchGovernanceSettings,
  fetchSystemStatus,
  verifyExecutions,
  ExecutionResponse,
  WorkspaceDocumentItem,
} from "@/lib/api";
import { emitSyncEvent, useSyncSubscription } from "@/lib/syncBus";
import { PromptScenario, buildPresetAttachments } from "@/lib/promptLibrary";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  isStreaming?: boolean;
  attachments?: { filename: string; content?: string; file_type?: string; media_metadata?: any }[];
  telemetry?: {
    status?: string;
    latency_ms: number;
    cost_usd: number;
    tokens: number;
    confidence_score: number;
    provider_mode?: string;
    task_type?: string;
    complexity_level?: number;
    selected_components?: string[];
    auth_notice?: string;
    fallback_triggered?: boolean;
    intended_model?: string | null;
    fallback_reason?: string | null;
    cache_hit?: boolean;
    cache_type?: string | null;
    cache_similarity?: number | null;
    cost_saved_usd?: number;
    consensus_result?: ExecutionResponse["consensus_result"];
    redaction_telemetry?: ExecutionResponse["redaction_telemetry"];
    persisted?: boolean;
    persistence_error?: string | null;
    execution_id?: string;
    user_rating?: 1 | -1;
    bandit_reward?: number;
  };
}

export const DEFAULT_WELCOME_MESSAGE: ChatMessage = {
  id: "initial-assistant-welcome",
  role: "assistant",
  content:
    "Hello! I am NeuroRoute AI. Enter any prompt, math calculation, coding request, or attach a dataset below. I will dynamically classify query complexity, evaluate latency/budget SLAs, and route across Google Gemini, Groq LPU, and deterministic internal tools in real-time.",
  timestamp: "Ready",
};

interface PlaygroundContextValue {
  messages: ChatMessage[];
  isHydrated: boolean;
  prompt: string;
  setPrompt: React.Dispatch<React.SetStateAction<string>>;
  attachments: any[];
  setAttachments: React.Dispatch<React.SetStateAction<any[]>>;
  loading: boolean;
  animatingStage: number;
  result: ExecutionResponse | null;
  activeExecId: string | null;
  providerPreference: "auto" | "google" | "groq";
  setProviderPreference: React.Dispatch<React.SetStateAction<"auto" | "google" | "groq">>;
  activeInspectionPillar: "gemini" | "groq" | "tools";
  setActiveInspectionPillar: React.Dispatch<React.SetStateAction<"gemini" | "groq" | "tools">>;
  maxCost: number;
  setMaxCost: React.Dispatch<React.SetStateAction<number>>;
  maxLatency: number;
  setMaxLatency: React.Dispatch<React.SetStateAction<number>>;
  blockNotice: string | null;
  setBlockNotice: React.Dispatch<React.SetStateAction<string | null>>;
  geminiGeoBlocked: boolean;
  bypassCache: boolean;
  setBypassCache: React.Dispatch<React.SetStateAction<boolean>>;
  consensusMode: boolean;
  setConsensusMode: React.Dispatch<React.SetStateAction<boolean>>;
  useWorkspaceDocs: boolean;
  setUseWorkspaceDocs: React.Dispatch<React.SetStateAction<boolean>>;
  workspaceDocs: WorkspaceDocumentItem[];
  unsyncedCount: number;
  refreshWorkspaceDocs: () => Promise<void>;
  executePrompt: (
    overridePrompt?: string,
    overrideAttachments?: any[],
    overrideProvider?: "auto" | "google" | "groq"
  ) => Promise<boolean>;
  stopExecution: () => void;
  rateMessage: (messageId: string, executionId: string, rating: 1 | -1) => Promise<void>;
  loadPresetSafely: (scenario: PromptScenario) => Promise<boolean>;
  clearChat: () => void;
}

const PlaygroundContext = createContext<PlaygroundContextValue | null>(null);

export function PlaygroundProvider({ children }: { children: React.ReactNode }) {
  const [messages, setMessages] = useState<ChatMessage[]>([DEFAULT_WELCOME_MESSAGE]);
  const [isHydrated, setIsHydrated] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [animatingStage, setAnimatingStage] = useState<number>(0);
  const [result, setResult] = useState<ExecutionResponse | null>(null);
  const [activeExecId, setActiveExecId] = useState<string | null>(null);
  const [providerPreference, setProviderPreference] = useState<"auto" | "google" | "groq">("auto");
  const [activeInspectionPillar, setActiveInspectionPillar] = useState<"gemini" | "groq" | "tools">("gemini");
  const [maxCost, setMaxCost] = useState(0.10);
  const [maxLatency, setMaxLatency] = useState(30);
  const [blockNotice, setBlockNotice] = useState<string | null>(null);
  const [geminiGeoBlocked, setGeminiGeoBlocked] = useState<boolean>(false);
  const [bypassCache, setBypassCache] = useState<boolean>(false);
  const [consensusMode, setConsensusMode] = useState<boolean>(false);
  const [useWorkspaceDocs, setUseWorkspaceDocs] = useState<boolean>(false);
  const [workspaceDocs, setWorkspaceDocs] = useState<WorkspaceDocumentItem[]>([]);
  const [sessionId, setSessionId] = useState<string>("default-playground-session");

  const refreshWorkspaceDocs = useCallback(async () => {
    try {
      const res = await fetchWorkspaceDocuments();
      setWorkspaceDocs(res.documents || []);
    } catch {
      // Backend might be restarting cleanly
    }
  }, []);

  const loadingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const stageTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const syncGovernanceLimits = useCallback(async () => {
    try {
      const [gov, sysStatus] = await Promise.all([
        fetchGovernanceSettings().catch(() => null),
        fetchSystemStatus().catch(() => null),
      ]);
      if (gov?.max_cost_per_request_usd) {
        setMaxCost(gov.max_cost_per_request_usd);
      }
      if (gov?.execution_timeout_sec) {
        setMaxLatency(gov.execution_timeout_sec);
      }
      if (sysStatus?.circuit_breakers) {
        const isGeoBlocked = Object.entries(sysStatus.circuit_breakers).some(([mid, cb]) => {
          if (!mid.toLowerCase().includes("gemini")) return false;
          const reason = String(cb?.open_reason || "").toLowerCase();
          return (
            cb?.circuit_state === "OPEN" &&
            (reason.includes("failed_precondition") || reason.includes("geo-blocked") || reason.includes("location is not supported"))
          );
        });
        setGeminiGeoBlocked(isGeoBlocked);
      }
    } catch {
      // Backend might be warming up
    }
  }, []);

  const reconcileLocalHistory = useCallback(async (restored: ChatMessage[]) => {
    const execIds = Array.from(
      new Set(
        restored
          .filter((m) => m.role === "assistant" && m.telemetry?.execution_id)
          .map((m) => m.telemetry!.execution_id!)
      )
    );
    if (execIds.length === 0) return;

    try {
      const { existing_ids, missing_ids } = await verifyExecutions(execIds);
      const missingSet = new Set(missing_ids || []);
      const existingSet = new Set(existing_ids || []);

      if (missingSet.size > 0 || existingSet.size > 0) {
        setMessages((prev) =>
          prev.map((m) => {
            const eid = m.telemetry?.execution_id;
            if (!eid || !m.telemetry) return m;
            if (missingSet.has(eid)) {
              return {
                ...m,
                telemetry: {
                  ...m.telemetry,
                  persisted: false,
                  persistence_error:
                    m.telemetry.persistence_error ||
                    "Not stored in database (executed before DB connection was restored).",
                },
              };
            }
            if (existingSet.has(eid) && m.telemetry.persisted === false) {
              return {
                ...m,
                telemetry: {
                  ...m.telemetry,
                  persisted: true,
                  persistence_error: null,
                },
              };
            }
            return m;
          })
        );
      }

      const latestPersisted = [...restored]
        .reverse()
        .find((m) => m.role === "assistant" && m.telemetry?.execution_id && existingSet.has(m.telemetry.execution_id));

      if (latestPersisted?.telemetry?.execution_id) {
        const latestId = latestPersisted.telemetry.execution_id;
        setActiveExecId((prev) => prev || latestId);
        setAnimatingStage((prev) => Math.max(prev, 4));
        const details = await fetchExecutionDetails(latestId).catch(() => null);
        if (details) {
          setResult((prev) =>
            prev || {
              request_id: details.request_id,
              execution_id: details.execution_id,
              status: details.status,
              task_type: details.complexity_classification?.task_type || "factual",
              complexity_level: details.complexity_classification?.level || 1,
              complexity_score: details.complexity_classification?.score || 0.1,
              selected_components: details.selected_components || [],
              total_latency: (details.total_latency_ms || 0) / 1000,
              total_tokens: details.total_tokens || 0,
              estimated_cost: details.estimated_cost_usd || 0,
              confidence_score: details.confidence?.score || 0.95,
              final_answer: details.final_result,
              termination_reason: details.termination_reason,
              provider_mode: details.provider_mode,
              fallback_triggered: Boolean(details.fallback_triggered),
              intended_model: details.intended_model ?? null,
              fallback_reason: details.fallback_reason ?? null,
              redaction_telemetry: details.redaction_telemetry,
              persisted: true,
              execution_graph: { nodes: [], edges: [] },
            }
          );
          if (details.provider === "groq" || details.provider_mode === "live_groq_lpu") {
            setActiveInspectionPillar("groq");
          } else if (details.provider === "google" || details.provider_mode === "live_gemini") {
            setActiveInspectionPillar("gemini");
          }
        }
      }
    } catch {
      // Backend unreachable; defer reconciliation until next sync
    }
  }, []);

  // Hydrate chat history & session ID once at AppShell mount
  useEffect(() => {
    let restoredMessages: ChatMessage[] = [];
    try {
      const saved = localStorage.getItem("neuroroute_chat_history_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          restoredMessages = parsed;
          setMessages(parsed);
        }
      }
      let storedSession = localStorage.getItem("neuroroute_session_id_v1");
      if (!storedSession) {
        storedSession = typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `sess-${Date.now()}`;
        localStorage.setItem("neuroroute_session_id_v1", storedSession);
      }
      setSessionId(storedSession);
    } catch (e) {
      console.warn("Failed to restore saved chat:", e);
    }
    setIsHydrated(true);
    refreshWorkspaceDocs();
    syncGovernanceLimits();
    if (restoredMessages.length > 0) {
      reconcileLocalHistory(restoredMessages);
    }
  }, [refreshWorkspaceDocs, syncGovernanceLimits, reconcileLocalHistory]);

  useSyncSubscription(["settings:updated", "kb:updated", "breaker:reset"], (topic) => {
    if (!topic || topic === "settings:updated" || topic === "breaker:reset") {
      syncGovernanceLimits();
    }
    if (!topic || topic === "kb:updated") {
      refreshWorkspaceDocs();
    }
  });

  // Persist compact chat history (strip large binary blobs > 40KB)
  useEffect(() => {
    if (!isHydrated) return;
    try {
      const compactMessages = messages.map((m) => ({
        ...m,
        attachments: m.attachments?.map((a) => ({
          ...a,
          content: a.content && a.content.length > 40000 ? "" : a.content,
        })),
      }));
      localStorage.setItem("neuroroute_chat_history_v1", JSON.stringify(compactMessages));
    } catch (e) {
      console.warn("Failed to persist chat:", e);
    }
  }, [messages, isHydrated]);

  const clearStageTimers = () => {
    stageTimersRef.current.forEach((t) => clearTimeout(t));
    stageTimersRef.current = [];
  };

  const stopExecution = useCallback(() => {
    clearStageTimers();
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (loadingRef.current) {
      loadingRef.current = false;
      setLoading(false);
      setAnimatingStage(0);
      setBlockNotice(null);

      setMessages((prev) => {
        const finalized = prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m));
        const stopMsg: ChatMessage = {
          id: `stopped-${Date.now()}`,
          role: "assistant",
          content: "_Execution stopped by user. Backend task aborted and composer unlocked._",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        return [...finalized, stopMsg];
      });
    }
  }, []);

  const clearChat = useCallback(() => {
    if (loadingRef.current) {
      setBlockNotice("An execution is running. Click Stop before clearing the session.");
      return;
    }
    setMessages([DEFAULT_WELCOME_MESSAGE]);
    const freshSession = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `sess-${Date.now()}`;
    setSessionId(freshSession);
    try {
      localStorage.removeItem("neuroroute_chat_history_v1");
      localStorage.setItem("neuroroute_session_id_v1", freshSession);
    } catch {}
    setResult(null);
    setActiveExecId(null);
    setAnimatingStage(0);
    setPrompt("");
    setAttachments([]);
    setBlockNotice(null);
  }, []);

  const executePrompt = useCallback(
    async (
      overridePrompt?: string,
      overrideAttachments?: any[],
      overrideProvider?: "auto" | "google" | "groq"
    ): Promise<boolean> => {
      if (loadingRef.current) {
        setBlockNotice("Execution already in progress. Click Stop before submitting a new query.");
        return false;
      }

      const rawPrompt = overridePrompt !== undefined ? overridePrompt : prompt;
      const currentAttachments = overrideAttachments !== undefined ? [...overrideAttachments] : [...attachments];
      const activeProv = overrideProvider !== undefined ? overrideProvider : providerPreference;

      if (!rawPrompt.trim() && currentAttachments.length === 0) {
        return false;
      }

      let userPromptText = rawPrompt.trim();
      if (!userPromptText && currentAttachments.length > 0) {
        const firstAtt = currentAttachments[0];
        const fn = (firstAtt.filename || "").toLowerCase();
        if (firstAtt.file_type?.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|webm|flac|aac)$/i.test(fn)) {
          userPromptText = "Listen to my voice recording and answer accurately.";
        } else if (firstAtt.file_type?.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp)$/i.test(fn)) {
          userPromptText = "Inspect and analyze the attached image.";
        } else {
          userPromptText = "Analyze the attached file.";
        }
      }

      setBlockNotice(null);
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        role: "user",
        content: userPromptText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        attachments: currentAttachments,
      };

      setMessages((prev) => [...prev, userMsg]);
      setPrompt("");
      setAttachments([]);
      setResult(null);
      setActiveExecId(null);

      loadingRef.current = true;
      setLoading(true);
      setAnimatingStage(1);
      clearStageTimers();

      const controller = new AbortController();
      abortControllerRef.current = controller;
      const streamingMsgId = `streaming-${Date.now()}`;
      let accumulatedText = "";

      try {
        const priorHistory = messages
          .filter((m) => m.id !== DEFAULT_WELCOME_MESSAGE.id && !m.id.startsWith("error-") && !m.id.startsWith("stopped-"))
          .slice(-8)
          .map((m) => ({ role: m.role, content: m.content.slice(0, 1500) }));

        const response = await submitInferenceStreamRequest(
          {
            prompt: userPromptText,
            attachments: currentAttachments,
            session_id: sessionId,
            conversation_history: priorHistory,
            constraints: {
              max_cost: maxCost,
              max_latency: maxLatency,
              mode: "automatic",
              preferred_provider: activeProv !== "auto" ? activeProv : undefined,
              bypass_cache: bypassCache || undefined,
              consensus_mode: consensusMode || undefined,
              use_workspace_docs: useWorkspaceDocs || undefined,
            },
          },
          {
            signal: controller.signal,
            onEvent: (eventType, payloadObj, fullEvent) => {
              if (controller.signal.aborted) return;
              if (fullEvent?.execution_id) {
                setActiveExecId((prevId) => prevId || fullEvent.execution_id);
              }
              if (eventType === "COMPLEXITY_ESTIMATED") {
                setAnimatingStage((s) => Math.max(s, 2));
              } else if (eventType === "ROUTE_DECIDED" || eventType === "TOOL_COMPLETED") {
                setAnimatingStage((s) => Math.max(s, 3));
              } else if (eventType === "MODEL_STARTED" || eventType === "CACHE_HIT") {
                setAnimatingStage(4);
              }
            },
            onToken: (delta) => {
              if (controller.signal.aborted) return;
              accumulatedText += delta;
              setAnimatingStage(4);
              const snapshotText = accumulatedText;
              setMessages((prev) => {
                const exists = prev.some((m) => m.id === streamingMsgId);
                if (exists) {
                  return prev.map((m) =>
                    m.id === streamingMsgId ? { ...m, content: snapshotText, isStreaming: true } : m
                  );
                }
                const liveMsg: ChatMessage = {
                  id: streamingMsgId,
                  role: "assistant",
                  content: snapshotText,
                  timestamp: "Streaming...",
                  isStreaming: true,
                };
                return [...prev, liveMsg];
              });
            },
          }
        );

        // If user clicked Stop right as response finished, ignore stale output
        if (controller.signal.aborted) {
          return false;
        }

        clearStageTimers();
        setResult(response);
        setActiveExecId(response.execution_id || response.request_id);
        setAnimatingStage(4);

        const diagBlob = `${response.fallback_reason || ""} ${response.auth_notice || ""} ${response.final_answer || ""}`;
        if (diagBlob.includes("FAILED_PRECONDITION") || diagBlob.toLowerCase().includes("location is not supported")) {
          setGeminiGeoBlocked(true);
        } else if (
          (response.provider_mode === "live_gemini" || response.provider_mode === "live") &&
          !response.fallback_triggered
        ) {
          setGeminiGeoBlocked(false);
        }

        const comps = response.selected_components || [];
        const hasTools = comps.some((c) =>
          ["calculator", "sandbox", "ast", "csv", "python", "rag", "vision", "audio"].some((t) =>
            c.toLowerCase().includes(t)
          )
        );
        const isGroqResp =
          response.provider_mode === "live_groq_lpu" ||
          comps.some((c) => c.includes("groq") || c.includes("20b") || c.includes("120b") || c.includes("oss-"));
        const isGeminiResp =
          response.provider_mode === "live_gemini" || comps.some((c) => c.toLowerCase().includes("gemini"));

        if (isGroqResp && !isGeminiResp) {
          setActiveInspectionPillar("groq");
        } else if (isGeminiResp && !isGroqResp) {
          setActiveInspectionPillar("gemini");
        } else if (activeProv === "groq") {
          setActiveInspectionPillar("groq");
        } else if (activeProv === "google") {
          setActiveInspectionPillar("gemini");
        } else if (hasTools) {
          setActiveInspectionPillar("tools");
        } else {
          setActiveInspectionPillar("gemini");
        }

        const aiMsg: ChatMessage = {
          id: `assistant-${response.execution_id || Date.now()}`,
          role: "assistant",
          content: response.final_answer || accumulatedText || "Execution completed without text output.",
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          isStreaming: false,
          telemetry: {
            status: response.status,
            latency_ms: Math.round(response.total_latency * 1000),
            cost_usd: response.estimated_cost,
            tokens: response.total_tokens,
            confidence_score: response.confidence_score,
            provider_mode: response.provider_mode,
            task_type: response.task_type,
            complexity_level: response.complexity_level,
            selected_components: response.selected_components,
            auth_notice: response.auth_notice,
            fallback_triggered: response.fallback_triggered,
            intended_model: response.intended_model,
            fallback_reason: response.fallback_reason,
            cache_hit: response.cache_hit,
            cache_type: response.cache_type,
            cache_similarity: response.cache_similarity,
            cost_saved_usd: response.cost_saved_usd,
            consensus_result: response.consensus_result,
            redaction_telemetry: response.redaction_telemetry,
            persisted: response.persisted,
            persistence_error: response.persistence_error,
            execution_id: response.execution_id,
          },
        };
        setMessages((prev) => {
          const withoutLive = prev.filter((m) => m.id !== streamingMsgId);
          return [...withoutLive, aiMsg];
        });
        emitSyncEvent("execution:completed", {
          execution_id: response.execution_id,
          persisted: response.persisted !== false,
        });
        return true;
      } catch (err: any) {
        clearStageTimers();
        if (err?.name === "AbortError" || controller.signal.aborted) {
          setMessages((prev) => prev.map((m) => (m.id === streamingMsgId ? { ...m, isStreaming: false } : m)));
          return false;
        }
        setAnimatingStage(0);
        const errorMsg: ChatMessage = {
          id: `error-${Date.now()}`,
          role: "assistant",
          content: `Error executing inference pipeline: ${
            err.message || "Network error. Please ensure the backend is running."
          }`,
          timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        };
        setMessages((prev) => {
          const withoutLive = prev.filter((m) => m.id !== streamingMsgId);
          return [...withoutLive, errorMsg];
        });
        return false;
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [prompt, attachments, providerPreference, maxCost, maxLatency, bypassCache, consensusMode, useWorkspaceDocs, sessionId, messages]
  );

  const rateMessage = useCallback(async (messageId: string, executionId: string, rating: 1 | -1) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, telemetry: m.telemetry ? { ...m.telemetry, user_rating: rating } : m.telemetry }
          : m
      )
    );
    try {
      const res = await submitExecutionFeedback(executionId, rating);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                telemetry: m.telemetry
                  ? { ...m.telemetry, user_rating: rating, bandit_reward: res.reward }
                  : m.telemetry,
              }
            : m
        )
      );
      emitSyncEvent("execution:feedback", { execution_id: executionId, rating });
    } catch (err) {
      console.error("Failed to record execution feedback:", err);
    }
  }, []);

  const loadPresetSafely = useCallback(async (scenario: PromptScenario): Promise<boolean> => {
    if (loadingRef.current) {
      setBlockNotice(
        `Execution in progress — click Stop before loading "${scenario.title}".`
      );
      return false;
    }

    setBlockNotice(null);
    setPrompt(scenario.prompt);
    setProviderPreference(scenario.providerPreference);
    if (scenario.attachmentsSpec.length > 0) {
      const built = await buildPresetAttachments(scenario.attachmentsSpec);
      if (!loadingRef.current) {
        setAttachments(built);
      }
    } else {
      setAttachments([]);
    }
    return true;
  }, []);

  const unsyncedCount = messages.filter(
    (m) => m.role === "assistant" && m.telemetry?.persisted === false
  ).length;

  return (
    <PlaygroundContext.Provider
      value={{
        messages,
        isHydrated,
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
        maxCost,
        setMaxCost,
        maxLatency,
        setMaxLatency,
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
        clearChat,
      }}
    >
      {children}
    </PlaygroundContext.Provider>
  );
}

export function usePlayground() {
  const ctx = useContext(PlaygroundContext);
  if (!ctx) {
    throw new Error("usePlayground must be used inside PlaygroundProvider");
  }
  return ctx;
}
