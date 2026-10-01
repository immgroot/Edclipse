/**
 * EDCLIPSE 6.0 — CANONICAL AUDIENCE ENGINE & SIMULATOR
 *
 * Single authoritative source of truth for section visibility evaluation.
 * Used identically across:
 * 1. Live Student Storefront
 * 2. Visual Builder Center Canvas
 * 3. Audience Simulator with live diagnostic reasoning
 */

import {
  SectionAudienceConfig,
  PrimaryAudience,
  AdvancedAudienceCondition,
} from "./homepage-builder-types";

export interface HydratedUserAudienceContext {
  id?: string;
  userId?: string;
  role?: string;
  status?: string;
  isPlatformStaff?: boolean;
  hasActiveMembership?: boolean;
  membershipTierId?: string | null;
  tierId?: string | null;
  tierSlug?: string | null;
  tierName?: string | null;
  allowanceRemaining?: number | null;
  isUnlimited?: boolean;
  isUnlimitedAllowance?: boolean;
  trialStatus?: string;
  trialUsed?: boolean;
  trialExpiresAt?: Date | string | null;
  pricingRegion?: string | null;
  accessibleCourseIds?: string[];
  enrolledCourseIds?: string[];
}

export interface AudienceEvaluationResult {
  visible: boolean;
  reason: string;
}

export interface SimulatorPersona {
  id: string;
  label: string;
  description: string;
  context: HydratedUserAudienceContext;
}

/**
 * Plain-language explanations for audience options
 */
export const AUDIENCE_EXPLANATIONS: Record<PrimaryAudience, string> = {
  ALL_ACTIVE_STUDENTS: "Visible to all approved active students on the platform.",
  NO_ACTIVE_MEMBERSHIP:
    "Visible to approved students who do not currently have an active membership subscription (Upsell).",
  ANY_ACTIVE_MEMBERSHIP:
    "Visible to approved students who currently hold an active subscription in any membership tier.",
  SPECIFIC_TIERS:
    "Visible exclusively to students whose active membership matches one of the selected tiers.",
};

/**
 * Returns plain-language human-readable explanation of an audience configuration.
 */
export function getAudienceExplanation(config: Partial<SectionAudienceConfig>): string {
  if (config.requiresReview || config.legacyAudience === "GUESTS_ONLY") {
    return "Disabled: Legacy guest audience requires admin review (Edclipse is private).";
  }
  const rawPrimary =
    (config as any)?.primary || (config as any)?.primaryAudience || (config as any)?.audience;
  const primary = normalizeLegacyAudience(rawPrimary || "ALL_ACTIVE_STUDENTS");
  if (!primary) {
    return "Disabled: Legacy guest audience requires admin review (Edclipse is private).";
  }
  const specificTiers =
    (config as any)?.specificTierIds || (config as any)?.targetTierIds || [];

  if (primary === "SPECIFIC_TIERS") {
    if (specificTiers.length === 0) {
      return "Visible exclusively to students with specific membership tiers (no tiers currently selected).";
    }
    return `Visible exclusively to active subscribers belonging to ${specificTiers.length} specific membership tiers.`;
  }

  return AUDIENCE_EXPLANATIONS[primary] || AUDIENCE_EXPLANATIONS.ALL_ACTIVE_STUDENTS;
}

/**
 * Normalizes legacy 5.0 audience strings into canonical 6.0 PrimaryAudience.
 * Returns null for legacy GUESTS_ONLY because guest audiences are disabled on private platforms.
 */
export function normalizeLegacyAudience(raw?: string | null): PrimaryAudience | null {
  const normalized = (raw || "").trim().toUpperCase();
  switch (normalized) {
    case "PRO_ONLY":
    case "PRO_MEMBERS":
      return "ANY_ACTIVE_MEMBERSHIP";
    case "STUDENT_ONLY":
    case "STUDENTS_ONLY":
    case "ALL":
    case "EVERYONE":
    case "AUTHENTICATED_STUDENTS":
    case "ALL_ACTIVE_STUDENTS":
      return "ALL_ACTIVE_STUDENTS";
    case "FREE_STUDENT":
    case "FREE_STUDENTS":
    case "NO_ACTIVE_MEMBERSHIP":
      return "NO_ACTIVE_MEMBERSHIP";
    case "GUEST_ONLY":
    case "GUESTS_ONLY":
      // Fail-closed migration: Edclipse is private; logged-out guests have no modern active-student equivalent
      return null;
    case "ANY_ACTIVE_MEMBERSHIP":
      return "ANY_ACTIVE_MEMBERSHIP";
    case "SPECIFIC_TIER":
    case "SPECIFIC_TIERS":
      return "SPECIFIC_TIERS";
    default:
      return "ALL_ACTIVE_STUDENTS";
  }
}

