# PRD: Redact Gateway

**Status:** Draft  
**Last Updated:** 2026-04-20  
**Estimated MVP:** 6 weeks, 1–2 engineers

---

## Product Summary

Redact Gateway is an HTTP proxy that sits between applications and any upstream LLM or API provider. It inspects outbound request payloads, detects PII and sensitive entities, applies configurable protection policies, forwards the sanitized payload upstream, and writes an auditable record of every decision.

---

## Problem Statement

Organizations increasingly want to use third-party AI APIs for customer support, internal search, contract review, and analytics — but sensitive data routinely appears in prompts, documents, and logs. Application teams should not need to rebuild privacy logic in every service.

Without a centralized gateway:

- Redaction implementations are inconsistent across services
- Prompt leakage creates compliance exposure (HIPAA, GDPR, SOC 2)
- Security teams have no observability into what data left the boundary
- AI adoption slows because security reviews block individual integrations

---

## Goals

| Goal | Target | Measurement |
|---|---|---|
| Centralize redaction enforcement | All AI traffic flows through gateway | Traffic coverage % |
| Achieve high detection accuracy | Precision > 92%, Recall > 88% on PII test corpus | Evaluated on 1,000-sample labeled dataset |
| Keep latency acceptable | p99 < 80ms added latency per request | Prometheus histogram |
| Provide auditable evidence | 100% of requests have an audit record | Audit log coverage check |
| Reduce integration time | New AI feature deployable without custom privacy middleware | Qualitative + time-to-integrate metric |

---

## Non-Goals

- Becoming a full SIEM or log aggregation platform
- Replacing all enterprise DLP tooling (Symantec, Forcepoint, etc.)
- Guaranteeing perfect entity detection in all languages and domains
- Providing content moderation or toxicity filtering

---

## Target Users

- **Platform and security engineers** deploying AI features in regulated industries
- **AI product teams** inside companies with compliance requirements
- **Startups** that want enterprise-ready trust controls without building them from scratch
- **Consultancies** deploying AI tools into client environments

---

## Primary Jobs To Be Done

- "Before sending prompts to a model, sanitize sensitive fields automatically and consistently."
- "Give compliance and legal teams proof that protected data was handled according to policy."
- "Let product engineers keep shipping AI features without hand-writing custom privacy middleware."

---

## Core Use Cases

### Use Case 1: PII Redaction for LLM Proxy

**Trigger:** Application sends a `POST /v1/chat/completions` request through the gateway.

**Flow:**
1. Gateway authenticates the caller (API key or mTLS).
2. Policy resolved for the route + caller combination.
3. Payload parser extracts text content from the JSON body (handles nested message arrays).
4. Detection engine flags entity spans: emails, names, phone numbers, SSNs, etc.
5. Rule engine applies per-entity actions: redact → replace with `[EMAIL]`, hash → SHA-256 prefix, tokenize → `tok_abc123` (stored in vault), block → reject request.
6. Sanitized payload forwarded to configured upstream.
7. Audit record written asynchronously: original spans, actions taken, policy version, request ID.

**Acceptance Criteria:**
- Given a request containing an email address, the proxy must replace it with `[EMAIL]` before forwarding.
- The original payload must never be written to disk or logs in any unredacted form.
- If `action=block` is triggered for any entity in the request, the proxy must return HTTP 403 with a reason code and must not forward the request.
- Audit record must be written within 500ms of request completion regardless of upstream response time.
- Dry-run mode must process and log the full detection result but forward the original unmodified payload.

---

### Use Case 2: Reversible Tokenization

**Trigger:** Policy specifies `action=tokenize, reversible=true` for an entity type.

**Flow:**
1. Detected entity value is encrypted and stored in the token vault.
2. A deterministic token `tok_<sha_prefix>` replaces the value in the forwarded payload.
3. Authorized services can call `POST /vault/detokenize` with the token to recover the original value.
4. Vault entries expire per configured TTL (default: 90 days).

