import { describe, expect, it } from "vitest";
import {
  determineActiveComponents,
  generateRationale,
  getSpecificActiveModels,
} from "@/components/playground/routingUtils";
import type { ExecutionResponse } from "@/lib/api";

function makeExecution(overrides: Partial<ExecutionResponse> = {}): ExecutionResponse {
  return {
    request_id: "req-1",
    execution_id: "exec-1",
    status: "COMPLETED",
    task_type: "factual",
    complexity_level: 1,
    complexity_score: 0.12,
    selected_components: ["openai/gpt-oss-20b"],
    total_latency: 0.14,
    total_tokens: 42,
    estimated_cost: 0.000012,
    confidence_score: 0.96,
    final_answer: "Tokyo",
    termination_reason: "QUALITY_THRESHOLD_MET",
    provider_mode: "live_groq_lpu",
    execution_graph: { nodes: [], edges: [] },
    ...overrides,
  };
}

describe("routingUtils", () => {
  it("returns standby defaults when execution result is null", () => {
    const active = determineActiveComponents(null);
    expect(active).toEqual({ isGemini: false, isGroq: false, isTools: false, toolName: null });

    const models = getSpecificActiveModels(null, active);
    expect(models).toEqual({ groqModel: null, geminiModel: null, activeTool: null });

    const rationale = generateRationale(null, "auto", active, models);
    expect(rationale.whyChosen).toContain("Groq LPU");
    expect(rationale.whyNotOthers.length).toBeGreaterThanOrEqual(2);
  });

  it("detects Groq LPU + AST Calculator offload accurately", () => {
    const exec = makeExecution({
      task_type: "mathematical",
      selected_components: ["calculator", "openai/gpt-oss-20b"],
    });
    const active = determineActiveComponents(exec);
    expect(active.isGroq).toBe(true);
    expect(active.isGemini).toBe(false);
    expect(active.isTools).toBe(true);
    expect(active.toolName).toBe("AST Calculator");

    const models = getSpecificActiveModels(exec, active);
    expect(models.groqModel).toBe("openai/gpt-oss-20b");
    expect(models.activeTool).toBe("calculator");
  });

  it("generates cache-hit rationale with zero spend note", () => {
    const exec = makeExecution({
      cache_hit: true,
      cache_type: "semantic",
      cache_similarity: 0.97,
      cost_saved_usd: 0.0012,
      selected_components: ["semantic_cache", "gemini-3.5-flash"],
      provider_mode: "live_gemini",
    });
    const active = determineActiveComponents(exec);
    const models = getSpecificActiveModels(exec, active);
    const rationale = generateRationale(exec, "auto", active, models);

    expect(rationale.whyChosen).toContain("97.0%");
    expect(rationale.whyChosen).toContain("$0.00 inference spend");
  });

  it("generates consensus and failover rationales accurately", () => {
    const consensusExec = makeExecution({
      provider_mode: "live_gemini",
      selected_components: ["gemini-3.6-flash", "openai/gpt-oss-120b"],
      consensus_result: {
        active: true,
        agreement_score: 0.91,
        contradictions: ["Minor date ambiguity"],
        candidates: [
          { agent: "A", provider: "google", model_name: "gemini-3.6-flash", latency_ms: 800, cost_usd: 0.002, preview: "..." },
          { agent: "B", provider: "groq", model_name: "openai/gpt-oss-120b", latency_ms: 240, cost_usd: 0.0005, preview: "..." },
        ],
      },
    });
    const cActive = determineActiveComponents(consensusExec);
    const cRationale = generateRationale(consensusExec, "auto", cActive, getSpecificActiveModels(consensusExec, cActive));
    expect(cRationale.whyChosen).toContain("91% agreement");

    const failoverExec = makeExecution({
      fallback_triggered: true,
      intended_model: "gemini-3.6-flash",
      fallback_reason: "SLA timeout exceeded",
      selected_components: ["gemini-3.5-flash"],
      provider_mode: "live_gemini",
    });
    const fActive = determineActiveComponents(failoverExec);
    const fRationale = generateRationale(failoverExec, "auto", fActive, getSpecificActiveModels(failoverExec, fActive));
    expect(fRationale.whyChosen).toContain("stepped down to gemini-3.5-flash");

    const autoEngineExec = makeExecution({
      fallback_triggered: true,
      intended_model: "gemini-3.5-flash-lite",
      fallback_reason: "gemini-3.5-flash-lite geo-blocked",
      selected_components: ["gemini-3.5-flash-lite"],
      provider_mode: "autonomous_fallback",
    });
    const aActive = determineActiveComponents(autoEngineExec);
    const aRationale = generateRationale(autoEngineExec, "google", aActive, getSpecificActiveModels(autoEngineExec, aActive));
    expect(aRationale.whyChosen).toContain("stepped down to Autonomous Engine");
    expect(aRationale.whyNotOthers.join(" ")).toContain("to Autonomous Engine");
  });

  it("handles FAILED executions cleanly without attributing active Gemini route", () => {
    const failedExec = makeExecution({
      status: "FAILED",
      provider_mode: "error",
      confidence_score: 0,
      total_latency: 0.28,
      selected_components: [],
      termination_reason:
        "EXECUTION_ERROR: Gemini provider failure: 400 FAILED_PRECONDITION. User location is not supported for the API use.",
      final_answer:
        "Execution failed: Gemini provider failure: 400 FAILED_PRECONDITION. User location is not supported for the API use.",
    });

    const active = determineActiveComponents(failedExec);
    expect(active.isGemini).toBe(false);
    expect(active.isGroq).toBe(false);

    const models = getSpecificActiveModels(failedExec, active);
    const rationale = generateRationale(failedExec, "auto", active, models);
    expect(rationale.whyChosen).toContain("400 FAILED_PRECONDITION");
    expect(rationale.whyNotOthers.join(" ")).toContain("Oregon");
  });
});