/**
 * Canonical Authoritative Section Audience Evaluator
 */
export function evaluateSectionAudience(
  audienceConfig: SectionAudienceConfig | undefined | null,
  user: HydratedUserAudienceContext | null,
  options?: { bypassAudience?: boolean; now?: Date }
): AudienceEvaluationResult {
  // Simulator bypass override (if requested)
  if (options?.bypassAudience) {
    return {
      visible: true,
      reason: "Bypass enabled (Admin Simulator)",
    };
  }

  // 1. Private Platform Rule: Unauthenticated or non-active users are always hidden
  if (!user) {
    return {
      visible: false,
      reason: "Hidden: Unauthenticated visitor (Edclipse is private)",
    };
  }

  if (user.status && user.status !== "ACTIVE") {
    return {
      visible: false,
      reason: `Hidden: Account status is ${user.status} (approved active students only)`,
    };
  }

  // Fail-closed security rule: Any unmigrated legacy guest section or section requiring review is hidden
  if (
    audienceConfig?.requiresReview ||
    (audienceConfig as any)?.legacyAudience === "GUESTS_ONLY" ||
    (audienceConfig as any)?.audience === "GUESTS_ONLY" ||
    (audienceConfig as any)?.audience === "GUEST_ONLY"
  ) {
    return {
      visible: false,
      reason: "Hidden: Legacy guest section disabled on private platform pending admin review.",
    };
  }

  // Fallback default config with alias tolerance
  const rawPrimary =
    (audienceConfig as any)?.primary ||
    (audienceConfig as any)?.primaryAudience ||
    (audienceConfig as any)?.audience;

  const targetTierIds =
    (audienceConfig as any)?.targetTierIds ||
    (audienceConfig as any)?.specificTierIds ||
    ((audienceConfig as any)?.targetTierId ? [(audienceConfig as any).targetTierId] : []);

  const config: SectionAudienceConfig = {
    ...audienceConfig,
    primary: rawPrimary || "ALL_ACTIVE_STUDENTS",
    targetTierIds,
  };

  const now = options?.now || new Date();

  // 2. Scheduling Checks
  if (config.schedule) {
    if (config.schedule.visibleFrom) {
      const fromDate = new Date(config.schedule.visibleFrom);
      if (now < fromDate) {
        return {
          visible: false,
          reason: `Hidden: Scheduled to become visible on ${fromDate.toLocaleDateString()}`,
        };
      }
    }
    if (config.schedule.visibleUntil) {
      const untilDate = new Date(config.schedule.visibleUntil);
      if (now > untilDate) {
        return {
          visible: false,
          reason: `Hidden: Scheduling expired on ${untilDate.toLocaleDateString()}`,
        };
      }
    }
  }

  const isMember = Boolean(
    user.hasActiveMembership === true ||
    (user.tierId && user.tierId.trim().length > 0) ||
    (user.membershipTierId && user.membershipTierId.trim().length > 0)
  );

  const userTierIdentifier = (
    user.membershipTierId ||
    user.tierId ||
    user.tierSlug ||
    ""
  ).toLowerCase();

  // 3. Primary Audience Rule Evaluation
  const primary = normalizeLegacyAudience(config.primary);
  if (!primary) {
    return {
      visible: false,
      reason: "Hidden: Legacy guest section has no valid student audience and requires admin review.",
    };
  }

  switch (primary) {
    case "ALL_ACTIVE_STUDENTS":
      // Visible to all active students (subject to conditions & exclusions below)
      break;

    case "NO_ACTIVE_MEMBERSHIP":
      if (isMember) {
        const tierLabel = user.tierName ? ` (${user.tierName})` : "";
        return {
          visible: false,
          reason: `Hidden: Student currently has an active membership${tierLabel}. This section is for students without membership.`,
        };
      }
      break;

    case "ANY_ACTIVE_MEMBERSHIP":
      if (!isMember) {
        return {
          visible: false,
          reason: "Hidden: Student does not currently have an active membership.",
        };
      }
      break;

    case "SPECIFIC_TIERS": {
      if (!isMember) {
        return {
          visible: false,
          reason: "Hidden: Student has no active membership.",
        };
      }
      const allowedTiers = (config.targetTierIds || []).map((t) => t.toLowerCase());
      if (allowedTiers.length === 0) {
        return {
          visible: false,
          reason: "Hidden: No specific tiers configured for this section.",
        };
      }
      const matches = allowedTiers.includes(userTierIdentifier);
      if (!matches) {
        return {
          visible: false,
          reason: `Hidden: Student active tier (${user.tierName || userTierIdentifier}) is not in the allowed tiers list.`,
        };
      }
      break;
    }
  }

  // 4. Course Exclusions Check
  if (config.excludeCourseIds && config.excludeCourseIds.length > 0) {
    const accessible = user.accessibleCourseIds || [];
    const hasExcludedCourse = config.excludeCourseIds.some((courseId) =>
      accessible.includes(courseId)
    );
    if (hasExcludedCourse) {
      return {
        visible: false,
        reason: "Hidden: Student already has access to one or more excluded courses in this promotion.",
      };
    }
  }

  // 5. Advanced Conditions Evaluation
  if (config.advancedConditions && config.advancedConditions.length > 0) {
    for (const cond of config.advancedConditions) {
      switch (cond.field) {
        case "membership_status": {
          const expectActive = String(cond.value).toUpperCase() === "HAS_ACTIVE";
          if (isMember !== expectActive) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (membership ${expectActive ? "must" : "must not"} be active).`,
            };
          }
          break;
        }

        case "tier_id": {
          const target = String(cond.value).toLowerCase();
          const matches = userTierIdentifier === target;
          if (cond.operator === "EQUALS" && !matches) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (tier must match ${cond.value}).`,
            };
          }
          if (cond.operator === "NOT_EQUALS" && matches) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (tier must not match ${cond.value}).`,
            };
          }
          break;
        }

        case "course_access": {
          const targetCourseId = String(cond.value);
          const hasAccess = (user.accessibleCourseIds || []).includes(targetCourseId);
          if (cond.operator === "EQUALS" && !hasAccess) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (must have access to course ${targetCourseId}).`,
            };
          }
          if (cond.operator === "NOT_EQUALS" && hasAccess) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (must not have access to course ${targetCourseId}).`,
            };
          }
          break;
        }

        case "course_enrolled": {
          const targetCourseId = String(cond.value);
          const isEnrolled = (user.enrolledCourseIds || []).includes(targetCourseId);
          if (cond.operator === "EQUALS" && !isEnrolled) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (must be enrolled in course ${targetCourseId}).`,
            };
          }
          if (cond.operator === "NOT_EQUALS" && isEnrolled) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (must not be enrolled in course ${targetCourseId}).`,
            };
          }
          break;
        }

        case "trial_status": {
          const targetStatus = String(cond.value).toUpperCase();
          if (targetStatus === "AVAILABLE" && (user.trialUsed || user.trialStatus === "ACTIVE")) {
            return {
              visible: false,
              reason: "Hidden: Condition failed (free trial is no longer available).",
            };
          }
          if (targetStatus === "USED" && !user.trialUsed) {
            return {
              visible: false,
              reason: "Hidden: Condition failed (free trial must have already been used).",
            };
          }
          if (targetStatus === "ACTIVE" && user.trialStatus !== "ACTIVE") {
            return {
              visible: false,
              reason: "Hidden: Condition failed (must have active trial).",
            };
          }
          break;
        }

        case "allowance": {
          if (user.isUnlimited || user.isUnlimitedAllowance) {
            if (cond.operator === "GREATER_THAN") {
              break; // Unlimited allowance satisfies any greater-than check
            }
            return {
              visible: false,
              reason: "Hidden: Condition requires finite allowance match but student has unlimited allowance.",
            };
          }
          if (user.allowanceRemaining === undefined || user.allowanceRemaining === null) {
            return {
              visible: false,
              reason: "Hidden: Condition failed (student tier has no configured course allowance).",
            };
          }
          const remaining = user.allowanceRemaining;
          const target = Number(cond.value);
          if (cond.operator === "GREATER_THAN" && remaining <= target) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (remaining allowance must be > ${target}). Current: ${remaining}.`,
            };
          }
          if (cond.operator === "EQUALS" && remaining !== target) {
            return {
              visible: false,
              reason: `Hidden: Condition failed (remaining allowance must be == ${target}). Current: ${remaining}.`,
            };
          }
          break;
        }
      }
    }
  }

  return {
    visible: true,
    reason: `Visible: Satisfies ${primary}${isMember ? ` with active membership (${user.tierName || "Subscribed"})` : ""}.`,
  };
}

