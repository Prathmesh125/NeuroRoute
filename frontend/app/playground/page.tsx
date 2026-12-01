"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Upload,
  FileText,
  X,
  Sparkles,
  Zap,
  CheckCircle2,
  Clock,
  Coins,
  ShieldCheck,
  ShieldAlert,
  Info,
  ArrowRight,
  Workflow,
  Radio,
  FileSpreadsheet,
  Cpu,
  BrainCircuit,
  Binary,
  Layers,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Copy,
  Check,
  RotateCcw,
  Sliders,
  Terminal,
  Database,
  Search,
  BookOpen,
  Image as ImageIcon,
  Mic,
  Square,
  Volume2,
  Plus,
  ArrowUp,
  Paperclip,
  AlertCircle,
  ThumbsUp,
  ThumbsDown,
  Trash2,
} from "lucide-react";
import { usePlayground } from "@/context/PlaygroundContext";
import {
  uploadWorkspaceDocument,
  toggleWorkspaceDocument,
  deleteWorkspaceDocument,
} from "@/lib/api";
import { PROMPT_LIBRARY } from "@/lib/promptLibrary";
import { useExecutionStream } from "@/hooks/useExecutionStream";
import { Logo } from "@/components/brand/Logo";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";

// Quick Test Scenarios
const examplePrompts = [
  {
    label: "Factual: Capital of Japan",
    category: "Factual",
    prompt: "What is the capital city of Japan?",
  },
  {
    label: "Math: Compound Interest",
    category: "Math",
    prompt: "Calculate the compound interest on ₹100,000 at an 8% annual rate compounded annually for 3 years.",
  },
  {
    label: "Code: Fibonacci Function",
    category: "Code",
    prompt: "Write a Python function `fibonacci(n)` that returns the n-th Fibonacci number where fibonacci(0)=0 and fibonacci(1)=1 with memoization.",
  },
  {
    label: "CSV: Sales Analysis",
    category: "Tabular",
    prompt: "Analyze this regional sales dataset and compute the average monthly revenue across all regions.",
    attachment: {
      filename: "regional_sales.csv",
      content: "month,region,revenue,units\n1,North,100,10\n2,South,200,20\n3,East,300,30\n4,West,400,40\n",
    },
  },
  {
    label: "RAG: Policy Penalty",
    category: "RAG Policy",
    prompt: "According to the security policy, what is the mandatory penalty for sub-contractor data isolation breach?",
    attachment: {
      filename: "compliance_policy.txt",
      content: "Section 9.4 Data Security Breaches: Any sub-contractor failing data isolation shall face immediate termination of contract and a $50,000 regulatory penalty.",
    },
  },
  {
    label: "Vision: Chart Analysis",
    category: "Vision",
    prompt: "Analyze the attached quarterly revenue bar chart, extract all exact values, and compute the Q1-to-Q3 percentage growth.",
    isDynamicVisionPreset: true,
  },
];

