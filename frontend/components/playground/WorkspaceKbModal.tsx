"use client";

import React, { useRef, useState } from "react";
import { Database, Trash2, Upload, X } from "lucide-react";
import {
  deleteWorkspaceDocument,
  toggleWorkspaceDocument,
  uploadWorkspaceDocument,
  type WorkspaceDocumentItem,
} from "@/lib/api";
import { emitSyncEvent } from "@/lib/syncBus";

interface WorkspaceKbModalProps {
  isOpen: boolean;
  onClose: () => void;
  useWorkspaceDocs: boolean;
  setUseWorkspaceDocs: React.Dispatch<React.SetStateAction<boolean>>;
  workspaceDocs: WorkspaceDocumentItem[];
  refreshWorkspaceDocs: () => Promise<void>;
}

export function WorkspaceKbModal({
  isOpen,
  onClose,
  useWorkspaceDocs,
  setUseWorkspaceDocs,
  workspaceDocs,
  refreshWorkspaceDocs,
}: WorkspaceKbModalProps) {
  const [kbUploading, setKbUploading] = useState(false);
  const [kbError, setKbError] = useState<string | null>(null);
  const kbFileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-[#16171c] border border-[#2a2d38] shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-[#111216] border-b border-[#21232c] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-[#ff7a00]" />
            <div>
              <h3 className="text-base font-extrabold text-white">
                Persistent RAG Workspace Knowledge Base
              </h3>
              <p className="text-xs text-[#8b909a]">
                Upload PDF, TXT, Markdown, or CSV once — chunked &amp; embedded via gemini-embedding-001 in PostgreSQL.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-[#8b909a] hover:text-white hover:bg-[#232530]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          <input
            ref={kbFileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.csv,.tsv,.xlsx"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setKbError(null);
              setKbUploading(true);
              try {
                await uploadWorkspaceDocument(file);
                await refreshWorkspaceDocs();
                emitSyncEvent("kb:updated");
                setUseWorkspaceDocs(true);
              } catch (err: any) {
                setKbError(err?.message || "Failed to upload workspace document.");
              } finally {
                setKbUploading(false);
                e.target.value = "";
              }
            }}
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#101115] border border-dashed border-[#2d303d]">
            <div className="space-y-0.5">
              <div className="text-xs font-bold text-white">
                Add Document to Workspace Index
              </div>
              <div className="text-[11px] text-[#8b909a]">
                Files stay indexed across browser refreshes &amp; server restarts.
              </div>
            </div>
            <button
              type="button"
              disabled={kbUploading}
              onClick={() => kbFileInputRef.current?.click()}
              className="px-4 py-2 rounded-xl bg-[#ff7a00] hover:bg-[#ff8c1a] text-white text-xs font-bold flex items-center gap-2 shrink-0 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{kbUploading ? "Embedding & Saving..." : "Upload File"}</span>
            </button>
          </div>

          {kbError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {kbError}
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[#c5c8d1]">
                Indexed Documents ({workspaceDocs.length})
              </span>
              <button
                type="button"
                onClick={() => setUseWorkspaceDocs((prev) => !prev)}
                className={`px-2.5 py-1 rounded-full font-semibold border text-[11px] cursor-pointer ${
                  useWorkspaceDocs
                    ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                    : "bg-[#1a1c24] text-[#8b909a] border-[#292b36]"
                }`}
              >
                {useWorkspaceDocs ? "Grounding Active in Playground" : "Grounding Paused"}
              </button>
            </div>

            {workspaceDocs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6b7280] bg-[#101115] rounded-2xl border border-[#1f212a]">
                No workspace documents uploaded yet. Upload a PDF, CSV, or TXT policy file above.
              </div>
            ) : (
              <div className="space-y-2">
                {workspaceDocs.map((doc) => (
                  <div
                    key={doc.id}
                    className="p-3.5 rounded-2xl bg-[#101115] border border-[#22242e] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{doc.filename}</div>
                      <div className="text-[11px] font-mono text-[#8b909a] mt-0.5">
                        {doc.file_type.toUpperCase()} · {doc.page_count} page(s) · {doc.chunk_count} chunk(s)
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await toggleWorkspaceDocument(doc.id, !doc.enabled);
                          await refreshWorkspaceDocs();
                          emitSyncEvent("kb:updated");
                        }}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                          doc.enabled
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            : "bg-[#191b22] text-[#8b909a] border-[#282b36]"
                        }`}
                      >
                        {doc.enabled ? "Enabled" : "Muted"}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteWorkspaceDocument(doc.id);
                          await refreshWorkspaceDocs();
                          emitSyncEvent("kb:updated");
                        }}
                        className="p-1.5 rounded-lg text-[#8b909a] hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                        title="Delete document and chunks"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
