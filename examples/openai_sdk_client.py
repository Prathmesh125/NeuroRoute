"""Minimal Python client for NeuroRoute's OpenAI-compatible /v1/chat/completions gateway."""

import os
import httpx

BASE_URL = os.getenv("NEUROROUTE_URL", "http://localhost:8000")
GATEWAY_KEY = os.getenv("NEUROROUTE_GATEWAY_KEY", "")


def main() -> None:
    headers = {"Content-Type": "application/json"}
    if GATEWAY_KEY:
        headers["Authorization"] = f"Bearer {GATEWAY_KEY}"

    payload = {
        "model": "neuroroute-auto",
        "messages": [
            {"role": "user", "content": "Explain why a circuit breaker protects an LLM router in 2 sentences."}
        ],
        "stream": False,
    }

    with httpx.Client(timeout=30.0) as client:
        res = client.post(f"{BASE_URL}/v1/chat/completions", headers=headers, json=payload)
        res.raise_for_status()
        data = res.json()
        print("Model selected:", data.get("model"))
        print("Answer:", data["choices"][0]["message"]["content"])


if __name__ == "__main__":
    main()
