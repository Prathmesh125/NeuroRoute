"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowUp,
  BrainCircuit,
  Check,
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Mic,
  Paperclip,
  Plus,
  Sparkles,
  Square,
  X,
  Zap,
} from "lucide-react";
import { useTheme } from "@/context/ThemeContext";

interface ComposerPillProps {
  prompt: string;
  setPrompt: React.Dispatch<React.SetStateAction<string>>;
  attachments: any[];
  setAttachments: React.Dispatch<React.SetStateAction<any[]>>;
  loading: boolean;
  blockNotice: string | null;
  setBlockNotice: React.Dispatch<React.SetStateAction<string | null>>;
  geminiGeoBlocked?: boolean;
  providerPreference: "auto" | "google" | "groq";
  setProviderPreference: (pref: "auto" | "google" | "groq") => void;
  consensusMode: boolean;
  setConsensusMode: (val: boolean) => void;
  bypassCache: boolean;
  setBypassCache: (val: boolean) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  onSubmit: (
    e?: React.FormEvent,
    overridePrompt?: string,
    overrideAttachments?: any[]
  ) => Promise<void>;
  onStop: () => void;
}

export function ComposerPill({
  prompt,
  setPrompt,
  attachments,
  setAttachments,
  loading,
  blockNotice,
  setBlockNotice,
  geminiGeoBlocked = false,
  providerPreference,
  setProviderPreference,
  consensusMode,
  setConsensusMode,
  bypassCache,
  setBypassCache,
  textareaRef,
  onSubmit,
  onStop,
}: ComposerPillProps) {
  const { isDark } = useTheme();
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [showPlusMenu, setShowPlusMenu] = useState(false);
  const [showProviderMenu, setShowProviderMenu] = useState(false);
  const [isMultiline, setIsMultiline] = useState(false);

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

  useEffect(() => {
    return () => {
      cleanupRecordingResources();
    };
  }, []);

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

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const nextHeight = Math.min(el.scrollHeight, 140);
    el.style.height = `${nextHeight}px`;
    setIsMultiline(nextHeight > 44);
  }, [prompt, textareaRef]);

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

      if (timestamp - lastSampleTime > 42) {
        lastSampleTime = timestamp;
        let amp = 0;
        if (analyserRef.current) {
          const data = new Uint8Array(analyserRef.current.frequencyBinCount);
          analyserRef.current.getByteFrequencyData(data);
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
      for (let i = 0; i < maxSlots; i++) {
        const x = i * step + step * 0.5;
        const edgeRatio = Math.min(i / 10, (maxSlots - 1 - i) / 6, 1);
        const histIdx = hist.length - (maxSlots - i);
        const amp = histIdx >= 0 ? hist[histIdx] : 0;

        if (amp > 0.04) {
          const barHalfH = Math.max(2 * dpr, amp * (h * 0.42));
          const alpha = Math.min(0.92, (0.35 + amp * 0.65) * edgeRatio);
          ctx.strokeStyle = isDark
            ? `rgba(235, 240, 248, ${alpha.toFixed(3)})`
            : `rgba(23, 22, 20, ${alpha.toFixed(3)})`;
          ctx.lineWidth = Math.max(1.5, 2 * dpr);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x, midY - barHalfH);
          ctx.lineTo(x, midY + barHalfH);
          ctx.stroke();
        } else {
          const dotAlpha = Math.max(0.06, 0.3 * edgeRatio);
          ctx.fillStyle = isDark
            ? `rgba(175, 182, 196, ${dotAlpha.toFixed(3)})`
            : `rgba(113, 110, 102, ${dotAlpha.toFixed(3)})`;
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
  }, [isRecording, isDark]);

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
            onSubmit(undefined, effectivePrompt, combinedAtts);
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

  return (
    <div className="p-3 sm:p-4 bg-nr-subtle border-t border-nr-subtleBorder rounded-b-3xl shrink-0 space-y-2 transition-colors">
      {geminiGeoBlocked && providerPreference === "google" && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/35 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              Google Gemini is geo-blocked on this backend host (400 FAILED_PRECONDITION). Switch to Auto for live Groq LPU execution.
            </span>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => setProviderPreference("auto")}
            className="px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold transition-colors shrink-0 disabled:opacity-50"
          >
            Switch to Auto
          </button>
        </div>
      )}

      {blockNotice && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/35 text-xs text-amber-800 dark:text-amber-200">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span className="truncate">{blockNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setBlockNotice(null)}
            className="text-amber-700/70 dark:text-amber-300/70 hover:text-nr-ink shrink-0"
            title="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.csv,.xlsx,.xls,.txt,.tsv,image/*,audio/*,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.webm,.ogg"
        onChange={handleFileUpload}
        className="hidden"
      />

      <div
        className={`relative bg-nr-surface dark:bg-[#1b1c22] border border-nr-strongBorder shadow-sm dark:shadow-[0_6px_24px_rgba(0,0,0,0.45)] focus-within:border-[#ff7a00]/60 transition-all ${
          isMultiline || attachments.length > 0 ? "rounded-[26px]" : "rounded-full"
        }`}
      >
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
                  className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border text-xs font-medium shadow-sm ${
                    isImg
                      ? "bg-pink-50 dark:bg-[#231620] border-pink-200 dark:border-pink-500/35 text-pink-700 dark:text-pink-200"
                      : isAud
                      ? "bg-cyan-50 dark:bg-[#111e26] border-cyan-200 dark:border-cyan-500/35 text-cyan-700 dark:text-cyan-200"
                      : isPdf
                      ? "bg-red-50 dark:bg-[#221719] border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300"
                      : isExcel
                      ? "bg-emerald-50 dark:bg-[#142019] border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                      : "bg-nr-subtle border-nr-strongBorder text-nr-ink"
                  }`}
                >
                  {isImg && att.content ? (
                    <img src={att.content} alt={att.filename} className="w-5 h-5 rounded object-cover border border-pink-500/40" />
                  ) : isAud ? (
                    <Mic className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                  ) : isPdf ? (
                    <FileText className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                  ) : isExcel ? (
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-[#ff7a00]" />
                  )}
                  <span className="max-w-[160px] truncate">{att.filename}</span>
                  {att.media_metadata?.width ? (
                    <span className="text-[10px] font-mono text-pink-600 dark:text-pink-300/80">
                      {att.media_metadata.width}×{att.media_metadata.height}
                    </span>
                  ) : att.media_metadata?.duration_sec ? (
                    <span className="text-[10px] font-mono text-cyan-600 dark:text-cyan-300/80">
                      {att.media_metadata.duration_sec}s
                    </span>
                  ) : null}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setAttachments(attachments.filter((_, i) => i !== idx))}
                    className="text-nr-muted hover:text-rose-600 dark:hover:text-rose-400 ml-0.5 disabled:opacity-40 disabled:cursor-not-allowed"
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
          <div className="flex items-center gap-2.5 px-2.5 py-2 min-h-[54px]">
            <button
              type="button"
              onClick={() => finishVoiceRecording("cancel")}
              className="w-9 h-9 rounded-full border border-nr-strongBorder bg-nr-subtle hover:bg-nr-elevated text-nr-secondary hover:text-nr-ink flex items-center justify-center transition-all shrink-0"
              title="Cancel & discard recording"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex-1 min-w-0 flex items-center gap-2 px-1">
              <canvas ref={waveformCanvasRef} className="w-full h-9 flex-1 min-w-0" />
              <span className="text-[11px] font-mono text-nr-muted tabular-nums shrink-0 pr-1">
                0:{recordingSeconds.toString().padStart(2, "0")}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => finishVoiceRecording("attach")}
                className="w-9 h-9 rounded-full border border-nr-strongBorder bg-nr-subtle hover:bg-nr-elevated text-nr-ink flex items-center justify-center transition-all"
                title="Stop and save as audio attachment"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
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
          <div className="flex flex-wrap sm:flex-nowrap items-end gap-x-1.5 gap-y-1 px-3 sm:px-2.5 py-2 min-h-[54px]">
            <div ref={plusMenuRef} className="order-2 sm:order-1 relative shrink-0 self-center">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  setShowPlusMenu((prev) => !prev);
                  setShowProviderMenu(false);
                }}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                  showPlusMenu
                    ? "bg-nr-elevated text-nr-ink rotate-45"
                    : "text-nr-secondary hover:text-nr-ink hover:bg-nr-elevated"
                }`}
                title={loading ? "Click Stop before modifying inputs" : "Add files or media"}
              >
                <Plus className="w-5 h-5" />
              </button>

              {showPlusMenu && (
                <div className="absolute bottom-full left-0 mb-3 w-64 rounded-2xl bg-nr-surface border border-nr-strongBorder shadow-2xl p-1.5 z-50">
                  <button
                    type="button"
                    onClick={() => {
                      setShowPlusMenu(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-nr-elevated text-left transition-colors group"
                  >
                    <div className="w-8 h-8 rounded-lg bg-[#ff7a00]/15 border border-[#ff7a00]/30 flex items-center justify-center text-[#ff7a00] shrink-0">
                      <Paperclip className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-nr-ink group-hover:text-nr-accent transition-colors">
                        Add photos &amp; files
                      </div>
                      <div className="text-[10.5px] text-nr-muted truncate">
                        PDF, CSV, Excel, Images, Audio
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <div className="order-1 sm:order-2 w-full sm:w-auto sm:flex-1 min-w-0 self-center">
              <textarea
                ref={textareaRef}
                value={prompt}
                disabled={loading}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    onSubmit();
                  }
                }}
                rows={1}
                placeholder={
                  loading
                    ? "Execution in progress — click Stop to cancel before entering a new prompt..."
                    : "Ask NeuroRoute AI anything..."
                }
                className="w-full bg-transparent border-0 text-sm text-nr-ink placeholder:text-nr-faint py-2 px-1.5 focus:outline-none focus:ring-0 font-sans resize-none leading-relaxed max-h-[140px] overflow-y-auto disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div className="order-3 ml-auto sm:ml-0 flex items-center gap-1.5 shrink-0 self-center">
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
                      ? "bg-[#ff7a00]/15 border-[#ff7a00]/40 text-nr-accent hover:bg-[#ff7a00]/25"
                      : providerPreference === "groq"
                      ? "bg-cyan-50 dark:bg-cyan-500/15 border-cyan-200 dark:border-cyan-500/40 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-100 dark:hover:bg-cyan-500/25"
                      : "bg-transparent border-transparent hover:bg-nr-elevated text-nr-secondary hover:text-nr-ink"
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
                      <Zap className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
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

                {showProviderMenu && (
                  <div className="absolute bottom-full right-0 mb-3 w-64 rounded-2xl bg-nr-surface border border-nr-strongBorder shadow-2xl p-1.5 space-y-1 z-50">
                    <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-nr-muted">
                      Model Routing Preference
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setProviderPreference("auto");
                        setShowProviderMenu(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-colors ${
                        providerPreference === "auto" ? "bg-nr-elevated text-nr-ink" : "hover:bg-nr-subtle text-nr-secondary"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <BrainCircuit className="w-4 h-4 text-[#ff7a00] shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-nr-ink">Auto</div>
                          <div className="text-[10px] text-nr-muted truncate">Adaptive smart routing</div>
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
                        providerPreference === "google" ? "bg-nr-elevated text-nr-ink" : "hover:bg-nr-subtle text-nr-secondary"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Sparkles className="w-4 h-4 text-[#ff7a00] shrink-0" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-nr-ink">Gemini</span>
                            {geminiGeoBlocked && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-500/35">
                                Region Blocked
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-nr-muted truncate">Force Google Gemini models</div>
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
                        providerPreference === "groq" ? "bg-nr-elevated text-nr-ink" : "hover:bg-nr-subtle text-nr-secondary"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Zap className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-nr-ink">Groq</div>
                          <div className="text-[10px] text-nr-muted truncate">Force Groq LPU sub-150ms</div>
                        </div>
                      </div>
                      {providerPreference === "groq" && <Check className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 shrink-0" />}
                    </button>

                    <div className="my-1 border-t border-nr-subtleBorder" />
                    <button
                      type="button"
                      onClick={() => setConsensusMode(!consensusMode)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left hover:bg-nr-subtle transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-nr-ink">Consensus Debate</div>
                        <div className="text-[10px] text-nr-muted truncate">
                          {consensusMode ? "Gemini + Groq 120B Arbiter ON" : "Parallel L4 swarm OFF"}
                        </div>
                      </div>
                      <span
                        className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                          consensusMode ? "bg-[#ff7a00] justify-end" : "bg-nr-strongBorder justify-start"
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white shadow-sm" />
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBypassCache(!bypassCache)}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left hover:bg-nr-subtle transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-nr-ink">Bypass KV-Cache</div>
                        <div className="text-[10px] text-nr-muted truncate">
                          {bypassCache ? "Fresh inference forced" : "pgvector cache active"}
                        </div>
                      </div>
                      <span
                        className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                          bypassCache ? "bg-amber-500 justify-end" : "bg-nr-strongBorder justify-start"
                        }`}
                      >
                        <span className="w-3 h-3 rounded-full bg-white shadow-sm" />
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={startVoiceRecording}
                disabled={loading}
                className="w-9 h-9 rounded-full flex items-center justify-center text-nr-secondary hover:text-nr-ink hover:bg-nr-elevated transition-all disabled:opacity-40"
                title="Record voice query"
              >
                <Mic className="w-4 h-4" />
              </button>

              {loading ? (
                <button
                  type="button"
                  onClick={onStop}
                  className="h-9 px-3.5 rounded-full font-bold text-xs flex items-center gap-1.5 transition-all shrink-0 bg-rose-50 dark:bg-rose-500/20 border border-rose-300 dark:border-rose-500/60 text-rose-700 dark:text-rose-200 hover:bg-rose-500 hover:text-white shadow-[0_2px_14px_rgba(244,63,94,0.2)]"
                  title="Stop active execution"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onSubmit()}
                  disabled={!prompt.trim() && attachments.length === 0}
                  className={`h-9 px-3.5 rounded-full font-bold text-xs flex items-center gap-1.5 transition-all shrink-0 ${
                    prompt.trim() || attachments.length > 0
                      ? "bg-gradient-to-r from-[#ff6b00] to-[#ff9500] text-white shadow-[0_2px_14px_rgba(255,107,0,0.35)] hover:brightness-110"
                      : "bg-nr-elevated text-nr-faint cursor-not-allowed"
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
  );
}
