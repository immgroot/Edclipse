/**
 * ============================================================================
 * EDCLIPSE SUBSCRIPTION EXPIRY NOTIFICATION RUNNER (DEC-026 / PHASE 3.2.2)
 * ============================================================================
 *
 * Automated server-side background engine that identifies memberships approaching
 * expiration (T-3 window: <= 3 days remaining) and delivers pre-expiry notifications
 * independently of student website visits.
 *
 * Founder Business Decisions:
 * - DEC-001: 30-day standardized membership periods.
 * - DEC-026 (OPEN-DEC-01): Manual subscription renewal ONLY. Zero automated recurring
 *   charges to credit cards or internal wallets. Pre-expiry notifications alert
 *   students in advance so they can manually renew if desired.
 *
 * Architectural & Delivery Guarantees:
 * 1. Mutual Exclusion: Protected by dual-layer concurrency controls:
 *    - Batch Concurrency Lock: PostgreSQL session advisory lock (SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID)
 *      on a dedicated `pg.Client` connection to guarantee single-runner execution across cron jobs.
 *    - Per-User Concurrency Lock: Dynamic PostgreSQL advisory lock (USER_EXPIRY_LOCK_NAMESPACE, hashtext(userId))
 *      and synchronous in-process guard to serialize concurrent background cron runs and interactive
 *      student logins for the same user.
 * 2. In-App Notification Guarantee: STRICTLY EXACTLY-ONCE per (userId, expirationTimestamp).
 *    Notification records encode target expiration timestamps in `link: /subscribe?exp=${ts}&email=sent`.
 *    Repeated runs or retries reuse existing in-app records with zero duplication.
 * 3. Email Delivery Guarantee: AT-LEAST-ONCE DELIVERY.
 *    Because external email delivery (SMTP / Resend) lacks distributed 2-phase commit with the database:
 *    - The notification record is created first with `email=pending`.
 *    - The email is dispatched over the external network (never held in a DB transaction).
 *    - Upon provider acknowledgment, the record is updated to `email=sent`.
 *    - Crash Window: If a process terminates after provider acceptance but before the DB update,
 *      the record remains `email=pending`. Subsequent scheduled runs detect the ambiguous state
 *      and retry email delivery, ensuring learners never miss an expiration warning.
 * 4. Just-In-Time Subscription Revalidation: Freshly queries database under the user lock
 *    immediately before dispatch to guarantee the membership remains active and the expiration
 *    timestamp remains current, preventing stale alerts after renewals, extensions, or cancellations.
 * 5. Early Renewal Resiliency: Detects subsequent active subscription periods extending past
 *    the alert window and skips the candidate as already renewed.
 * 6. Admin Extension Support: If an administrator extends a subscription to a new date, the runner
 *    evaluates against the new expiration timestamp and dispatches an alert for the extended date.
 * 7. Privacy & Operational Security: Zero PII in logs, API responses, or telemetry. Error messages
 *    are sanitized to strip any recipient email addresses. Protected internal execution with
 *    constant-time Bearer token verification.
 * ============================================================================
 */