**Acceptance Criteria:**
- The same input value within the same tenant must always produce the same token (deterministic).
- Vault entries must be encrypted at rest using AES-256-GCM with per-tenant keys.
- Detokenization endpoint must require a separate high-privilege API key, not the standard proxy key.
- Vault entries must be queryable by request ID for compliance audit purposes.
- Vault entries must be hard-deletable by an admin via the API.

---

### Use Case 3: Policy Dry-Run Before Deployment

**Trigger:** Engineer or admin sets `dry_run: true` in config or sends `X-Redact-Dry-Run: true` header.

**Flow:**
1. Full detection and policy evaluation runs normally.
2. Original payload is forwarded upstream unmodified.
3. Audit record includes what would have been redacted, with a `dry_run: true` flag.
4. Admin UI shows a side-by-side diff of original vs. what the policy would produce.

**Acceptance Criteria:**
- Dry-run mode must not modify the forwarded payload under any circumstances.
- Audit records in dry-run mode must be visually differentiated in the admin UI.
- Side-by-side diff must highlight each detected entity with its proposed action and confidence score.

---

### Use Case 4: Security Admin Reviews Audit Log

**Trigger:** Compliance officer or security admin opens the audit dashboard.

**Requirements:**
- Searchable by: date range, entity type, route, caller ID, policy version, action taken
- Each audit record must show: request ID, timestamp, route, detected entities (type + span + action), policy version, dry-run flag
- Export to CSV or JSON for compliance reporting
- Records retained for configurable duration (default: 90 days); hard delete available

**Acceptance Criteria:**
- Audit search must return results within 2 seconds for queries spanning up to 30 days.
- Filtered export must complete within 30 seconds for up to 100,000 records.
- Audit records must never contain original sensitive values — only entity type, span position, and the action applied.

---

## API Endpoints

### Proxy Routes

```
POST  /proxy/{provider}/*
  Auth:    API key (X-Redact-Key header) or mTLS client cert
  Body:    Upstream request payload (pass-through, post-redaction)
  Returns: Upstream response (pass-through)
  Headers: X-Redact-Request-ID, X-Redact-Entities-Detected (count)
  Notes:   Supports /proxy/openai/*, /proxy/anthropic/*, /proxy/generic/*
```

### Vault

```
POST  /vault/detokenize
  Auth:    High-privilege admin API key (separate from proxy key)
  Body:    { "tokens": ["tok_abc123", "tok_def456"] }
  Returns: { "values": { "tok_abc123": "original@email.com" } }

DELETE /vault/entries/:request_id
  Auth:    Admin API key
  Effect:  Hard deletes all vault entries for the given request ID
```

### Audit

```
GET   /audit/requests
  Auth:    Admin session or read-only audit API key
  Query:   ?from=&to=&entity_type=&action=&route=&page=&limit=
  Returns: Paginated audit records

GET   /audit/requests/:request_id
  Auth:    Admin session
  Returns: Full audit record with entity spans

GET   /audit/export
  Auth:    Admin session
  Query:   Same filters as /audit/requests
  Returns: application/json or text/csv (Accept header)
```

### Admin / Policy

```
GET   /admin/policies
  Auth:    Admin session
  Returns: All active policies with version history

PUT   /admin/policies/:id
  Auth:    Admin session
  Body:    Policy definition (JSON)
  Returns: Updated policy with new version number

GET   /admin/health
  Returns: { "status": "ok", "latency_p99_ms": 42, "vault_entries": 18500 }
```

---

## Data Model

