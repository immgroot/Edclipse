import { prisma } from "@/lib/db";
import { evaluateStarterCreditIssuance, StarterIssuanceEvaluation } from "./starter-tier";
import { getStarterCycleState } from "./starter-lifecycle";

export interface ResolvedAllowance {
  total: number;
  used: number;
  remaining: number;
  isUnlimited: boolean;
  offerName?: string;
  tierName?: string;
}

export interface ResolvedSubscriptionState {
  hasActiveMembership: boolean;
  membershipType: "NONE" | "NORMAL" | "UNLIMITED";
  expiresAt: Date | null;
  startedAt: Date | null;
  subscriptionId: string | null;
  tierId: string | null;
  tierName: string | null;
  tierSlug: string | null;
  accessMode: "SELECTED_COURSE_RULES" | "ALL_PUBLISHED_COURSES_INCLUDED" | "UNLIMITED_ALLOWANCE" | null;
  offerName: string | null;
  allowance: ResolvedAllowance;
  isExpired: boolean;
  isCancelled: boolean;
  lastSubscriptionStatus?: string | null;
  starterIssuance?: StarterIssuanceEvaluation;
}

/**
 * Server-authoritative subscription & allowance resolver.
 * SINGLE SOURCE OF TRUTH across Navbar, Account, Subscribe, Course Access, and Checkout.
 *
 * Rules:
 * 1. An active subscription MUST have status === "ACTIVE" and expiresAt > now.
 * 2. If no active subscription exists (or if expired, cancelled, revoked, refunded):
 *    - hasActiveMembership = false
 *    - membershipType = "NONE"
 *    - allowance.remaining = 0
 *    - allowance.total = 0 (or historical snapshot)
 * 3. If active subscription exists:
 *    - total = totalAllowanceSnapshot
 *    - used = count of active enrollments consuming free slot
 *    - remaining = isUnlimited ? 9999 : Math.max(0, total - used)
 */
