/**
 * EDCLIPSE STARTER TIER LIFECYCLE & CREDIT REDEMPTION ENGINE
 * 
 * Formal Business Rule Alignments:
 * - DEC-002: Fixed 1-Credit Course Redemption Invariant. Every credit-eligible unlock costs exactly 1 credit across all tiers.
 * - DEC-003: Mandatory explicit manual confirmation by student (no auto-spend/auto-renewal).
 * - DEC-004: Starter Free Tier monthly cycle & non-stacking credits:
 *   - 1 credit granted upon email verification.
 *   - 1 credit per rolling 30-day interval (30 * 86,400s).
 *   - Maximum balance is 1 (non-stacking). Unused credits expire at cycle boundary.
 *   - Historical learning progress, notes, bookmarks, and quiz scores remain permanently preserved.
 * - DEC-027: Starter credit issuance is strictly paused while an active paid membership is active.
 *   Resumes deterministically post-expiry without backlog debt accumulation.
 * - DEC-028: Redeemed course access duration is strictly 30 days (Enrollment.expiresAt = now + 30 days),
 *   independent of underlying membership cycle duration.
 * - DEC-029: Direct monetary/wallet purchases are 100% ad-free during valid access.
 */

import { prisma } from "@/lib/db";
import { isStarterCreditPaused } from "./starter-tier";

export const STARTER_CYCLE_DAYS = 30;
export const STARTER_CYCLE_MS = STARTER_CYCLE_DAYS * 24 * 60 * 60 * 1000;
export const STARTER_COURSE_ACCESS_DAYS = 30;
export const STARTER_COURSE_ACCESS_MS = STARTER_COURSE_ACCESS_DAYS * 24 * 60 * 60 * 1000;
export const STARTER_MAX_CREDIT_BALANCE = 1;

export type CourseAccessMode =
  | "FREE"
  | "PAID"
  | "CREDIT_ONLY"
  | "PAID_OR_CREDITS"
  | "MEMBERSHIP_INCLUDED";

export interface StarterCycleState {
  isVerified: boolean;
  isEligible: boolean;
  isPaused: boolean;
  pauseReason: "ACTIVE_PAID_MEMBERSHIP" | "UNVERIFIED_EMAIL" | "ACCOUNT_NOT_ACTIVE" | null;
  activePaidTierSlug: string | null;
  activePaidExpiresAt: Date | null;
  resumeDate: Date | null;
  availableCredits: number; // 0 or 1 (strictly non-stacking per DEC-004)
  currentCycleStart: Date;
  nextCycleDate: Date;
  cycleRedeemed: boolean;
  lastRedemptionAt: Date | null;
  explanation: string;
}

/**
 * Evaluates the 5 Course Access Modes for a course.
 */
export function determineCourseAccessMode(params: {
  isFree: boolean;
  isPurchasable: boolean;
  isAllowanceEligible: boolean;
  isIncludedInActiveMembership?: boolean;
}): CourseAccessMode {
  if (params.isIncludedInActiveMembership) {
    return "MEMBERSHIP_INCLUDED";
  }

  if (params.isFree) {
    return "FREE";
  }

  if (params.isAllowanceEligible && !params.isPurchasable) {
    return "CREDIT_ONLY";
  }

  if (params.isAllowanceEligible && params.isPurchasable) {
    return "PAID_OR_CREDITS";
  }

  return "PAID";
}

/**
 * Computes the rolling 30-day Starter cycle state for a user.
 */
