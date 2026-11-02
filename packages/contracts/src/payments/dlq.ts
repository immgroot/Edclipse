/**
 * Edclipse Contracts — Payment Dead-Letter Queue (DLQ)
 * Canonical types and DTOs for payment retry scheduling, quarantine alerts,
 * and manual exception remediation shared between web and desktop.
 */

export type DeadLetterJobType =
  | "WEBHOOK_FULFILLMENT"
  | "ASYNC_PROVISIONING"
  | "RECONCILIATION_SYNC";

export const ALL_DEAD_LETTER_JOB_TYPES: readonly DeadLetterJobType[] = [
  "WEBHOOK_FULFILLMENT",
  "ASYNC_PROVISIONING",
  "RECONCILIATION_SYNC",
] as const;

export type DeadLetterJobState =
  | "PENDING"
  | "PROCESSING"
  | "RETRYING"
  | "EXHAUSTED_QUARANTINED"
  | "RESOLVED"
  | "DISCARDED";

export const ALL_DEAD_LETTER_JOB_STATES: readonly DeadLetterJobState[] = [
  "PENDING",
  "PROCESSING",
  "RETRYING",
  "EXHAUSTED_QUARANTINED",
  "RESOLVED",
  "DISCARDED",
] as const;

export type DeadLetterErrorCategory =
  | "TRANSIENT_INFRASTRUCTURE"
  | "CONCURRENCY_CONFLICT"
  | "BUSINESS_REJECTION"
  | "UPSTREAM_PROVIDER";

export const ALL_DEAD_LETTER_ERROR_CATEGORIES: readonly DeadLetterErrorCategory[] = [
  "TRANSIENT_INFRASTRUCTURE",
  "CONCURRENCY_CONFLICT",
  "BUSINESS_REJECTION",
  "UPSTREAM_PROVIDER",
] as const;

/**
 * Strictly allowlisted DLQ execution payload.
 * Forbidden: API keys, raw provider headers, unredacted card data, plain addresses, stack traces.
 * Invariant: Every field must be a flat primitive string (zero nested objects/arrays).
 */
export interface AllowlistedDLQPayload {
  orderId: string;
  paymentAttemptId: string;
  provider: string;
  providerPaymentId: string;
  eventType: string;
  verifiedAt: string; // ISO 8601 string of authentic signature validation
  idempotencyKey: string;
  amountMinor: string; // Decimal string minor units
  currency: string;
  paymentProofHmac?: string; // Optional HMAC digest of verified payload
}

/**
 * Sanitized diagnostic metadata for operational observability without PII or credentials.
 */
export interface SanitizedDiagnosticMetadata {
  workerId?: string;
  durationMs?: number;
  retryCount?: number;
  httpStatus?: number;
  sanitizedDetails?: string;
  timestamp: string;
}