/**
 * Builds standard personas for the Admin Audience Simulator dynamically
 * from configured MembershipTier records.
 */
export function getStandardSimulatorPersonas(
  activeTiers: Array<{
    id: string;
    name: string;
    slug?: string;
    accessMode?: string;
    courseAllowance?: number | null;
    isUnlimited?: boolean;
  }> = []
): SimulatorPersona[] {
  const personas: SimulatorPersona[] = [
    {
      id: "student_no_membership",
      label: "Active Student — No Membership",
      description: "Approved student with zero active subscriptions or memberships.",
      context: {
        id: "sim-student-no-sub",
        userId: "sim-student-no-sub",
        role: "STUDENT",
        status: "ACTIVE",
        hasActiveMembership: false,
        membershipTierId: null,
        tierId: null,
        tierSlug: null,
        tierName: null,
        allowanceRemaining: 0,
        isUnlimited: false,
        isUnlimitedAllowance: false,
        trialStatus: "NONE",
        trialUsed: false,
        accessibleCourseIds: [],
        enrolledCourseIds: [],
      },
    },
    {
      id: "active_member",
      label: "Active Student — Active Membership",
      description: "Approved student holding an active membership subscription.",
      context: {
        id: "sim-student-active-sub",
        userId: "sim-student-active-sub",
        role: "STUDENT",
        status: "ACTIVE",
        hasActiveMembership: true,
        membershipTierId: "tier-active-generic",
        tierId: "tier-active-generic",
        tierSlug: "active-pass",
        tierName: "Active Pass",
        isUnlimited: false,
        isUnlimitedAllowance: false,
        allowanceRemaining: undefined, // Truthful: generic active member does not fabricate an allowance number
        trialStatus: "USED",
        trialUsed: true,
        accessibleCourseIds: [],
        enrolledCourseIds: [],
      },
    },
    {
      id: "staff_admin",
      label: "Super Admin / Platform Staff",
      description: "Platform administrator with privileged review access.",
      context: {
        id: "sim-staff-admin",
        userId: "sim-staff-admin",
        role: "SUPER_ADMIN",
        status: "ACTIVE",
        isPlatformStaff: true,
        hasActiveMembership: true,
        tierId: "tier-staff",
        tierName: "Staff Master",
        isUnlimited: true,
        isUnlimitedAllowance: true,
        allowanceRemaining: undefined, // Truthful: staff has platform-wide access, not fabricated 99 credits
        trialStatus: "USED",
        trialUsed: true,
        accessibleCourseIds: [],
        enrolledCourseIds: [],
      },
    },
  ];

  // Dynamically add authentic personas for EVERY active tier from the database
  activeTiers.forEach((tier) => {
    const slug = tier.slug || tier.id;
    const isUnlimited = Boolean(tier.isUnlimited);
    const configuredAllowance = typeof tier.courseAllowance === "number" ? tier.courseAllowance : undefined;

    personas.push({
      id: `tier_${tier.id}`,
      label: `Active Student — ${tier.name}`,
      description: `Student actively subscribed to the configured "${tier.name}" tier (${tier.accessMode || "Standard"}).`,
      context: {
        id: `sim-student-${slug}`,
        userId: `sim-student-${slug}`,
        role: "STUDENT",
        status: "ACTIVE",
        hasActiveMembership: true,
        membershipTierId: tier.id,
        tierId: tier.id,
        tierSlug: slug,
        tierName: tier.name,
        isUnlimited,
        isUnlimitedAllowance: isUnlimited,
        allowanceRemaining: isUnlimited ? undefined : configuredAllowance,
        trialStatus: "USED",
        trialUsed: true,
        accessibleCourseIds: [],
        enrolledCourseIds: [],
      },
    });
  });

  return personas;
}

export const STANDARD_SIMULATOR_PERSONAS: SimulatorPersona[] = getStandardSimulatorPersonas();