import crypto from "crypto";
import { prisma } from "@/lib/db";
import { sendSubscriptionExpiryEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/app-url";
import { ResolvedSubscriptionState } from "@/lib/subscription-resolver";
import { maskRecipientEmail, sanitizeBounceMessage } from "@/lib/resend-webhook-service";

/**
 * 64-bit integer constant for PostgreSQL batch runner advisory locking.
 * 88_20261031_22 represents Edclipse Milestone 3.2.2.
 */
export const SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID = 882026103122n;

/**
 * 32-bit integer namespace for PostgreSQL per-user advisory locking.
 * Eliminates race conditions between background cron and interactive student logins.
 */
export const USER_EXPIRY_LOCK_NAMESPACE = 882026;

export const DEFAULT_EXPIRY_ALERT_WINDOW_DAYS = 3;

/** Operational ceiling: Maximum number of candidate subscriptions evaluated per execution run */
export const DEFAULT_MAX_BATCH_SIZE = 50;

/** Circuit breaker threshold: Abort batch if external email provider failure rate exceeds 10% */
export const DEFAULT_CIRCUIT_BREAKER_FAILURE_RATE = 0.10;

/** Minimum dispatched attempts before provider failure rate circuit breaker activates */
export const DEFAULT_CIRCUIT_BREAKER_MIN_ATTEMPTS = 5;

/** In-process mutual exclusion flag to guard against concurrent batch runs in the same runtime */
let isInProcessRunnerActive = false;

/** In-process set of currently locked user IDs to guard against intra-runtime races */
const activeInProcessUserLocks = new Set<string>();

/** Test override hook for injecting mock runner outcomes into API routes */
let testRunnerOverride: (() => Promise<ExpiryRunnerResult>) | null = null;

export function setSubscriptionExpiryRunnerOverride(fn: (() => Promise<ExpiryRunnerResult>) | null) {
  testRunnerOverride = fn;
}

export function getSubscriptionExpiryRunnerOverride(): (() => Promise<ExpiryRunnerResult>) | null {
  return testRunnerOverride;
}

/**
 * Dedicated PostgreSQL client for session advisory locking.
 * Guarantees that lock acquisition, runner execution, and lock release occur
 * on the exact same physical connection, avoiding Prisma connection-pool drift.
 */
let activeDedicatedLockClient: any = null;
let activeLockSource: "pg" | "prisma" | "in-process" | null = null;

export interface ExpiryRunnerTelemetry {
  checkedCount: number;
  eligibleCount: number;
  dispatchedCount: number;
  retriedEmailCount: number;
  skippedCount: number;
  skippedRenewedCount: number;
  skippedAlreadyNotifiedCount: number;
  failureCount: number;
  durationMs: number;
}

export interface ExpiryRunnerResult {
  success: boolean;
  code?: string;
  message?: string;
  timestamp: string;
  decision: "DEC-026";
  deliveryGuarantee: "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP";
  summary: ExpiryRunnerTelemetry;
  errors: Array<{ userId: string; error: string }>;
  dryRun?: boolean;
}

export interface ExpiryRunnerOptions {
  now?: Date;
  targetUserIds?: string[];
  alertWindowDays?: number;
  prismaClient?: any;
  skipAdvisoryLock?: boolean;
  sendEmailFn?: (args: any) => Promise<{ success: boolean; error?: string }>;
  dryRun?: boolean;
  maxBatchSize?: number;
  circuitBreakerFailureRate?: number;
  circuitBreakerMinAttempts?: number;
}

export type ExpiryAction =
  | "DISPATCH_FULL"
  | "RETRY_EMAIL_ONLY"
  | "SKIP_ALREADY_NOTIFIED"
  | "SKIP_EARLY_RENEWED"
  | "SKIP_EXPIRED"
  | "SKIP_NOT_IN_WINDOW"
  | "SKIP_INELIGIBLE_STATUS";

export interface SubscriptionCandidate {
  id: string;
  userId: string;
  status: string;
  startedAt: Date;
  expiresAt: Date;
  tierNameSnapshot?: string | null;
  offerNameSnapshot?: string | null;
  tier?: {
    id: string;
    name: string;
    slug?: string | null;
    isUnlimited?: boolean;
    accessMode?: string;
  } | null;
  user: {
    id: string;
    status: string;
    email: string | null;
    name: string | null;
  };
}

/**
 * Sanitizes an error message by stripping any email addresses to enforce Invariant 7 (Zero PII).
 */
export function sanitizeErrorMessage(msg: string): string {
  if (typeof msg !== "string") return "Unknown error";
  return msg.replace(/[a-zA-Z0-9_.+-]+@[a-zA-Z0-9-]+\.[a-zA-Z0-9-.]+/g, "[REDACTED_EMAIL]");
}

/**
 * Safely compares two strings using constant-time evaluation to prevent timing attacks.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Acquires the PostgreSQL batch session advisory lock to ensure single-runner mutual exclusion.
 * Synchronously sets the in-process guard to prevent check-then-act races within the runtime.
 * In production, uses a dedicated `pg.Client` to ensure lock and unlock remain pinned
 * to the exact same connection rather than drifting across Prisma's connection pool.
 * Strictly fails closed: treats only an explicit `true` result from pg_try_advisory_lock as success.
 */
export async function acquireExpiryRunnerLock(prismaClient: any = prisma): Promise<boolean> {
  // Synchronous in-process guard check-then-set to prevent intra-runtime races
  if (isInProcessRunnerActive) {
    return false;
  }
  isInProcessRunnerActive = true;

  // 1. Mock DB / Custom test runner support (e.g. Unit tests with custom $queryRaw)
  if (prismaClient && prismaClient !== prisma && typeof prismaClient.$queryRaw === "function") {
    try {
      const rows: any = await prismaClient.$queryRaw`SELECT pg_try_advisory_lock(${SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID}) as locked`;
      const locked = rows?.[0]?.locked === true;
      if (!locked) {
        isInProcessRunnerActive = false;
        return false;
      }
      activeLockSource = "prisma";
      return true;
    } catch {
      isInProcessRunnerActive = false;
      return false;
    }
  }

  // 2. Production or live database environment: dedicated pg.Client connection
  if (process.env.DATABASE_URL) {
    try {
      const { Client } = await import("pg");
      const client = new Client({
        connectionString: process.env.DATABASE_URL,
        connectionTimeoutMillis: 5000,
      });
      client.on("error", (e: any) => {
        console.warn(
          "[ExpiryRunner] Batch lock connection error:",
          sanitizeErrorMessage(String(e?.message || e))
        );
      });
      await client.connect();
      const res = await client.query("SELECT pg_try_advisory_lock($1) as locked", [
        SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID.toString(),
      ]);
      const locked = res.rows?.[0]?.locked === true;
      if (!locked) {
        isInProcessRunnerActive = false;
        await client.end().catch(() => {});
        return false;
      }
      activeDedicatedLockClient = client;
      activeLockSource = "pg";
      return true;
    } catch (err: any) {
      isInProcessRunnerActive = false;
      if (activeDedicatedLockClient) {
        await activeDedicatedLockClient.end().catch(() => {});
        activeDedicatedLockClient = null;
      }
      if (process.env.NODE_ENV === "test") {
        isInProcessRunnerActive = true;
        activeLockSource = "in-process";
        return true;
      }
      console.error("[ExpiryRunner] Dedicated advisory lock acquisition failed:", err?.message || err);
      return false;
    }
  }

  // 3. Fallback for test mode lacking PostgreSQL connection
  if (process.env.NODE_ENV === "test") {
    activeLockSource = "in-process";
    return true;
  }

  isInProcessRunnerActive = false;
  return false;
}

/**
 * Releases the PostgreSQL batch session advisory lock.
 * Ensures the dedicated connection is released and closed in all execution paths.
 */
export async function releaseExpiryRunnerLock(prismaClient: any = prisma): Promise<boolean> {
  isInProcessRunnerActive = false;

  if (activeLockSource === "pg" && activeDedicatedLockClient) {
    const client = activeDedicatedLockClient;
    activeDedicatedLockClient = null;
    activeLockSource = null;
    try {
      const res = await client.query("SELECT pg_advisory_unlock($1) as unlocked", [
        SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID.toString(),
      ]);
      await client.end().catch(() => {});
      return res.rows?.[0]?.unlocked === true;
    } catch (err: any) {
      await client.end().catch(() => {});
      console.warn("[ExpiryRunner] Dedicated advisory lock release warning:", err?.message || err);
      return false;
    }
  }

  if (activeLockSource === "prisma" && prismaClient && typeof prismaClient.$queryRaw === "function") {
    activeLockSource = null;
    try {
      const rows: any = await prismaClient.$queryRaw`SELECT pg_advisory_unlock(${SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID}) as unlocked`;
      return rows?.[0]?.unlocked === true;
    } catch (err: any) {
      console.warn("[ExpiryRunner] Mock advisory lock release warning:", err?.message || err);
      return false;
    }
  }

  activeLockSource = null;
  return true;
}

export interface UserLockHandle {
  userId: string;
  release: () => Promise<boolean>;
}

/**
 * Acquires a per-user PostgreSQL advisory lock to ensure single-candidate mutual exclusion.
 * Prevents race conditions between concurrent background cron runs and interactive student logins.
 * Pinning the lock to a dedicated client eliminates connection-pool drifting bugs where acquire and release run on different pooled connections.
 */
export async function acquireUserExpiryLock(
  userId: string,
  prismaClient: any = prisma
): Promise<UserLockHandle | null> {
  if (!userId) return null;

  // 1. Synchronously check and set in-process lock
  if (activeInProcessUserLocks.has(userId)) {
    return null;
  }
  activeInProcessUserLocks.add(userId);

  // 2. Mock DB or custom client with $queryRaw (Unit tests)
  if (prismaClient && prismaClient !== prisma && typeof prismaClient.$queryRaw === "function") {
    try {
      const rows: any = await prismaClient.$queryRaw`SELECT pg_try_advisory_lock(${USER_EXPIRY_LOCK_NAMESPACE}, hashtext(${userId})) as locked`;
      const locked = rows?.[0]?.locked === true;
      if (!locked) {
        activeInProcessUserLocks.delete(userId);
        return null;
      }
      return {
        userId,
        release: async () => {
          activeInProcessUserLocks.delete(userId);
          try {
            const r: any = await prismaClient.$queryRaw`SELECT pg_advisory_unlock(${USER_EXPIRY_LOCK_NAMESPACE}, hashtext(${userId})) as unlocked`;
            return r?.[0]?.unlocked === true;
          } catch {
            return false;
          }
        },
      };
    } catch {
      activeInProcessUserLocks.delete(userId);
      return null;
    }
  }

  // 3. Live database environment: open dedicated pg.Client for the duration of the critical section
  if (process.env.DATABASE_URL) {
    let client: any = null;
    try {
      const { Client } = await import("pg");
      client = new Client({
        connectionString: process.env.DATABASE_URL,
        connectionTimeoutMillis: 5000,
      });
      client.on("error", (e: any) => {
        console.warn(
          "[ExpiryRunner] Per-user lock connection error:",
          sanitizeErrorMessage(String(e?.message || e))
        );
      });
      await client.connect();
      const res = await client.query("SELECT pg_try_advisory_lock($1, hashtext($2)) AS locked", [
        USER_EXPIRY_LOCK_NAMESPACE,
        userId,
      ]);
      const locked = res.rows?.[0]?.locked === true;
      if (!locked) {
        activeInProcessUserLocks.delete(userId);
        await client.end().catch(() => {});
        return null;
      }
      return {
        userId,
        release: async () => {
          activeInProcessUserLocks.delete(userId);
          try {
            const r = await client.query("SELECT pg_advisory_unlock($1, hashtext($2)) AS unlocked", [
              USER_EXPIRY_LOCK_NAMESPACE,
              userId,
            ]);
            return r.rows?.[0]?.unlocked === true;
          } catch {
            return false;
          } finally {
            await client.end().catch(() => {});
          }
        },
      };
    } catch (err: any) {
      activeInProcessUserLocks.delete(userId);
      if (client) {
        await client.end().catch(() => {});
      }
      if (process.env.NODE_ENV === "test") {
        return {
          userId,
          release: async () => {
            activeInProcessUserLocks.delete(userId);
            return true;
          },
        };
      }
      console.error(
        "[ExpiryRunner] Per-user advisory lock acquisition failed:",
        sanitizeErrorMessage(String(err?.message || err))
      );
      return null;
    }
  }

  // 4. Test mode fallback
  if (process.env.NODE_ENV === "test") {
    return {
      userId,
      release: async () => {
        activeInProcessUserLocks.delete(userId);
        return true;
      },
    };
  }

  activeInProcessUserLocks.delete(userId);
  return null;
}

/**
 * Releases the per-user PostgreSQL advisory lock.
 * Accepts either a UserLockHandle or a userId string (for backward compatibility).
 */
export async function releaseUserExpiryLock(
  handleOrUserId: UserLockHandle | string,
  prismaClient: any = prisma
): Promise<boolean> {
  if (!handleOrUserId) return true;
  if (typeof handleOrUserId === "object" && typeof handleOrUserId.release === "function") {
    return handleOrUserId.release();
  }
  const userId = handleOrUserId as string;
  activeInProcessUserLocks.delete(userId);

  if (prismaClient && prismaClient !== prisma && typeof prismaClient.$queryRaw === "function") {
    try {
      const rows: any = await prismaClient.$queryRaw`SELECT pg_advisory_unlock(${USER_EXPIRY_LOCK_NAMESPACE}, hashtext(${userId})) as unlocked`;
      return rows?.[0]?.unlocked === true;
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Evaluates whether a candidate subscription period is eligible for a pre-expiry notification.
 * Pure evaluation function supporting unit testing and deterministic simulation.
 */
export function evaluateCandidateEligibility(
  sub: SubscriptionCandidate,
  now: Date = new Date(),
  alertWindowDays: number = DEFAULT_EXPIRY_ALERT_WINDOW_DAYS
): {
  eligible: boolean;
  action: ExpiryAction;
  daysRemaining: number;
  reason?: string;
} {
  // 1. Subscription Status Guard
  if (sub.status !== "ACTIVE") {
    return {
      eligible: false,
      action: "SKIP_INELIGIBLE_STATUS",
      daysRemaining: 0,
      reason: `SUBSCRIPTION_STATUS_${sub.status}`,
    };
  }

  // 2. User Lifecycle Status Guard (Suspended or Rejected users are excluded)
  if (sub.user.status === "SUSPENDED" || sub.user.status === "REJECTED") {
    return {
      eligible: false,
      action: "SKIP_INELIGIBLE_STATUS",
      daysRemaining: 0,
      reason: `USER_STATUS_${sub.user.status}`,
    };
  }

  // 3. Expiration Timing Boundary Guard (UTC)
  const msRemaining = sub.expiresAt.getTime() - now.getTime();
  if (msRemaining <= 0) {
    return {
      eligible: false,
      action: "SKIP_EXPIRED",
      daysRemaining: 0,
      reason: "ALREADY_EXPIRED",
    };
  }

  const alertWindowMs = alertWindowDays * 24 * 60 * 60 * 1000;
  if (msRemaining > alertWindowMs) {
    const daysOut = Math.ceil(msRemaining / (24 * 60 * 60 * 1000));
    return {
      eligible: false,
      action: "SKIP_NOT_IN_WINDOW",
      daysRemaining: daysOut,
      reason: "NOT_IN_ALERT_WINDOW",
    };
  }

  const daysRemaining = Math.max(1, Math.ceil(msRemaining / (24 * 60 * 60 * 1000)));

  return {
    eligible: true,
    action: "DISPATCH_FULL",
    daysRemaining,
  };
}

/**
 * Formats the tokenized notification link carrying the target expiration timestamp
 * and email delivery outcome status.
 */
export function formatExpiryNotificationLink(expiresAt: Date, emailStatus: "sent" | "failed" | "pending"): string {
  return `/subscribe?exp=${expiresAt.getTime()}&email=${emailStatus}`;
}

/**
 * Determines if an email delivery error indicates an external provider outage
 * (e.g. timeouts, connection drops, 5xx server errors, rate limits) versus a
 * per-recipient address error (e.g. invalid mailbox, hard bounce).
 */
export function isProviderLevelFailure(err: any): boolean {
  if (!err) return false;
  const code = typeof err === "object" ? err?.code : undefined;
  const msg = typeof err === "string" ? err : String(err?.message || err?.error || err);
  if (code === "ETIMEDOUT" || code === "ECONNRESET" || code === "ECONNREFUSED" || code === "ENOTFOUND") {
    return true;
  }
  return /timeout|timed[\s_-]?out|etimedout|econnrefused|econnreset|connection refused|connection reset|\b5\d\d\b|\b429\b|rate limit|service unavailable/i.test(msg);
}

/**
 * Evaluates provider failure rate against the circuit breaker threshold.
 */
function evaluateCircuitBreaker(
  attempts: number,
  failures: number,
  minAttempts: number,
  threshold: number
): { tripped: boolean; message?: string } {
  if (attempts < minAttempts) {
    return { tripped: false };
  }
  const rate = failures / attempts;
  if (rate > threshold) {
    return {
      tripped: true,
      message: `Email provider circuit breaker tripped: provider failure rate ${(rate * 100).toFixed(1)}% exceeded ${(threshold * 100).toFixed(1)}% threshold after ${attempts} attempts. Batch aborted early.`,
    };
  }
  return { tripped: false };
}

interface EmailDispatchAttemptResult {
  delivered: boolean;
  isProviderFailure: boolean;
  errorMessage: string | null;
  providerMessageId?: string | null;
}

/**
 * Dispatches an email notification through the external provider with unified
 * failure classification (distinguishing provider infrastructure outages from recipient errors).
 */
async function executeEmailDispatch(
  dispatchFn: (args: any) => Promise<{ success: boolean; id?: string; error?: string }>,
  args: {
    email: string;
    name: string;
    tierName: string;
    daysRemaining: number;
    expiresAt: Date;
    renewalUrl: string;
    notificationId?: string;
  }
): Promise<EmailDispatchAttemptResult> {
  try {
    const res = await dispatchFn(args);
    const delivered = res?.success !== false;
    if (delivered) {
      return {
        delivered: true,
        isProviderFailure: false,
        errorMessage: null,
        providerMessageId: (res as any)?.id || null,
      };
    }
    const errText = res?.error || "Email delivery failed via provider";
    return {
      delivered: false,
      isProviderFailure: isProviderLevelFailure(errText),
      errorMessage: errText,
      providerMessageId: null,
    };
  } catch (err: any) {
    const errText =
      err?.code === "ETIMEDOUT" || err?.message?.includes("timeout")
        ? "EMAIL_PROVIDER_TIMEOUT"
        : `Email delivery error: ${err?.message || "Unknown delivery error"}`;
    return {
      delivered: false,
      isProviderFailure: isProviderLevelFailure(err) || isProviderLevelFailure(errText),
      errorMessage: errText,
      providerMessageId: null,
    };
  }
}

/**
 * Executes the complete subscription expiry background notification job.
 * Independent of student website sessions; safe for automated crontab or API invocation.
 */
export async function runSubscriptionExpiryJob(
  options: ExpiryRunnerOptions = {}
): Promise<ExpiryRunnerResult> {
  const startTime = Date.now();
  const now = options.now || new Date();
  const alertWindowDays = options.alertWindowDays || DEFAULT_EXPIRY_ALERT_WINDOW_DAYS;
  const db = options.prismaClient || prisma;
  const targetUserIds = options.targetUserIds;
  const dispatchEmail = options.sendEmailFn || sendSubscriptionExpiryEmail;
  const dryRun = Boolean(options.dryRun);
  const maxBatchSize = options.maxBatchSize ?? DEFAULT_MAX_BATCH_SIZE;
  const circuitBreakerFailureRate = options.circuitBreakerFailureRate ?? DEFAULT_CIRCUIT_BREAKER_FAILURE_RATE;
  const circuitBreakerMinAttempts = options.circuitBreakerMinAttempts ?? DEFAULT_CIRCUIT_BREAKER_MIN_ATTEMPTS;

  const telemetry: ExpiryRunnerTelemetry = {
    checkedCount: 0,
    eligibleCount: 0,
    dispatchedCount: 0,
    retriedEmailCount: 0,
    skippedCount: 0,
    skippedRenewedCount: 0,
    skippedAlreadyNotifiedCount: 0,
    failureCount: 0,
    durationMs: 0,
  };
  const errors: Array<{ userId: string; error: string }> = [];
  let runnerCode: string | undefined;
  let runnerMessage: string | undefined;

  // 1. Acquire Concurrency Advisory Lock (strictly fails closed)
  let lockAcquired = false;
  if (!options.skipAdvisoryLock) {
    lockAcquired = await acquireExpiryRunnerLock(db);
    if (!lockAcquired) {
      telemetry.durationMs = Date.now() - startTime;
      return {
        success: false,
        code: "RUNNER_LOCKED",
        message: "Another subscription expiry notification runner is currently active. Concurrency lock held.",
        timestamp: now.toISOString(),
        decision: "DEC-026",
        deliveryGuarantee: "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP",
        summary: telemetry,
        errors: [],
      };
    }
  }

  try {
    const alertWindowEnd = new Date(now.getTime() + alertWindowDays * 24 * 60 * 60 * 1000);

    // 2. Paginated Query for Candidate Subscriptions approaching expiry in UTC
    // Paginates past already-notified subscriptions so earlier cohorts never starve later cohorts.
    let offset = 0;
    let actionableProcessed = 0;
    const PAGE_SIZE = maxBatchSize;
    let providerAttempts = 0;
    let providerFailures = 0;
    let circuitBreakerTripped = false;

    while (
      actionableProcessed < maxBatchSize &&
      !circuitBreakerTripped
    ) {
      const pageLimit = PAGE_SIZE;
      const candidates: SubscriptionCandidate[] = await db.subscriptionPeriod.findMany({
        where: {
          status: "ACTIVE",
          expiresAt: {
            gt: now,
            lte: alertWindowEnd,
          },
          user: {
            status: { notIn: ["SUSPENDED", "REJECTED"] },
          },
          ...(targetUserIds && targetUserIds.length > 0 ? { userId: { in: targetUserIds } } : {}),
        },
        include: {
          user: {
            select: { id: true, email: true, name: true, status: true, membershipExpiresAt: true },
          },
          tier: {
            select: { id: true, name: true, slug: true, isUnlimited: true, accessMode: true },
          },
          offer: {
            select: { id: true, name: true },
          },
        },
        orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
        skip: offset,
        take: pageLimit,
      });

      if (!candidates || candidates.length === 0) {
        break;
      }

      for (const sub of candidates) {
        telemetry.checkedCount++;
        let userLockHandle: UserLockHandle | null = null;
        try {
          // 3. Acquire Per-User Advisory Lock to eliminate race conditions between
          // concurrent background cron runs and interactive student logins.
          userLockHandle = await acquireUserExpiryLock(sub.userId, db);
          if (!userLockHandle) {
            telemetry.skippedCount++;
            if (targetUserIds && targetUserIds.length === 1) {
              runnerCode = "USER_LOCKED";
              runnerMessage = "Candidate is currently locked by a concurrent notification process.";
            }
            continue;
          }

          // 4. Just-In-Time Revalidation under Per-User Lock:
          // Freshly query database to ensure subscription wasn't cancelled, extended,
          // or renewed during runner execution.
          let freshSub: any = null;
          if (typeof db.subscriptionPeriod.findUnique === "function") {
            freshSub = await db.subscriptionPeriod.findUnique({
              where: { id: sub.id },
              include: {
                user: {
                  select: { id: true, email: true, name: true, status: true, membershipExpiresAt: true },
                },
                tier: {
                  select: { id: true, name: true, slug: true, isUnlimited: true, accessMode: true },
                },
                offer: {
                  select: { id: true, name: true },
                },
              },
            });
          } else {
            freshSub = sub;
          }

          if (!freshSub) {
            telemetry.skippedCount++;
            continue;
          }

          // Revalidate eligibility on fresh record
          const evalResult = evaluateCandidateEligibility(freshSub, now, alertWindowDays);
          if (!evalResult.eligible) {
            telemetry.skippedCount++;
            continue;
          }

          // 5. Early Renewal Guard: Check if student has a subsequent active subscription period
          // extending past the alert window, or if their User.membershipExpiresAt extends past it.
          const laterActiveSub = await db.subscriptionPeriod.findFirst({
            where: {
              userId: freshSub.userId,
              status: "ACTIVE",
              expiresAt: { gt: alertWindowEnd },
            },
            select: { id: true, expiresAt: true },
          });

          if (
            laterActiveSub ||
            (freshSub.user?.membershipExpiresAt &&
              freshSub.user.membershipExpiresAt.getTime() > alertWindowEnd.getTime())
          ) {
            telemetry.skippedCount++;
            telemetry.skippedRenewedCount++;
            continue;
          }

          // 6. Tokenized Expiry Deduplication Check
          const expTimestamp = freshSub.expiresAt.getTime();
          const legacyAlertCutoff = new Date(expTimestamp - 4 * 24 * 60 * 60 * 1000);

          const existingAlert = await db.notification.findFirst({
            where: {
              userId: freshSub.userId,
              type: "ACCOUNT",
              title: "Membership Expiring Soon",
              OR: [
                { link: { contains: `exp=${expTimestamp}` } },
                {
                  link: "/subscribe",
                  createdAt: {
                    gte: legacyAlertCutoff,
                    lte: freshSub.expiresAt,
                  },
                },
              ],
            },
            orderBy: { createdAt: "desc" },
          });

          const planName = freshSub.tierNameSnapshot || freshSub.tier?.name || freshSub.offerNameSnapshot || "Membership";
          const dayText = evalResult.daysRemaining === 1 ? "1 day" : `${evalResult.daysRemaining} days`;

          // Case A: Notification already sent and email succeeded, OR legacy notification lacking exp=
          if (
            existingAlert &&
            (existingAlert.link?.includes("email=sent") || !existingAlert.link?.includes("exp="))
          ) {
            telemetry.skippedCount++;
            telemetry.skippedAlreadyNotifiedCount++;
            continue;
          }

          telemetry.eligibleCount++;

          // Case B: In-app notification already exists, but email is pending or failed earlier (Retry Flow)
          if (
            existingAlert &&
            (existingAlert.link?.includes("email=failed") || existingAlert.link?.includes("email=pending"))
          ) {
            if (dryRun) {
              telemetry.retriedEmailCount++;
              telemetry.dispatchedCount++;
              actionableProcessed++;
              if (actionableProcessed >= maxBatchSize) {
                break;
              }
              continue;
            }
            let emailSent = !freshSub.user.email;
            let providerErr: string | null = null;
            let retryDispatchOutcome: EmailDispatchAttemptResult | null = null;
            let retryAttemptRecord: any = null;

            if (freshSub.user.email) {
              if (typeof db.emailDeliveryAttempt?.findMany === "function" && typeof db.emailDeliveryAttempt?.create === "function") {
                const prevAttempts = await db.emailDeliveryAttempt.findMany({
                  where: { notificationId: existingAlert.id },
                  orderBy: [{ attemptNumber: "desc" }],
                  take: 1,
                });
                const nextAttemptNum = (prevAttempts[0]?.attemptNumber || 1) + 1;
                retryAttemptRecord = await db.emailDeliveryAttempt.create({
                  data: {
                    notificationId: existingAlert.id,
                    attemptNumber: nextAttemptNum,
                    recipientMasked: maskRecipientEmail(freshSub.user.email),
                    status: "PENDING",
                  },
                });
              }

              providerAttempts++;
              retryDispatchOutcome = await executeEmailDispatch(dispatchEmail, {
                email: freshSub.user.email,
                name: freshSub.user.name || "Student",
                tierName: planName,
                daysRemaining: evalResult.daysRemaining,
                expiresAt: freshSub.expiresAt,
                renewalUrl: `${getAppUrl()}/subscribe`,
                notificationId: existingAlert.id,
              });
              emailSent = retryDispatchOutcome.delivered;
              providerErr = retryDispatchOutcome.errorMessage;
              if (retryDispatchOutcome.isProviderFailure) {
                providerFailures++;
              }

              if (retryAttemptRecord && typeof db.emailDeliveryAttempt?.update === "function") {
                await db.emailDeliveryAttempt.update({
                  where: { id: retryAttemptRecord.id },
                  data: {
                    status: emailSent ? "SENT" : "FAILED",
                    providerMessageId: retryDispatchOutcome.providerMessageId || null,
                    bounceReason: !emailSent ? sanitizeBounceMessage(providerErr) : null,
                  },
                });
              }
            }

            if (emailSent) {
              await db.notification.update({
                where: { id: existingAlert.id },
                data: {
                  link: formatExpiryNotificationLink(freshSub.expiresAt, "sent"),
                  emailStatus: "SENT",
                  ...(retryDispatchOutcome?.providerMessageId ? { emailProviderId: retryDispatchOutcome.providerMessageId } : {}),
                },
              });
              telemetry.retriedEmailCount++;
              telemetry.dispatchedCount++;
              actionableProcessed++;
            } else {
              await db.notification.update({
                where: { id: existingAlert.id },
                data: {
                  link: formatExpiryNotificationLink(freshSub.expiresAt, "failed"),
                  emailStatus: "FAILED",
                },
              });
              telemetry.failureCount++;
              actionableProcessed++;
              errors.push({
                userId: freshSub.userId,
                error: sanitizeErrorMessage(providerErr || "Email retry failed"),
              });
            }

            // Circuit Breaker Evaluation after retry email attempt
            const cbStatus = evaluateCircuitBreaker(providerAttempts, providerFailures, circuitBreakerMinAttempts, circuitBreakerFailureRate);
            if (cbStatus.tripped) {
              runnerCode = "CIRCUIT_BREAKER_TRIPPED";
              runnerMessage = cbStatus.message;
              console.warn(`[ExpiryRunner] ${runnerMessage}`);
              circuitBreakerTripped = true;
              break;
            }

            if (actionableProcessed >= maxBatchSize) {
              break;
            }
            continue;
          }

          // Case C: First-time notification dispatch for this expiry date
          if (dryRun) {
            telemetry.dispatchedCount++;
            actionableProcessed++;
            if (actionableProcessed >= maxBatchSize) {
              break;
            }
            continue;
          }
          // Step 1: Create in-app notification with 'email=pending'
          const initialNotification = await db.notification.create({
            data: {
              userId: freshSub.userId,
              title: "Membership Expiring Soon",
              message: `Your ${planName} plan expires in ${dayText}. Renew manually anytime to keep your learning streak and membership benefits uninterrupted.`,
              type: "ACCOUNT",
              link: formatExpiryNotificationLink(freshSub.expiresAt, "pending"),
              isPopup: false,
            },
          });

          // Step 2: External Email Delivery (Decoupled from DB Transaction)
          let emailDelivered = false;
          let dispatchErr: string | null = null;
          let initialDispatchOutcome: EmailDispatchAttemptResult | null = null;
          let initialAttemptRecord: any = null;

          if (freshSub.user.email) {
            if (typeof db.emailDeliveryAttempt?.create === "function") {
              initialAttemptRecord = await db.emailDeliveryAttempt.create({
                data: {
                  notificationId: initialNotification.id,
                  attemptNumber: 1,
                  recipientMasked: maskRecipientEmail(freshSub.user.email),
                  status: "PENDING",
                },
              });
            }

            providerAttempts++;
            initialDispatchOutcome = await executeEmailDispatch(dispatchEmail, {
              email: freshSub.user.email,
              name: freshSub.user.name || "Student",
              tierName: planName,
              daysRemaining: evalResult.daysRemaining,
              expiresAt: freshSub.expiresAt,
              renewalUrl: `${getAppUrl()}/subscribe`,
              notificationId: initialNotification.id,
            });
            emailDelivered = initialDispatchOutcome.delivered;
            dispatchErr = initialDispatchOutcome.errorMessage;
            if (initialDispatchOutcome.isProviderFailure) {
              providerFailures++;
            }

            if (initialAttemptRecord && typeof db.emailDeliveryAttempt?.update === "function") {
              await db.emailDeliveryAttempt.update({
                where: { id: initialAttemptRecord.id },
                data: {
                  status: emailDelivered ? "SENT" : "FAILED",
                  providerMessageId: initialDispatchOutcome.providerMessageId || null,
                  bounceReason: !emailDelivered ? sanitizeBounceMessage(dispatchErr) : null,
                },
              });
            }
          } else {
            // If user has no email address configured, in-app notification suffices
            emailDelivered = true;
          }

          // Step 3: Record Final Notification Outcome State
          await db.notification.update({
            where: { id: initialNotification.id },
            data: {
              link: formatExpiryNotificationLink(freshSub.expiresAt, emailDelivered ? "sent" : "failed"),
              emailStatus: emailDelivered ? "SENT" : "FAILED",
              ...(initialDispatchOutcome?.providerMessageId ? { emailProviderId: initialDispatchOutcome.providerMessageId } : {}),
            },
          });

          if (emailDelivered) {
            telemetry.dispatchedCount++;
            actionableProcessed++;
          } else {
            telemetry.failureCount++;
            actionableProcessed++;
            errors.push({
              userId: freshSub.userId,
              error: sanitizeErrorMessage(dispatchErr || "Email dispatch failed"),
            });
          }

          // Circuit Breaker Evaluation after initial dispatch email attempt
          const cbStatus = evaluateCircuitBreaker(providerAttempts, providerFailures, circuitBreakerMinAttempts, circuitBreakerFailureRate);
          if (cbStatus.tripped) {
            runnerCode = "CIRCUIT_BREAKER_TRIPPED";
            runnerMessage = cbStatus.message;
            console.warn(`[ExpiryRunner] ${runnerMessage}`);
            circuitBreakerTripped = true;
            break;
          }

          if (actionableProcessed >= maxBatchSize) {
            break;
          }
        } catch (candidateErr: any) {
          telemetry.failureCount++;
          errors.push({
            userId: sub.userId,
            error: sanitizeErrorMessage(candidateErr?.message || String(candidateErr)),
          });
        } finally {
          if (userLockHandle) {
            await userLockHandle.release();
          }
        }

        if (circuitBreakerTripped || actionableProcessed >= maxBatchSize) {
          break;
        }
      }

      if (candidates.length < pageLimit || actionableProcessed >= maxBatchSize || circuitBreakerTripped) {
        break;
      }
      offset += candidates.length;
    }
    telemetry.durationMs = Date.now() - startTime;

    return {
      success: errors.length === 0 && telemetry.failureCount === 0 && !runnerCode,
      code: runnerCode,
      message: runnerMessage,
      timestamp: now.toISOString(),
      decision: "DEC-026",
      deliveryGuarantee: "AT_LEAST_ONCE_EMAIL_EXACTLY_ONCE_IN_APP",
      summary: telemetry,
      errors,
      ...(dryRun ? { dryRun: true } : {}),
    };
  } finally {
    if (lockAcquired && !options.skipAdvisoryLock) {
      await releaseExpiryRunnerLock(db);
    }
  }
}
