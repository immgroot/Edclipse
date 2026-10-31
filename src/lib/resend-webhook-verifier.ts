import crypto from "crypto";

export interface VerifyResendWebhookOptions {
  toleranceSeconds?: number;
  now?: number; // Optional timestamp in epoch seconds for deterministic testing
}

export interface WebhookVerificationResult {
  valid: boolean;
  reason?:
    | "MISSING_SECRET"
    | "INVALID_SECRET_FORMAT"
    | "MISSING_HEADERS"
    | "INVALID_TIMESTAMP"
    | "TIMESTAMP_EXPIRED"
    | "SIGNATURE_MISMATCH";
  svixId?: string;
  svixTimestamp?: number;
}

const DEFAULT_TOLERANCE_SECONDS = 300; // 5 minutes

/**
 * Extracts header value case-insensitively from either Fetch Headers or standard Node/Express headers record.
 */
function getHeader(
  headers: Headers | Record<string, string | string[] | undefined>,
  name: string
): string | null {
  if (typeof (headers as Headers).get === "function") {
    return (headers as Headers).get(name);
  }
  const record = headers as Record<string, string | string[] | undefined>;
  const lowerName = name.toLowerCase();
  for (const key of Object.keys(record)) {
    if (key.toLowerCase() === lowerName) {
      const val = record[key];
      if (Array.isArray(val)) return val[0] || null;
      return typeof val === "string" ? val : null;
    }
  }
  return null;
}

/**
 * Safely parses the Resend/Svix secret into raw buffer bytes.
 * Resend signing secrets are formatted as "whsec_<base64_encoded_secret>".
 */
export function parseWebhookSecret(secret: string): Buffer | null {
  if (!secret || typeof secret !== "string") return null;
  const trimmed = secret.trim();
  const rawBase64 = trimmed.startsWith("whsec_") ? trimmed.slice(6) : trimmed;
  if (!rawBase64) return null;

  try {
    const buf = Buffer.from(rawBase64, "base64");
    if (buf.length === 0) return null;
    return buf;
  } catch {
    return null;
  }
}

/**
 * Cryptographically verifies Resend (Svix) webhook signatures with byte fidelity.
 *
 * Requirements:
 * 1. Checks presence of svix-id, svix-timestamp, svix-signature headers.
 * 2. Enforces timestamp freshness within tolerance window (default 300s) to prevent replay attacks.
 * 3. Constructs signature payload: `${svix_id}.${svix_timestamp}.${raw_body}`.
 * 4. Computes HMAC-SHA256 digest using decoded base64 secret buffer.
 * 5. Compares against provided v1 signatures using constant-time equality check (timingSafeEqual).
 */
export function verifyResendWebhookSignature(
  rawBody: string | Buffer,
  headers: Headers | Record<string, string | string[] | undefined>,
  secret: string,
  options?: VerifyResendWebhookOptions
): WebhookVerificationResult {
  if (!secret || !secret.trim()) {
    return { valid: false, reason: "MISSING_SECRET" };
  }

  const secretBuffer = parseWebhookSecret(secret);
  if (!secretBuffer) {
    return { valid: false, reason: "INVALID_SECRET_FORMAT" };
  }

  const svixId = getHeader(headers, "svix-id");
  const svixTimestampStr = getHeader(headers, "svix-timestamp");
  const svixSignature = getHeader(headers, "svix-signature");

  if (!svixId || !svixTimestampStr || !svixSignature) {
    return { valid: false, reason: "MISSING_HEADERS" };
  }

  const timestampSeconds = parseInt(svixTimestampStr, 10);
  if (Number.isNaN(timestampSeconds) || timestampSeconds <= 0) {
    return { valid: false, reason: "INVALID_TIMESTAMP" };
  }

  const nowSeconds = options?.now ?? Math.floor(Date.now() / 1000);
  const tolerance = options?.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;

  if (Math.abs(nowSeconds - timestampSeconds) > tolerance) {
    return {
      valid: false,
      reason: "TIMESTAMP_EXPIRED",
      svixId,
      svixTimestamp: timestampSeconds,
    };
  }

  // Preserve raw byte fidelity for HMAC digest calculation
  const prefixBuffer = Buffer.from(`${svixId}.${svixTimestampStr}.`, "utf8");
  const rawBodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");

  const expectedSignatureBase64 = crypto
    .createHmac("sha256", secretBuffer)
    .update(prefixBuffer)
    .update(rawBodyBuffer)
    .digest("base64");

  const expectedSigBuffer = Buffer.from(expectedSignatureBase64, "utf8");

  // svix-signature can contain multiple space-delimited signatures, e.g.:
  // "v1,g0hM9SvjdWKOZ3FcMxGtuTiCcGHGdkVerMmAuWtDhPP4= v1,oldSignature..."
  const signatureParts = svixSignature.split(" ");
  let matched = false;

  for (const part of signatureParts) {
    const [version, signature] = part.split(",");
    if (version !== "v1" || !signature) continue;

    const candidateSigBuffer = Buffer.from(signature.trim(), "utf8");
    if (candidateSigBuffer.length === expectedSigBuffer.length) {
      if (crypto.timingSafeEqual(candidateSigBuffer, expectedSigBuffer)) {
        matched = true;
        break;
      }
    }
  }

  if (!matched) {
    return {
      valid: false,
      reason: "SIGNATURE_MISMATCH",
      svixId,
      svixTimestamp: timestampSeconds,
    };
  }

  return {
    valid: true,
    svixId,
    svixTimestamp: timestampSeconds,
  };
}

/**
 * Generates an authentic Svix-compatible webhook signature header set.
 * Used for hermetic unit testing, integration test harnesses, and staging simulation.
 */
export function generateResendWebhookSignature(
  rawBody: string | Buffer,
  secret: string,
  options?: {
    svixId?: string;
    timestamp?: number;
  }
): {
  "svix-id": string;
  "svix-timestamp": string;
  "svix-signature": string;
} {
  const secretBuffer = parseWebhookSecret(secret);
  if (!secretBuffer) {
    throw new Error("Cannot generate signature: invalid webhook secret format.");
  }

  const svixId = options?.svixId || `msg_${crypto.randomBytes(12).toString("hex")}`;
  const timestamp = options?.timestamp ?? Math.floor(Date.now() / 1000);
  const svixTimestampStr = String(timestamp);

  const prefixBuffer = Buffer.from(`${svixId}.${svixTimestampStr}.`, "utf8");
  const rawBodyBuffer = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, "utf8");

  const signatureBase64 = crypto
    .createHmac("sha256", secretBuffer)
    .update(prefixBuffer)
    .update(rawBodyBuffer)
    .digest("base64");

  return {
    "svix-id": svixId,
    "svix-timestamp": svixTimestampStr,
    "svix-signature": `v1,${signatureBase64}`,
  };
}
