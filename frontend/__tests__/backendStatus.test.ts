import { describe, it, expect, vi, afterEach } from "vitest";
import { probeBackendHealth, wakeBackend } from "../lib/backendStatus";
import { API_BASE_URL } from "../lib/api/client";

describe("backendStatus helpers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("probeBackendHealth sends GET /api/v1/health and returns active on 200", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
    });
    vi.stubGlobal("fetch", fetchMock);

    const status = await probeBackendHealth(3000);
    expect(status).toBe("active");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_BASE_URL}/api/v1/health`,
      expect.objectContaining({
        method: "GET",
        cache: "no-store",
      })
    );
  });

  it("probeBackendHealth returns deactivated on non-2xx or network error", async () => {
    const fetch502 = vi.fn().mockResolvedValue({ ok: false, status: 502 });
    vi.stubGlobal("fetch", fetch502);
    expect(await probeBackendHealth(3000)).toBe("deactivated");

    const fetchError = vi.fn().mockRejectedValue(new Error("Failed to fetch"));
    vi.stubGlobal("fetch", fetchError);
    expect(await probeBackendHealth(3000)).toBe("deactivated");
  });

  it("wakeBackend retries through transient 502/network failures until backend responds 200", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 502 })
      .mockRejectedValueOnce(new Error("NetworkError"))
      .mockResolvedValueOnce({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    const status = await wakeBackend({
      maxWaitMs: 2000,
      retryDelayMs: 10,
      perAttemptTimeoutMs: 500,
    });

    expect(status).toBe("active");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("wakeBackend returns deactivated when maxWaitMs expires without 200", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    vi.stubGlobal("fetch", fetchMock);

    const status = await wakeBackend({
      maxWaitMs: 50,
      retryDelayMs: 15,
      perAttemptTimeoutMs: 20,
    });

    expect(status).toBe("deactivated");
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(1);
  });

  it("wakeBackend returns deactivated immediately when signal is aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const status = await wakeBackend({ signal: controller.signal });
    expect(status).toBe("deactivated");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
