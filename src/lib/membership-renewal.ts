import { ResolvedSubscriptionState } from "@/lib/subscription-resolver";
import {
  runSubscriptionExpiryJob,
  ExpiryRunnerOptions,
  ExpiryRunnerResult,
  ExpiryRunnerTelemetry,
} from "@/lib/subscription-expiry-runner";

/**
 * EDCLIPSE MANUAL RENEWAL & PRE-EXPIRY NOTIFICATION ENGINE (DEC-026)
 *
 * Founder Business Rule DEC-026 (OPEN-DEC-01):
 * 1. Manual renewal only for the initial release.
 * 2. System must NEVER automatically charge payment methods or internal wallets every 30 days.
 * 3. Pre-expiry notifications alert learners in advance of membership expiry.
 * 4. Expired memberships never silently renew or debit wallet balances.
 * 5. Future auto-renewal requires explicit founder decision.
 */

export interface RenewalPolicyStatus {
  autoRenewEnabled: false;
  policy: "MANUAL_RENEWAL_ONLY";
  decision: "DEC-026";
  explanation: string;
}

/**
 * Returns the immutable system-wide subscription renewal policy.
 * Under DEC-026, auto-renew is strictly disabled platform-wide.
 */
export function getSubscriptionRenewalPolicy(): RenewalPolicyStatus {
  return {
    autoRenewEnabled: false,
    policy: "MANUAL_RENEWAL_ONLY",
    decision: "DEC-026",
    explanation: "Edclipse operates strictly on manual subscription renewals. Zero surprise billing or automated wallet deductions.",
  };
}

/**
 * Validates that an incoming subscription renewal request is interactive and manually authorized.
 * Throws or returns an error if any automated background charge is attempted.
 */
export function assertManualRenewalAuthorization(context: {
  isInteractiveUserAction: boolean;
  paymentMethod: string;
}): { allowed: boolean; error?: string } {
  if (!context.isInteractiveUserAction) {
    return {
      allowed: false,
      error: "Automated recurring renewal charges are strictly disabled under DEC-026. Student must manually authorize renewals.",
    };
  }

  return { allowed: true };
}

/**
 * Sends an idempotent pre-expiry notification to a student whose active membership
 * is expiring within the alert window (3 days or fewer remaining).
 *
 * Invariants & Architecture (PR #45 Unified Dispatch):
 * - Delegates directly to `runSubscriptionExpiryJob` with `targetUserIds: [userId]`.
 * - Acquires a per-user advisory lock (`USER_EXPIRY_LOCK_NAMESPACE`, `hashtext(userId)`)
 *   to ensure login checks and background cron jobs cannot concurrently dispatch duplicate
 *   in-app notifications or duplicate transactional emails.
 * - Enforces strictly exactly-once in-app notifications and at-least-once email delivery.
 * - Revalidates subscription state just-in-time under the lock.
 * - Never modifies wallet balance.
 * - Never executes an automatic renewal.
 */
export async function checkAndSendPreExpiryNotification(
  userId: string,
  subState?: ResolvedSubscriptionState,
  now: Date = new Date(),
  options?: Partial<ExpiryRunnerOptions>
): Promise<{ notificationSent: boolean; reason?: string }> {
  // Fast pre-flight check if subState is supplied by caller
  if (subState) {
    if (!subState.hasActiveMembership || !subState.expiresAt) {
      return { notificationSent: false, reason: "NO_ACTIVE_MEMBERSHIP" };
    }

    const msRemaining = subState.expiresAt.getTime() - now.getTime();
    if (msRemaining <= 0) {
      return { notificationSent: false, reason: "ALREADY_EXPIRED" };
    }

    const daysRemaining = Math.ceil(msRemaining / (24 * 60 * 60 * 1000));
    // Alert window: 3 days or fewer remaining
    if (daysRemaining > 3) {
      return { notificationSent: false, reason: "NOT_IN_ALERT_WINDOW" };
    }
  }

  try {
    const jobResult = await runSubscriptionExpiryJob({
      now,
      targetUserIds: [userId],
      alertWindowDays: 3,
      skipAdvisoryLock: true, // Login hook skips global batch cron lock; relies on per-user advisory lock
      ...options,
    });

    if (jobResult.summary.dispatchedCount > 0) {
      return { notificationSent: true, reason: "NOTIFICATION_DISPATCHED" };
    }
    if (jobResult.summary.skippedAlreadyNotifiedCount > 0) {
      return { notificationSent: false, reason: "ALREADY_NOTIFIED_RECENTLY" };
    }
    if (jobResult.summary.skippedRenewedCount > 0) {
      return { notificationSent: false, reason: "ALREADY_RENEWED" };
    }
    if (jobResult.code === "USER_LOCKED" || jobResult.code === "RUNNER_LOCKED") {
      return { notificationSent: false, reason: "CONCURRENT_DISPATCH_IN_PROGRESS" };
    }
    if (jobResult.summary.failureCount > 0) {
      return { notificationSent: false, reason: "EMAIL_DISPATCH_FAILED" };
    }
    return { notificationSent: false, reason: "NO_ACTIVE_MEMBERSHIP" };
  } catch (err: any) {
    console.error("[ExpiryNotification] Safe failure during checkAndSendPreExpiryNotification:", err);
    return { notificationSent: false, reason: "DISPATCH_ERROR" };
  }
}

export interface ExpiryDispatchResult extends ExpiryRunnerTelemetry {
  success: boolean;
  code?: string;
  message?: string;
  checkedCount: number;
  dispatchedCount: number;
  skippedCount: number;
  errors: Array<{ userId: string; error: string }>;
}

/**
 * Scheduled/Administrative batch worker for T-minus-three-day subscription expiry alerts.
 * Operates independently of student website visits.
 * Backwards-compatible facade that delegates directly to runSubscriptionExpiryJob.
 */
export async function dispatchAllSubscriptionExpiryNotifications(
  now: Date = new Date(),
  targetUserIds?: string[],
  options?: Partial<ExpiryRunnerOptions>
): Promise<ExpiryDispatchResult> {
  const jobResult: ExpiryRunnerResult = await runSubscriptionExpiryJob({
    now,
    targetUserIds,
    ...options,
  });

  return {
    ...jobResult.summary,
    success: jobResult.success,
    code: jobResult.code,
    message: jobResult.message,
    checkedCount: jobResult.summary.checkedCount,
    dispatchedCount: jobResult.summary.dispatchedCount,
    skippedCount: jobResult.summary.skippedCount,
    errors: jobResult.errors,
  };
}
