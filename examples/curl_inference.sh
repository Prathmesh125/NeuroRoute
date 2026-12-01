#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${NEUROROUTE_URL:-http://localhost:8000}"

echo "1) Health check:"
curl -fsS "${BASE_URL}/api/v1/health" | python3 -m json.tool

echo -e "\n2) Adaptive inference request (AST math offload):"
curl -fsS -X POST "${BASE_URL}/api/v1/requests" \
  -H "Content-Type: application/json" \
  -d '{
    "prompt": "Calculate the compound interest on 100000 at 8% annual rate for 3 years.",
    "constraints": { "routing_mode": "auto" }
  }' | python3 -m json.tool

echo -e "\n3) Analytics summary:"
curl -fsS "${BASE_URL}/api/v1/analytics/summary" | python3 -m json.tool
