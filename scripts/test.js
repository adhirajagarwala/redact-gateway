import assert from "node:assert/strict";
import test from "node:test";
import { analyzeText, redactText } from "../src/redact.js";

test("analyzeText detects common PII", () => {
  const findings = analyzeText("Email jane@example.com or call 312-555-1212.");
  assert.equal(findings.length, 2);
  assert.equal(findings[0].type, "email");
  assert.equal(findings[1].type, "phone");
});

test("redactText masks values by default", () => {
  const result = redactText("SSN 123-45-6789 and card 4111 1111 1111 1111");
  assert.ok(result.redacted.includes("[REDACTED_SSN]"));
  assert.ok(result.redacted.includes("[REDACTED_CARD]"));
});

test("redactText supports hash mode", () => {
  const result = redactText("reach me at jane@example.com", { email: "hash" });
  assert.ok(result.redacted.includes("[EMAIL:"));
});