export interface PaymentDeadLetterJobDTO {
  id: string;
  jobType: DeadLetterJobType;
  provider: string;
  orderId: string | null;
  orderNumber?: string | null;
  orderAmountMinor?: number | null;
  orderCurrency?: string | null;
  paymentAttemptId: string | null;
  webhookEventId: string | null;
  state: DeadLetterJobState;
  attempts: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  lastAttemptAt: string | null;
  errorCode: string | null;
  errorCategory: DeadLetterErrorCategory | null;
  lastError: string | null;
  diagnosticMetadata?: SanitizedDiagnosticMetadata | null;
  resolvedByUserId: string | null;
  resolvedAt: string | null;
  resolutionNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DLQFilterParams {
  state?: DeadLetterJobState | "ALL";
  category?: DeadLetterErrorCategory | string;
  provider?: string;
  jobType?: DeadLetterJobType;
  search?: string;
  page?: number;
  limit?: number;
}

export interface DLQSummaryDTO {
  totalJobs: number;
  pendingCount: number;
  retryingCount: number;
  quarantinedCount: number;
  resolvedCount: number;
  discardedCount: number;
}

export interface DLQListResponseDTO {
  success: boolean;
  summary: DLQSummaryDTO;
  jobs: PaymentDeadLetterJobDTO[];
  totalCount: number;
  page: number;
  limit: number;
  totalPages: number;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
  error?: string;
  code?: string;
}

export interface DLQRetryRequestDTO {
  jobId: string;
  forceImmediate: boolean;
}

export interface DLQResolutionRequestDTO {
  jobId: string;
  action: "RESOLVE_AS_FULFILLED" | "DISCARD";
  resolutionNotes: string;
}

// ==============================================================================
// DLQ MATHEMATICAL & SECURITY VALIDATION HELPERS
// ==============================================================================

/**
 * Calculates exponential backoff delay with bounded hard ceiling.
 * Formula: min(baseDelaySec * 2^(attempt - 1), maxDelaySec)
 * Default base: 30s, default cap: 7200s (2 hours).
 */
export function calculateDLQRetryDelaySeconds(
  attempt: number,
  baseDelaySec: number = 30,
  maxDelaySec: number = 7200
): number {
  if (attempt <= 0) return 0;
  const exponent = Math.pow(2, attempt - 1);
  const nominal = baseDelaySec * exponent;
  return Math.min(nominal, maxDelaySec);
}

const APPROVED_PAYLOAD_KEYS = new Set([
  "orderId",
  "paymentAttemptId",
  "provider",
  "providerPaymentId",
  "eventType",
  "verifiedAt",
  "idempotencyKey",
  "amountMinor",
  "currency",
  "paymentProofHmac",
]);

const APPROVED_PROVIDERS = new Set([
  "SAFEPAY",
  "NOWPAYMENTS",
  "TELEGRAM",
  "EDCLIPSE_WALLET",
  "MANUAL_BANK_TRANSFER",
]);

const APPROVED_CURRENCIES = new Set(["USD", "PKR", "INR", "XTR"]);

/**
 * Verifies that a candidate DLQ payload conforms strictly to allowlist
 * with zero unexpected keys, zero nested objects/arrays, and valid field formats.
 */
export function validateAllowlistedDLQPayload(payload: unknown): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, errors: ["Payload must be a non-null flat object"] };
  }

  const p = payload as Record<string, unknown>;
  const keys = Object.keys(p);

  // 1. Strict Allowlist of Top-Level Keys
  for (const key of keys) {
    if (!APPROVED_PAYLOAD_KEYS.has(key)) {
      errors.push(`Disallowed unexpected key in DLQ payload: '${key}'`);
    }
  }

  // 2. Required Fields Presence & Primitive Type Check (No Nested Objects or Arrays)
  const requiredKeys = [
    "orderId",
    "paymentAttemptId",
    "provider",
    "providerPaymentId",
    "eventType",
    "verifiedAt",
    "idempotencyKey",
    "amountMinor",
    "currency",
  ];

  for (const field of requiredKeys) {
    const val = p[field];
    if (val === undefined || val === null) {
      errors.push(`Missing required field: '${field}'`);
      continue;
    }
    if (typeof val !== "string") {
      errors.push(
        `Field '${field}' must be a primitive string, got ${typeof val}`
      );
      continue;
    }
    if (val.trim().length === 0) {
      errors.push(`Field '${field}' must not be empty`);
    }
  }

  // 3. String Length & Format Validations
  if (typeof p.orderId === "string" && p.orderId.length > 128) {
    errors.push("Field 'orderId' exceeds max length of 128 chars");
  }

  if (typeof p.paymentAttemptId === "string" && p.paymentAttemptId.length > 128) {
    errors.push("Field 'paymentAttemptId' exceeds max length of 128 chars");
  }

  if (typeof p.provider === "string" && !APPROVED_PROVIDERS.has(p.provider.toUpperCase())) {
    errors.push(`Invalid provider '${p.provider}'. Must be one of: ${Array.from(APPROVED_PROVIDERS).join(", ")}`);
  }

  if (typeof p.currency === "string" && !APPROVED_CURRENCIES.has(p.currency.toUpperCase())) {
    errors.push(`Invalid currency '${p.currency}'. Must be one of: ${Array.from(APPROVED_CURRENCIES).join(", ")}`);
  }

  if (typeof p.amountMinor === "string") {
    if (!/^\d+$/.test(p.amountMinor)) {
      errors.push("Field 'amountMinor' must be a numeric integer string");
    } else {
      const amountBig = BigInt(p.amountMinor);
      if (amountBig <= 0n) {
        errors.push("Field 'amountMinor' must be strictly positive (> 0)");
      }
    }
  }

  if (typeof p.verifiedAt === "string") {
    const timestamp = Date.parse(p.verifiedAt);
    if (isNaN(timestamp)) {
      errors.push("Field 'verifiedAt' must be a valid ISO 8601 timestamp string");
    }
  }

  if (p.paymentProofHmac !== undefined && p.paymentProofHmac !== null) {
    if (typeof p.paymentProofHmac !== "string") {
      errors.push("Field 'paymentProofHmac' must be a string");
    } else if (p.paymentProofHmac.length > 255) {
      errors.push("Field 'paymentProofHmac' exceeds max length of 255 chars");
    }
  }

  // 4. Forbidden Keywords & Secret Scan
  const forbiddenPatterns = [
    "secret",
    "token",
    "key",
    "password",
    "authorization",
    "cookie",
    "card",
    "cvv",
    "pan",
    "ssn",
    "stack",
    "trace",
    "__proto__",
    "constructor",
  ];

  for (const key of keys) {
    const lowerKey = key.toLowerCase();
    if (lowerKey === "paymentproofhmac" || lowerKey === "idempotencykey") {
      continue;
    }
    for (const pattern of forbiddenPatterns) {
      if (lowerKey.includes(pattern)) {
        errors.push(`Payload contains forbidden security key: '${key}'`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Validates diagnostic metadata ensuring only allowlisted fields and zero PII.
 */
export function validateSanitizedDiagnosticMetadata(metadata: unknown): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata)) {
    return { valid: false, errors: ["Diagnostic metadata must be a non-null flat object"] };
  }

  const m = metadata as Record<string, unknown>;
  const allowedMetaKeys = new Set([
    "workerId",
    "durationMs",
    "retryCount",
    "httpStatus",
    "sanitizedDetails",
    "timestamp",
  ]);

  for (const key of Object.keys(m)) {
    if (!allowedMetaKeys.has(key)) {
      errors.push(`Disallowed diagnostic metadata key: '${key}'`);
    }
  }

  if (m.workerId !== undefined && typeof m.workerId !== "string") {
    errors.push("Metadata 'workerId' must be a string");
  }

  if (m.durationMs !== undefined && (typeof m.durationMs !== "number" || m.durationMs < 0)) {
    errors.push("Metadata 'durationMs' must be a non-negative number");
  }

  if (m.retryCount !== undefined && (typeof m.retryCount !== "number" || m.retryCount < 0)) {
    errors.push("Metadata 'retryCount' must be a non-negative number");
  }

  if (m.httpStatus !== undefined && (typeof m.httpStatus !== "number" || m.httpStatus < 100 || m.httpStatus > 599)) {
    errors.push("Metadata 'httpStatus' must be a valid HTTP status code (100-599)");
  }

  if (m.sanitizedDetails !== undefined) {
    if (typeof m.sanitizedDetails !== "string") {
      errors.push("Metadata 'sanitizedDetails' must be a string");
    } else if (m.sanitizedDetails.length > 500) {
      errors.push("Metadata 'sanitizedDetails' exceeds max length of 500 chars");
    }
  }

  return { valid: errors.length === 0, errors };
}