```sql
CREATE TABLE tenants (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL UNIQUE,
  vault_key_enc TEXT NOT NULL,    -- encrypted AES-256 key, encrypted with master key
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE api_keys (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  key_hash      TEXT NOT NULL UNIQUE,   -- bcrypt hash, never store plaintext
  privilege     TEXT NOT NULL CHECK (privilege IN ('proxy', 'admin', 'audit')),
  label         TEXT,
  expires_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at    TIMESTAMPTZ
);

CREATE TABLE policies (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id),
  version        INT NOT NULL DEFAULT 1,
  name           TEXT NOT NULL,
  scope          JSONB NOT NULL DEFAULT '{}',  -- route, app, team, caller filters
  rules          JSONB NOT NULL,               -- array of {entity, action, options}
  active         BOOLEAN NOT NULL DEFAULT true,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_records (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id      UUID NOT NULL REFERENCES tenants(id),
  request_id     TEXT NOT NULL UNIQUE,
  route          TEXT NOT NULL,
  caller_id      UUID REFERENCES api_keys(id),
  policy_id      UUID REFERENCES policies(id),
  entities       JSONB NOT NULL,   -- [{type, span_start, span_end, action, confidence}]
  entity_count   INT NOT NULL DEFAULT 0,
  dry_run        BOOLEAN NOT NULL DEFAULT false,
  blocked        BOOLEAN NOT NULL DEFAULT false,
  latency_ms     INT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_tenant_created ON audit_records (tenant_id, created_at DESC);
CREATE INDEX idx_audit_request_id ON audit_records (request_id);

CREATE TABLE vault_entries (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id     UUID NOT NULL REFERENCES tenants(id),
  token         TEXT NOT NULL UNIQUE,      -- tok_<deterministic prefix>
  request_id    TEXT NOT NULL,
  entity_type   TEXT NOT NULL,
  value_enc     TEXT NOT NULL,             -- AES-256-GCM encrypted original value
  expires_at    TIMESTAMPTZ NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at    TIMESTAMPTZ
);
CREATE INDEX idx_vault_token ON vault_entries (token) WHERE deleted_at IS NULL;
CREATE INDEX idx_vault_request ON vault_entries (request_id);
```

---

## System Architecture

### Request Pipeline

```
Application
  → POST /proxy/openai/v1/chat/completions
  → API key authentication (< 5ms, Redis cache)
  → Policy resolution (route + caller → policy rules)
  → Payload parsing (JSON → text spans)
  → Detection engine (rule-based + optional ML model)
  → Rule engine (apply actions per entity type)
  → Forward sanitized payload to upstream
  → Stream or buffer upstream response
  → Return response to caller
  → [async] Write audit record to Postgres
```

### Detection Engine

Two-stage approach:
1. **Rule-based (fast path):** Regex + pattern matching for email, phone, SSN, credit card. Runs in microseconds. High precision on structured formats.
2. **ML-based (configurable):** Spacy NER or equivalent for PERSON_NAME, ORG_NAME, LOCATION. Runs as a sidecar process. Toggle per policy.

### Vault

- Token is `tok_` + first 8 chars of `HMAC-SHA256(tenant_salt, original_value)` — deterministic per tenant
- Original value encrypted with per-tenant AES-256-GCM key
- Master key stored in environment variable or external KMS (AWS KMS / GCP KMS in production)

---

## Auth and Security

- **Proxy callers:** API key passed in `X-Redact-Key` header; key stored as bcrypt hash in DB; cached in Redis for 60s
- **Admin UI:** Session-based auth (email/password + TOTP, or SSO via SAML/OIDC for enterprise)
- **Detokenization:** Separate `admin`-privilege API key required; all calls logged
- **Vault encryption:** Per-tenant AES-256-GCM; master key never written to DB
- **Audit log immutability:** `audit_records` has no UPDATE path in application code; deletion requires explicit admin API call with reason

---

## Configuration Schema (config.yaml)

```yaml
upstream:
  providers:
    - name: openai
      base_url: https://api.openai.com/v1
      auth_passthrough_header: Authorization
    - name: anthropic
      base_url: https://api.anthropic.com
      auth_passthrough_header: x-api-key

detection:
  engines:
    - rule_based      # always enabled
    - spacy_ner       # optional, requires sidecar

vault:
  enabled: true
  default_ttl_days: 90
  encryption_key_env: VAULT_ENCRYPTION_KEY

audit:
  enabled: true
  retention_days: 90
  async_write: true

server:
  port: 8080
  timeout_ms: 30000
  dry_run: false
```