export async function resolveUserSubscription(
  userId: string
): Promise<ResolvedSubscriptionState> {
  const now = new Date();

  // 1. Find currently running active subscription period (where startedAt <= now and expiresAt > now)
  let activeSub = await prisma.subscriptionPeriod.findFirst({
    where: {
      userId,
      status: "ACTIVE",
      startedAt: { lte: now },
      expiresAt: { gt: now },
    },
    orderBy: { startedAt: "desc" },
    include: {
      tier: true,
      offer: true,
    },
  });

  // Fallback: If no period has startedAt <= now but an active future period exists (e.g. advance activation)
  if (!activeSub) {
    activeSub = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
      orderBy: { startedAt: "asc" },
      include: {
        tier: true,
        offer: true,
      },
    });
  }

  if (activeSub) {
    // Determine overall membership expiration across all contiguous/future active periods
    const latestActiveSub = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
      orderBy: { expiresAt: "desc" },
      select: { expiresAt: true },
    });
    const overallExpiresAt = latestActiveSub?.expiresAt || activeSub.expiresAt;

    // Mode 3 (UNLIMITED_ALLOWANCE) is credit-based catalog selection: it spends configured allowance credits!
    // It is NOT infinite credits. Only true isUnlimited or >=999 snapshot is unlimited.
    const isUnlimited =
      Boolean(activeSub.tier?.isUnlimited) ||
      activeSub.baseAllowanceSnapshot >= 999 ||
      activeSub.totalAllowanceSnapshot >= 999;

    // Count and sum allowanceCost across enrollments that consume allowance under this active subscription
    const activeEnrollments = await prisma.enrollment.findMany({
      where: {
        userId,
        status: { in: ["ACTIVE", "REVOKED"] },
        consumesFreeSlot: true,
        OR: [
          { subscriptionPeriodId: activeSub.id },
          { grantedAt: { gte: activeSub.startedAt, lte: activeSub.expiresAt } },
        ],
      },
      select: { allowanceCost: true },
    });

    const usedCount = activeEnrollments.reduce((sum, enr) => sum + (enr.allowanceCost || 1), 0);

    const totalAllowance = isUnlimited
      ? 999
      : activeSub.totalAllowanceSnapshot || activeSub.tier?.courseAllowance || 3;
    const remaining = isUnlimited ? 999 : Math.max(0, totalAllowance - usedCount);

    const displayName =
      activeSub.tierNameSnapshot ||
      activeSub.tier?.name ||
      activeSub.offerNameSnapshot ||
      activeSub.offer?.name ||
      "Membership";

    return {
      hasActiveMembership: true,
      membershipType: isUnlimited ? "UNLIMITED" : "NORMAL",
      expiresAt: overallExpiresAt,
      startedAt: activeSub.startedAt,
      subscriptionId: activeSub.id,
      tierId: activeSub.tierId,
      tierName: activeSub.tier?.name || activeSub.tierNameSnapshot || null,
      tierSlug: activeSub.tier?.slug || null,
      accessMode: (activeSub.tier?.accessMode as any) || "SELECTED_COURSE_RULES",
      offerName: activeSub.offer?.name || activeSub.offerNameSnapshot || null,
      allowance: {
        total: isUnlimited ? 0 : totalAllowance,
        used: usedCount,
        remaining,
        isUnlimited,
        tierName: displayName,
        offerName: displayName,
      },
      isExpired: false,
      isCancelled: false,
      lastSubscriptionStatus: "ACTIVE",
      starterIssuance: evaluateStarterCreditIssuance({
        userId,
        activeSubscription: activeSub,
        now,
      }),
    };
  }

  // No active subscription: check most recent historical subscription for diagnostic/state display
  const latestHistoricalSub = await prisma.subscriptionPeriod.findFirst({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: { tier: true, offer: true },
  });

  const isExpired = Boolean(
    latestHistoricalSub &&
      (latestHistoricalSub.status === "EXPIRED" ||
        (latestHistoricalSub.status === "ACTIVE" && latestHistoricalSub.expiresAt <= now))
  );

  const isCancelled = Boolean(
    latestHistoricalSub &&
      (latestHistoricalSub.status === "CANCELLED" ||
        latestHistoricalSub.status === "REVOKED" ||
        latestHistoricalSub.status === "REFUNDED")
  );

  const starterState = await getStarterCycleState(userId, { now });

  return {
    hasActiveMembership: false,
    membershipType: "NONE",
    expiresAt: latestHistoricalSub?.expiresAt || null,
    startedAt: latestHistoricalSub?.startedAt || null,
    subscriptionId: null,
    tierId: null,
    tierName: starterState.isEligible ? "Starter (Free)" : null,
    tierSlug: starterState.isEligible ? "starter" : null,
    accessMode: null,
    offerName: null,
    allowance: {
      total: starterState.isEligible ? 1 : 0,
      used: starterState.cycleRedeemed ? 1 : 0,
      remaining: starterState.availableCredits,
      isUnlimited: false,
      offerName: latestHistoricalSub?.offerNameSnapshot || undefined,
      tierName: starterState.isEligible ? "Starter (Free)" : (latestHistoricalSub?.tierNameSnapshot || undefined),
    },
    isExpired,
    isCancelled,
    lastSubscriptionStatus: latestHistoricalSub?.status || null,
    starterIssuance: evaluateStarterCreditIssuance({
      userId,
      activeSubscription: null,
      lastExpiredSubscription: latestHistoricalSub,
      now,
    }),
  };
}

/**
 * Reconciles the User table database row (membershipType, freeCourseAllowance, membershipExpiresAt)
 * with the server-authoritative resolver.
 * Eliminates state drift across old static columns.
 */
export async function syncUserMembership(userId: string): Promise<ResolvedSubscriptionState> {
  const resolved = await resolveUserSubscription(userId);

  await prisma.user.update({
    where: { id: userId },
    data: {
      membershipType: resolved.membershipType,
      freeCourseAllowance: resolved.allowance.remaining,
      isUnlimitedFreeCourses: resolved.allowance.isUnlimited,
      membershipExpiresAt: resolved.expiresAt,
    },
  });

  return resolved;
}
