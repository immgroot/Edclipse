/**
 * EDCLIPSE STARTER TIER LIFECYCLE & CREDIT ISSUANCE ENGINE (DEC-027)
 *
 * Founder Business Rule DEC-027 (OPEN-DEC-02):
 * 1. Free Starter 30-day rolling credit issuance is paused while an active qualifying paid membership exists.
 * 2. System does not accumulate or defer Starter credits during paid periods (Zero debt stacking).
 * 3. Resumes deterministically post-expiry without backlog stacking.
 * 4. Legitimate existing course entitlements and learning progress remain 100% preserved.
 */

export interface StarterIssuanceEvaluation {
  isEligible: boolean;
  isPaused: boolean;
  pauseReason: "ACTIVE_PAID_MEMBERSHIP" | null;
  activePaidTierSlug: string | null;
  activePaidExpiresAt: Date | null;
  resumeDate: Date | null;
  accumulatedDeferredCredits: 0; // Strictly 0 per DEC-027 invariant
  currentCycleStart: Date;
  nextCycleDate: Date;
  explanation: string;
}

/**
 * Checks whether Starter credit issuance is currently paused due to an active paid subscription.
 */
export function isStarterCreditPaused(
  activeSubscription: {
    status?: string | null;
    expiresAt?: Date | string | null;
    tier?: { slug?: string | null } | null;
    tierSlug?: string | null;
  } | null,
  now: Date = new Date()
): boolean {
  if (!activeSubscription) return false;
  if (activeSubscription.status !== "ACTIVE") return false;
  if (activeSubscription.expiresAt && new Date(activeSubscription.expiresAt) <= now) return false;

  const slug = activeSubscription.tier?.slug || activeSubscription.tierSlug;
  // Non-starter active tiers (e.g. core, plus, elite, standard, pro, unlimited) pause Starter issuance
  return Boolean(slug && slug.toLowerCase() !== "starter");
}

/**
 * Evaluates Starter tier credit issuance state, rolling cycle boundaries, and pause/resume rules.
 * Enforces zero-backlog accumulation during paid periods.
 */
export function evaluateStarterCreditIssuance(params: {
  userId: string;
  userCreatedAt?: Date | string | null;
  activeSubscription?: {
    id?: string;
    status?: string | null;
    expiresAt?: Date | string | null;
    tier?: { slug?: string | null } | null;
    tierSlug?: string | null;
  } | null;
  lastExpiredSubscription?: {
    expiresAt?: Date | string | null;
    tier?: { slug?: string | null } | null;
    tierSlug?: string | null;
  } | null;
  now?: Date;
}): StarterIssuanceEvaluation {
  const now = params.now || new Date();
  const activeSub = params.activeSubscription || null;
  const isPaused = isStarterCreditPaused(activeSub, now);

  const CYCLE_DURATION_MS = 30 * 24 * 60 * 60 * 1000;

  if (isPaused && activeSub) {
    const expiresAt = activeSub.expiresAt ? new Date(activeSub.expiresAt) : now;
    const tierSlug = activeSub.tier?.slug || activeSub.tierSlug || "paid";

    return {
      isEligible: false,
      isPaused: true,
      pauseReason: "ACTIVE_PAID_MEMBERSHIP",
      activePaidTierSlug: tierSlug,
      activePaidExpiresAt: expiresAt,
      resumeDate: expiresAt,
      accumulatedDeferredCredits: 0,
      currentCycleStart: now,
      nextCycleDate: expiresAt,
      explanation: `Starter credit issuance is paused while your active ${tierSlug.toUpperCase()} membership is active. Issuance will resume on ${expiresAt.toISOString().split("T")[0]} without deferred credit backlog.`,
    };
  }

  // Resumed or Standalone Starter Tier:
  // Deterministic Cycle Rule:
  // If user previously had a paid subscription, the current Starter cycle starts at its expiration.
  // Otherwise, cycles start from user registration.
  let cycleAnchor = params.userCreatedAt ? new Date(params.userCreatedAt) : now;
  if (
    params.lastExpiredSubscription?.expiresAt &&
    new Date(params.lastExpiredSubscription.expiresAt) <= now
  ) {
    cycleAnchor = new Date(params.lastExpiredSubscription.expiresAt);
  }

  // Calculate the current active 30-day window relative to the anchor
  const elapsedMs = Math.max(0, now.getTime() - cycleAnchor.getTime());
  const cyclesCompleted = Math.floor(elapsedMs / CYCLE_DURATION_MS);
  const currentCycleStart = new Date(cycleAnchor.getTime() + cyclesCompleted * CYCLE_DURATION_MS);
  const nextCycleDate = new Date(currentCycleStart.getTime() + CYCLE_DURATION_MS);

  return {
    isEligible: true,
    isPaused: false,
    pauseReason: null,
    activePaidTierSlug: null,
    activePaidExpiresAt: null,
    resumeDate: null,
    accumulatedDeferredCredits: 0, // Invariant: No backlog stacking
    currentCycleStart,
    nextCycleDate,
    explanation: `Active Starter tier. Next rolling credit issuance cycle on ${nextCycleDate.toISOString().split("T")[0]}.`,
  };
}
