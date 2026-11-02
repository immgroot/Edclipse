import crypto from "crypto";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import {
  AllowlistedDLQPayload,
  DeadLetterJobType,
  DeadLetterJobState,
  DeadLetterErrorCategory,
  SanitizedDiagnosticMetadata,
  PaymentDeadLetterJobDTO,
  DLQSummaryDTO,
  DLQFilterParams,
  DLQListResponseDTO,
  validateAllowlistedDLQPayload,
  calculateDLQRetryDelaySeconds,
  ALL_DEAD_LETTER_ERROR_CATEGORIES,
} from "@edclipse/contracts";

export interface EnqueueDLQJobParams {
  jobType: DeadLetterJobType;
  provider: string;
  orderId?: string | null;
  paymentAttemptId?: string | null;
  webhookEventId?: string | null;
  payload: AllowlistedDLQPayload;
  errorCode: string;
  errorCategory: DeadLetterErrorCategory;
  lastError: string;
  lastErrorDetails?: Record<string, unknown> | null;
  diagnosticMetadata?: SanitizedDiagnosticMetadata | null;
  maxAttempts?: number;
  client?: any;
}

/**
 * Strips potential PII, passwords, authorization tokens, card data, and stack traces.
 */
export function sanitizeDiagnosticText(text: string | null | undefined): string {
  if (!text) return "";
  let sanitized = String(text);

  // Redact potential Bearer tokens or API keys
  sanitized = sanitized.replace(/(bearer\s+)[a-zA-Z0-9_\-\.]{10,}/gi, "$1[REDACTED]");
  sanitized = sanitized.replace(/(key=|secret=|password=|token=)[^\s&]+/gi, "$1[REDACTED]");
  // Redact raw stack trace paths
  sanitized = sanitized.replace(/at\s+.*\(.*:\d+:\d+\)/g, "[STACK_TRACE_REDACTED]");
  // Redact potential 13-19 digit card numbers
  sanitized = sanitized.replace(/\b(?:\d[ -]*?){13,19}\b/g, "[CARD_REDACTED]");

  return sanitized.slice(0, 1000);
}

/**
 * Calculates exponential backoff with full jitter to prevent thundering herd on retries.
 * Returns delay in seconds: between 50% and 100% of nominal exponential delay.
 */
export function calculateJitteredBackoffSeconds(
  attempt: number,
  baseDelaySec: number = 30,
  maxDelaySec: number = 7200
): number {
  const nominal = calculateDLQRetryDelaySeconds(attempt, baseDelaySec, maxDelaySec);
  if (nominal <= 0) return 0;

  // Jitter factor between 0.5 and 1.0
  const randomFactor = 0.5 + Math.random() * 0.5;
  const jittered = Math.floor(nominal * randomFactor);
  return Math.max(1, Math.min(jittered, maxDelaySec));
}

/**
 * Enqueues a failed payment fulfillment, async provisioning, or sync operation into the Dead-Letter Queue.
 * Enforces allowlisted payload validation, structured classification, and idempotent deduplication.
 */
