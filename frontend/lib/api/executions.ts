import { handleFetch } from "./client";
import type {
  ExecutionFeedbackResponse,
  ExecutionGraphData,
  ExecutionListItem,
  ExecutionTrace15,
} from "./types";

export async function fetchExecutions(limit = 20, offset = 0, status?: string): Promise<{
  total: number;
  limit: number;
  offset: number;
  executions: ExecutionListItem[];
}> {
  const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  if (status) query.set("status", status);
  return handleFetch(`/api/v1/executions?${query.toString()}`);
}

export async function fetchExecutionDetails(executionId: string): Promise<ExecutionTrace15> {
  return handleFetch<ExecutionTrace15>(`/api/v1/executions/${executionId}`);
}

export async function fetchExecutionGraph(executionId: string): Promise<ExecutionGraphData> {
  return handleFetch<ExecutionGraphData>(`/api/v1/executions/${executionId}/graph`);
}

export async function verifyExecutions(executionIds: string[]): Promise<{
  existing_ids: string[];
  missing_ids: string[];
}> {
  if (executionIds.length === 0) {
    return { existing_ids: [], missing_ids: [] };
  }
  return handleFetch("/api/v1/executions/verify", {
    method: "POST",
    body: JSON.stringify({ execution_ids: executionIds }),
  });
}

export async function submitExecutionFeedback(
  executionId: string,
  rating: 1 | -1,
  comment?: string
): Promise<ExecutionFeedbackResponse> {
  return handleFetch<ExecutionFeedbackResponse>(`/api/v1/executions/${executionId}/feedback`, {
    method: "POST",
    body: JSON.stringify({ rating, comment }),
  });
}
