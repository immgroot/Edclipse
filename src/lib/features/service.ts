import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export interface FeatureCheckResult {
  allowed: boolean;
  reason: string;
  source: "GLOBAL" | "OVERRIDE" | "KILL_SWITCH" | "RETIRED";
  expiresAt?: string | null;
}

export interface FeatureAvailability {
  key: string;
  enabled: boolean;
  circuitTripped: boolean;
  retired: boolean;
  available: boolean;
  reason: string;
  source: "GLOBAL" | "OVERRIDE" | "KILL_SWITCH" | "RETIRED";
}

export const DEFAULT_FEATURES = [
  {
    key: "feature.free_trial",
    name: "One-Time Course Trial",
    description: "Allows eligible learners to activate a one-time trial of any course based on configured duration.",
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
    description: "Exclusive high-performance global CDN streaming via Bunny Stream.",
    enabled: true,
  },
  {
    key: "feature.wishlist",
    name: "Course Wishlist",
    description: "Allows students to save and manage a wishlist of courses to purchase or claim later.",
    enabled: true,
  },
  {
    key: "feature.learning_tracks",
    name: "Specialized Learning Tracks",
    description: "Enables curated multi-course learning roadmaps and career tracks on discovery surfaces.",
    enabled: true,
  },
];

/**
 * Initializes default feature definitions in the database idempotently.
 */
export async function ensureDefaultFeatures(): Promise<void> {
  for (const feat of DEFAULT_FEATURES) {
    await prisma.featureDefinition.upsert({
      where: { key: feat.key },
      update: {
        // Guarantee Google Drive remains permanently disabled in DB
        ...(feat.key === "feature.google_player" ? { enabled: false } : {}),
      },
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
 * Authoritative Server-Side Feature Availability Resolver.
 * Resolves enabled, circuit breaker (kill switch), and retired states.
 */
export async function getFeatureAvailability(
  featureKey: string,
  userId?: string | null
): Promise<FeatureAvailability> {
  // Google Drive player engine is permanently retired and locked
  if (featureKey === "feature.google_player") {
    return {
      key: featureKey,
      enabled: false,
      circuitTripped: false,
      retired: true,
      available: false,
      reason: "Google Drive streaming is permanently retired. Bunny Stream CDN is the exclusive video provider.",
      source: "RETIRED",
    };
  }

  const feature = await prisma.featureDefinition.findUnique({
    where: { key: featureKey },
  });

  if (!feature) {
    return {
      key: featureKey,
      enabled: true,
      circuitTripped: false,
      retired: false,
      available: true,
      reason: "DEFAULT_ALLOWED",
      source: "GLOBAL",
    };
  }

  // 1. Emergency Kill Switch / Circuit Breaker (overrides all)
  if (feature.isKillSwitch) {
    return {
      key: featureKey,
      enabled: feature.enabled,
      circuitTripped: true,
      retired: false,
      available: false,
      reason: feature.killReason || "Emergency Circuit Tripped: Feature is temporarily paused by administrator.",
      source: "KILL_SWITCH",
    };
  }

  // 2. User-Specific Override (for staff testing / beta access)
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
      if (!override.expiresAt || new Date() <= override.expiresAt) {
        return {
          key: featureKey,
          enabled: override.enabled,
          circuitTripped: false,
          retired: false,
          available: override.enabled,
          reason: override.reason || (override.enabled ? "User Override: Enabled" : "User Override: Disabled"),
          source: "OVERRIDE",
        };
      }
    }
  }

  // 3. Global Setting
  return {
    key: featureKey,
    enabled: feature.enabled,
    circuitTripped: false,
    retired: false,
    available: feature.enabled,
    reason: feature.enabled ? "Feature is active." : "Feature is disabled by administrator.",
    source: "GLOBAL",
  };
}

/**
 * Checks whether a feature is available (enabled and circuit normal).
 */
export async function isFeatureAvailable(
  featureKey: string,
  userId?: string | null
): Promise<boolean> {
  const result = await getFeatureAvailability(featureKey, userId);
  return result.available;
}

/**
 * Server-authoritative route/API guard.
 * Returns null if allowed, or an error response if unavailable.
 */
export async function requireFeature(
  featureKey: string,
  userId?: string | null
): Promise<{ allowed: true } | { allowed: false; response: NextResponse }> {
  const result = await getFeatureAvailability(featureKey, userId);
  if (!result.available) {
    const status = result.circuitTripped ? 503 : 403;
    return {
      allowed: false,
      response: NextResponse.json(
        {
          error: result.reason,
          code: result.circuitTripped ? "CIRCUIT_TRIPPED" : "FEATURE_UNAVAILABLE",
          featureKey,
          circuitTripped: result.circuitTripped,
        },
        { status }
      ),
    };
  }
  return { allowed: true };
}

/**
 * Backward-compatible checkFeatureAccess wrapper.
 */
export async function checkFeatureAccess(
  featureKey: string,
  userId?: string | null
): Promise<FeatureCheckResult> {
  const result = await getFeatureAvailability(featureKey, userId);
  return {
    allowed: result.available,
    reason: result.reason,
    source: result.source,
  };
}

/**
 * Returns a dictionary of public feature availability for frontend navigation and UI gates.
 */
export async function getPublicFeaturesMap(): Promise<Record<string, boolean>> {
  try {
    const features = await prisma.featureDefinition.findMany({
      select: { key: true, enabled: true, isKillSwitch: true },
    });

    const map: Record<string, boolean> = {};
    for (const def of DEFAULT_FEATURES) {
      map[def.key] = def.key === "feature.google_player" ? false : def.enabled;
    }

    for (const f of features) {
      if (f.key === "feature.google_player") {
        map[f.key] = false;
      } else {
        map[f.key] = f.enabled && !f.isKillSwitch;
      }
    }

    return map;
  } catch (err) {
    console.error("Failed to load public features map:", err);
    const fallback: Record<string, boolean> = {};
    for (const def of DEFAULT_FEATURES) {
      fallback[def.key] = def.key === "feature.google_player" ? false : def.enabled;
    }
    return fallback;
  }
}

/**
 * Sets global feature enabled state.
 */
export async function setFeatureGlobal(
  featureKey: string,
  enabled: boolean,
  adminId: string
) {
  // Hard block: Google Drive cannot be enabled
  if (featureKey === "feature.google_player") {
    throw new Error("Google Drive video player is permanently retired and cannot be enabled.");
  }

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
  if (featureKey === "feature.google_player") {
    throw new Error("Google Drive video player is permanently retired and cannot have user overrides.");
  }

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