export async function enqueueDeadLetterJob(params: EnqueueDLQJobParams) {
  const db = params.client || prisma;

  // 1. Validate allowlisted payload contract
  const validation = validateAllowlistedDLQPayload(params.payload);
  if (!validation.valid) {
    throw {
      code: "INVALID_DLQ_PAYLOAD",
      message: `DLQ payload validation failed: ${validation.errors.join("; ")}`,
      errors: validation.errors,
    };
  }

  // 2. Validate error category
  if (!ALL_DEAD_LETTER_ERROR_CATEGORIES.includes(params.errorCategory)) {
    throw {
      code: "INVALID_ERROR_CATEGORY",
      message: `Invalid DLQ errorCategory: "${params.errorCategory}"`,
    };
  }

  // 3. Deduplication: check if an active job already exists
  const activeStates = ["PENDING", "PROCESSING", "RETRYING"];
  const orConditions: any[] = [];
  if (params.paymentAttemptId) {
    orConditions.push({ paymentAttemptId: params.paymentAttemptId });
  }
  if (params.orderId) {
    orConditions.push({ orderId: params.orderId });
  }
  if (params.webhookEventId) {
    orConditions.push({ webhookEventId: params.webhookEventId });
  }

  if (orConditions.length > 0) {
    const existingActive = await db.paymentDeadLetterJob.findFirst({
      where: {
        jobType: params.jobType,
        state: { in: activeStates },
        OR: orConditions,
      },
    });

    if (existingActive) {
      // Update existing active job rather than creating competing duplicate
      return await db.paymentDeadLetterJob.update({
        where: { id: existingActive.id },
        data: {
          errorCode: params.errorCode,
          errorCategory: params.errorCategory,
          lastError: sanitizeDiagnosticText(params.lastError),
          updatedAt: new Date(),
        },
      });
    }
  }

  // 4. Calculate initial jittered retry delay (attempt 1)
  const initialDelaySec = calculateJitteredBackoffSeconds(1);
  const nextRetryAt = new Date(Date.now() + initialDelaySec * 1000);

  const sanitizedError = sanitizeDiagnosticText(params.lastError);
  const sanitizedDetailsJson = params.lastErrorDetails
    ? JSON.stringify(params.lastErrorDetails)
    : null;
  const diagnosticMetadataJson = params.diagnosticMetadata
    ? JSON.stringify(params.diagnosticMetadata)
    : null;

  const maxAttempts = params.maxAttempts && params.maxAttempts > 0 ? params.maxAttempts : 5;

  return await db.paymentDeadLetterJob.create({
    data: {
      jobType: params.jobType,
      provider: params.provider.toUpperCase(),
      orderId: params.orderId || null,
      paymentAttemptId: params.paymentAttemptId || null,
      webhookEventId: params.webhookEventId || null,
      payloadJson: JSON.stringify(params.payload),
      state: "PENDING",
      attempts: 0,
      maxAttempts,
      backoffExponent: 2.0,
      nextRetryAt,
      errorCode: params.errorCode,
      errorCategory: params.errorCategory,
      lastError: sanitizedError,
      lastErrorDetailsJson: sanitizedDetailsJson,
      diagnosticMetadataJson,
    },
  });
}

/**
 * Manually resolves a quarantined or pending Dead-Letter Queue job by authorized staff.
 */
export async function resolveDeadLetterJob(params: {
  jobId: string;
  userId: string;
  notes: string;
  leaseDurationMs?: number;
  client?: any;
}) {
  const isNonPostgresTestMockError = (lockErr: any) =>
    process.env.NODE_ENV === "test" &&
    (String(lockErr?.message || "").includes("sqlite") ||
      String(lockErr?.message || "").includes("SQLite") ||
      String(lockErr?.message || "").includes("syntax error"));

  const executeInTx = async (tx: any) => {
    try {
      await tx.$queryRaw`SELECT id FROM "PaymentDeadLetterJob" WHERE id = ${params.jobId} FOR UPDATE`;
    } catch (lockErr: any) {
      if (!isNonPostgresTestMockError(lockErr)) {
        throw lockErr;
      }
    }

    const job = await tx.paymentDeadLetterJob.findUnique({
      where: { id: params.jobId },
    });

    if (!job) {
      throw { code: "DLQ_JOB_NOT_FOUND", message: `DLQ job "${params.jobId}" not found.` };
    }

    if (job.state === "RESOLVED") {
      return job; // Idempotent resolution
    }

    if (job.state === "DISCARDED") {
      throw {
        code: "DLQ_JOB_TERMINAL",
        message: `Cannot resolve dead-letter queue job "${params.jobId}" because it is in terminal state "DISCARDED". Terminal state transitions are prohibited.`,
      };
    }

    if (job.state === "PROCESSING" && job.lastAttemptAt) {
      const leaseDurationMs = params.leaseDurationMs || 300_000;
      const leaseExpiresAt = new Date(new Date(job.lastAttemptAt).getTime() + leaseDurationMs);
      if (new Date() < leaseExpiresAt) {
        throw {
          code: "DLQ_JOB_LEASE_ACTIVE",
          message: `Cannot resolve dead-letter queue job "${params.jobId}" while an active worker processing lease is held until ${leaseExpiresAt.toISOString()}.`,
        };
      }
    }

    const now = new Date();
    const updatedJob = await tx.paymentDeadLetterJob.update({
      where: { id: job.id },
      data: {
        state: "RESOLVED",
        resolvedByUserId: params.userId,
        resolvedAt: now,
        resolutionNotes: params.notes.trim(),
        nextRetryAt: null,
      },
    });

    await createAuditLog({
      action: "DLQ_JOB_MANUALLY_RESOLVED",
      adminId: params.userId,
      client: tx,
      metadata: {
        jobId: job.id,
        jobType: job.jobType,
        orderId: job.orderId,
        paymentAttemptId: job.paymentAttemptId,
        resolutionNotes: params.notes.trim(),
      },
    });

    return updatedJob;
  };

  if (params.client) {
    return await executeInTx(params.client);
  } else {
    return await prisma.$transaction(executeInTx);
  }
}

