import { describe, expect, it } from "vitest";
import {
  DEFAULT_BASELINE_OPTIONS,
  formatCategoryLabel,
  formatSignedPercent,
  getParityTone,
  getSavingsTone,
} from "@/lib/benchmarkUtils";

describe("benchmarkUtils", () => {
  it("defines active Gemini 3.5 and 3.6 baseline options without stale 2.5 references", () => {
    const joined = JSON.stringify(DEFAULT_BASELINE_OPTIONS);
    expect(joined).toContain("gemini-3.5-flash");
    expect(joined).toContain("gemini-3.6-flash");
    expect(joined).toContain("gemini-3.5-flash-lite");
    expect(joined).not.toContain("2.5");
  });

  it("formats signed percentages cleanly", () => {
    expect(formatSignedPercent(39.24)).toBe("+39.2%");
    expect(formatSignedPercent(-196.2)).toBe("-196.2%");
    expect(formatSignedPercent(0)).toBe("0.0%");
    expect(formatSignedPercent(40, "faster")).toBe("+40.0% faster");
  });

  it("classifies quality parity tones and exact pass counts accurately", () => {
    const ok = getParityTone(100, 12, 12, 12);
    expect(ok.badgeLabel).toBe("Parity OK");
    expect(ok.subtitle).toBe("Adaptive 12/12 vs Baseline 12/12 passed");

    const variance = getParityTone(83.3, 10, 12, 12);
    expect(variance.badgeLabel).toBe("Variance");

    const low = getParityTone(66.7, 2, 3, 3);
    expect(low.badgeLabel).toBe("Needs Review");
    expect(low.valueClass).toContain("rose");
    expect(low.subtitle).toBe("Adaptive 2/3 vs Baseline 3/3 passed");
  });

  it("colors positive and negative cost/speed savings distinctly", () => {
    expect(getSavingsTone(54.2).isPositive).toBe(true);
    expect(getSavingsTone(54.2).valueClass).toContain("emerald");

    expect(getSavingsTone(-196.2).isPositive).toBe(false);
    expect(getSavingsTone(-196.2).valueClass).toContain("rose");
  });

  it("formats category labels in short and full modes", () => {
    expect(formatCategoryLabel("MATHEMATICAL", true)).toBe("Math");
    expect(formatCategoryLabel("MULTI_STEP_REASONING", false)).toBe("Multi-Step Reasoning");
  });
});
