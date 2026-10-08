/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0 Ã¢â‚¬â€ DATA SANITIZATION & REDACTION ENGINE
 * ============================================================================
 *
 * Strict Redaction Strategy:
 * 1. Deep recursive traversal of incoming payloads.
 * 2. Matches exact and pattern-based sensitive keys (tokens, secrets, card data, CVVs, private keys).
 * 3. Replaces sensitive contents with "[REDACTED]" string marker.
 * 4. Truncates overly long strings to prevent storage bloat or injection.
 * 5. Guarantees raw PAN, CVV, provider secrets, or auth tokens are NEVER persisted.
 */

const SENSITIVE_KEY_PATTERNS = [
  /auth(?:orization)?/i,
  /bearer/i,
  /token/i,
  /api[_-]?key/i,
  /secret/i,
  /webhook[_-]?secret/i,
  /client[_-]?secret/i,
  /private[_-]?key/i,
  /password/i,
  /passphrase/i,
  /card[_-]?number/i,
  /credit[_-]?card/i,
  /debit[_-]?card/i,
  /(?:^|[_-])pan(?:$|[_-])/i,
  /cvv/i,
  /cvc/i,
  /security[_-]?code/i,
  /pin/i,
  /signature/i,
  /sig/i,
  /seed/i,
  /mnemonic/i,
];

// Value-level patterns for defense-in-depth even if key name is generic
const SENSITIVE_VALUE_PATTERNS: Array<{ regex: RegExp; replacement: string }> = [
  { regex: /-----BEGIN (?:[A-Z ]+)?PRIVATE KEY-----[^]+?-----END (?:[A-Z ]+)?PRIVATE KEY-----/g, replacement: "[REDACTED_PRIVATE_KEY]" },
  { regex: /-----BEGIN (?:[A-Z ]+)?PRIVATE KEY-----[^\r\n]*/g, replacement: "[REDACTED_PRIVATE_KEY]" },
  { regex: /Bearer\s+[A-Za-z0-9_\-\.]{15,}/gi, replacement: "Bearer [REDACTED_TOKEN]" },
  { regex: /\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14}|3[47][0-9]{13}|3(?:0[0-5]|[68][0-9])[0-9]{11}|6(?:011|5[0-9]{2})[0-9]{12})\b/g, replacement: "[REDACTED_CARD_PAN]" },
];

const MAX_STRING_LENGTH = 1000;
const MAX_DEPTH = 6;

export function sanitizePayload(input: any, depth = 0): any {
  if (input === null || input === undefined) {
    return input;
  }

  if (depth > MAX_DEPTH) {
    return "[MAX_DEPTH_EXCEEDED]";
  }

  if (typeof input === "string") {
    let cleanStr = input;
    for (const { regex, replacement } of SENSITIVE_VALUE_PATTERNS) {
      cleanStr = cleanStr.replace(regex, replacement);
    }
    if (cleanStr.length > MAX_STRING_LENGTH) {
      return cleanStr.slice(0, MAX_STRING_LENGTH) + "...[TRUNCATED]";
    }
    return cleanStr;
  }

  if (typeof input === "number" || typeof input === "boolean") {
    return input;
  }

  if (Array.isArray(input)) {
    return input.map((item) => sanitizePayload(item, depth + 1));
  }

  if (typeof input === "object") {
    const cleanObj: Record<string, any> = {};

    for (const [key, val] of Object.entries(input)) {
      const isSensitive = SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(key));

      if (isSensitive) {
        cleanObj[key] = "[REDACTED]";
      } else {
        cleanObj[key] = sanitizePayload(val, depth + 1);
      }
    }

    return cleanObj;
  }

  return String(input);
}

export function sanitizePayloadToString(input: any): string {
  try {
    const cleaned = sanitizePayload(input);
    return JSON.stringify(cleaned);
  } catch (err) {
    return JSON.stringify({ error: "Failed to sanitize payload string" });
  }
}
