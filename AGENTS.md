# AGENTS.md

## Git Identity — Non-Negotiable

Every commit and push in this repo must be authored as:
  Name:  Adhiraj Agarwala
  Email: adhirajagarwala2007@gmail.com

Before the first commit in any session, run:
  git config user.name "Adhiraj Agarwala"
  git config user.email "adhirajagarwala2007@gmail.com"

Rules:
- Never commit unless git config user.name is exactly Adhiraj Agarwala.
- Never commit unless git config user.email is exactly adhirajagarwala2007@gmail.com.
- Never add Co-Authored-By lines.
- Never add Signed-off-by lines.
- Never add AI/tool/assistant contributor metadata.
- The commit author must be always and only Adhiraj Agarwala.

## Project

This repository is Redact Gateway: a privacy-aware proxy that sanitizes PII from
prompts before forwarding to upstream LLM APIs.

## Core Rules

1. Never log or store raw (un-redacted) request content.
2. Label synthetic PII test data clearly as synthetic.
3. Every redaction pattern must have tests covering both hit and miss cases.
4. Do not introduce external network dependencies in tests.
5. Be conservative: prefer over-redaction to under-redaction.
