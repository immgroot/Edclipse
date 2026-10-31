import { prisma } from "@/lib/db";
import { ResolvedSubscriptionState } from "@/lib/subscription-resolver";
import { sendSubscriptionExpiryEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/app-url";
import {
  runSubscriptionExpiryJob,
  formatExpiryNotificationLink,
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
 * Invariants:
 * - Sends at most once per 24-hour window per user, and tokenized per exact expiration timestamp.
 * - Never modifies wallet balance.
 * - Never executes an automatic renewal.
 */
export async function checkAndSendPreExpiryNotification(
  userId: string,
  subState: ResolvedSubscriptionState,
  now: Date = new Date()
): Promise<{ notificationSent: boolean; reason?: string }> {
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

  // Idempotency: Check if a pre-expiry notification was already sent for this exact
  // expiration timestamp, or within the last 24-hour window.
  const expTimestamp = subState.expiresAt.getTime();
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const existingAlert = await prisma.notification.findFirst({
    where: {
      userId,
      type: "ACCOUNT",
      title: "Membership Expiring Soon",
      OR: [
        { link: { contains: `exp=${expTimestamp}` } },
        { createdAt: { gte: twentyFourHoursAgo } },
      ],
    },
  });

  if (existingAlert) {
    return { notificationSent: false, reason: "ALREADY_NOTIFIED_RECENTLY" };
  }

  const planName = subState.tierName || "Membership";
  const dayText = daysRemaining === 1 ? "1 day" : `${daysRemaining} days`;

  // Create in-app notification with pending tokenized link
  const notification = await prisma.notification.create({
    data: {
      userId,
      title: "Membership Expiring Soon",
      message: `Your ${planName} plan expires in ${dayText}. Renew manually anytime to keep your learning streak and membership benefits uninterrupted.`,
      type: "ACCOUNT",
      link: formatExpiryNotificationLink(subState.expiresAt, "pending"),
      isPopup: false,
    },
  });

  // Also dispatch email alert safely without blocking
  let emailDelivered = false;
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    });
    if (user?.email) {
      const emailRes = await sendSubscriptionExpiryEmail({
        email: user.email,
        name: user.name || "Student",
        tierName: planName,
        daysRemaining,
        expiresAt: subState.expiresAt,
        renewalUrl: `${getAppUrl()}/subscribe`,
      });
      emailDelivered = emailRes?.success !== false;
    } else {
      emailDelivered = true;
    }
  } catch (emailErr) {
    console.error("[ExpiryNotification] Email dispatch failed non-blockingly:", emailErr);
    emailDelivered = false;
  }

  // Update tokenized notification status
  await prisma.notification.update({
    where: { id: notification.id },
    data: {
      link: formatExpiryNotificationLink(subState.expiresAt, emailDelivered ? "sent" : "failed"),
    },
  });

  return { notificationSent: true, reason: "NOTIFICATION_DISPATCHED" };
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
  targetUserIds?: string[]
): Promise<ExpiryDispatchResult> {
  const jobResult: ExpiryRunnerResult = await runSubscriptionExpiryJob({
    now,
    targetUserIds,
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