export async function getStarterCycleState(
  userId: string,
  options?: { now?: Date; tx?: any }
): Promise<StarterCycleState> {
  const now = options?.now || new Date();
  const db = options?.tx || prisma;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      emailVerifiedAt: true,
      status: true,
      createdAt: true,
      freeCourseAllowance: true,
    },
  });

  if (!user) {
    return {
      isVerified: false,
      isEligible: false,
      isPaused: false,
      pauseReason: "UNVERIFIED_EMAIL",
      activePaidTierSlug: null,
      activePaidExpiresAt: null,
      resumeDate: null,
      availableCredits: 0,
      currentCycleStart: now,
      nextCycleDate: new Date(now.getTime() + STARTER_CYCLE_MS),
      cycleRedeemed: false,
      lastRedemptionAt: null,
      explanation: "User account not found.",
    };
  }

  // 1. Email verification eligibility gate (DEC-004)
  if (!user.emailVerifiedAt) {
    return {
      isVerified: false,
      isEligible: false,
      isPaused: false,
      pauseReason: "UNVERIFIED_EMAIL",
      activePaidTierSlug: null,
      activePaidExpiresAt: null,
      resumeDate: null,
      availableCredits: 0,
      currentCycleStart: user.createdAt,
      nextCycleDate: new Date(user.createdAt.getTime() + STARTER_CYCLE_MS),
      cycleRedeemed: false,
      lastRedemptionAt: null,
      explanation: "Email verification required to activate Starter tier credits (DEC-004).",
    };
  }

  // 2. Account active state gate
  if (user.status !== "ACTIVE") {
    return {
      isVerified: true,
      isEligible: false,
      isPaused: false,
      pauseReason: "ACCOUNT_NOT_ACTIVE",
      activePaidTierSlug: null,
      activePaidExpiresAt: null,
      resumeDate: null,
      availableCredits: 0,
      currentCycleStart: user.emailVerifiedAt,
      nextCycleDate: new Date(user.emailVerifiedAt.getTime() + STARTER_CYCLE_MS),
      cycleRedeemed: false,
      lastRedemptionAt: null,
      explanation: `Account status is ${user.status}. Active account required.`,
    };
  }

  // 3. Check for active paid subscription (DEC-027 Pause Engine)
  const activeSub = await db.subscriptionPeriod.findFirst({
    where: {
      userId,
      status: "ACTIVE",
      expiresAt: { gt: now },
    },
    orderBy: { expiresAt: "desc" },
    include: { tier: true },
  });

  const isPaused = isStarterCreditPaused(activeSub, now);
  if (isPaused && activeSub) {
    const tierSlug = activeSub.tier?.slug || "paid";
    const expiresAt = activeSub.expiresAt;
    return {
      isVerified: true,
      isEligible: false,
      isPaused: true,
      pauseReason: "ACTIVE_PAID_MEMBERSHIP",
      activePaidTierSlug: tierSlug,
      activePaidExpiresAt: expiresAt,
      resumeDate: expiresAt,
      availableCredits: 0, // Invariant: Starter credits paused during paid membership
      currentCycleStart: now,
      nextCycleDate: expiresAt,
      cycleRedeemed: false,
      lastRedemptionAt: null,
      explanation: `Starter credit issuance is paused while active ${tierSlug.toUpperCase()} membership is active (DEC-027). Resumes on ${expiresAt.toISOString().split("T")[0]} with zero backlog accumulation.`,
    };
  }

  // 4. Compute deterministic rolling 30-day window anchor
  // If user previously had a paid subscription, anchor to its expiration date.
  // Otherwise anchor to user email verification date.
  let cycleAnchor = user.emailVerifiedAt;
  const latestExpiredSub = await db.subscriptionPeriod.findFirst({
    where: {
      userId,
      status: { in: ["EXPIRED", "ACTIVE"] },
      expiresAt: { lte: now },
    },
    orderBy: { expiresAt: "desc" },
  });

  if (latestExpiredSub?.expiresAt && latestExpiredSub.expiresAt <= now) {
    cycleAnchor = latestExpiredSub.expiresAt;
  }

  const elapsedMs = Math.max(0, now.getTime() - cycleAnchor.getTime());
  const cyclesCompleted = Math.floor(elapsedMs / STARTER_CYCLE_MS);
  const currentCycleStart = new Date(cycleAnchor.getTime() + cyclesCompleted * STARTER_CYCLE_MS);
  const nextCycleDate = new Date(currentCycleStart.getTime() + STARTER_CYCLE_MS);

  // 5. Query if student redeemed a Starter credit in the current rolling cycle
  const currentCycleRedemption = await db.enrollment.findFirst({
    where: {
      userId,
      consumesFreeSlot: true,
      subscriptionPeriodId: null, // Starter tier redemptions have no subscriptionPeriodId
      grantedAt: {
        gte: currentCycleStart,
        lt: nextCycleDate,
      },
    },
    orderBy: { grantedAt: "desc" },
  });

  const cycleRedeemed = Boolean(currentCycleRedemption);
  const availableCredits = cycleRedeemed ? 0 : STARTER_MAX_CREDIT_BALANCE; // DEC-004: strictly non-stacking (max 1)

  return {
    isVerified: true,
    isEligible: true,
    isPaused: false,
    pauseReason: null,
    activePaidTierSlug: null,
    activePaidExpiresAt: null,
    resumeDate: null,
    availableCredits,
    currentCycleStart,
    nextCycleDate,
    cycleRedeemed,
    lastRedemptionAt: currentCycleRedemption?.grantedAt || null,
    explanation: cycleRedeemed
      ? `Starter credit already used for current 30-day cycle. Next credit available on ${nextCycleDate.toISOString().split("T")[0]}.`
      : `1 Starter credit available for current 30-day cycle (renews on ${nextCycleDate.toISOString().split("T")[0]}).`,
  };
}

/**
 * Grants initial Starter credit upon email verification (DEC-004).
 */
export async function grantInitialStarterCredit(
  userId: string,
  tx?: any
): Promise<boolean> {
  const db = tx || prisma;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, emailVerifiedAt: true, status: true, freeCourseAllowance: true },
  });

  if (!user || !user.emailVerifiedAt) {
    return false;
  }

  await db.user.update({
    where: { id: userId },
    data: {
      freeCourseAllowance: STARTER_MAX_CREDIT_BALANCE,
    },
  });

  return true;
}
