# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.0.x` / `main` | ✅ Supported |
| Pre-1.0 prototypes | ❌ Unsupported |

---

## Defense-in-Depth Architecture

NeuroRoute AI enforces strict runtime and repository security boundaries:

1. **Zero-Leak PII & Secret Firewall (`backend/app/security/pii_firewall.py`):** Redacts API keys, private key blocks, JWTs, database credentials, SSNs, Luhn-valid payment cards, emails, and phone numbers before outbound LLM calls or trace persistence (configurable strict-block mode via `/api/v1/system/settings`).
2. **Isolated Python Sandbox (`backend/app/tools/python_executor.py`):** Executes untrusted generated Python in an isolated (`python -I`) subprocess with strict timeout ceilings (`PYTHON_EXECUTION_TIMEOUT`) and AST/builtin allowlist enforcement.
3. **Gateway Authentication & CORS:** Supports Bearer token enforcement on `/v1/chat/completions` via `NEUROROUTE_GATEWAY_KEY` and strict origin allowlisting via `CORS_ORIGINS`.
4. **Budget & Execution Ceilings:** Enforces `MAX_EXECUTION_TIME`, `MAX_MODEL_CALLS`, `MAX_TOOL_CALLS`, `MAX_ESCALATIONS`, `MAX_TOKEN_BUDGET`, and `MAX_REQUEST_COST` in database-backed runtime governance settings.
5. **Credential Hygiene:** `.env*` files and local `*.db*` files are excluded from version control (`.gitignore`) and container contexts (`.dockerignore`).

---

## Reporting a Vulnerability

Please **do not** disclose security vulnerabilities in public GitHub issues.

Report suspected vulnerabilities privately to the repository maintainer via GitHub Security Advisories (`https://github.com/Prathmesh125/NeuroRoute/security/advisories/new`) or direct maintainer contact, including:
- Affected component or endpoint
- Reproduction steps or proof-of-concept
- Potential impact (e.g., sandbox escape, secret leak, auth bypass)

We aim to acknowledge reports within **48 hours** and provide a remediation timeline once validated.
