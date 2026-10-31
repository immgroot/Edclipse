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
 * Architectural & Safety Invariants:
 * 1. Mutual Exclusion: Protected by in-process concurrency guard and PostgreSQL advisory
 *    lock (SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID) to guarantee single-runner execution
 *    across concurrent cron jobs or manual triggers, strictly failing closed.
 * 2. Database Decoupling: External email delivery calls (SMTP / Resend) are NEVER wrapped
 *    in database transactions, preventing connection pool exhaustion and deadlocks.
 * 3. Tokenized Expiry Deduplication: Notification records encode the exact target expiration
 *    timestamp (e.g. `link: /subscribe?exp=${expTimestamp}&email=sent`). Repeated job runs
 *    within the T-3 window generate ZERO duplicate in-app notifications or emails.
 *    Legacy notifications lacking `exp=` are safely recognized as already notified.
 * 4. Early Renewal Safety: If a student renewed early (possesses a subsequent active
 *    period extending past the alert window), the expiring period is safely skipped.
 * 5. Changed Expiry / Extension Support: If an administrator extends a subscription
 *    to a new date, the runner evaluates against the new expiration timestamp and
 *    dispatches an alert for the extended date without conflict.
 * 6. Email Failure Recoverability: If transient SMTP/API failure occurs during email dispatch,
 *    the in-app notification is preserved with `email=failed`. Subsequent runs safely retry
 *    the email delivery WITHOUT duplicating the in-app notification.
 * 7. Privacy & Security: Zero PII in logs or telemetry; error messages are sanitized to strip
 *    any recipient email addresses; protected internal execution with constant-time Bearer
 *    token verification.
 * ============================================================================
 */

import crypto from "crypto";
import { prisma } from "@/lib/db";
import { sendSubscriptionExpiryEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/app-url";
import { ResolvedSubscriptionState } from "@/lib/subscription-resolver";

/**
 * 64-bit integer constant for PostgreSQL advisory locking.
 * 88_20261031_22 represents Edclipse Milestone 3.2.2.
 */
export const SUBSCRIPTION_EXPIRY_ADVISORY_LOCK_ID = 882026103122n;

export const DEFAULT_EXPIRY_ALERT_WINDOW_DAYS = 3;

/** In-process mutual exclusion flag to guard against concurrent runs in the same runtime */
let isInProcessRunnerActive = false;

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
  summary: ExpiryRunnerTelemetry;
  errors: Array<{ userId: string; error: string }>;
}

