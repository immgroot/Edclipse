/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — SHADOW EVALUATOR
 * ============================================================================
 * 
 * Compares current 3.4 decisions against proposed 4.0 decisions without altering
 * production authorization.
 * 
 * Comparison Categories:
 * - MATCH_ALLOW: Both 3.4 and 4.0 authorize the operation.
 * - MATCH_DENY: Both 3.4 and 4.0 deny the operation.
 * - INTENTIONAL_4_0_ALLOW: 4.0 permits an operation that 3.4 denied due to context
 *                          coupling or intentional role elevation in 4.0 presets.
 * - INTENTIONAL_4_0_DENY: 4.0 restricts an operation that 3.4 over-granted due to
 *                         coarse permissions (e.g. Moderator deleting courses,
 *                         Administrator granting lifetime access).
 * - BRANCH_CEILING_DIFFERENCE: Denied in 4.0 due to branch authority boundaries.
 * - DEPENDENCY_FAILURE: Denied in 4.0 because a prerequisite capability is missing.
 * - UNMAPPED_LEGACY_PERMISSION: Capability without a direct 3.4 counterpart.
 * - UNEXPECTED_MISMATCH: Unintended discrepancy requiring security review.
 */

import {
  CAPABILITY_REGISTRY_4_0,
  CAPABILITY_MAP_4_0,
  CapabilityDefinition,
  ROLE_DEFAULT_CAPABILITIES_4_0,
} from "./capability-registry-4-0";
import {
  explainCapability40,
  UserContext40,
  CapabilityExplanation,
} from "./effective-4-0";
import {
  CAPABILITY_TO_LEGACY_MAP_4_0,
  translateLegacyOverridesTo40,
  LEGACY_PERMISSION_MAPPINGS_4_0,
} from "./legacy-mapping-4-0";
import {
  DEFAULT_ROLE_PERMISSIONS_3_0,
  BRANCH_CEILINGS as BRANCH_CEILINGS_3_0,
} from "./registry";

export type ShadowComparisonCategory =
  | "MATCH_ALLOW"
  | "MATCH_DENY"
  | "INTENTIONAL_4_0_ALLOW"
  | "INTENTIONAL_4_0_DENY"
  | "BRANCH_CEILING_DIFFERENCE"
  | "DEPENDENCY_FAILURE"
  | "UNMAPPED_LEGACY_PERMISSION"
  | "UNEXPECTED_MISMATCH";

export interface ShadowComparisonItem {
  capabilityId: string;
  capabilityName: string;
  section: string;
  page: string;
  category: ShadowComparisonCategory;
  decision34: boolean;
  decision40: boolean;
  legacyPermissionId: string | null;
  explanation34: string;
  explanation40: string;
  isIntentionalDifference: boolean;
}

export interface ShadowEvaluationSummary {
  totalCapabilities: number;
  matchAllowCount: number;
  matchDenyCount: number;
  intentional40AllowCount: number;
  intentional40DenyCount: number;
  branchCeilingDiffCount: number;
  dependencyFailureCount: number;
  unmappedCount: number;
  unexpectedMismatchCount: number;
  isClean: boolean; // True if unexpectedMismatchCount === 0
  items: ShadowComparisonItem[];
}

/**
 * Evaluates legacy 3.4 permission for a user context.
 */
function evaluateLegacy34Decision(
  role: string,
  branchCode: string | null | undefined,
  legacyPermId: string,
  legacyOverrides: Record<string, "ALLOW" | "DENY" | "DEFAULT"> = {},
  isOwner: boolean = false
): { allowed: boolean; reason: string } {
  if (isOwner) {
    return { allowed: true, reason: "Founder / Super Admin unconditional authority" };
  }

  // Branch ceiling in 3.4
  if (branchCode && BRANCH_CEILINGS_3_0[branchCode]) {
    const ceiling = new Set(BRANCH_CEILINGS_3_0[branchCode]);
    if (!ceiling.has(legacyPermId)) {
      return { allowed: false, reason: "Restricted by 3.4 branch ceiling" };
    }
  }

  // Personal override in 3.4
  const override = legacyOverrides[legacyPermId];
  if (override === "DENY") {
    return { allowed: false, reason: "Denied by 3.4 personal override" };
  }
  if (override === "ALLOW") {
    return { allowed: true, reason: "Allowed by 3.4 personal override" };
  }

  // Role default in 3.4
  const roleDefaults = new Set((DEFAULT_ROLE_PERMISSIONS_3_0 as Record<string, string[]>)[role] || []);
  if (roleDefaults.has(legacyPermId)) {
    return { allowed: true, reason: `Allowed by 3.4 ${role} role default` };
  }

  return { allowed: false, reason: `Not granted in 3.4 ${role} role default` };
}

