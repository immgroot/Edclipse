import { prisma } from "@/lib/db";

export interface FeatureCheckResult {
  allowed: boolean;
  reason: string;
  source: "GLOBAL" | "OVERRIDE" | "KILL_SWITCH";
  expiresAt?: string | null;
}

export const DEFAULT_FEATURES = [
  {
    key: "feature.free_trial",
    name: "24-Hour Free Trial",
    description: "Allows eligible learners to activate a one-time 24-hour trial of any course.",
    enabled: true,
  },
  {
    key: "feature.wallet",
    name: "Edclipse Wallet",
    description: "Enables wallet balances, transaction ledgers, and wallet-based checkouts.",
    enabled: true,
  },
  {
    key: "feature.wallet_topup",
    name: "Wallet Top-Ups",
    description: "Allows students to submit manual wallet top-up payment requests.",
    enabled: true,
  },
  {
    key: "feature.subscriptions",
    name: "Memberships & Subscriptions",
    description: "Enables subscription offers, recurring allowance quotas, and membership periods.",
    enabled: true,
  },
  {
    key: "feature.individual_purchase",
    name: "Individual Course Purchases",
    description: "Allows learners to purchase individual courses with 90-day access.",
    enabled: true,
  },
  {
    key: "feature.rewards",
    name: "Loyalty & Rewards Program",
    description: "Enables points earning, reward catalog browsing, and reward redemptions.",
    enabled: true,
  },
  {
    key: "feature.referrals",
    name: "Student Referral Links",
    description: "Allows learners to share referral codes and earn qualification bonuses.",
    enabled: true,
  },
  {
    key: "feature.notes",
    name: "Lecture Notes",
    description: "Enables learners to save timestamped personal notes on lectures.",
    enabled: true,
  },
  {
    key: "feature.bookmarks",
    name: "Lecture Bookmarks",
    description: "Enables learners to bookmark important lectures for quick access.",
    enabled: true,
  },
  {
    key: "feature.student_mfa",
    name: "Student Two-Factor Authentication",
    description: "Allows learners to protect their accounts with standard TOTP 2FA.",
    enabled: true,
  },
  {
    key: "feature.support",
    name: "Built-in Support System",
    description: "Allows students to open direct support conversation tickets on the website.",
    enabled: true,
  },
  {
    key: "feature.google_player",
    name: "Google Drive Player Engine (Retired)",
    description: "Retired legacy provider. Bunny Stream CDN is the exclusive video provider.",
    enabled: false,
  },
  {
    key: "feature.custom_player",
    name: "Custom HTML5 Player Engine",
    description: "Enables the secure custom HTML5 video player with WebVTT subtitles.",
    enabled: true,
  },
  {
    key: "feature.bunny_stream",
    name: "Bunny Stream Video Delivery",
    description: "Enables high-performance global CDN streaming via Bunny Stream (future-ready).",
    enabled: false, // Default false until Bunny Stream is configured and purchased
  },
];

/**
 * Initializes default feature definitions in the database idempotently.
 */
export async function ensureDefaultFeatures(): Promise<void> {
  for (const feat of DEFAULT_FEATURES) {
    await prisma.featureDefinition.upsert({
      where: { key: feat.key },
      update: {},
      create: {
        key: feat.key,
        name: feat.name,
        description: feat.description,
        enabled: feat.enabled,
      },
    });
  }
}

/**
 * Checks whether a feature is allowed for a user or globally.
 * Returns authoritative status, reason code, and origin source.
 */
export async function checkFeatureAccess(
  featureKey: string,
  userId?: string | null
): Promise<FeatureCheckResult> {
  const feature = await prisma.featureDefinition.findUnique({
    where: { key: featureKey },
  });

  // If feature definition does not exist in DB, treat as allowed
  if (!feature) {
    return {
      allowed: true,
      reason: "DEFAULT_ALLOWED",
      source: "GLOBAL",
    };
  }

  // 1. Emergency Kill Switch (overrides everything)
  if (feature.isKillSwitch) {
    return {
      allowed: false,
      reason: feature.killReason || "Emergency Kill Switch Activated",
      source: "KILL_SWITCH",
    };
  }

  // 2. User-Specific Override (for beta testing, staff overrides, early access)
  if (userId) {
    const override = await prisma.featureOverride.findUnique({
      where: {
        featureKey_userId: {
          featureKey,
          userId,
        },
      },
    });

    if (override) {
      // Check expiration if set
      if (override.expiresAt && new Date() > override.expiresAt) {
        // Override expired, fall through to global
      } else {
        return {
          allowed: override.enabled,
          reason: override.reason || (override.enabled ? "User Beta Override: Enabled" : "User Override: Disabled"),
          source: "OVERRIDE",
          expiresAt: override.expiresAt ? override.expiresAt.toISOString() : null,
        };
      }
    }
  }

  // 3. Global Setting
  return {
    allowed: feature.enabled,
    reason: feature.enabled ? "Global Feature Enabled" : "Global Feature Disabled",
    source: "GLOBAL",
  };
}

/**
 * Sets global feature enabled state.
 */
export async function setFeatureGlobal(
  featureKey: string,
  enabled: boolean,
  adminId: string
) {
  return await prisma.featureDefinition.upsert({
    where: { key: featureKey },
    update: {
      enabled,
      isKillSwitch: false,
      killReason: null,
      updatedByAdminId: adminId,
    },
    create: {
      key: featureKey,
      name: featureKey,
      enabled,
      updatedByAdminId: adminId,
    },
  });
}

/**
 * Triggers an emergency kill switch for a feature.
 */
export async function emergencyKillFeature(
  featureKey: string,
  isKill: boolean,
  reason: string,
  adminId: string
) {
  return await prisma.featureDefinition.upsert({
    where: { key: featureKey },
    update: {
      enabled: !isKill,
      isKillSwitch: isKill,
      killReason: isKill ? reason : null,
      updatedByAdminId: adminId,
    },
    create: {
      key: featureKey,
      name: featureKey,
      enabled: !isKill,
      isKillSwitch: isKill,
      killReason: isKill ? reason : null,
      updatedByAdminId: adminId,
    },
  });
}

/**
 * Sets a user-level feature override.
 */
export async function setUserFeatureOverride(
  featureKey: string,
  userId: string,
  enabled: boolean,
  reason?: string,
  expiresAt?: Date | null,
  adminId?: string
) {
  return await prisma.featureOverride.upsert({
    where: {
      featureKey_userId: { featureKey, userId },
    },
    update: {
      enabled,
      reason,
      expiresAt: expiresAt || null,
    },
    create: {
      featureKey,
      userId,
      enabled,
      reason,
      expiresAt: expiresAt || null,
    },
  });
}
