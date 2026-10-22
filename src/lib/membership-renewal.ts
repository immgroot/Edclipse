import { prisma } from "@/lib/db";
import { ResolvedSubscriptionState } from "@/lib/subscription-resolver";
import { sendSubscriptionExpiryEmail } from "@/lib/email";
import { getAppUrl } from "@/lib/app-url";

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
 * - Sends at most once per 24-hour window per user.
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

  // Idempotency: Check if a pre-expiry notification was already sent in the last 24 hours
  const twentyFourHoursAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const existingAlert = await prisma.notification.findFirst({
    where: {
      userId,
      type: "ACCOUNT",
      title: "Membership Expiring Soon",
      createdAt: { gte: twentyFourHoursAgo },
    },
  });

  if (existingAlert) {
    return { notificationSent: false, reason: "ALREADY_NOTIFIED_RECENTLY" };
  }

  const planName = subState.tierName || "Membership";
  const dayText = daysRemaining === 1 ? "1 day" : `${daysRemaining} days`;

  await prisma.notification.create({
    data: {
      userId,
      title: "Membership Expiring Soon",
      message: `Your ${planName} plan expires in ${dayText}. Renew manually anytime to keep your learning streak and membership benefits uninterrupted.`,
      type: "ACCOUNT",
      link: "/subscribe",
      isPopup: false,
    },
  });

  // Also dispatch email alert safely without blocking
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, name: true },
    });
    if (user?.email) {
      await sendSubscriptionExpiryEmail({
        email: user.email,
        name: user.name || "Student",
        tierName: planName,
        daysRemaining,
        expiresAt: subState.expiresAt,
        renewalUrl: `${getAppUrl()}/subscribe`,
      });
    }
  } catch (emailErr) {
    console.error("[ExpiryNotification] Email dispatch failed non-blockingly:", emailErr);
  }

  return { notificationSent: true, reason: "NOTIFICATION_DISPATCHED" };
}

export interface ExpiryDispatchResult {
  checkedCount: number;
  dispatchedCount: number;
  skippedCount: number;
  errors: Array<{ userId: string; error: string }>;
}

/**
 * Scheduled/Administrative batch worker for T-minus-three-day subscription expiry alerts.
 * Operates independently of student website visits.
 */
export async function dispatchAllSubscriptionExpiryNotifications(
  now: Date = new Date(),
  targetUserIds?: string[]
): Promise<ExpiryDispatchResult> {
  const threeDaysFromNow = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);

  const expiringSubs = await prisma.subscriptionPeriod.findMany({
    where: {
      status: "ACTIVE",
      expiresAt: {
        gt: now,
        lte: threeDaysFromNow,
      },
      ...(targetUserIds && targetUserIds.length > 0 ? { userId: { in: targetUserIds } } : {}),
    },
    include: {
      tier: true,
      offer: true,
    },
    orderBy: { expiresAt: "asc" },
  });

  let dispatchedCount = 0;
  let skippedCount = 0;
  const errors: Array<{ userId: string; error: string }> = [];

  for (const sub of expiringSubs) {
    try {
      // If student already renewed early, their latest active sub expires after threeDaysFromNow
      const laterSub = await prisma.subscriptionPeriod.findFirst({
        where: {
          userId: sub.userId,
          status: "ACTIVE",
          expiresAt: { gt: threeDaysFromNow },
        },
        select: { id: true },
      });
      if (laterSub) {
        skippedCount++;
        continue;
      }
      const subState: ResolvedSubscriptionState = {
        hasActiveMembership: true,
        membershipType: sub.tier?.isUnlimited ? "UNLIMITED" : "NORMAL",
        expiresAt: sub.expiresAt,
        startedAt: sub.startedAt,
        subscriptionId: sub.id,
        tierId: sub.tierId,
        tierName: sub.tierNameSnapshot || sub.tier?.name || sub.offerNameSnapshot || "Membership",
        tierSlug: sub.tier?.slug || null,
        accessMode: (sub.tier?.accessMode as any) || "SELECTED_COURSE_RULES",
        offerName: sub.offerNameSnapshot || null,
        allowance: {
          total: sub.totalAllowanceSnapshot,
          used: 0,
          remaining: sub.totalAllowanceSnapshot,
          isUnlimited: Boolean(sub.tier?.isUnlimited),
        },
        isExpired: false,
        isCancelled: false,
      };

      const res = await checkAndSendPreExpiryNotification(sub.userId, subState, now);
      if (res.notificationSent) {
        dispatchedCount++;
      } else {
        skippedCount++;
      }
    } catch (err: any) {
      errors.push({ userId: sub.userId, error: err?.message || String(err) });
    }
  }

  return {
    checkedCount: expiringSubs.length,
    dispatchedCount,
    skippedCount,
    errors,
  };
}
