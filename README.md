# Redact Gateway

> A privacy-first proxy that strips, masks, and audits sensitive data before it reaches LLMs or third-party APIs.

[![License: Apache 2.0](https://img.shields.io/badge/License-Apache%202.0-blue.svg)](LICENSE)
[![Go](https://img.shields.io/badge/Go-1.22+-00ADD8)](https://golang.org)
[![Docker](https://img.shields.io/badge/Docker-ready-2496ED)](https://hub.docker.com)
[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

Redact Gateway sits between your application and any upstream model provider. It intercepts outbound requests, detects PII and sensitive entities, applies configurable redaction rules, and writes an auditable record of every decision — before a single token leaves your network boundary.

---

## The Problem

Teams want to use AI for customer support, internal search, contract review, and analytics — but sending raw prompts upstream means leaking emails, billing IDs, medical terms, and personal details. Rebuilding redaction logic in every service is slow, inconsistent, and untestable.

Redact Gateway centralizes that enforcement in one auditable, policy-driven layer.

---

## Features

- **HTTP proxy** — drop-in between your app and any LLM or API endpoint
- **PII detection** — names, emails, phone numbers, SSNs, addresses, billing IDs, and custom entity types
- **Policy engine** — per-route rules: redact, hash, tokenize, replace, or block
- **Reversible token vault** — approved services can re-identify tokenized values
- **Audit log** — before-and-after diff per request with timestamps and policy decisions
- **Industry policy packs** — prebuilt rulesets for healthcare (HIPAA-aware), finance, legal, and HR
- **OpenAI-compatible adapter** — works as a drop-in proxy with `base_url` override
- **Dry-run mode** — test policies against live traffic without modifying payloads
- **Local test console** — paste sample payloads and see redaction results instantly

---

## Tech Stack

| Layer | Technology |
|---|---|
| Core proxy service | Go 1.22+ |
| Policy engine | Open Policy Agent (OPA) or built-in rule DSL |
| Token vault | PostgreSQL 15 |
| Cache / session store | Redis 7 |
| Admin UI | SvelteKit (or Next.js) |
| Deployment | Docker, Kubernetes, Terraform |

---

## Prerequisites

- Docker 24+ and Docker Compose, **or** Go 1.22+ for local builds
- PostgreSQL 15+ (included in `docker-compose.yml`)
- Redis 7+ (included in `docker-compose.yml`)

---

## Quick Start

```bash
# Clone
git clone https://github.com/your-org/redact-gateway.git
cd redact-gateway

# Start all services with Docker Compose
docker compose up

# Gateway is now running at http://localhost:8080
# Admin UI is at http://localhost:3000
```

### Redirect an OpenAI client through the gateway

Any SDK that accepts a `base_url` override works immediately:

```python
from openai import OpenAI

client = OpenAI(
    api_key="your-openai-key",
    base_url="http://localhost:8080/proxy/openai/v1"
)

response = client.chat.completions.create(
    model="gpt-4o",
    messages=[{"role": "user", "content": "Summarize this contract for John Smith (john@acme.com)"}]
)
# Upstream receives: "Summarize this contract for [NAME] ([EMAIL])"
```

---

## Configuration

```yaml
# config.yaml
upstream:
  providers:
    - name: openai
      base_url: https://api.openai.com/v1
      auth_header: Authorization

policies:
  default:
    - entity: EMAIL
      action: redact          # redact | hash | tokenize | replace | block
    - entity: PHONE_NUMBER
      action: hash
    - entity: SSN
      action: block
    - entity: PERSON_NAME
      action: tokenize
      reversible: true        # stores mapping in vault for authorized re-identification

vault:
  enabled: true
  encryption_key_env: VAULT_ENCRYPTION_KEY

audit:
  enabled: true
  retention_days: 90

dry_run: false                # set true to log without modifying payloads
```

---

## Example: Before and After

**Inbound prompt:**
```
Customer Sarah Johnson (sarah.j@corp.com, SSN 123-45-6789) is asking about her invoice #INV-2024-887.
```

**Outbound (after redaction):**
```
Customer [NAME] ([EMAIL], SSN [BLOCKED]) is asking about her invoice #INV-2024-887.
```

**Audit record:**
```json
{
  "request_id": "req_01hx...",
  "timestamp": "2026-04-20T10:45:00Z",
  "route": "openai/v1/chat/completions",
  "entities_detected": [
    { "type": "PERSON_NAME", "action": "redact", "span": [9, 22] },
    { "type": "EMAIL",       "action": "redact", "span": [24, 38] },
    { "type": "SSN",         "action": "block",  "span": [44, 55] }
  ],
  "policy_version": "v1.3",
  "dry_run": false
}
```

---

## Repository Structure

```
cmd/
  gateway/          # Main proxy binary entrypoint
internal/
  proxy/            # HTTP reverse proxy and request pipeline
  detection/        # PII detection engine (rules + optional ML)
  policy/           # OPA integration and built-in rule DSL
  vault/            # Reversible token store
  audit/            # Async audit log writer
  admin/            # REST API for policy and audit management
web/
  admin-ui/         # SvelteKit admin dashboard
deploy/
  docker/           # Dockerfile and docker-compose
  terraform/        # AWS / GCP infrastructure modules
  k8s/              # Kubernetes manifests
policies/
  packs/            # healthcare.yaml, finance.yaml, legal.yaml, hr.yaml
```

---

## MVP Scope

- HTTP proxy with OpenAI-compatible request handling
- PII detector for: email, phone, SSN, person name, physical address
- Configurable action policies (redact, hash, tokenize, block)
- Audit log with before/after diff
- Dry-run mode
- Local developer test console

## Roadmap

- [ ] Regional data residency routing
- [ ] Real-time DLP alerting on high-risk request patterns
- [ ] On-device / in-process redaction worker for air-gapped environments
- [ ] Risk scoring for full prompt + completion pairs
- [ ] SAML/SSO for admin access

---

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Policy packs for new industries are especially welcome.

## License

[Apache 2.0](LICENSE)

## Local Prototype

This folder now includes a lightweight local prototype:

```bash
npm test
npm run dev
```

Implemented pieces:

- `src/redact.js`: PII detection and redaction engine
- `src/server.js`: local analyze/redact API
- `IMPLEMENTATION_TRACKER.md`: progress and next steps
