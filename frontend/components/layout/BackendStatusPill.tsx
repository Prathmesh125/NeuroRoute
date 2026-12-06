"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  probeBackendHealth,
  wakeBackend,
  type BackendConnectionState,
} from "@/lib/backendStatus";

const FOCUS_RECHECK_COOLDOWN_MS = 30000;

export function BackendStatusPill() {
  const [status, setStatus] = useState<BackendConnectionState>("checking");
  const isActivatingRef = useRef<boolean>(false);
  const lastCheckAtRef = useRef<number>(0);
  const wakeControllerRef = useRef<AbortController | null>(null);

  const runPassiveCheck = useCallback(async (signal?: AbortSignal) => {
    if (isActivatingRef.current) return;
    lastCheckAtRef.current = Date.now();
    const result = await probeBackendHealth(5000, signal);
    if (signal?.aborted || isActivatingRef.current) return;
    setStatus(result);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void runPassiveCheck(controller.signal);

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState !== "visible") return;
      if (isActivatingRef.current) return;
      if (Date.now() - lastCheckAtRef.current < FOCUS_RECHECK_COOLDOWN_MS) return;
      void runPassiveCheck(controller.signal);
    };

    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    return () => {
      controller.abort();
      wakeControllerRef.current?.abort();
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [runPassiveCheck]);

  const handleActivate = async () => {
    if (isActivatingRef.current) return;

    wakeControllerRef.current?.abort();
    const controller = new AbortController();
    wakeControllerRef.current = controller;

    isActivatingRef.current = true;
    setStatus("activating");
    try {
      const result = await wakeBackend({ signal: controller.signal });
      if (controller.signal.aborted) return;

      lastCheckAtRef.current = Date.now();
      setStatus(result);
    } finally {
      isActivatingRef.current = false;
    }
  };

  if (status === "active") {
    return (
      <div
        role="status"
        aria-live="polite"
        title="Backend is active and responding to health checks"
        className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-full bg-emerald-500/[0.06] dark:bg-emerald-500/[0.10] border border-emerald-500/30 inline-flex items-center gap-1.5 sm:gap-2 text-xs font-medium text-nr-ink shadow-sm shrink-0 transition-all"
      >
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.75)]" />
        </span>
        <span className="hidden md:inline text-nr-secondary">Backend</span>
        <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
          Active
        </span>
      </div>
    );
  }

  if (status === "activating") {
    return (
      <div
        role="status"
        aria-live="polite"
        title="Waking up backend service via GET /api/v1/health..."
        className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-full bg-nr-surface border border-[#ff7a00]/40 inline-flex items-center gap-1.5 sm:gap-2 text-xs font-medium text-nr-ink shadow-sm shrink-0 transition-all"
      >
        <Loader2
          className="w-3.5 h-3.5 text-[#ff7a00] animate-spin shrink-0"
          aria-hidden="true"
        />
        <span className="hidden md:inline text-nr-secondary">Backend</span>
        <span className="text-[#ff7a00] font-semibold">Starting…</span>
      </div>
    );
  }

  if (status === "deactivated") {
    return (
      <div
        role="status"
        aria-live="polite"
        title="Backend is sleeping or unreachable. Click Activate to wake it up."
        className="h-8 sm:h-9 pl-2.5 sm:pl-3 pr-1 sm:pr-1.5 rounded-full bg-nr-surface border border-nr-border inline-flex items-center gap-1.5 sm:gap-2 text-xs font-medium shadow-sm shrink-0 transition-all"
      >
        <span
          aria-hidden="true"
          className="w-2 h-2 rounded-full bg-amber-500/80 shrink-0"
        />
        <span className="hidden md:inline text-nr-secondary">Backend</span>
        <span className="text-nr-muted font-medium">Inactive</span>
        <button
          type="button"
          onClick={handleActivate}
          aria-label="Activate backend"
          className="h-6 px-2.5 rounded-full bg-[#ff7a00] hover:bg-[#ff6b00] active:scale-[0.98] text-white text-[11px] font-semibold transition-all cursor-pointer shrink-0 shadow-xs"
        >
          Activate
        </button>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      title="Checking backend status..."
      className="h-8 sm:h-9 px-2.5 sm:px-3 rounded-full bg-nr-surface border border-nr-border inline-flex items-center gap-1.5 sm:gap-2 text-xs font-medium text-nr-muted shadow-sm shrink-0"
    >
      <span
        aria-hidden="true"
        className="w-2 h-2 rounded-full bg-nr-muted/60 animate-pulse shrink-0"
      />
      <span className="hidden sm:inline">Backend</span>
    </div>
  );
}