/**
 * Discards a Dead-Letter Queue job (e.g. fraudulent, superseded, or rejected).
 */
export async function discardDeadLetterJob(params: {
  jobId: string;
  userId: string;
  reason: string;
  leaseDurationMs?: number;
  client?: any;
}) {
  const isNonPostgresTestMockError = (lockErr: any) =>
    process.env.NODE_ENV === "test" &&
    (String(lockErr?.message || "").includes("sqlite") ||
      String(lockErr?.message || "").includes("SQLite") ||
      String(lockErr?.message || "").includes("syntax error"));

  const executeInTx = async (tx: any) => {
    try {
      await tx.$queryRaw`SELECT id FROM "PaymentDeadLetterJob" WHERE id = ${params.jobId} FOR UPDATE`;
    } catch (lockErr: any) {
      if (!isNonPostgresTestMockError(lockErr)) {
        throw lockErr;
      }
    }

    const job = await tx.paymentDeadLetterJob.findUnique({
      where: { id: params.jobId },
    });

    if (!job) {
      throw { code: "DLQ_JOB_NOT_FOUND", message: `DLQ job "${params.jobId}" not found.` };
    }

    if (job.state === "DISCARDED") {
      return job; // Idempotent discard
    }

    if (job.state === "RESOLVED") {
      throw {
        code: "DLQ_JOB_TERMINAL",
        message: `Cannot discard dead-letter queue job "${params.jobId}" because it is in terminal state "RESOLVED". Terminal state transitions are prohibited.`,
      };
    }

    if (job.state === "PROCESSING" && job.lastAttemptAt) {
      const leaseDurationMs = params.leaseDurationMs || 300_000;
      const leaseExpiresAt = new Date(new Date(job.lastAttemptAt).getTime() + leaseDurationMs);
      if (new Date() < leaseExpiresAt) {
        throw {
          code: "DLQ_JOB_LEASE_ACTIVE",
          message: `Cannot discard dead-letter queue job "${params.jobId}" while an active worker processing lease is held until ${leaseExpiresAt.toISOString()}.`,
        };
      }
    }

    const now = new Date();
    const updatedJob = await tx.paymentDeadLetterJob.update({
      where: { id: job.id },
      data: {
        state: "DISCARDED",
        resolvedByUserId: params.userId,
        resolvedAt: now,
        resolutionNotes: params.reason.trim(),
        nextRetryAt: null,
      },
    });

    await createAuditLog({
      action: "DLQ_JOB_DISCARDED",
      adminId: params.userId,
      client: tx,
      metadata: {
        jobId: job.id,
        jobType: job.jobType,
        orderId: job.orderId,
        discardReason: params.reason.trim(),
      },
    });

    return updatedJob;
  };

  if (params.client) {
    return await executeInTx(params.client);
  } else {
    return await prisma.$transaction(executeInTx);
  }
}

/**
 * Purges resolved and discarded jobs older than retention window (default 30 days).
 */
export async function cleanupExpiredDeadLetterJobs(params?: {
  retentionDays?: number;
  client?: any;
}) {
  const db = params?.client || prisma;
  const days = params?.retentionDays && params.retentionDays > 0 ? params.retentionDays : 30;
  const threshold = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

  const result = await db.paymentDeadLetterJob.deleteMany({
    where: {
      state: { in: ["RESOLVED", "DISCARDED"] },
      updatedAt: { lt: threshold },
    },
  });

  return { deletedCount: result.count, thresholdDate: threshold.toISOString() };
}

