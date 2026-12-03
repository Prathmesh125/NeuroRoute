/**
 * Shared HTTP Client & Base URL Configuration
 */

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

export class ApiError extends Error {
  status: number;
  code?: string;
  detail?: unknown;

  constructor(message: string, status: number, code?: string, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

function formatErrorPayload(errText: string, statusText: string): {
  readable: string;
  code?: string;
  detail?: unknown;
} {
  if (!errText) {
    return { readable: statusText };
  }
  try {
    const parsed = JSON.parse(errText);
    const detail = parsed?.detail ?? parsed;
    if (detail && typeof detail === "object") {
      const msg = typeof detail.message === "string" ? detail.message : errText;
      const extra = typeof detail.error === "string" && detail.error ? ` (${detail.error})` : "";
      const code = typeof detail.code === "string" ? detail.code : undefined;
      return { readable: `${msg}${extra}`, code, detail };
    }
    if (typeof detail === "string") {
      return { readable: detail, detail };
    }
  } catch {
    // Response is plain text or HTML
  }
  return { readable: errText };
}

export async function handleFetch<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const url = `${API_BASE_URL}${endpoint}`;
  try {
    const res = await fetch(url, {
      ...options,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...options?.headers,
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const errText = await res.text();
      const { readable, code, detail } = formatErrorPayload(errText, res.statusText);
      throw new ApiError(`API Error ${res.status}: ${readable || res.statusText}`, res.status, code, detail);
    }

    return await res.json();
  } catch (err: any) {
    console.error(`Fetch error on ${endpoint}:`, err);
    throw err;
  }
}
