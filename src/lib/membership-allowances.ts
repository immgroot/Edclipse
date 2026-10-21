/**
 * EDCLIPSE MEMBERSHIP TIER ALLOWANCE RESOLUTION (DEC-030)
 *
 * Founder Business Rule DEC-030 (OPEN-DEC-05):
 * Baseline Membership Tier Catalog & Allowance Matrix:
 * - Starter: Free, 1 credit initial / 1 credit renewal
 * - Core: $2.49 / Rs 400, 2 credits initial / 1 credit renewal
 * - Plus: $3.99 / Rs 699, 5 credits initial / 3 credits renewal
 * - Elite: $7.49 / Rs 1,499, 8 credits initial / 5 credits renewal
 *
 * Anti-Exploit Rules:
 * - First-purchase allowance is granted on user's first subscription to the tier.
 * - Renewal allowance is granted on subsequent 30-day renewals.
 * - Repeated initial bonus claims on renewal or post-expiration re-enrollment are strictly blocked.
 * - Admins can override initial and renewal allowances per tier.
 */

export interface TierAllowanceConfig {
  initialAllowance: number;
  renewalAllowance: number;
  isUnlimited: boolean;
}

export const BASELINE_TIER_ALLOWANCES: Record<string, { initial: number; renewal: number }> = {
  starter: { initial: 1, renewal: 1 },
  core: { initial: 2, renewal: 1 },
  plus: { initial: 5, renewal: 3 },
  elite: { initial: 8, renewal: 5 },
  standard: { initial: 3, renewal: 2 },
  pro: { initial: 5, renewal: 3 },
  unlimited: { initial: 999, renewal: 999 },
};

/**
 * Returns the configured initial and renewal course allowances for a membership tier.
 */
export function getTierAllowanceConfig(tier: {
  slug?: string | null;
  courseAllowance?: number | null;
  renewalAllowance?: number | null;
  isUnlimited?: boolean | null;
}): TierAllowanceConfig {
  if (tier.isUnlimited) {
    return { initialAllowance: 999, renewalAllowance: 999, isUnlimited: true };
  }

  const slug = (tier.slug || "").toLowerCase().trim();
  const baseline = BASELINE_TIER_ALLOWANCES[slug];

  // Database override takes precedence if explicitly configured and > 0
  const initialAllowance =
    typeof tier.courseAllowance === "number" && tier.courseAllowance > 0
      ? tier.courseAllowance
      : baseline?.initial ?? 3;

  const renewalAllowance =
    typeof (tier as any).renewalAllowance === "number" && (tier as any).renewalAllowance > 0
      ? (tier as any).renewalAllowance
      : baseline?.renewal ?? Math.min(initialAllowance, 1);

  return {
    initialAllowance,
    renewalAllowance,
    isUnlimited: false,
  };
}

/**
 * Resolves the exact course allowance for a tier purchase, cleanly distinguishing
 * between initial first-time purchases and subsequent 30-day renewals.
 */
export function resolvePurchaseAllowance(
  tier: {
    slug?: string | null;
    courseAllowance?: number | null;
    renewalAllowance?: number | null;
    isUnlimited?: boolean | null;
  },
  isRenewal: boolean
): {
  allowance: number;
  isRenewal: boolean;
  allowanceType: "INITIAL" | "RENEWAL" | "UNLIMITED";
  explanation: string;
} {
  const config = getTierAllowanceConfig(tier);

  if (config.isUnlimited) {
    return {
      allowance: 999,
      isRenewal,
      allowanceType: "UNLIMITED",
      explanation: "Unlimited courses included with membership.",
    };
  }

  if (isRenewal) {
    return {
      allowance: config.renewalAllowance,
      isRenewal: true,
      allowanceType: "RENEWAL",
      explanation: `Granted 30-day renewal allowance of ${config.renewalAllowance} course credit${
        config.renewalAllowance > 1 ? "s" : ""
      } (DEC-030).`,
    };
  }

  return {
    allowance: config.initialAllowance,
    isRenewal: false,
    allowanceType: "INITIAL",
    explanation: `Granted initial first-purchase allowance of ${config.initialAllowance} course credits (DEC-030).`,
  };
}
