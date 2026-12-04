import type { BaselineTierOption } from "@/lib/api/types";

export const DEFAULT_BASELINE_OPTIONS: BaselineTierOption[] = [
  {
    tier_value: "standard",
    provider_tier: "standard",
    model_id: "gemini-3.5-flash",
    display_name: "Gemini 3.5 Flash (Standard)",
    label: "Fixed: Gemini 3.5 Flash (Standard)",
    input_cost_per_million: 0.15,
    output_cost_per_million: 0.6,
  },
  {
    tier_value: "heavy",
    provider_tier: "advanced",
    model_id: "gemini-3.6-flash",
    display_name: "Gemini 3.6 Flash (Frontier)",
    label: "Fixed: Gemini 3.6 Flash (Frontier)",
    input_cost_per_million: 1.25,
    output_cost_per_million: 5.0,
  },
  {
    tier_value: "fast",
    provider_tier: "light",
    model_id: "gemini-3.5-flash-lite",
    display_name: "Gemini 3.5 Flash-Lite (Fast)",
    label: "Fixed: Gemini 3.5 Flash-Lite (Fast)",
    input_cost_per_million: 0.075,
    output_cost_per_million: 0.3,
  },
];

const CATEGORY_LABELS: Record<string, string> = {
  FACTUAL: "Factual (Level 1)",
  MATHEMATICAL: "Mathematical (AST Tools)",
  CODE: "Code (Python Sandbox)",
  CSV_ANALYSIS: "CSV Tabular Analysis",
  DOCUMENT_RAG: "Document RAG",
  MULTI_STEP_REASONING: "Multi-Step Reasoning",
};

const CATEGORY_SHORT_LABELS: Record<string, string> = {
  FACTUAL: "Factual",
  MATHEMATICAL: "Math",
  CODE: "Code",
  CSV_ANALYSIS: "CSV Analysis",
  DOCUMENT_RAG: "Doc RAG",
  MULTI_STEP_REASONING: "Reasoning",
};

export function formatCategoryLabel(category: string, short = false): string {
  const map = short ? CATEGORY_SHORT_LABELS : CATEGORY_LABELS;
  return map[category] || category.replace(/_/g, " ");
}

export function formatSignedPercent(value: number, suffix = ""): string {
  const rounded = Number.isFinite(value) ? value : 0;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded.toFixed(1)}%${suffix ? ` ${suffix}` : ""}`;
}

export function getParityTone(parityPct: number, adaptivePassCount?: number, baselinePassCount?: number, sampleSize?: number) {
  const hasCounts =
    typeof adaptivePassCount === "number" &&
    typeof baselinePassCount === "number" &&
    typeof sampleSize === "number" &&
    sampleSize > 0;

  if (parityPct >= 95) {
    return {
      valueClass: "text-emerald-700 dark:text-emerald-400",
      subtitleClass: "text-emerald-700 dark:text-emerald-400",
      badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
      badgeLabel: "Parity OK",
      subtitle: hasCounts
        ? `Adaptive ${adaptivePassCount}/${sampleSize} vs Baseline ${baselinePassCount}/${sampleSize} passed`
        : "Quality parity maintained with smart routing",
    };
  }
  if (parityPct >= 75) {
    return {
      valueClass: "text-amber-700 dark:text-amber-400",
      subtitleClass: "text-amber-800 dark:text-amber-300",
      badgeClass: "bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/25",
      badgeLabel: "Variance",
      subtitle: hasCounts
        ? `Adaptive ${adaptivePassCount}/${sampleSize} vs Baseline ${baselinePassCount}/${sampleSize} passed`
        : "Moderate quality variance vs fixed baseline",
    };
  }
  return {
    valueClass: "text-rose-700 dark:text-rose-400",
    subtitleClass: "text-rose-700 dark:text-rose-400",
    badgeClass: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25",
    badgeLabel: "Needs Review",
    subtitle: hasCounts
      ? `Adaptive ${adaptivePassCount}/${sampleSize} vs Baseline ${baselinePassCount}/${sampleSize} passed`
      : "Adaptive quality below baseline parity target",
  };
}

export function getSavingsTone(pct: number) {
  if (pct > 0) {
    return {
      isPositive: true,
      valueClass: "text-emerald-700 dark:text-emerald-400",
      badgeClass: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
    };
  }
  if (pct === 0) {
    return {
      isPositive: true,
      valueClass: "text-nr-ink",
      badgeClass: "bg-nr-subtle text-nr-muted border-nr-border",
    };
  }
  return {
    isPositive: false,
    valueClass: "text-rose-700 dark:text-rose-400",
    badgeClass: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25",
  };
}