/**
 * Queries DLQ jobs with pagination, status filters, and summary metrics.
 */
export async function listDeadLetterJobs(params: DLQFilterParams): Promise<DLQListResponseDTO> {
  const page = Math.max(1, params.page || 1);
  const limit = Math.min(100, Math.max(1, params.limit || 20));
  const skip = (page - 1) * limit;

  const where: any = {};
  if (params.state && params.state !== "ALL") {
    where.state = params.state;
  }
  if (params.category && params.category !== "ALL") {
    where.errorCategory = params.category;
  }
  if (params.provider) {
    where.provider = params.provider.toUpperCase();
  }
  if (params.jobType) {
    where.jobType = params.jobType;
  }
  if (params.search && params.search.trim()) {
    const s = params.search.trim();
    where.OR = [
      { id: { contains: s, mode: "insensitive" } },
      { orderId: { contains: s, mode: "insensitive" } },
      { paymentAttemptId: { contains: s, mode: "insensitive" } },
      { lastError: { contains: s, mode: "insensitive" } },
    ];
  }

  const [
    totalCount,
    jobs,
    pendingCount,
    retryingCount,
    quarantinedCount,
    resolvedCount,
    discardedCount,
  ] = await Promise.all([
    prisma.paymentDeadLetterJob.count({ where }),
    prisma.paymentDeadLetterJob.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      include: {
        order: { select: { orderNumber: true, amountMinor: true, currency: true } },
      },
    }),
    prisma.paymentDeadLetterJob.count({ where: { state: "PENDING" } }),
    prisma.paymentDeadLetterJob.count({ where: { state: "RETRYING" } }),
    prisma.paymentDeadLetterJob.count({ where: { state: "EXHAUSTED_QUARANTINED" } }),
    prisma.paymentDeadLetterJob.count({ where: { state: "RESOLVED" } }),
    prisma.paymentDeadLetterJob.count({ where: { state: "DISCARDED" } }),
  ]);

  const summary: DLQSummaryDTO = {
    totalJobs: pendingCount + retryingCount + quarantinedCount + resolvedCount + discardedCount,
    pendingCount,
    retryingCount,
    quarantinedCount,
    resolvedCount,
    discardedCount,
  };

  const jobDTOs: PaymentDeadLetterJobDTO[] = jobs.map((j) => {
    let diagnosticMetadata: SanitizedDiagnosticMetadata | null = null;
    if (j.diagnosticMetadataJson) {
      try {
        diagnosticMetadata = JSON.parse(j.diagnosticMetadataJson);
      } catch {
        diagnosticMetadata = null;
      }
    }

    return {
      id: j.id,
      jobType: j.jobType as any,
      provider: j.provider,
      orderId: j.orderId,
      orderNumber: j.order?.orderNumber || null,
      orderAmountMinor: j.order?.amountMinor || null,
      orderCurrency: j.order?.currency || null,
      paymentAttemptId: j.paymentAttemptId,
      webhookEventId: j.webhookEventId,
      state: j.state as any,
      attempts: j.attempts,
      maxAttempts: j.maxAttempts,
      nextRetryAt: j.nextRetryAt ? j.nextRetryAt.toISOString() : null,
      lastAttemptAt: j.lastAttemptAt ? j.lastAttemptAt.toISOString() : null,
      errorCode: j.errorCode,
      errorCategory: j.errorCategory as any,
      lastError: j.lastError,
      diagnosticMetadata,
      resolvedByUserId: j.resolvedByUserId,
      resolvedAt: j.resolvedAt ? j.resolvedAt.toISOString() : null,
      resolutionNotes: j.resolutionNotes,
      createdAt: j.createdAt.toISOString(),
      updatedAt: j.updatedAt.toISOString(),
    };
  });

  const totalPages = Math.ceil(totalCount / limit) || 1;
  return {
    success: true,
    summary,
    jobs: jobDTOs,
    totalCount,
    page,
    limit,
    totalPages,
    pagination: {
      page,
      limit,
      total: totalCount,
      totalPages,
    },
  };
}