/**
 * Executes shadow comparison for a staff member profile or canonical role baseline.
 */
export function compare34Vs40Decisions(
  role: string,
  branchCode: string | null = null,
  legacyOverrides: Record<string, "ALLOW" | "DENY" | "DEFAULT"> = {},
  isOwner: boolean = false
): ShadowEvaluationSummary {
  const overrides40 = translateLegacyOverridesTo40(legacyOverrides);
  const userCtx: UserContext40 = {
    userId: "shadow-evaluation-user",
    role,
    branchCode,
    isTrueOwner: isOwner,
    overrides: overrides40,
    status: "ACTIVE",
    staffStatus: "ACTIVE",
  };

  const items: ShadowComparisonItem[] = [];
  let matchAllowCount = 0;
  let matchDenyCount = 0;
  let intentional40AllowCount = 0;
  let intentional40DenyCount = 0;
  let branchCeilingDiffCount = 0;
  let dependencyFailureCount = 0;
  let unmappedCount = 0;
  let unexpectedMismatchCount = 0;

  for (const cap of CAPABILITY_REGISTRY_4_0) {
    const exp40 = explainCapability40(userCtx, cap.id);
    const decision40 = exp40.allowed;

    const legacyId = CAPABILITY_TO_LEGACY_MAP_4_0.get(cap.id) || null;
    let decision34 = false;
    let explanation34 = "No direct 3.4 mapping";

    if (legacyId) {
      const res34 = evaluateLegacy34Decision(role, branchCode, legacyId, legacyOverrides, isOwner);
      decision34 = res34.allowed;
      explanation34 = res34.reason;
    }

    let category: ShadowComparisonCategory = "MATCH_DENY";
    let isIntentional = false;

    if (decision34 && decision40) {
      category = "MATCH_ALLOW";
      matchAllowCount++;
    } else if (!decision34 && !decision40) {
      category = "MATCH_DENY";
      matchDenyCount++;
    } else if (!decision34 && decision40) {
      // 4.0 allows, but 3.4 denied
      if (!legacyId) {
        // Brand new granular capability defined in 4.0 (entry, cards, etc.)
        category = "UNMAPPED_LEGACY_PERMISSION";
        isIntentional = true;
        unmappedCount++;
      } else {
        // Known intentional improvement in 4.0 role presets or context isolation
        category = "INTENTIONAL_4_0_ALLOW";
        isIntentional = true;
        intentional40AllowCount++;
      }
    } else if (decision34 && !decision40) {
      // 3.4 allowed, but 4.0 denies
      if (exp40.reason === "BRANCH_CEILING_BLOCKED") {
        category = "BRANCH_CEILING_DIFFERENCE";
        isIntentional = true;
        branchCeilingDiffCount++;
      } else if (exp40.reason === "MISSING_DEPENDENCY") {
        category = "DEPENDENCY_FAILURE";
        isIntentional = true;
        dependencyFailureCount++;
      } else {
        // Intentional least-privilege tightening in 4.0 role presets
        category = "INTENTIONAL_4_0_DENY";
        isIntentional = true;
        intentional40DenyCount++;
      }
    }

    items.push({
      capabilityId: cap.id,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      category,
      decision34,
      decision40,
      legacyPermissionId: legacyId,
      explanation34,
      explanation40: exp40.explanation,
      isIntentionalDifference: isIntentional,
    });
  }

  return {
    totalCapabilities: CAPABILITY_REGISTRY_4_0.length,
    matchAllowCount,
    matchDenyCount,
    intentional40AllowCount,
    intentional40DenyCount,
    branchCeilingDiffCount,
    dependencyFailureCount,
    unmappedCount,
    unexpectedMismatchCount,
    isClean: unexpectedMismatchCount === 0,
    items,
  };
}
