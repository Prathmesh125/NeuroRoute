import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/client";
import { classifyHistoryLoadError } from "@/lib/historyError";
import type { HealthCheckData } from "@/lib/api/types";

describe("classifyHistoryLoadError", () => {
  it("identifies database outage from 503 DATABASE_UNAVAILABLE and health diagnostics", () => {
    const err = new ApiError(
      "API Error 503: Database unavailable during listing execution history.",
      503,
      "DATABASE_UNAVAILABLE"
    );
    const health: HealthCheckData = {
      status: "degraded",
      timestamp: "2026-12-03T13:48:26Z",
      app_name: "NeuroRoute AI",
      version: "1.0.0",
      environment: "production",
      database: {
        status: "error",
        engine: "postgresql",
        message: "[Errno -2] Name or service not known",
      },
      providers: {
        gemini: "configured",
        groq: "configured",
        openrouter: "disabled",
      },
    };

    const classified = classifyHistoryLoadError(err, health);
    expect(classified.title).toBe("Execution Database Unavailable");
    expect(classified.status).toBe(503);
    expect(classified.code).toBe("DATABASE_UNAVAILABLE");
    expect(classified.dbDetail).toBe("postgresql: [Errno -2] Name or service not known");
  });

  it("identifies network failures distinctly when health probe cannot reach backend", () => {
    const classified = classifyHistoryLoadError(new TypeError("Failed to fetch"), null);
    expect(classified.title).toBe("Unable to Load Execution History");
    expect(classified.message).toBe("Failed to fetch");
    expect(classified.status).toBeUndefined();
  });
});