export interface ExpiryRunnerOptions {
  now?: Date;
  targetUserIds?: string[];
  alertWindowDays?: number;
  prismaClient?: any;
  skipAdvisoryLock?: boolean;
  sendEmailFn?: (args: any) => Promise<{ success: boolean; error?: string }>;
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
 * Acquires a PostgreSQL session advisory lock to ensure single-runner mutual exclusion.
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
      const client = new Client({ connectionString: process.env.DATABASE_URL });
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
 * Releases the PostgreSQL session advisory lock.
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
        summary: telemetry,
        errors: [],
      };
    }
  }

  try {
    const alertWindowEnd = new Date(now.getTime() + alertWindowDays * 24 * 60 * 60 * 1000);

    // 2. Query Candidate Active Subscriptions approaching expiry in UTC
    const candidates = await db.subscriptionPeriod.findMany({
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
          select: { id: true, email: true, name: true, status: true },
        },
        tier: {
          select: { id: true, name: true, slug: true, isUnlimited: true, accessMode: true },
        },
        offer: {
          select: { id: true, name: true },
        },
      },
      orderBy: { expiresAt: "asc" },
    });

    telemetry.checkedCount = candidates.length;

    for (const sub of candidates) {
      try {
        const evalResult = evaluateCandidateEligibility(sub, now, alertWindowDays);
        if (!evalResult.eligible) {
          telemetry.skippedCount++;
          continue;
        }

        // 3. Early Renewal Guard: If student has a later active subscription period
        // extending past the alert window, they have already renewed their membership.
        const laterActiveSub = await db.subscriptionPeriod.findFirst({
          where: {
            userId: sub.userId,
            status: "ACTIVE",
            expiresAt: { gt: alertWindowEnd },
          },
          select: { id: true, expiresAt: true },
        });

        if (laterActiveSub) {
          telemetry.skippedCount++;
          telemetry.skippedRenewedCount++;
          continue;
        }

        // 4. Tokenized Expiry Deduplication Check
        const expTimestamp = sub.expiresAt.getTime();
        const legacyAlertCutoff = new Date(expTimestamp - 4 * 24 * 60 * 60 * 1000);

        const existingAlert = await db.notification.findFirst({
          where: {
            userId: sub.userId,
            type: "ACCOUNT",
            title: "Membership Expiring Soon",
            OR: [
              { link: { contains: `exp=${expTimestamp}` } },
              {
                link: "/subscribe",
                createdAt: {
                  gte: legacyAlertCutoff,
                  lte: sub.expiresAt,
                },
              },
            ],
          },
          orderBy: { createdAt: "desc" },
        });

        const planName = sub.tierNameSnapshot || sub.tier?.name || sub.offerNameSnapshot || "Membership";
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
        if (existingAlert && (existingAlert.link?.includes("email=failed") || existingAlert.link?.includes("email=pending"))) {
          let emailSent = !sub.user.email;
          if (sub.user.email) {
            try {
              const emailResult = await dispatchEmail({
                email: sub.user.email,
                name: sub.user.name || "Student",
                tierName: planName,
                daysRemaining: evalResult.daysRemaining,
                expiresAt: sub.expiresAt,
                renewalUrl: `${getAppUrl()}/subscribe`,
              });
              emailSent = emailResult?.success !== false;
              if (!emailSent) {
                errors.push({
                  userId: sub.userId,
                  error: sanitizeErrorMessage(emailResult?.error || "Email delivery failed via provider"),
                });
              }
            } catch (emailErr: any) {
              emailSent = false;
              errors.push({
                userId: sub.userId,
                error: sanitizeErrorMessage(`Email retry error: ${emailErr?.message || "Unknown delivery error"}`),
              });
            }
          }

          if (emailSent) {
            await db.notification.update({
              where: { id: existingAlert.id },
              data: {
                link: formatExpiryNotificationLink(sub.expiresAt, "sent"),
              },
            });
            telemetry.retriedEmailCount++;
            telemetry.dispatchedCount++;
          } else {
            telemetry.failureCount++;
          }
          continue;
        }

        // Case C: First-time notification dispatch for this expiry date
        const initialNotification = await db.notification.create({
          data: {
            userId: sub.userId,
            title: "Membership Expiring Soon",
            message: `Your ${planName} plan expires in ${dayText}. Renew manually anytime to keep your learning streak and membership benefits uninterrupted.`,
            type: "ACCOUNT",
            link: formatExpiryNotificationLink(sub.expiresAt, "pending"),
            isPopup: false,
          },
        });

        // 5. External Email Delivery Decoupled from DB Transaction
        let emailDelivered = false;
        if (sub.user.email) {
          try {
            const emailResult = await dispatchEmail({
              email: sub.user.email,
              name: sub.user.name || "Student",
              tierName: planName,
              daysRemaining: evalResult.daysRemaining,
              expiresAt: sub.expiresAt,
              renewalUrl: `${getAppUrl()}/subscribe`,
            });
            emailDelivered = emailResult?.success !== false;
            if (!emailDelivered) {
              errors.push({
                userId: sub.userId,
                error: sanitizeErrorMessage(emailResult?.error || "Email delivery failed via provider"),
              });
            }
          } catch (emailErr: any) {
            emailDelivered = false;
            errors.push({
              userId: sub.userId,
              error: sanitizeErrorMessage(`Email dispatch error: ${emailErr?.message || "Unknown delivery error"}`),
            });
          }
        } else {
          // If user has no email address configured, in-app notification suffices
          emailDelivered = true;
        }

        // 6. Record Final Notification Outcome State
        await db.notification.update({
          where: { id: initialNotification.id },
          data: {
            link: formatExpiryNotificationLink(sub.expiresAt, emailDelivered ? "sent" : "failed"),
          },
        });

        if (emailDelivered) {
          telemetry.dispatchedCount++;
        } else {
          telemetry.failureCount++;
        }
      } catch (candidateErr: any) {
        telemetry.failureCount++;
        errors.push({
          userId: sub.userId,
          error: sanitizeErrorMessage(candidateErr?.message || String(candidateErr)),
        });
      }
    }

    telemetry.durationMs = Date.now() - startTime;

    return {
      success: errors.length === 0 && telemetry.failureCount === 0,
      timestamp: now.toISOString(),
      decision: "DEC-026",
      summary: telemetry,
      errors,
    };
  } finally {
    if (lockAcquired && !options.skipAdvisoryLock) {
      await releaseExpiryRunnerLock(db);
    }
  }
}
