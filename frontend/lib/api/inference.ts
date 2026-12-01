import { API_BASE_URL, handleFetch } from "./client";
import type { ExecutionResponse, StreamInferenceHandlers } from "./types";

export interface InferenceRequestPayload {
  prompt: string;
  attachments?: any[];
  constraints?: any;
  session_id?: string;
  conversation_history?: any[];
}

export async function submitInferenceRequest(
  payload: InferenceRequestPayload,
  signal?: AbortSignal
): Promise<ExecutionResponse> {
  return handleFetch<ExecutionResponse>("/api/v1/requests", {
    method: "POST",
    body: JSON.stringify(payload),
    signal,
  });
}

export async function submitInferenceStreamRequest(
  payload: InferenceRequestPayload,
  handlers?: StreamInferenceHandlers
): Promise<ExecutionResponse> {
  const res = await fetch(`${API_BASE_URL}/api/v1/requests/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: handlers?.signal,
  });

  if (res.status === 404) {
    return submitInferenceRequest(payload, handlers?.signal);
  }

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "");
    throw new Error(`API Error ${res.status}: ${errText || res.statusText}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finalResponse: ExecutionResponse | null = null;
  let streamError: string | null = null;

  const processFrame = (rawFrame: string) => {
    const lines = rawFrame.split(/\r?\n/);
    let eventType = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventType = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }
    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");
    let parsed: any = null;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      return;
    }

    if (eventType === "FINAL_PAYLOAD") {
      finalResponse = parsed as ExecutionResponse;
      return;
    }

    if (eventType === "EXECUTION_FAILED") {
      streamError = parsed?.error || parsed?.payload?.error || "Execution failed during stream.";
    }

    const payloadObj = parsed?.payload ?? parsed;
    if (eventType === "TOKEN_DELTA" && payloadObj?.delta) {
      handlers?.onToken?.(payloadObj.delta);
      return;
    }

    handlers?.onEvent?.(eventType, payloadObj, parsed);
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIdx = buffer.indexOf("\n\n");
    while (sepIdx !== -1) {
      const frame = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      if (frame.trim()) processFrame(frame);
      sepIdx = buffer.indexOf("\n\n");
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) processFrame(buffer);

  if (streamError && !finalResponse) {
    throw new Error(streamError);
  }
  if (!finalResponse) {
    throw new Error("Stream ended before FINAL_PAYLOAD arrived.");
  }
  return finalResponse;
}