---

## Success Metrics

| Metric | Baseline | Target | Measurement |
|---|---|---|---|
| Request coverage | 0% | 100% of AI traffic through gateway | Traffic routing audit |
| PII detection precision | — | > 92% | Labeled test corpus (1,000 samples) |
| PII detection recall | — | > 88% | Same corpus |
| p99 proxy latency | — | < 80ms added | Prometheus histogram, measured over 10k requests |
| Audit record coverage | — | 100% of non-dry-run requests | Cross-reference proxy logs vs audit DB |
| Blocked request rate | — | Reported, not targeted | Dashboard metric |

---

## Risks and Mitigations

| Risk | Severity | Mitigation |
|---|---|---|
| Over-redaction degrades model output quality | High | Dry-run mode; policy simulation; entity-specific tuning |
| Under-redaction causes compliance exposure | High | Precision/recall benchmarks before deploy; monitoring on missed entity types |
| Policy complexity overwhelms admins | Medium | Pre-built industry packs; plain-language policy previews; staged rollout |
| Vault encryption key loss | Critical | KMS-backed key management in production; documented key rotation procedure |
| Detection engine adds unacceptable latency | Medium | Rule-based fast path for most common entities; ML model is opt-in |

---

## Third-Party Dependencies

| Service | Purpose | Notes |
|---|---|---|
| Go net/http + reverse proxy | Core proxy | Standard library, no external dependency |
| Open Policy Agent (OPA) | Policy evaluation | Optional; built-in DSL is default for MVP |
| Spacy (Python sidecar) | ML-based NER | Optional; gRPC interface from Go |
| PostgreSQL 15 | Audit log + vault | $5–20/month on managed hosting |
| Redis 7 | API key cache + rate limiting | Redis Cloud free tier covers MVP |
| AWS KMS / GCP KMS | Vault master key (production) | Free tier covers MVP volume |

---

## Sprint Breakdown (6 weeks, 1–2 engineers)

**Sprint 1 (Weeks 1–2):** Proxy Core
- HTTP reverse proxy with OpenAI-compatible routing
- API key authentication and policy resolution
- Rule-based detection engine (email, phone, SSN, name patterns)
- Basic redact and block actions

**Sprint 2 (Weeks 3–4):** Vault, Audit, Policy
- Reversible token vault with AES-256-GCM encryption
- Async audit log writer
- Dry-run mode with side-by-side diff
- Per-tenant policy storage and versioning

**Sprint 3 (Weeks 5–6):** Admin UI + Polish
- Admin UI: policy builder, audit log viewer, diff view
- Industry policy packs: healthcare, finance, legal
- Docker Compose and Kubernetes manifests
- Performance benchmarking (latency, throughput)
- End-to-end tests + security review

---

## Testing Requirements

- **Unit:** Detection engine rule patterns against labeled entity samples; policy resolution logic; token generation determinism
- **Integration:** Full request pipeline: inbound → detection → redaction → forwarded payload verified
- **Security:** Verify no original sensitive values appear in audit records, logs, or error messages
- **Accuracy:** Precision/recall on 1,000-sample PII test corpus before any public release
- **Performance:** p99 latency benchmark under 100 concurrent requests; target < 80ms added latency
- **Vault:** Tokenize → detokenize round-trip integrity; key rotation without data loss

---

## Open-Source Strategy

- Core proxy and policy engine under Apache 2.0 license
- Industry policy packs (healthcare, finance, legal) in a separate `redact-gateway-policies` community repo
- Enterprise hosted tier adds: SSO, centralized multi-tenant management, SLA-backed support, compliance reporting exports
