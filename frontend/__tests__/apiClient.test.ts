import { afterEach, describe, expect, it, vi } from "vitest";
import { API_BASE_URL, ApiError, handleFetch } from "@/lib/api/client";

describe("api/client handleFetch", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends JSON headers with no-store cache and parses successful responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ status: "healthy" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const data = await handleFetch<{ status: string }>("/api/v1/health");
    expect(data).toEqual({ status: "healthy" });
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/v1/health`,
      expect.objectContaining({
        cache: "no-store",
        headers: expect.objectContaining({
          Accept: "application/json",
          "Content-Type": "application/json",
        }),
      })
    );
  });

  it("throws formatted API error when server responds non-OK", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () => "Backend warming up",
      })
    );

    await expect(handleFetch("/api/v1/health")).rejects.toThrow("API Error 503: Backend warming up");
    expect(errorSpy).toHaveBeenCalled();
  });

  it("preserves HTTP status and structured error code on FastAPI JSON error responses", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 503,
        statusText: "Service Unavailable",
        text: async () =>
          JSON.stringify({
            detail: {
              code: "DATABASE_UNAVAILABLE",
              message: "Database unavailable during listing execution history.",
              error: "[Errno -2] Name or service not known",
            },
          }),
      })
    );

    let caught: unknown;
    try {
      await handleFetch("/api/v1/executions");
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const apiErr = caught as ApiError;
    expect(apiErr.status).toBe(503);
    expect(apiErr.code).toBe("DATABASE_UNAVAILABLE");
    expect(apiErr.message).toContain("Database unavailable during listing execution history.");
  });
});
