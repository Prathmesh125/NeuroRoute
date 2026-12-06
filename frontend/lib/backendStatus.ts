import { API_BASE_URL } from "@/lib/api/client";

export type BackendConnectionState = "checking" | "active" | "deactivated" | "activating";

export interface WakeBackendOptions {
  maxWaitMs?: number;
  retryDelayMs?: number;
  perAttemptTimeoutMs?: number;
  signal?: AbortSignal;
}

const DEFAULT_PROBE_TIMEOUT_MS = 5000;
const DEFAULT_WAKE_MAX_WAIT_MS = 65000;
const DEFAULT_WAKE_RETRY_DELAY_MS = 2500;
const DEFAULT_WAKE_ATTEMPT_TIMEOUT_MS = 20000;

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0 || signal?.aborted) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Probes `${API_BASE_URL}/api/v1/health` with a GET request and bounded timeout.
 */
export async function probeBackendHealth(
  timeoutMs: number = DEFAULT_PROBE_TIMEOUT_MS,
  signal?: AbortSignal
): Promise<"active" | "deactivated"> {
  if (signal?.aborted) {
    return "deactivated";
  }

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  signal?.addEventListener("abort", onParentAbort, { once: true });

  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/health`, {
      method: "GET",
      headers: {
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });
    return res.ok ? "active" : "deactivated";
  } catch {
    return "deactivated";
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onParentAbort);
  }
}

/**
 * Sends GET wake-up probes to `${API_BASE_URL}/api/v1/health` until the backend
 * responds 2xx or the wake-up budget expires (handles Render cold-start 502/503s).
 */
export async function wakeBackend(
  options: WakeBackendOptions = {}
): Promise<"active" | "deactivated"> {
  const {
    maxWaitMs = DEFAULT_WAKE_MAX_WAIT_MS,
    retryDelayMs = DEFAULT_WAKE_RETRY_DELAY_MS,
    perAttemptTimeoutMs = DEFAULT_WAKE_ATTEMPT_TIMEOUT_MS,
    signal,
  } = options;

  const deadline = Date.now() + maxWaitMs;

  while (!signal?.aborted) {
    const remainingMs = deadline - Date.now();
    if (remainingMs <= 0) {
      return "deactivated";
    }

    const attemptTimeoutMs = Math.min(perAttemptTimeoutMs, remainingMs);
    const result = await probeBackendHealth(attemptTimeoutMs, signal);
    if (result === "active") {
      return "active";
    }

    if (signal?.aborted) {
      return "deactivated";
    }

    const sleepMs = Math.min(retryDelayMs, Math.max(0, deadline - Date.now()));
    if (sleepMs <= 0) {
      return "deactivated";
    }
    await sleepWithAbort(sleepMs, signal);
  }

  return "deactivated";
}