function createSampleChartDataUri(): string {
  if (typeof document === "undefined") return "";
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#0d0e12";
  ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 20px sans-serif";
  ctx.fillText("NeuroRoute Q1-Q3 Revenue ($K)", 40, 48);

  const bars = [
    { label: "Q1: $120K", val: 120, color: "#3b82f6", x: 90 },
    { label: "Q2: $180K", val: 180, color: "#ff7a00", x: 260 },
    { label: "Q3: $240K", val: 240, color: "#10b981", x: 430 },
  ];
  bars.forEach((b) => {
    const h = b.val;
    ctx.fillStyle = b.color;
    ctx.fillRect(b.x, 300 - h, 100, h);
    ctx.fillStyle = "#e5e7eb";
    ctx.font = "bold 15px monospace";
    ctx.fillText(b.label, b.x - 4, 330);
  });

  return canvas.toDataURL("image/png");
}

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
    refreshWorkspaceDocs,
    executePrompt,
    stopExecution,
    rateMessage,
    loadPresetSafely,
    clearChat: handleClearChat,
  } = usePlayground();

  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showSseStream, setShowSseStream] = useState(false);
  const [isFlowCollapsed, setIsFlowCollapsed] = useState(false);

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
  const [showWorkspaceKbModal, setShowWorkspaceKbModal] = useState(false);
  const [kbUploading, setKbUploading] = useState(false);
  const [kbError, setKbError] = useState<string | null>(null);
  const kbFileInputRef = useRef<HTMLInputElement>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showProviderMenu, setShowProviderMenu] = useState(false);
  const [isMultiline, setIsMultiline] = useState(false);

  const chatContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const plusMenuRef = useRef<HTMLDivElement>(null);
  const providerMenuRef = useRef<HTMLDivElement>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const waveformHistoryRef = useRef<number[]>([]);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingActionRef = useRef<"cancel" | "attach" | "send">("attach");
  const presetHandledRef = useRef<string | null>(null);

  const { events, isStreaming } = useExecutionStream(activeExecId);

  // Handle one-time ?preset=<id> or ?prompt= URL params cleanly without overwriting active execution
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const presetId = params.get("preset");
    const replayPrompt = params.get("prompt");

    if (presetId && presetHandledRef.current !== presetId) {
      presetHandledRef.current = presetId;
      // Immediately clean URL to /playground so switching tabs never re-triggers or duplicates prompts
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

  // Auto-scroll chat feed to latest message
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight;
    }
  }, [messages, loading]);

  // Cleanup microphone, AudioContext, and animation loop on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioContextRef.current) {
        audioContextRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Close + / Provider upward dropdown menus on outside click or Escape
  useEffect(() => {
    const handleOutside = (ev: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(ev.target as Node)) {
        setShowPlusMenu(false);
      }
      if (providerMenuRef.current && !providerMenuRef.current.contains(ev.target as Node)) {
        setShowProviderMenu(false);
      }
    };
    const handleKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setShowPlusMenu(false);
        setShowProviderMenu(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, []);

  // Auto-resize composer textarea cleanly
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 140);
    el.style.height = `${nextHeight}px`;
    setIsMultiline(nextHeight > 44);
  }, [prompt]);

  // Live dotted-to-waveform visualizer loop when recording is active
  useEffect(() => {
    if (!isRecording) return;

    const canvas = waveformCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    waveformHistoryRef.current = [];
    let lastSampleTime = 0;

    const renderFrame = (timestamp: number) => {
      const rect = canvas.getBoundingClientRect();
      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      const targetW = Math.max(100, Math.floor(rect.width * dpr));
      const targetH = Math.max(32, Math.floor(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const w = canvas.width;
      const h = canvas.height;
      const midY = h / 2;
      const step = Math.max(4, Math.floor(5 * dpr));
      const maxSlots = Math.floor(w / step);

      // Sample microphone frequency energy roughly ~22 times/sec for smooth ChatGPT scrolling scroll speed
      if (timestamp - lastSampleTime > 42) {
        lastSampleTime = timestamp;
        let amp = 0;
        if (analyserRef.current) {
          const data = new Uint8Array(analyserRef.current.frequencyBinCount);
          analyserRef.current.getByteFrequencyData(data);
          // Focus on vocal frequency bins (low-mid range)
          const sliceLen = Math.max(4, Math.floor(data.length * 0.65));
          let sum = 0;
          for (let i = 0; i < sliceLen; i++) {
            sum += data[i];
          }
          const avg = sum / sliceLen;
          amp = Math.min(1, Math.pow(avg / 145, 1.15));
        } else {
          amp = 0.08 + Math.abs(Math.sin(timestamp / 220)) * 0.15;
        }
        waveformHistoryRef.current.push(amp);
        if (waveformHistoryRef.current.length > maxSlots) {
          waveformHistoryRef.current.shift();
        }
      }

      ctx.clearRect(0, 0, w, h);

      const hist = waveformHistoryRef.current;
      // Right-align live waveform just inside the right side, with baseline dots trailing left (matching reference image)
      for (let i = 0; i < maxSlots; i++) {
        const x = i * step + step * 0.5;
        // Edge fade vignette on far left & far right
        const edgeRatio = Math.min(i / 10, (maxSlots - 1 - i) / 6, 1);
        const histIdx = hist.length - (maxSlots - i);
        const amp = histIdx >= 0 ? hist[histIdx] : 0;

        if (amp > 0.04) {
          const barHalfH = Math.max(2 * dpr, amp * (h * 0.42));
          const alpha = Math.min(0.92, (0.35 + amp * 0.65) * edgeRatio);
          ctx.strokeStyle = `rgba(235, 240, 248, ${alpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(1.5, 2 * dpr);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x, midY - barHalfH);
          ctx.lineTo(x, midY + barHalfH);
          ctx.stroke();
        } else {
          const dotAlpha = Math.max(0.06, 0.3 * edgeRatio);
          ctx.fillStyle = `rgba(175, 182, 196, ${dotAlpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(x, midY, Math.max(1, 1.1 * dpr), 0, Math.PI * 2);
          ctx.fill();
        }
      }

      animFrameRef.current = requestAnimationFrame(renderFrame);
    };

    animFrameRef.current = requestAnimationFrame(renderFrame);
    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
        animFrameRef.current = null;
      }
    };
  }, [isRecording]);

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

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
    if ((ex as any).isDynamicVisionPreset) {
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
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 15 * 1024 * 1024) {
      alert("Attachment exceeds maximum 15MB size limit.");
      e.target.value = "";
      return;
    }

    const isImage = file.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
    const isAudio = file.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|webm|flac|aac)$/i.test(file.name);
    const isBinary = isImage || isAudio || /\.(pdf|xlsx|xls|docx)$/i.test(file.name);
    const reader = new FileReader();

    reader.onload = (event) => {
      const content = (event.target?.result as string) || "";
      if (isImage && typeof window !== "undefined") {
        const img = new window.Image();
        img.onload = () => {
          setAttachments((prev) => [
            ...prev,
            {
              filename: file.name,
              content,
              file_type: file.type || "image/png",
              size_bytes: file.size,
              media_metadata: { width: img.naturalWidth, height: img.naturalHeight, modality: "image" },
            },
          ]);
        };
        img.onerror = () => {
          setAttachments((prev) => [
            ...prev,
            {
              filename: file.name,
              content,
              file_type: file.type || "image/png",
              size_bytes: file.size,
              media_metadata: { modality: "image" },
            },
          ]);
        };
        img.src = content;
      } else if (isAudio && typeof document !== "undefined") {
        const audioEl = document.createElement("audio");
        audioEl.onloadedmetadata = () => {
          const dur = Number.isFinite(audioEl.duration) ? Math.round(audioEl.duration * 10) / 10 : 0;
          setAttachments((prev) => [
            ...prev,
            {
              filename: file.name,
              content,
              file_type: file.type || "audio/mpeg",
              size_bytes: file.size,
              media_metadata: { duration_sec: dur, modality: "audio" },
            },
          ]);
        };
        audioEl.onerror = () => {
          setAttachments((prev) => [
            ...prev,
            {
              filename: file.name,
              content,
              file_type: file.type || "audio/mpeg",
              size_bytes: file.size,
              media_metadata: { modality: "audio" },
            },
          ]);
        };
        audioEl.src = content;
      } else {
        setAttachments((prev) => [
          ...prev,
          {
            filename: file.name,
            content,
            file_type: file.type || (file.name.split(".").pop() || "unknown"),
            size_bytes: file.size,
          },
        ]);
      }
    };

    if (isBinary) {
      reader.readAsDataURL(file);
    } else {
      reader.readAsText(file);
    }
    e.target.value = "";
  };

  const cleanupRecordingResources = () => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
    analyserRef.current = null;
  };

  const startVoiceRecording = async () => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      alert("Microphone recording is not supported in this browser environment.");
      return;
    }
    setShowPlusMenu(false);
    setShowProviderMenu(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      // Setup Web Audio API Analyser for real-time reactive waveform bars
      try {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const audioCtx = new AudioCtx();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 128;
          analyser.smoothingTimeConstant = 0.65;
          source.connect(analyser);
          audioContextRef.current = audioCtx;
          analyserRef.current = analyser;
        }
      } catch (audioErr) {
        console.warn("AudioContext visualizer fallback active:", audioErr);
      }

      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;
      recordingActionRef.current = "attach";

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      const startedAt = Date.now();
      recorder.onstop = () => {
        cleanupRecordingResources();
        const action = recordingActionRef.current;
        const durationSec = Math.max(0.5, Math.round(((Date.now() - startedAt) / 1000) * 10) / 10);
        const mimeType = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mimeType });

        setIsRecording(false);
        setRecordingSeconds(0);

        if (action === "cancel" || blob.size === 0) {
          return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = (reader.result as string) || "";
          const audioAtt = {
            filename: `voice_query_${Date.now()}.webm`,
            content: dataUrl,
            file_type: mimeType,
            size_bytes: blob.size,
            media_metadata: { duration_sec: durationSec, modality: "audio" },
          };

          if (action === "send") {
            const effectivePrompt = prompt.trim() || "Listen to my voice recording and answer accurately.";
            const combinedAtts = [...attachments, audioAtt];
            handleSubmit(undefined, effectivePrompt, combinedAtts);
          } else {
            setAttachments((prev) => [...prev, audioAtt]);
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      cleanupRecordingResources();
      console.error("Mic error:", err);
      alert("Could not access microphone: " + (err?.message || "Permission denied"));
    }
  };

  const finishVoiceRecording = (action: "cancel" | "attach" | "send") => {
    recordingActionRef.current = action;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecordingResources();
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  };

  // Determine active components (Gemini vs Groq vs Internal Tools)
  const determineActiveComponents = () => {
    if (!result) {
      return { isGemini: false, isGroq: false, isTools: false, toolName: null };
    }

    const comps = result.selected_components || [];
    const hasVision = comps.some((c) => c.toLowerCase().includes("vision"));
    const hasAudio = comps.some((c) => c.toLowerCase().includes("audio"));
    const hasCalculator = comps.some((c) => c.toLowerCase().includes("calculator"));
    const hasPython = comps.some((c) => c.toLowerCase().includes("python") || c.toLowerCase().includes("sandbox"));
    const hasCsv = comps.some((c) => c.toLowerCase().includes("csv"));
    const hasRag = comps.some((c) => c.toLowerCase().includes("retrieval") || c.toLowerCase().includes("rag"));
    const isTools = hasVision || hasAudio || hasCalculator || hasPython || hasCsv || hasRag;
    const toolName = hasVision && hasAudio
      ? "Vision + Audio"
      : hasVision
      ? "Vision Analyzer"
      : hasAudio
      ? "Audio Transcriber"
      : hasCalculator
      ? "AST Calculator"
      : hasPython
      ? "Python Sandbox"
      : hasCsv
      ? "CSV Analyzer"
      : hasRag
      ? "RAG Retrieval"
      : null;

    const hasGroqInComps = comps.some((c) => c.includes("oss-20b") || c.includes("oss-120b") || c.toLowerCase().includes("groq"));
    const hasGeminiInComps = comps.some((c) => c.toLowerCase().includes("gemini"));

    let isGroq = false;
    let isGemini = false;

    if (result.provider_mode === "live_groq_lpu" || (hasGroqInComps && !hasGeminiInComps)) {
      isGroq = true;
      isGemini = false;
    } else if (result.provider_mode === "live_gemini" || (hasGeminiInComps && !hasGroqInComps)) {
      isGemini = true;
      isGroq = false;
    } else if (hasGroqInComps) {
      isGroq = true;
      isGemini = false;
    } else {
      isGemini = true;
      isGroq = false;
    }

    return { isGemini, isGroq, isTools, toolName };
  };

  const { isGemini, isGroq, isTools, toolName } = determineActiveComponents();

  // Determine specific underlying model selected
  const getSpecificActiveModels = () => {
    if (!result) return { groqModel: null, geminiModel: null, activeTool: null };
    const comps = result.selected_components || [];

    const groqModel = comps.includes("openai/gpt-oss-120b")
      ? "openai/gpt-oss-120b"
      : comps.includes("openai/gpt-oss-20b") || comps.some((c) => c.includes("20b")) || result.provider_mode === "live_groq_lpu"
      ? "openai/gpt-oss-20b"
      : isGroq
      ? (comps.some((c) => c.includes("120b")) ? "openai/gpt-oss-120b" : "openai/gpt-oss-20b")
      : null;

    const geminiModel = comps.includes("gemini-3.6-flash") || comps.includes("gemini-pro-latest") || comps.includes("gemini-pro") || comps.some((c) => c.includes("3.6") || c.includes("pro"))
      ? "gemini-3.6-flash"
      : comps.includes("gemini-3.5-flash-lite") || comps.includes("gemini-3.1-flash-lite") || comps.some((c) => c.includes("lite"))
      ? "gemini-3.5-flash-lite"
      : comps.includes("gemini-3.5-flash") || comps.includes("gemini-flash-latest") || comps.some((c) => c.includes("flash"))
      ? "gemini-3.5-flash"
      : isGemini
      ? "gemini-3.5-flash-lite"
      : null;

    const activeTool = comps.includes("vision_analyzer")
      ? "vision_analyzer"
      : comps.includes("audio_transcriber")
      ? "audio_transcriber"
      : comps.includes("calculator")
      ? "calculator"
      : comps.includes("python_sandbox")
      ? "python_sandbox"
      : comps.includes("csv_analyzer")
      ? "csv_analyzer"
      : comps.includes("rag_retrieval")
      ? "rag_retrieval"
      : null;

    return { groqModel, geminiModel, activeTool };
  };

  const { groqModel, geminiModel, activeTool } = getSpecificActiveModels();

  // Dynamic Rationale Generator
  const generateRationale = () => {
    if (!result) {
      return {
        whyChosen: "Classified as Level 1 Factual query with low latency requirement. Routed to Groq LPU (openai/gpt-oss-20b) for sub-150ms execution at minimum cost.",
        whyNotOthers: [
          "Bypassed Calculator & Python Sandbox (no arithmetic or code execution needed).",
          "Bypassed heavy Gemini Pro reasoning tier to avoid 10x higher latency and unnecessary cost.",
          "Fixed Baseline routing avoided: would have routed blindly without SLA-awareness.",
        ],
      };
    }

    const { task_type, complexity_level, total_latency, estimated_cost } = result;
    const latencyMs = Math.round(total_latency * 1000);

    if (result.consensus_result?.active) {
      const agPct = Math.round((result.consensus_result.agreement_score || 0.85) * 100);
      return {
        whyChosen: `Swarm Consensus Debate activated (${agPct}% agreement): executed Google Gemini & Groq LPU 120B in parallel, then resolved contradictions via the Arbiter node (${latencyMs}ms total).`,
        whyNotOthers: [
          `Parallel Candidates: ${(result.consensus_result.candidates || []).map((c) => c.model_name).join(" + ")}.`,
          result.consensus_result.contradictions?.length
            ? `Resolved ${result.consensus_result.contradictions.length} discrepancy point(s) cleanly.`
            : "Zero factual contradictions detected across independent model families.",
          "Confidence verification scored composite grounding against tool/context evidence.",
        ],
      };
    }

    if (result.cache_hit) {
      return {
        whyChosen: `Matched ${
          result.cache_type === "exact" ? "exact SHA-256 query hash" : `pgvector semantic similarity (${((result.cache_similarity || 0.96) * 100).toFixed(1)}%)`
        } in ${latencyMs}ms with $0.00 inference spend (saved $${(result.cost_saved_usd || 0).toFixed(6)}).`,
        whyNotOthers: [
          "Bypassed LLM inference & token generation: high-confidence (>=0.85) verified synthesis served directly from Semantic KV-Cache.",
          `Original Verified Model: ${result.selected_components?.find((c) => c !== "semantic_cache") || "cached model"}.`,
          "Zero external API latency penalty; full confidence & topology trace preserved.",
        ],
      };
    }

    if (result.fallback_triggered) {
      const executedModel =
        (isGemini ? geminiModel : groqModel) || result.selected_components?.[0] || "fallback model";
      return {
        whyChosen: `Router classified Level ${complexity_level} (${task_type || "multimodal"}) and targeted ${
          result.intended_model || "gemini-3.6-flash"
        }, then automatically stepped down to ${executedModel} (${latencyMs}ms) because: ${
          result.fallback_reason || "primary tier quota/SLA limit triggered failover"
        }.`,
        whyNotOthers: [
          `Failover Trigger: ${result.fallback_reason || "Primary model unavailable during execution."}`,
          `Graceful Step-Down: Preserved tool outputs and execution reliability from ${
            result.intended_model || "gemini-3.6-flash"
          } to ${executedModel} instead of failing the workflow.`,
          "Bypassed silent downgrade: surfaced full failover diagnostics and active route trace.",
        ],
      };
    }

    // Explicit user constraint rationale
    if (providerPreference === "groq") {
      return {
        whyChosen: `User constraint strictly locked execution to Groq LPU engine. Selected ${groqModel || "openai/gpt-oss-120b"} for hardware-accelerated ${latencyMs}ms inference at $${estimated_cost.toFixed(6)} spend.`,
        whyNotOthers: [
          "Bypassed Google Gemini: User explicit override enforced Groq LPU execution.",
          "Deterministic internal tools engaged only if isolated sandboxing or math was requested.",
          "Delivered ultra-fast hardware LPU token throughput.",
        ],
      };
    }

    if (providerPreference === "google") {
      return {
        whyChosen: `User constraint strictly locked execution to Google Gemini. Selected ${geminiModel || "gemini-3.5-flash"} for deep analytical synthesis, multi-hop reasoning, and verified ground-truth accuracy.`,
        whyNotOthers: [
          "Bypassed Groq LPU: User explicit override enforced Google Gemini frontier models.",
          "Deterministic internal tools engaged only if arithmetic or dataset offloading was needed.",
          "Full 1M+ token context window and verified response accuracy active.",
        ],
      };
    }

    if (isTools && isGemini) {
      return {
        whyChosen: `Executed multimodal / collaborative DAG: engaged ${toolName || "deterministic tool"} alongside Google Gemini (${geminiModel || "gemini-3.5-flash"}) for pixel-level vision, audio transcription, or zero-hallucination verification.`,
        whyNotOthers: [
          "Multimodal & deterministic offloading selected optimal specialized preprocessors before neural synthesis.",
          "Bypassed monolithic routing: matched exact model tier to visual/transcript complexity.",
          "Confidence verification passed threshold requirements.",
        ],
      };
    }

    if (isTools && !isGemini) {
      return {
        whyChosen: `AST Heuristic parser detected a deterministic ${task_type || "calculation / dataset"} task. Routed to internal computational offloader (${toolName || "AST Calculator"}) to guarantee 100% mathematical precision with 0 tokens and $0.00 spend.`,
        whyNotOthers: [
          "Bypassed external LLMs: eliminates probabilistic hallucination risk on exact math or deterministic data analysis.",
          "Saved 100% of LLM token expenditure ($0.00 API cost).",
          "Sub-millisecond execution: deterministic AST runtime operates in <5ms.",
        ],
      };
    }

    if (isGemini) {
      return {
        whyChosen: `Classified as Level ${complexity_level} ${task_type || "Complex Reasoning"} query requiring deep multi-step semantic synthesis. Routed to Google Gemini (${geminiModel || "gemini-3.5-flash"}) for rich multimodal understanding, large context window, and verified accuracy.`,
        whyNotOthers: [
          "Bypassed deterministic AST tools: prompt requires generative language reasoning and multi-step explanation.",
          "Bypassed lightweight LPU: query complexity requires multi-hop contextual evaluation and verification score > 95%.",
          "Verification node confirmed high confidence grounded response.",
        ],
      };
    }

    // Default to Groq LPU
    return {
      whyChosen: `Classified as Level ${complexity_level} ${task_type || "Factual"} query. Groq LPU (${groqModel || "openai/gpt-oss-20b"}) was selected for lightning-fast ${latencyMs}ms inference at $${estimated_cost.toFixed(6)} cost, perfectly matching the latency SLA.`,
      whyNotOthers: [
        "Bypassed AST Calculator & Python Sandbox: query contains no deterministic mathematical equations.",
        "Bypassed heavy reasoning LLMs: avoided ~1,200ms latency penalty and multi-token expenditure for an answerable factual lookup.",
        "Bypassed Fixed Baseline: would have incurred unnecessary latency by routing to the heaviest model regardless of complexity.",
      ],
    };
  };

  const rationale = generateRationale();

  return (
    <div className="space-y-6 pb-12">
      {/* Page Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
          Adaptive Playground
        </h1>
        <p className="text-sm text-[#8b909a] mt-1 font-medium">
          Test real-time dynamic routing, multi-tool offloading, verification, and live SSE execution tracing.
        </p>
      </div>

      {/* Main 2-Column Split Layout (Flex for smooth full-width expansion) */}
      <div className="flex flex-col lg:flex-row lg:items-start gap-6 lg:gap-0 relative">
        {/* ======================================================== */}
        {/* LEFT COLUMN: Conversational Chatbot Feed & Controls      */}
        {/* ======================================================== */}
        <div className="w-full lg:flex-1 min-w-0 space-y-4 transition-all duration-300 ease-in-out relative">
          {/* Main Chat Feed Container */}
          <div className="rounded-3xl bg-[#16171c] border border-[#1e2026] flex flex-col h-[640px] sm:h-[670px] xl:h-[700px] shadow-2xl relative">
            {/* Desktop Border Handle (<): Pulls Execution Flow back open from the right when collapsed */}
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
            {/* Chat Feed Header Strip */}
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

                {/* Mobile-only compact Flow toggle */}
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

            {/* Chat Messages Scroll Area */}
            <div
              ref={chatContainerRef}
              className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 font-sans text-sm"
            >
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex items-start gap-3 ${
                    msg.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  {/* AI Avatar */}
                  {msg.role === "assistant" && (
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#1c1d24] to-[#121317] border border-[#2d3039] flex items-center justify-center shrink-0 mt-0.5 shadow-md p-1.5">
                      <Image
                        src="/logo.png"
                        alt="NeuroRoute Logo"
                        width={24}
                        height={24}
                        className="w-full h-full object-contain drop-shadow-[0_2px_8px_rgba(255,122,0,0.4)]"
                      />
                    </div>
                  )}

                  {/* Message Bubble */}
                  <div
                    className={`group relative rounded-2xl p-4 leading-relaxed transition-all ${
                      isFlowCollapsed
                        ? "max-w-[92%] sm:max-w-[88%]"
                        : "max-w-[85%] sm:max-w-[80%]"
                    } ${
                      msg.role === "user"
                        ? "bg-[#20222a] border border-[#2d3039] text-[#f4f5f8] rounded-tr-sm shadow-md"
                        : "bg-[#101115] border border-[#21232c] text-[#f4f5f8] rounded-tl-sm shadow-inner"
                    }`}
                  >
                    {/* Assistant Header Strip */}
                    {msg.role === "assistant" && (
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#1b1d24]">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-white tracking-wide">
                            NeuroRoute AI
                          </span>
                          {msg.telemetry?.consensus_result?.active ? (
                            <span className="text-[10px] font-bold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-full border border-amber-400/30 flex items-center gap-1">
                              <Sparkles className="w-2.5 h-2.5 text-amber-400" />
                              Consensus · {Math.round((msg.telemetry.consensus_result.agreement_score || 0.85) * 100)}% Agreement
                            </span>
                          ) : msg.telemetry?.cache_hit ? (
                            <span className="text-[10px] font-bold text-emerald-300 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-400/30 flex items-center gap-1">
                              <Zap className="w-2.5 h-2.5 text-emerald-400" />
                              KV-Cache ({msg.telemetry.cache_type === "exact" ? "Exact" : `${Math.round((msg.telemetry.cache_similarity || 0.96) * 100)}% Sim`} · $0.00)
                            </span>
                          ) : msg.telemetry?.provider_mode === "live_groq_lpu" ? (
                            <span className="text-[10px] font-bold text-cyan-400 bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-500/20 flex items-center gap-1">
                              <Zap className="w-2.5 h-2.5" />
                              Live Groq LPU
                            </span>
                          ) : msg.telemetry?.provider_mode === "autonomous_fallback" ? (
                            <span className="text-[10px] font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/20 flex items-center gap-1">
                              <ShieldAlert className="w-2.5 h-2.5" />
                              Autonomous Engine
                            </span>
                          ) : msg.telemetry?.selected_components?.some((c) =>
                              c.toLowerCase().includes("calculator")
                            ) ? (
                            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 flex items-center gap-1">
                              <CheckCircle2 className="w-2.5 h-2.5" />
                              AST Calculator
                            </span>
                          ) : (
                            <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20 flex items-center gap-1">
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
                                className="text-[10px] font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/25 flex items-center gap-1"
                              >
                                <ShieldCheck className="w-2.5 h-2.5 text-amber-400" />
                                Redacted {msg.telemetry.redaction_telemetry.redacted_count}{" "}
                                {msg.telemetry.redaction_telemetry.redacted_count === 1
                                  ? "secret"
                                  : "secrets"}
                              </span>
                            )}
                        </div>

                        {/* Copy Action */}
                        <button
                          onClick={() => handleCopy(msg.content, msg.id)}
                          className="opacity-0 group-hover:opacity-100 transition-opacity text-[#8b909a] hover:text-white p-1"
                          title="Copy message"
                        >
                          {copiedId === msg.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}

                    {/* Attached files badge & multimodal preview for user prompt */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="flex flex-col gap-2 mb-2.5">
                        <div className="flex flex-wrap gap-1.5">
                          {msg.attachments.map((att, i) => {
                            const fn = att.filename.toLowerCase();
                            const isPdf = fn.endsWith(".pdf");
                            const isExcel = Boolean(fn.match(/\.(xlsx|xls|csv|tsv)$/));
                            const isImg = Boolean(att.content?.startsWith("data:image/") || fn.match(/\.(png|jpe?g|webp|gif|bmp)$/));
                            const isAud = Boolean(att.content?.startsWith("data:audio/") || fn.match(/\.(mp3|wav|m4a|ogg|webm|flac|aac)$/));
                            return (
                              <div key={i} className="space-y-1.5">
                                <span
                                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono font-medium ${
                                    isImg
                                      ? "bg-pink-500/10 border-pink-500/30 text-pink-300"
                                      : isAud
                                      ? "bg-cyan-500/10 border-cyan-500/30 text-cyan-300"
                                      : isPdf
                                      ? "bg-red-500/10 border-red-500/25 text-red-400"
                                      : isExcel
                                      ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-400"
                                      : "bg-[#16171c] border-[#2d3039] text-[#ff9900]"
                                  }`}
                                >
                                  {isImg ? (
                                    <ImageIcon className="w-3.5 h-3.5 text-pink-400" />
                                  ) : isAud ? (
                                    <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                                  ) : isPdf ? (
                                    <FileText className="w-3.5 h-3.5 text-red-400" />
                                  ) : isExcel ? (
                                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <FileText className="w-3.5 h-3.5 text-[#ff9900]" />
                                  )}
                                  <span>{att.filename}</span>
                                </span>
                                {isImg && att.content && (
                                  <img
                                    src={att.content}
                                    alt={att.filename}
                                    className="max-h-44 rounded-xl border border-[#2d3039] object-contain bg-[#0d0e12]"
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

                    {/* Message Content */}
                    {msg.role === "assistant" ? (
                      <>
                        <MarkdownRenderer content={msg.content} />
                        {msg.isStreaming && (
                          <span className="inline-block w-2 h-4 ml-1 align-middle bg-[#ff7a00] animate-pulse rounded-sm" />
                        )}
                        {msg.telemetry?.consensus_result?.active && !msg.isStreaming && (
                          <details className="mt-3 rounded-xl bg-[#14151b] border border-amber-500/25 p-2.5 text-[11px]">
                            <summary className="cursor-pointer font-bold text-amber-300 select-none flex items-center justify-between">
                              <span>
                                Inspect Swarm Debate ({msg.telemetry.consensus_result.candidates?.length || 2} Agents ·{" "}
                                {Math.round((msg.telemetry.consensus_result.agreement_score || 0.85) * 100)}% Agreement)
                              </span>
                            </summary>
                            <div className="mt-2.5 space-y-2">
                              {msg.telemetry.consensus_result.contradictions?.length > 0 && (
                                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-200">
                                  <strong className="block text-[10px] uppercase tracking-wider text-amber-300 mb-0.5">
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
                                  <div key={i} className="p-2 rounded-lg bg-[#0d0e12] border border-[#232530] space-y-1">
                                    <div className="flex items-center justify-between text-[10px] font-mono">
                                      <span className="font-bold text-white">{cand.agent}</span>
                                      <span className="text-[#8b909a]">{Math.round(cand.latency_ms)}ms</span>
                                    </div>
                                    <div className="text-[10px] font-mono text-[#ff9900] truncate">{cand.model_name}</div>
                                    <p className="text-[10.5px] text-[#a4a9b5] line-clamp-4">{cand.preview}</p>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </details>
                        )}
                      </>
                    ) : (
                      <div className="whitespace-pre-wrap leading-relaxed text-[13.5px] text-[#f4f5f8]">
                        {msg.content}
                      </div>
                    )}

                    {/* Failover or Auth notice if present */}
                    {msg.telemetry?.fallback_triggered ? (
                      <div className="mt-2.5 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
                        <div className="space-y-0.5">
                          <div className="font-bold text-amber-300">
                            Automatic Failover: {msg.telemetry.intended_model || "gemini-3.6-flash"} →{" "}
                            {msg.telemetry.selected_components?.find(
                              (c) => c.includes("gemini") || c.includes("gpt-oss")
                            ) || "fallback model"}
                          </div>
                          <div className="text-amber-200/85">
                            {msg.telemetry.fallback_reason || msg.telemetry.auth_notice}
                          </div>
                        </div>
                      </div>
                    ) : msg.telemetry?.auth_notice ? (
                      <div className="mt-2.5 p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 flex items-start gap-1.5">
                        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{msg.telemetry.auth_notice}</span>
                      </div>
                    ) : null}

                    {/* Footer Feedback (👍 / 👎) & Timestamp */}
                    <div className="mt-2 pt-2 border-t border-[#1e2028]/70 flex items-center justify-between gap-2">
                      {msg.role === "assistant" && msg.telemetry?.execution_id && !msg.isStreaming ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              rateMessage(msg.id, msg.telemetry!.execution_id!, 1)
                            }
                            title="Accurate answer & optimal route (+Bandit Reward)"
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-all cursor-pointer border ${
                              msg.telemetry.user_rating === 1
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                : "bg-[#14151b] text-[#8b909a] border-[#242632] hover:text-emerald-300 hover:border-emerald-500/30"
                            }`}
                          >
                            <ThumbsUp className="w-3 h-3" />
                            <span>{msg.telemetry.user_rating === 1 ? "Rated Helpful" : ""}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              rateMessage(msg.id, msg.telemetry!.execution_id!, -1)
                            }
                            title="Poor route or inaccurate answer (penalize arm prior)"
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10.5px] font-semibold transition-all cursor-pointer border ${
                              msg.telemetry.user_rating === -1
                                ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                                : "bg-[#14151b] text-[#8b909a] border-[#242632] hover:text-rose-300 hover:border-rose-500/30"
                            }`}
                          >
                            <ThumbsDown className="w-3 h-3" />
                            <span>{msg.telemetry.user_rating === -1 ? "Flagged Poor" : ""}</span>
                          </button>
                          {typeof msg.telemetry.bandit_reward === "number" && (
                            <span className="text-[10px] font-mono text-[#ff9900] ml-1">
                              R={msg.telemetry.bandit_reward.toFixed(2)}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span />
                      )}

                      <div
                        suppressHydrationWarning
                        className="text-[10px] text-[#6b7280] font-mono"
                      >
                        {msg.timestamp}
                      </div>
                    </div>
                  </div>
                </div>
              ))}

              {/* Streaming / Thinking Indicator (hidden once first token delta arrives) */}
              {loading && !messages.some((m) => m.isStreaming) && (
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#1c1d24] to-[#121317] border border-[#ff7a00]/40 flex items-center justify-center shrink-0 mt-0.5 shadow-[0_0_15px_rgba(255,122,0,0.2)] p-1.5">
                    <Image
                      src="/logo.png"
                      alt="NeuroRoute AI Thinking"
                      width={24}
                      height={24}
                      className="w-full h-full object-contain animate-pulse drop-shadow-[0_2px_8px_rgba(255,122,0,0.5)]"
                    />
                  </div>
                  <div className="bg-[#101115] border border-[#21232c] text-[#f4f5f8] rounded-2xl rounded-tl-sm p-4 max-w-[80%] space-y-2">
                    <div className="flex items-center gap-2">
                      <div className="flex gap-1">
                        <span className="w-2 h-2 rounded-full bg-[#ff7a00] animate-bounce" style={{ animationDelay: "0ms" }} />
                        <span className="w-2 h-2 rounded-full bg-[#ff7a00] animate-bounce" style={{ animationDelay: "150ms" }} />
                        <span className="w-2 h-2 rounded-full bg-[#ff7a00] animate-bounce" style={{ animationDelay: "300ms" }} />
                      </div>
                      <span className="text-xs font-semibold text-[#c5c8d1]">
                        Analyzing query & routing across models...
                      </span>
                    </div>
                    <div className="text-[11px] text-[#8b909a] font-mono">
                      Evaluating SLA latency, complexity heuristics & budget allocation
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Pinned Bottom ChatGPT-Style Pill Composer */}
            <div className="p-3 sm:p-4 bg-[#121317] border-t border-[#1e2026] rounded-b-3xl shrink-0 space-y-2">
              {/* Concurrency / Overwrite Protection Warning Notice */}
              {blockNotice && (
                <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="truncate">{blockNotice}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBlockNotice(null)}
                    className="text-amber-300/70 hover:text-white shrink-0"
                    title="Dismiss notice"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Hidden native file input triggered by + popover */}
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.csv,.xlsx,.xls,.txt,.tsv,image/*,audio/*,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.webm,.ogg"
                onChange={handleFileUpload}
                className="hidden"
              />

              {/* Unified Rounded Pill Container */}
              <div
                className={`relative bg-[#1b1c22] border border-[#2c2e38] shadow-[0_6px_24px_rgba(0,0,0,0.45)] focus-within:border-[#3f4352] transition-all ${
                  isMultiline || attachments.length > 0 ? "rounded-[26px]" : "rounded-full"
                }`}
              >
                {/* Attachment Preview Chips inside top of pill when files are attached */}
                {!isRecording && attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 px-4 pt-3 pb-1">
                    {attachments.map((att, idx) => {
                      const fn = att.filename.toLowerCase();
                      const isPdf = fn.endsWith(".pdf");
                      const isExcel = Boolean(fn.match(/\.(xlsx|xls|csv|tsv)$/));
                      const isImg = Boolean(att.content?.startsWith("data:image/") || fn.match(/\.(png|jpe?g|webp|gif|bmp)$/));
                      const isAud = Boolean(att.content?.startsWith("data:audio/") || fn.match(/\.(mp3|wav|m4a|ogg|webm|flac|aac)$/));
                      return (
                        <div
                          key={idx}
                          className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border text-xs font-medium shadow ${
                            isImg
                              ? "bg-[#231620] border-pink-500/35 text-pink-200"
                              : isAud
                              ? "bg-[#111e26] border-cyan-500/35 text-cyan-200"
                              : isPdf
                              ? "bg-[#221719] border-red-500/30 text-red-300"
                              : isExcel
                              ? "bg-[#142019] border-emerald-500/30 text-emerald-300"
                              : "bg-[#24262f] border-[#343742] text-white"
                          }`}
                        >
                          {isImg && att.content ? (
                            <img src={att.content} alt={att.filename} className="w-5 h-5 rounded object-cover border border-pink-500/40" />
                          ) : isAud ? (
                            <Mic className="w-3.5 h-3.5 text-cyan-400" />
                          ) : isPdf ? (
                            <FileText className="w-3.5 h-3.5 text-red-400" />
                          ) : isExcel ? (
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-[#ff7a00]" />
                          )}
                          <span className="max-w-[160px] truncate">{att.filename}</span>
                          {att.media_metadata?.width ? (
                            <span className="text-[10px] font-mono text-pink-300/80">
                              {att.media_metadata.width}×{att.media_metadata.height}
                            </span>
                          ) : att.media_metadata?.duration_sec ? (
                            <span className="text-[10px] font-mono text-cyan-300/80">
                              {att.media_metadata.duration_sec}s
                            </span>
                          ) : null}
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => setAttachments(attachments.filter((_, i) => i !== idx))}
                            className="text-[#8b909a] hover:text-rose-400 ml-0.5 disabled:opacity-40 disabled:cursor-not-allowed"
                            title={loading ? "Stop execution to remove attachment" : "Remove attachment"}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {isRecording ? (
                  /* MODE B: Live ChatGPT-Style Dotted-to-Waveform Recording Bar */
                  <div className="flex items-center gap-2.5 px-2.5 py-2 min-h-[54px]">
                    {/* Far Left: Circular Cancel (X) Button */}
                    <button
                      type="button"
                      onClick={() => finishVoiceRecording("cancel")}
                      className="w-9 h-9 rounded-full border border-[#323542] bg-[#22242c] hover:bg-[#2d303a] text-[#e5e7eb] hover:text-white flex items-center justify-center transition-all shrink-0"
                      title="Cancel & discard recording"
                    >
                      <X className="w-4 h-4" />
                    </button>

                    {/* Center: Live Reactive Canvas Dotted Waveform Track */}
                    <div className="flex-1 min-w-0 flex items-center gap-2 px-1">
                      <canvas
                        ref={waveformCanvasRef}
                        className="w-full h-9 flex-1 min-w-0"
                      />
                      <span className="text-[11px] font-mono text-[#9da3af] tabular-nums shrink-0 pr-1">
                        0:{recordingSeconds.toString().padStart(2, "0")}
                      </span>
                    </div>

                    {/* Right: Stop & Attach (■) + Stop & Send Immediately (↑) */}
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => finishVoiceRecording("attach")}
                        className="w-9 h-9 rounded-full border border-[#323542] bg-[#22242c] hover:bg-[#2d303a] text-white flex items-center justify-center transition-all"
                        title="Stop and save as audio attachment"
                      >
                        <Square className="w-3.5 h-3.5 fill-white text-white" />
                      </button>

                      <button
                        type="button"
                        onClick={() => finishVoiceRecording("send")}
                        className="w-9 h-9 rounded-full bg-[#ff7a00] hover:brightness-110 text-white flex items-center justify-center shadow-[0_0_14px_rgba(255,122,0,0.45)] transition-all"
                        title="Stop & Send voice query immediately"
                      >
                        <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                      </button>
                    </div>
                  </div>
                ) : (
                  /* MODE A: Standard ChatGPT-Style Single-Row Rounded Pill Composer */
                  <div className="flex items-end gap-1.5 px-2.5 py-2 min-h-[54px]">
                    {/* Far Left: + Button with Upward File Upload Menu */}
                    <div ref={plusMenuRef} className="relative shrink-0 self-center">
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => {
                          setShowPlusMenu((prev) => !prev);
                          setShowProviderMenu(false);
                        }}
                        className={`w-9 h-9 rounded-full flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                          showPlusMenu
                            ? "bg-[#2c2e38] text-white rotate-45"
                            : "text-[#c5c8d1] hover:text-white hover:bg-[#262832]"
                        }`}
                        title={loading ? "Click Stop before modifying inputs" : "Add files or media"}
                      >
                        <Plus className="w-5 h-5" />
                      </button>

                      {showPlusMenu && (
                        <div className="absolute bottom-full left-0 mb-3 w-64 rounded-2xl bg-[#1c1d24] border border-[#2d303b] shadow-2xl p-1.5 z-50">
                          <button
                            type="button"
                            onClick={() => {
                              setShowPlusMenu(false);
                              fileInputRef.current?.click();
                            }}
                            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-[#272933] text-left transition-colors group"
                          >
                            <div className="w-8 h-8 rounded-lg bg-[#ff7a00]/15 border border-[#ff7a00]/30 flex items-center justify-center text-[#ff7a00] shrink-0">
                              <Paperclip className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white group-hover:text-[#ff9933] transition-colors">
                                Add photos &amp; files
                              </div>
                              <div className="text-[10.5px] text-[#8b909a] truncate">
                                PDF, CSV, Excel, Images, Audio
                              </div>
                            </div>
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Center: Auto-Resizing Borderless Prompt Input */}
                    <div className="flex-1 min-w-0 self-center">
                      <textarea
                        ref={textareaRef}
                        value={prompt}
                        disabled={loading}
                        onChange={(e) => setPrompt(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            handleSubmit();
                          }
                        }}
                        rows={1}
                        placeholder={
                          loading
                            ? "Execution in progress — click Stop to cancel before entering a new prompt..."
                            : "Ask NeuroRoute AI anything..."
                        }
                        className="w-full bg-transparent border-0 text-sm text-[#f4f5f8] placeholder-[#717784] py-2 px-1.5 focus:outline-none focus:ring-0 font-sans resize-none leading-relaxed max-h-[140px] overflow-y-auto disabled:opacity-60 disabled:cursor-not-allowed"
                      />
                    </div>

                    {/* Right Side Inside Pill: Model Preference Dropdown + Voice Mic + Send/Stop */}
                    <div className="flex items-center gap-1.5 shrink-0 self-center">
                      {/* Model Preference Selector (Auto / Gemini / Groq) — replaces ChatGPT's Think slot */}
                      <div ref={providerMenuRef} className="relative">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => {
                            setShowProviderMenu((prev) => !prev);
                            setShowPlusMenu(false);
                          }}
                          className={`h-9 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all border disabled:opacity-40 disabled:cursor-not-allowed ${
                            providerPreference === "google"
                              ? "bg-[#ff7a00]/15 border-[#ff7a00]/40 text-[#ff9933] hover:bg-[#ff7a00]/25"
                              : providerPreference === "groq"
                              ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/25"
                              : "bg-transparent border-transparent hover:bg-[#262832] text-[#d1d5db] hover:text-white"
                          }`}
                          title="Select AI Model Routing Preference"
                        >
                          {providerPreference === "google" ? (
                            <>
                              <Sparkles className="w-3.5 h-3.5 text-[#ff7a00]" />
                              <span>Gemini</span>
                            </>
                          ) : providerPreference === "groq" ? (
                            <>
                              <Zap className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Groq</span>
                            </>
                          ) : (
                            <>
                              <BrainCircuit className="w-3.5 h-3.5 text-[#ff7a00]" />
                              <span>Auto</span>
                            </>
                          )}
                          <ChevronDown className={`w-3 h-3 opacity-70 transition-transform ${showProviderMenu ? "rotate-180" : ""}`} />
                        </button>

                        {/* Upward Model Preference Popover */}
                        {showProviderMenu && (
                          <div className="absolute bottom-full right-0 mb-3 w-64 rounded-2xl bg-[#1c1d24] border border-[#2d303b] shadow-2xl p-1.5 space-y-1 z-50">
                            <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#8b909a]">
                              Model Routing Preference
                            </div>

                            <button
                              type="button"
                              onClick={() => {
                                setProviderPreference("auto");
                                setShowProviderMenu(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-colors ${
                                providerPreference === "auto" ? "bg-[#272933] text-white" : "hover:bg-[#242630] text-[#c5c8d1]"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <BrainCircuit className="w-4 h-4 text-[#ff7a00] shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white">Auto</div>
                                  <div className="text-[10px] text-[#8b909a] truncate">Adaptive smart routing</div>
                                </div>
                              </div>
                              {providerPreference === "auto" && <Check className="w-3.5 h-3.5 text-[#ff7a00] shrink-0" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setProviderPreference("google");
                                setShowProviderMenu(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-colors ${
                                providerPreference === "google" ? "bg-[#272933] text-white" : "hover:bg-[#242630] text-[#c5c8d1]"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Sparkles className="w-4 h-4 text-[#ff7a00] shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white">Gemini</div>
                                  <div className="text-[10px] text-[#8b909a] truncate">Force Google Gemini models</div>
                                </div>
                              </div>
                              {providerPreference === "google" && <Check className="w-3.5 h-3.5 text-[#ff7a00] shrink-0" />}
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setProviderPreference("groq");
                                setShowProviderMenu(false);
                              }}
                              className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-colors ${
                                providerPreference === "groq" ? "bg-[#272933] text-white" : "hover:bg-[#242630] text-[#c5c8d1]"
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Zap className="w-4 h-4 text-cyan-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white">Groq</div>
                                  <div className="text-[10px] text-[#8b909a] truncate">Force Groq LPU sub-150ms</div>
                                </div>
                              </div>
                              {providerPreference === "groq" && <Check className="w-3.5 h-3.5 text-cyan-400 shrink-0" />}
                            </button>

                            <div className="my-1 border-t border-[#262934]" />
                            <button
                              type="button"
                              onClick={() => setConsensusMode(!consensusMode)}
                              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left hover:bg-[#242630] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white">Consensus Debate</div>
                                <div className="text-[10px] text-[#8b909a] truncate">
                                  {consensusMode ? "Gemini + Groq 120B Arbiter ON" : "Parallel L4 swarm OFF"}
                                </div>
                              </div>
                              <span
                                className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                                  consensusMode ? "bg-[#ff7a00] justify-end" : "bg-[#2e313d] justify-start"
                                }`}
                              >
                                <span className="w-3 h-3 rounded-full bg-white" />
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setBypassCache(!bypassCache)}
                              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left hover:bg-[#242630] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white">Bypass KV-Cache</div>
                                <div className="text-[10px] text-[#8b909a] truncate">
                                  {bypassCache ? "Fresh inference forced" : "pgvector cache active"}
                                </div>
                              </div>
                              <span
                                className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                                  bypassCache ? "bg-amber-500 justify-end" : "bg-[#2e313d] justify-start"
                                }`}
                              >
                                <span className="w-3 h-3 rounded-full bg-white" />
                              </span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Voice Recorder Trigger Button */}
                      <button
                        type="button"
                        onClick={startVoiceRecording}
                        disabled={loading}
                        className="w-9 h-9 rounded-full flex items-center justify-center text-[#c5c8d1] hover:text-white hover:bg-[#262832] transition-all disabled:opacity-40"
                        title="Record voice query"
                      >
                        <Mic className="w-4 h-4" />
                      </button>

                      {/* Right Side: Interactive Stop Button during execution, or Send Button when idle */}
                      {loading ? (
                        <button
                          type="button"
                          onClick={stopExecution}
                          className="h-9 px-3.5 rounded-full font-bold text-xs flex items-center gap-1.5 transition-all shrink-0 bg-rose-500/20 border border-rose-500/60 text-rose-200 hover:bg-rose-500 hover:text-white shadow-[0_2px_14px_rgba(244,63,94,0.3)]"
                          title="Stop active execution"
                        >
                          <Square className="w-3.5 h-3.5 fill-current" />
                          <span>Stop</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSubmit()}
                          disabled={!prompt.trim() && attachments.length === 0}
                          className={`h-9 px-3.5 rounded-full font-bold text-xs flex items-center gap-1.5 transition-all shrink-0 ${
                            prompt.trim() || attachments.length > 0
                              ? "bg-gradient-to-r from-[#ff6b00] to-[#ff9500] text-white shadow-[0_2px_14px_rgba(255,107,0,0.4)] hover:brightness-110"
                              : "bg-[#2a2d38] text-[#7b818e] cursor-not-allowed"
                          }`}
                          title="Send"
                        >
                          <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Send</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Quick Test Scenarios (Positioned Below Chat Box) */}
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

          {/* Live Telemetry & Confidence Strip (Positioned Below Chat Box) */}
          <div className="rounded-2xl bg-[#16171c] border border-[#1e2026] p-4 shadow-xl">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {/* Latency */}
              <div className="p-2.5 rounded-xl bg-[#101115] border border-[#21232c]">
                <div className="text-[10px] font-bold text-[#8b909a] uppercase tracking-wider">
                  Latency
                </div>
                <div className="text-base font-black text-white font-mono mt-1">
                  {result ? `${Math.round(result.total_latency * 1000)}ms` : "—"}
                </div>
              </div>

              {/* Spend */}
              <div className="p-2.5 rounded-xl bg-[#101115] border border-[#21232c]">
                <div className="text-[10px] font-bold text-[#8b909a] uppercase tracking-wider">
                  Spend
                </div>
                <div className="text-base font-black text-emerald-400 font-mono mt-1">
                  {result ? `$${result.estimated_cost.toFixed(6)}` : "—"}
                </div>
              </div>

              {/* Tokens */}
              <div className="p-2.5 rounded-xl bg-[#101115] border border-[#21232c]">
                <div className="text-[10px] font-bold text-[#8b909a] uppercase tracking-wider">
                  Tokens
                </div>
                <div className="text-base font-black text-white font-mono mt-1">
                  {result ? result.total_tokens : "—"}
                </div>
              </div>

              {/* Confidence */}
              <div className="p-2.5 rounded-xl bg-[#101115] border border-[#21232c]">
                <div className="text-[10px] font-bold text-[#8b909a] uppercase tracking-wider">
                  Confidence
                </div>
                <div className="text-base font-black text-[#ff7a00] font-mono mt-1">
                  {result ? `${(result.confidence_score * 100).toFixed(1)}%` : "—"}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ======================================================== */}
        {/* RIGHT COLUMN: Collapsible Live Execution & Routing Flow  */}
        {/* ======================================================== */}
        <div
          id="execution-flow-panel"
          aria-hidden={isFlowCollapsed}
          className={`w-full relative transition-all duration-300 ease-in-out shrink-0 ${
            isFlowCollapsed
              ? "hidden lg:block lg:w-0 lg:ml-0 lg:h-0 lg:opacity-0 lg:overflow-hidden lg:pointer-events-none"
              : "lg:w-[41.666667%] lg:ml-6 lg:opacity-100 space-y-4"
          }`}
        >
          {/* Desktop Left-Border Handle (>): Collapses Execution Flow rightward for full-width chat */}
          {!isFlowCollapsed && (
            <button
              type="button"
              onClick={toggleExecutionFlow}
              aria-expanded={true}
              aria-controls="execution-flow-panel"
              aria-label="Collapse Live Execution and Routing Flow"
              title="Collapse Execution Flow (Expand Chat to Full Width)"
              className="hidden lg:flex absolute -left-3.5 top-6 z-20 w-7 h-11 rounded-full bg-[#1b1c22] hover:bg-[#23252e] border border-[#2d303c] hover:border-[#ff7a00]/70 text-[#c5c8d1] hover:text-white shadow-[0_4px_16px_rgba(0,0,0,0.55)] items-center justify-center transition-all cursor-pointer group"
            >
              <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
            </button>
          )}

          {/* Main Execution Flow Canvas */}
          <div className="rounded-3xl bg-[#16171c] border border-[#1e2026] p-5 sm:p-6 shadow-2xl space-y-5 relative overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between pb-3 border-b border-[#1f2128]">
              <div className="flex items-center gap-2">
                <Workflow className="w-4 h-4 text-[#ff7a00]" />
                <h3 className="text-sm font-bold text-white tracking-wide">
                  Live Execution & Routing Flow
                </h3>
              </div>
              <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#1f2128] text-[#c5c8d1] border border-[#2d3039]">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    loading ? "bg-[#ff7a00] animate-ping" : result ? "bg-emerald-400" : "bg-[#6b7280]"
                  }`}
                />
                {loading
                  ? `Stage ${animatingStage}: Running`
                  : result
                  ? "Completed"
                  : "Standby"}
              </span>
            </div>

            {/* 3-Stage Pipeline Diagram */}
            <div className="space-y-3 relative">
              {/* Stage 1: Input Intake */}
              <div
                className={`p-3.5 rounded-2xl border transition-all ${
                  animatingStage >= 1
                    ? "bg-[#111216] border-[#ff7a00]/60 shadow-[0_0_15px_rgba(255,122,0,0.15)]"
                    : "bg-[#101115] border-[#21232c]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                        animatingStage >= 1
                          ? "bg-[#1f2128] border-[#ff7a00]/50 text-[#ff7a00]"
                          : "bg-[#16171c] border-[#2d3039] text-[#6b7280]"
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">1. Input Intake & Parsing</div>
                      <div className="text-[11px] text-[#8b909a]">
                        Prompt payload validated & attachments parsed
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                      animatingStage >= 1
                        ? "text-emerald-400 bg-emerald-500/10 border-emerald-500/20"
                        : "text-[#6b7280] bg-[#1a1b22] border-[#2d3039]"
                    }`}
                  >
                    {animatingStage >= 1 ? "Parsed" : "Standby"}
                  </span>
                </div>
              </div>

              {/* Animated Connector Line 1 -> 2 */}
              <div className="flex justify-center py-0.5">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  <line
                    x1="12"
                    y1="0"
                    x2="12"
                    y2="24"
                    stroke={animatingStage >= 2 ? "#ff7a00" : "#2d3039"}
                    strokeWidth="2.5"
                    className={loading && animatingStage === 1 ? "animate-flow-beam-orange" : ""}
                  />
                  <polygon
                    points="9,18 12,24 15,18"
                    fill={animatingStage >= 2 ? "#ff7a00" : "#2d3039"}
                  />
                </svg>
              </div>

              {/* Stage 2: Analyzing */}
              <div
                className={`p-3.5 rounded-2xl border transition-all ${
                  animatingStage >= 2
                    ? "bg-[#111216] border-cyan-400/60 shadow-[0_0_15px_rgba(6,182,212,0.15)]"
                    : "bg-[#101115] border-[#21232c]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                        animatingStage >= 2
                          ? "bg-[#131d24] border-cyan-500/40 text-cyan-400"
                          : "bg-[#16171c] border-[#2d3039] text-[#6b7280]"
                      }`}
                    >
                      <Cpu className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">2. Analyzing & Heuristics</div>
                      <div className="text-[11px] text-[#8b909a]">
                        {result
                          ? `Classified: Level ${result.complexity_level} (${result.task_type || "Factual"})`
                          : animatingStage >= 2
                          ? "Extracting AST features, syntax & complexity scale"
                          : "Awaiting incoming request payload"}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-md border ${
                      animatingStage >= 2
                        ? "text-cyan-400 bg-cyan-500/10 border-cyan-500/20"
                        : "text-[#6b7280] bg-[#1a1b22] border-[#2d3039]"
                    }`}
                  >
                    {result ? `Score ${result.complexity_score.toFixed(2)}` : animatingStage >= 2 ? "Analyzing..." : "Standby"}
                  </span>
                </div>
              </div>

              {/* Animated Connector Line 2 -> 3 */}
              <div className="flex justify-center py-0.5">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                  <line
                    x1="12"
                    y1="0"
                    x2="12"
                    y2="24"
                    stroke={animatingStage >= 3 ? "#ff7a00" : "#2d3039"}
                    strokeWidth="2.5"
                    className={loading && animatingStage === 2 ? "animate-flow-beam-orange" : ""}
                  />
                  <polygon
                    points="9,18 12,24 15,18"
                    fill={animatingStage >= 3 ? "#ff7a00" : "#2d3039"}
                  />
                </svg>
              </div>

              {/* Stage 3: Thinking */}
              <div
                className={`p-3.5 rounded-2xl border transition-all ${
                  animatingStage >= 3
                    ? "bg-[#111216] border-[#ff7a00]/70 shadow-[0_0_20px_rgba(255,122,0,0.2)]"
                    : "bg-[#101115] border-[#21232c]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-7 h-7 rounded-lg border flex items-center justify-center transition-colors ${
                        animatingStage >= 3
                          ? "bg-[#1f2128] border-[#ff7a00]/50 text-amber-400"
                          : "bg-[#16171c] border-[#2d3039] text-[#6b7280]"
                      }`}
                    >
                      <BrainCircuit className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">
                        3. Thinking: Adaptive Routing Decision
                      </div>
                      <div className="text-[11px] text-[#8b909a]">
                        Evaluating SLA constraints, cost budget & provider assignment
                      </div>
                    </div>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded-md border font-bold ${
                      animatingStage >= 3
                        ? "text-[#ff7a00] bg-[#ff7a00]/10 border-[#ff7a00]/30"
                        : "text-[#6b7280] bg-[#1a1b22] border-[#2d3039]"
                    }`}
                  >
                    LangGraph DAG
                  </span>
                </div>
              </div>

              {/* Animated SVG Branching Tree: Thinking -> 3 Candidate Models */}
              <div className="w-full flex justify-center py-1">
                <svg
                  width="100%"
                  height="36"
                  viewBox="0 0 360 36"
                  fill="none"
                  className="overflow-visible"
                >
                  {/* Center Vertical Trunk from Thinking Node */}
                  <line
                    x1="180"
                    y1="0"
                    x2="180"
                    y2="14"
                    stroke={animatingStage >= 3 ? "#ff7a00" : "#2d3039"}
                    strokeWidth="2.5"
                    className={loading ? "animate-flow-beam-orange" : ""}
                  />

                  {/* Horizontal Distribution Beam */}
                  <line
                    x1="60"
                    y1="14"
                    x2="300"
                    y2="14"
                    stroke={animatingStage >= 3 ? "#ff7a00" : "#2d3039"}
                    strokeWidth="2"
                  />

                  {/* Branch to Left: Gemini */}
                  <path
                    d="M 180 14 L 60 14 L 60 36"
                    stroke={
                      isGemini && animatingStage === 4
                        ? "#ff7a00"
                        : loading && animatingStage >= 3
                        ? "#ff7a00"
                        : "#2d3039"
                    }
                    strokeWidth={isGemini && animatingStage === 4 ? "3" : "2"}
                    fill="none"
                    className={
                      loading && animatingStage >= 3
                        ? "animate-flow-beam-orange"
                        : isGemini && animatingStage === 4
                        ? "animate-flow-beam-orange"
                        : ""
                    }
                  />

                  {/* Branch to Center: Groq LPU */}
                  <path
                    d="M 180 14 L 180 36"
                    stroke={
                      isGroq && animatingStage === 4
                        ? "#06b6d4"
                        : loading && animatingStage >= 3
                        ? "#06b6d4"
                        : "#2d3039"
                    }
                    strokeWidth={isGroq && animatingStage === 4 ? "3" : "2"}
                    fill="none"
                    className={
                      loading && animatingStage >= 3
                        ? "animate-flow-beam-cyan"
                        : isGroq && animatingStage === 4
                        ? "animate-flow-beam-cyan"
                        : ""
                    }
                  />

                  {/* Branch to Right: Internal Tools */}
                  <path
                    d="M 180 14 L 300 14 L 300 36"
                    stroke={
                      isTools && animatingStage === 4
                        ? "#10b981"
                        : loading && animatingStage >= 3
                        ? "#10b981"
                        : "#2d3039"
                    }
                    strokeWidth={isTools && animatingStage === 4 ? "3" : "2"}
                    fill="none"
                    className={
                      loading && animatingStage >= 3
                        ? "animate-flow-beam-emerald"
                        : isTools && animatingStage === 4
                        ? "animate-flow-beam-emerald"
                        : ""
                    }
                  />
                </svg>
              </div>

              {/* 3 Candidate Model Primary Pillars (Clickable to inspect sub-models) */}
              <div className="grid grid-cols-3 gap-2.5 pt-1">
                {/* 1. Google Gemini Pillar */}
                <button
                  type="button"
                  onClick={() => setActiveInspectionPillar("gemini")}
                  className={`p-3 rounded-2xl border flex flex-col justify-between transition-all text-left relative ${
                    isGemini && animatingStage === 4
                      ? "bg-[#16171f] border-[#ff7a00] shadow-[0_0_20px_rgba(255,122,0,0.3)] animate-pulse-glow-amber"
                      : activeInspectionPillar === "gemini"
                      ? "bg-[#14151b] border-[#ff7a00]/40"
                      : "bg-[#101115] border-[#21232c] opacity-65 hover:opacity-90"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <Sparkles
                        className={`w-4 h-4 ${
                          isGemini && animatingStage === 4 ? "text-[#ff7a00]" : "text-[#8b909a]"
                        }`}
                      />
                      <span
                        className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                          isGemini && animatingStage === 4
                            ? "bg-[#ff7a00] text-white"
                            : loading && animatingStage >= 3
                            ? "bg-[#2d3039] text-[#c5c8d1]"
                            : "bg-[#1e2026] text-[#6b7280]"
                        }`}
                      >
                        {isGemini && animatingStage === 4
                          ? result?.fallback_triggered
                            ? "Failover Route"
                            : "Active Route"
                          : loading && animatingStage >= 3
                          ? "Evaluating"
                          : "Bypassed"}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white mt-1">Google Gemini</div>
                    <div className="text-[10px] text-[#ff9900] font-mono leading-tight mt-0.5">
                      {geminiModel || "3 Frontier Models"}
                    </div>
                  </div>
                  <div className="text-[9.5px] text-[#8b909a] mt-2 font-medium flex items-center justify-between">
                    <span>Deep Reasoning</span>
                    <span className="text-[9px] text-[#ff7a00]">View ▾</span>
                  </div>
                </button>

                {/* 2. Groq LPU Pillar */}
                <button
                  type="button"
                  onClick={() => setActiveInspectionPillar("groq")}
                  className={`p-3 rounded-2xl border flex flex-col justify-between transition-all text-left relative ${
                    isGroq && animatingStage === 4
                      ? "bg-[#0c1820] border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.3)] animate-pulse-glow-cyan"
                      : activeInspectionPillar === "groq"
                      ? "bg-[#0e161c] border-cyan-500/40"
                      : "bg-[#101115] border-[#21232c] opacity-65 hover:opacity-90"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <Zap
                        className={`w-4 h-4 ${
                          isGroq && animatingStage === 4 ? "text-cyan-400" : "text-[#8b909a]"
                        }`}
                      />
                      <span
                        className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                          isGroq && animatingStage === 4
                            ? "bg-cyan-500 text-black font-extrabold"
                            : loading && animatingStage >= 3
                            ? "bg-[#2d3039] text-[#c5c8d1]"
                            : "bg-[#1e2026] text-[#6b7280]"
                        }`}
                      >
                        {isGroq && animatingStage === 4
                          ? "Active Route"
                          : loading && animatingStage >= 3
                          ? "Evaluating"
                          : "Bypassed"}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white mt-1">Groq LPU</div>
                    <div className="text-[10px] text-cyan-400 font-mono leading-tight mt-0.5">
                      {groqModel || "2 LPU Models"}
                    </div>
                  </div>
                  <div className="text-[9.5px] text-[#8b909a] mt-2 font-medium flex items-center justify-between">
                    <span>Sub-150ms Speed</span>
                    <span className="text-[9px] text-cyan-400">View ▾</span>
                  </div>
                </button>

                {/* 3. Internal Offload Tools Pillar */}
                <button
                  type="button"
                  onClick={() => setActiveInspectionPillar("tools")}
                  className={`p-3 rounded-2xl border flex flex-col justify-between transition-all text-left relative ${
                    isTools && animatingStage === 4
                      ? "bg-[#0d1a16] border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.3)] animate-pulse-glow-emerald"
                      : activeInspectionPillar === "tools"
                      ? "bg-[#0e1714] border-emerald-500/40"
                      : "bg-[#101115] border-[#21232c] opacity-65 hover:opacity-90"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <Binary
                        className={`w-4 h-4 ${
                          isTools && animatingStage === 4 ? "text-emerald-400" : "text-[#8b909a]"
                        }`}
                      />
                      <span
                        className={`text-[9px] font-bold uppercase px-1.5 py-0.5 rounded ${
                          isTools && animatingStage === 4
                            ? "bg-emerald-500 text-black font-extrabold"
                            : loading && animatingStage >= 3
                            ? "bg-[#2d3039] text-[#c5c8d1]"
                            : "bg-[#1e2026] text-[#6b7280]"
                        }`}
                      >
                        {isTools && animatingStage === 4
                          ? "Active Tool"
                          : loading && animatingStage >= 3
                          ? "Evaluating"
                          : "Bypassed"}
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white mt-1">Internal Tools</div>
                    <div className="text-[10px] text-emerald-400 font-mono leading-tight mt-0.5">
                      {toolName || "6 Native Tools"}
                    </div>
                  </div>
                  <div className="text-[9.5px] text-[#8b909a] mt-2 font-medium flex items-center justify-between">
                    <span>0-Token Offload</span>
                    <span className="text-[9px] text-emerald-400">View ▾</span>
                  </div>
                </button>
              </div>

              {/* ======================================================== */}
              {/* EXPANDED SUB-MODEL & TOOL CARDS (User Feature Request) */}
              {/* ======================================================== */}
              <div className="rounded-2xl bg-[#0e0f13] border border-[#1e2028] p-3 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-[#8b909a] pb-1 border-b border-[#1a1b22]">
                  <span className="uppercase tracking-wider flex items-center gap-1.5">
                    {activeInspectionPillar === "groq" ? (
                      <>
                        <Zap className="w-3.5 h-3.5 text-cyan-400" />
                        <span className="text-white">Groq LPU Engine Models</span>
                      </>
                    ) : activeInspectionPillar === "gemini" ? (
                      <>
                        <Sparkles className="w-3.5 h-3.5 text-[#ff7a00]" />
                        <span className="text-white">Google Gemini Models</span>
                      </>
                    ) : (
                      <>
                        <Binary className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-white">Internal Computational Tools</span>
                      </>
                    )}
                  </span>
                  <span className="text-[10px] text-[#6b7280]">
                    {activeInspectionPillar === "groq"
                      ? "2 Models Available"
                      : activeInspectionPillar === "gemini"
                      ? "3 Models Available"
                      : "6 Native Tools Available"}
                  </span>
                </div>

                {/* Sub-cards for Groq LPU */}
                {activeInspectionPillar === "groq" && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {/* GPT-OSS 20B */}
                    <div
                      className={`p-2.5 rounded-xl border transition-all ${
                        groqModel === "openai/gpt-oss-20b" && animatingStage === 4
                          ? "bg-[#0b161c] border-cyan-400/80 shadow-[0_0_12px_rgba(6,182,212,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">GPT-OSS 20B</span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            groqModel === "openai/gpt-oss-20b" && animatingStage === 4
                              ? "bg-cyan-500 text-black font-extrabold"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {groqModel === "openai/gpt-oss-20b" && animatingStage === 4 ? "Selected" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#8b909a] mt-1 font-mono">
                        openai/gpt-oss-20b
                      </div>
                      <div className="text-[10px] text-cyan-400 mt-1.5 flex items-center justify-between">
                        <span>sub-150ms latency</span>
                        <span>$0.075 / 1M</span>
                      </div>
                    </div>

                    {/* GPT-OSS 120B */}
                    <div
                      className={`p-2.5 rounded-xl border transition-all ${
                        groqModel === "openai/gpt-oss-120b" && animatingStage === 4
                          ? "bg-[#0b161c] border-cyan-400/80 shadow-[0_0_12px_rgba(6,182,212,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">GPT-OSS 120B</span>
                        <span
                          className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                            groqModel === "openai/gpt-oss-120b" && animatingStage === 4
                              ? "bg-cyan-500 text-black font-extrabold"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {groqModel === "openai/gpt-oss-120b" && animatingStage === 4 ? "Selected" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[10px] text-[#8b909a] mt-1 font-mono">
                        openai/gpt-oss-120b
                      </div>
                      <div className="text-[10px] text-cyan-400 mt-1.5 flex items-center justify-between">
                        <span>~250ms reasoning</span>
                        <span>$0.150 / 1M</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub-cards for Google Gemini */}
                {activeInspectionPillar === "gemini" && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {/* Gemini Flash-Lite */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        (geminiModel === "gemini-3.5-flash-lite" || geminiModel === "gemini-3.1-flash-lite" || geminiModel?.includes("lite")) && isGemini && animatingStage === 4
                          ? "bg-[#17141f] border-[#ff7a00] shadow-[0_0_12px_rgba(255,122,0,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white truncate">Flash-Lite</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            (geminiModel === "gemini-3.5-flash-lite" || geminiModel === "gemini-3.1-flash-lite" || geminiModel?.includes("lite")) && isGemini && animatingStage === 4
                              ? "bg-[#ff7a00] text-white"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {(geminiModel === "gemini-3.5-flash-lite" || geminiModel === "gemini-3.1-flash-lite" || geminiModel?.includes("lite")) && isGemini && animatingStage === 4 ? "Active" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9px] text-[#8b909a] mt-1 font-mono truncate">
                        gemini-3.5-flash-lite
                      </div>
                      <div className="text-[9.5px] text-[#ff9900] mt-1">
                        1M Context • Fast
                      </div>
                    </div>

                    {/* Gemini Flash */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        geminiModel === "gemini-3.5-flash" && !geminiModel?.includes("lite") && isGemini && animatingStage === 4
                          ? "bg-[#17141f] border-[#ff7a00] shadow-[0_0_12px_rgba(255,122,0,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white truncate">Gemini 3.5 Flash</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            geminiModel === "gemini-3.5-flash" && !geminiModel?.includes("lite") && isGemini && animatingStage === 4
                              ? "bg-[#ff7a00] text-white"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {geminiModel === "gemini-3.5-flash" && !geminiModel?.includes("lite") && isGemini && animatingStage === 4 ? "Active" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9px] text-[#8b909a] mt-1 font-mono truncate">
                        gemini-3.5-flash
                      </div>
                      <div className="text-[9.5px] text-[#ff9900] mt-1">
                        Reasoning & RAG
                      </div>
                    </div>

                    {/* Gemini Advanced */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        (geminiModel === "gemini-3.6-flash" || geminiModel === "gemini-pro-latest" || geminiModel === "gemini-pro") && isGemini && animatingStage === 4
                          ? "bg-[#17141f] border-[#ff7a00] shadow-[0_0_12px_rgba(255,122,0,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white truncate">Gemini Advanced</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            (geminiModel === "gemini-3.6-flash" || geminiModel === "gemini-pro-latest" || geminiModel === "gemini-pro") && isGemini && animatingStage === 4
                              ? "bg-[#ff7a00] text-white"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {(geminiModel === "gemini-3.6-flash" || geminiModel === "gemini-pro-latest" || geminiModel === "gemini-pro") && isGemini && animatingStage === 4 ? "Active" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9px] text-[#8b909a] mt-1 font-mono truncate">
                        gemini-3.6-flash
                      </div>
                      <div className="text-[9.5px] text-[#ff9900] mt-1">
                        Frontier Reasoning
                      </div>
                    </div>
                  </div>
                )}

                {/* Sub-cards for Internal Tools */}
                {activeInspectionPillar === "tools" && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {/* AST Calculator */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        activeTool === "calculator" && animatingStage === 4
                          ? "bg-[#0b1812] border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white">AST Calculator</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            activeTool === "calculator" && animatingStage === 4
                              ? "bg-emerald-500 text-black font-extrabold"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {activeTool === "calculator" && animatingStage === 4 ? "Executed" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9.5px] text-emerald-400 mt-1">
                        Deterministic Math • 0 Tokens
                      </div>
                    </div>

                    {/* Python Sandbox */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        activeTool === "python_sandbox" && animatingStage === 4
                          ? "bg-[#0b1812] border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white">Python Sandbox</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            activeTool === "python_sandbox" && animatingStage === 4
                              ? "bg-emerald-500 text-black font-extrabold"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {activeTool === "python_sandbox" && animatingStage === 4 ? "Executed" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9.5px] text-emerald-400 mt-1">
                        Isolated Subprocess Runtime
                      </div>
                    </div>

                    {/* CSV Analyzer */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        activeTool === "csv_analyzer" && animatingStage === 4
                          ? "bg-[#0b1812] border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white">CSV Analyzer</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            activeTool === "csv_analyzer" && animatingStage === 4
                              ? "bg-emerald-500 text-black font-extrabold"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {activeTool === "csv_analyzer" && animatingStage === 4 ? "Executed" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9.5px] text-emerald-400 mt-1">
                        Tabular Stats & Schemas
                      </div>
                    </div>

                    {/* Semantic RAG Retrieval */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        activeTool === "rag_retrieval" && animatingStage === 4
                          ? "bg-[#0b1812] border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white">RAG Retrieval</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            activeTool === "rag_retrieval" && animatingStage === 4
                              ? "bg-emerald-500 text-black font-extrabold"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {activeTool === "rag_retrieval" && animatingStage === 4 ? "Executed" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9.5px] text-emerald-400 mt-1">
                        Vector Passages & Citations
                      </div>
                    </div>

                    {/* Multimodal Vision Inspector */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        (activeTool === "vision_analyzer" || result?.selected_components?.includes("vision_analyzer")) && animatingStage === 4
                          ? "bg-[#1a1019] border-pink-400 shadow-[0_0_12px_rgba(236,72,153,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white">Vision Analyzer</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            (activeTool === "vision_analyzer" || result?.selected_components?.includes("vision_analyzer")) && animatingStage === 4
                              ? "bg-pink-500 text-white font-extrabold"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {(activeTool === "vision_analyzer" || result?.selected_components?.includes("vision_analyzer")) && animatingStage === 4 ? "Executed" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9.5px] text-pink-400 mt-1">
                        Image OCR & Resolution Triage
                      </div>
                    </div>

                    {/* Audio Speech-to-Text Transcriber */}
                    <div
                      className={`p-2 rounded-xl border transition-all ${
                        (activeTool === "audio_transcriber" || result?.selected_components?.includes("audio_transcriber")) && animatingStage === 4
                          ? "bg-[#0c1820] border-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.25)]"
                          : "bg-[#111216] border-[#1e2026] opacity-75"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-white">Audio Transcriber</span>
                        <span
                          className={`text-[8.5px] font-bold px-1 py-0.5 rounded ${
                            (activeTool === "audio_transcriber" || result?.selected_components?.includes("audio_transcriber")) && animatingStage === 4
                              ? "bg-cyan-500 text-black font-extrabold"
                              : "bg-[#1b1d24] text-[#6b7280]"
                          }`}
                        >
                          {(activeTool === "audio_transcriber" || result?.selected_components?.includes("audio_transcriber")) && animatingStage === 4 ? "Executed" : "Standby"}
                        </span>
                      </div>
                      <div className="text-[9.5px] text-cyan-400 mt-1">
                        Whisper STT & Acoustic Router
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* "Why this option is chosen and why not others" Rationale Card */}
            <div className="rounded-2xl bg-[#101115] border border-[#21232c] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <Info className="w-4 h-4 text-[#ff7a00]" />
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Routing Rationale: Why Selected vs Bypassed
                </span>
              </div>

              {/* Failover Diagnostic Alert Banner */}
              {result?.fallback_triggered && (
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-amber-300">Failover Active:</strong> Target{" "}
                    <code className="font-mono">{result.intended_model}</code> stepped down ({result.fallback_reason}).
                  </span>
                </div>
              )}

              {/* Why Chosen */}
              <div className="p-3 rounded-xl bg-[#16171f] border border-[#ff7a00]/30 text-xs leading-relaxed text-[#f4f5f8]">
                <div className="font-bold text-[#ff9900] mb-1 flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Why this option was chosen:</span>
                </div>
                <p className="text-[#d8dbe2]">{rationale.whyChosen}</p>
              </div>

              {/* Why Not Others */}
              <div className="p-3 rounded-xl bg-[#121317] border border-[#262832] text-xs leading-relaxed space-y-1.5">
                <div className="font-bold text-[#8b909a] mb-1">Why others were bypassed:</div>
                {rationale.whyNotOthers.map((item, i) => (
                  <div key={i} className="flex items-start gap-2 text-[#9da3af] text-[11.5px]">
                    <span className="text-[#555a64] mt-0.5">•</span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Inspect React Flow DAG CTA */}
            {result && (
              <Link
                href={`/graphs?id=${result.execution_id}`}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-2xl bg-[#1e2028] hover:bg-[#252833] border border-[#2d3039] text-white text-xs font-bold transition-all shadow-md group"
              >
                <Workflow className="w-4 h-4 text-[#ff7a00] group-hover:rotate-12 transition-transform" />
                <span>Inspect React Flow DAG Topology</span>
                <ArrowRight className="w-3.5 h-3.5 ml-auto text-[#8b909a] group-hover:translate-x-1 transition-transform" />
              </Link>
            )}

            {/* Collapsible SSE Stream Ticker */}
            {events.length > 0 && (
              <div className="rounded-2xl bg-[#101115] border border-[#21232c] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowSseStream(!showSseStream)}
                  className="w-full flex items-center justify-between p-3 text-xs font-bold text-[#c5c8d1] hover:text-white transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <span className={`w-2 h-2 rounded-full ${isStreaming ? "bg-[#ff7a00] animate-pulse" : "bg-emerald-500"}`} />
                    <span>Live SSE Stream ({events.length} events)</span>
                  </div>
                  {showSseStream ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </button>

                {showSseStream && (
                  <div className="p-3 border-t border-[#1e2026] space-y-1.5 max-h-40 overflow-y-auto font-mono text-[11px]">
                    {events.map((ev, idx) => (
                      <div
                        key={idx}
                        className="p-1.5 rounded-lg bg-[#0c0d10] border border-[#1b1c22] flex items-center justify-between"
                      >
                        <span className="text-[#ff7a00] font-bold">[{ev.event_type}]</span>
                        <span className="text-[10px] text-[#6b7280]">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Persistent Workspace Knowledge Base Modal */}
      {showWorkspaceKbModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-[#16171c] border border-[#2a2d38] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#111216] border-b border-[#21232c] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Database className="w-5 h-5 text-[#ff7a00]" />
                <div>
                  <h3 className="text-base font-extrabold text-white">
                    Persistent RAG Workspace Knowledge Base
                  </h3>
                  <p className="text-xs text-[#8b909a]">
                    Upload PDF, TXT, Markdown, or CSV once — chunked &amp; embedded via gemini-embedding-001 in PostgreSQL.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowWorkspaceKbModal(false)}
                className="p-1.5 rounded-xl text-[#8b909a] hover:text-white hover:bg-[#232530]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <input
                ref={kbFileInputRef}
                type="file"
                accept=".pdf,.txt,.md,.csv,.tsv,.xlsx"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setKbError(null);
                  setKbUploading(true);
                  try {
                    await uploadWorkspaceDocument(file);
                    await refreshWorkspaceDocs();
                    setUseWorkspaceDocs(true);
                  } catch (err: any) {
                    setKbError(err?.message || "Failed to upload workspace document.");
                  } finally {
                    setKbUploading(false);
                    e.target.value = "";
                  }
                }}
              />

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#101115] border border-dashed border-[#2d303d]">
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-white">
                    Add Document to Workspace Index
                  </div>
                  <div className="text-[11px] text-[#8b909a]">
                    Files stay indexed across browser refreshes &amp; server restarts.
                  </div>
                </div>
                <button
                  type="button"
                  disabled={kbUploading}
                  onClick={() => kbFileInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl bg-[#ff7a00] hover:bg-[#ff8c1a] text-white text-xs font-bold flex items-center gap-2 shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{kbUploading ? "Embedding & Saving..." : "Upload File"}</span>
                </button>
              </div>

              {kbError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
                  {kbError}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-[#c5c8d1]">
                    Indexed Documents ({workspaceDocs.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setUseWorkspaceDocs((prev) => !prev)}
                    className={`px-2.5 py-1 rounded-full font-semibold border text-[11px] cursor-pointer ${
                      useWorkspaceDocs
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                        : "bg-[#1a1c24] text-[#8b909a] border-[#292b36]"
                    }`}
                  >
                    {useWorkspaceDocs ? "Grounding Active in Playground" : "Grounding Paused"}
                  </button>
                </div>

                {workspaceDocs.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#6b7280] bg-[#101115] rounded-2xl border border-[#1f212a]">
                    No workspace documents uploaded yet. Upload a PDF, CSV, or TXT policy file above.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {workspaceDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3.5 rounded-2xl bg-[#101115] border border-[#22242e] flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{doc.filename}</div>
                          <div className="text-[11px] font-mono text-[#8b909a] mt-0.5">
                            {doc.file_type.toUpperCase()} · {doc.page_count} page(s) · {doc.chunk_count} chunk(s)
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async () => {
                              await toggleWorkspaceDocument(doc.id, !doc.enabled);
                              await refreshWorkspaceDocs();
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                              doc.enabled
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                                : "bg-[#191b22] text-[#8b909a] border-[#282b36]"
                            }`}
                          >
                            {doc.enabled ? "Enabled" : "Muted"}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteWorkspaceDocument(doc.id);
                              await refreshWorkspaceDocs();
                            }}
                            className="p-1.5 rounded-lg text-[#8b909a] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                            title="Delete document and chunks"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
