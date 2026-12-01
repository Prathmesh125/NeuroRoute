import { API_BASE_URL, handleFetch } from "./client";
import type { WorkspaceDocumentItem } from "./types";

export async function fetchWorkspaceDocuments(): Promise<{
  total_documents: number;
  enabled_count: number;
  documents: WorkspaceDocumentItem[];
}> {
  return handleFetch("/api/v1/documents/workspace");
}

export async function uploadWorkspaceDocument(file: File): Promise<{
  success: boolean;
  document: WorkspaceDocumentItem;
  chunks_indexed: number;
  embeddings_generated: number;
}> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${API_BASE_URL}/api/v1/documents/workspace/upload`, {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Upload error ${res.status}: ${errText || res.statusText}`);
  }
  return res.json();
}

export async function toggleWorkspaceDocument(
  docId: string,
  enabled: boolean
): Promise<{ success: boolean; document: WorkspaceDocumentItem }> {
  return handleFetch(`/api/v1/documents/workspace/${docId}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

export async function deleteWorkspaceDocument(docId: string): Promise<{ success: boolean; deleted_id: string }> {
  return handleFetch(`/api/v1/documents/workspace/${docId}`, {
    method: "DELETE",
  });
}
