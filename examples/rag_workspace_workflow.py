"""Example workflow: upload a Workspace KB document, run grounded RAG inference, and vote."""

import os
import httpx

BASE_URL = os.getenv("NEUROROUTE_URL", "http://localhost:8000")


def main() -> None:
    sample_policy = (
        "Section 4.2 Latency SLA: Production critical requests exceeding 60 seconds "
        "or 30,000 tokens are automatically terminated by runtime guardrails."
    ).encode("utf-8")

    with httpx.Client(timeout=30.0) as client:
        upload = client.post(
            f"{BASE_URL}/api/v1/documents/workspace/upload",
            files={"file": ("sla_policy.txt", sample_policy, "text/plain")},
        )
        upload.raise_for_status()
        doc_id = upload.json()["document"]["id"]
        print("Uploaded document:", doc_id)

        infer = client.post(
            f"{BASE_URL}/api/v1/requests",
            json={
                "prompt": "According to Section 4.2 of the SLA policy, what happens if a request exceeds 60 seconds?",
                "constraints": {"use_workspace_docs": True},
            },
        )
        infer.raise_for_status()
        result = infer.json()
        print("Answer:", result["final_answer"])

        feedback = client.post(
            f"{BASE_URL}/api/v1/executions/{result['execution_id']}/feedback",
            json={"rating": 1, "comment": "Accurate policy citation"},
        )
        feedback.raise_for_status()
        print("Bandit updated reward:", feedback.json()["reward"])


if __name__ == "__main__":
    main()
