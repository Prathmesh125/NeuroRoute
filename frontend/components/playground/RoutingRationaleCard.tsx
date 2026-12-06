"use client";

import React from "react";
import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { ExecutionResponse } from "@/lib/api";
import type { RoutingRationale } from "./routingUtils";

interface RoutingRationaleCardProps {
  result: ExecutionResponse | null;
  rationale: RoutingRationale;
}

export function RoutingRationaleCard({ result, rationale }: RoutingRationaleCardProps) {
  return (
    <div className="rounded-2xl bg-nr-subtle border border-nr-border p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Info className="w-4 h-4 text-[#ff7a00]" />
        <span className="text-xs font-bold text-nr-ink uppercase tracking-wider">
          Routing Rationale: Why Selected vs Bypassed
        </span>
      </div>

      {result?.fallback_triggered && (
        <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>
            <strong className="text-amber-900 dark:text-amber-300">Failover Active:</strong> Target{" "}
            <code className="font-mono">{result.intended_model}</code> stepped down ({result.fallback_reason}).
          </span>
        </div>
      )}

      <div
        className={`p-3 rounded-xl bg-nr-surface border text-xs leading-relaxed text-nr-body ${
          result?.status === "FAILED" ? "border-rose-400/50 dark:border-rose-500/40" : "border-[#ff7a00]/30"
        }`}
      >
        <div
          className={`font-bold mb-1 flex items-center gap-1.5 ${
            result?.status === "FAILED" ? "text-rose-700 dark:text-rose-400" : "text-nr-accent"
          }`}
        >
          {result?.status === "FAILED" ? (
            <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          )}
          <span>{result?.status === "FAILED" ? "Execution failure diagnostic:" : "Why this option was chosen:"}</span>
        </div>
        <p className="text-nr-secondary">{rationale.whyChosen}</p>
      </div>

      <div className="p-3 rounded-xl bg-nr-surface dark:bg-[#121317] border border-nr-border text-xs leading-relaxed space-y-1.5">
        <div className="font-bold text-nr-muted mb-1">Why others were bypassed:</div>
        {rationale.whyNotOthers.map((item, i) => (
          <div key={i} className="flex items-start gap-2 text-nr-muted text-[11.5px]">
            <span className="text-nr-faint mt-0.5">•</span>
            <span>{item}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
