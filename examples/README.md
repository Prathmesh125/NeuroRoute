# NeuroRoute AI — Examples

Runnable integration snippets demonstrating NeuroRoute's REST API, SSE streaming, OpenAI-compatible gateway, and persistent Workspace Knowledge Base workflow.

## Prerequisites
Start the backend locally on `http://localhost:8000` (see root [README.md](../README.md)), or export `NEUROROUTE_URL` to point at your deployed backend.

## Included Examples

- [`curl_inference.sh`](curl_inference.sh) — Health check, adaptive inference request, SSE streaming, and analytics query via `curl`.
- [`openai_sdk_client.py`](openai_sdk_client.py) — Drop-in `/v1/chat/completions` client targeting NeuroRoute with `auto` or explicit tier routing.
- [`rag_workspace_workflow.py`](rag_workspace_workflow.py) — Upload a policy document to the persistent Workspace KB, query against it, and record `+1` human feedback.
