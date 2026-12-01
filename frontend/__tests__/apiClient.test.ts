import { afterEach, describe, expect, it, vi } from "vitest";
import { API_BASE_URL, handleFetch } from "@/lib/api/client";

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
});
