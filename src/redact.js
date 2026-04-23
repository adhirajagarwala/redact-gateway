const PATTERNS = [
  { key: "email", label: "EMAIL", regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi },
  { key: "phone", label: "PHONE", regex: /\b(?:\+?1[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?){2}\d{4}\b/g },
  { key: "ssn", label: "SSN", regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  { key: "creditCard", label: "CARD", regex: /\b(?:\d[ -]*?){13,16}\b/g }
];

export function analyzeText(text) {
  const findings = [];

  for (const pattern of PATTERNS) {
    const matches = [...text.matchAll(pattern.regex)];
    for (const match of matches) {
      findings.push({
        type: pattern.key,
        label: pattern.label,
        value: match[0],
        index: match.index ?? 0
      });
    }
  }

  return findings.sort((left, right) => left.index - right.index);
}

export function redactText(text, policy = {}) {
  const findings = analyzeText(text);
  let redacted = text;

  for (const finding of findings) {
    const mode = policy[finding.type] || "mask";
    const replacement =
      mode === "drop"
        ? ""
        : mode === "hash"
          ? `[${finding.label}:${Buffer.from(finding.value).toString("base64").slice(0, 8)}]`
          : `[REDACTED_${finding.label}]`;
    redacted = redacted.replaceAll(finding.value, replacement);
  }

  return {
    original: text,
    redacted,
    findings
  };
}
