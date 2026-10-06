/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — EFFECTIVE ACCESS ENGINE
 * ============================================================================
 * 
 * Pure, deterministic evaluation of 4.0 capabilities with mathematical
 * guarantee of security boundaries and invariant protection.
 * 
 * Hierarchy of Evaluation:
 * 1. Account & Status Gate: Suspended/inactive accounts fail closed immediately.
 * 2. Permanent Invariants Gate: Hard-blocked invariants (audit purge, master bypass)
 *    can NEVER be granted to anyone.
 * 3. Founder / True Owner Boundary: Single claimed Founder holds all grantable
 *    capabilities unconditionally (unless previewing).
 * 4. Branch Permission Ceiling: Hard outer boundary. If not in ceiling: LOCKED.
 * 5. Personal DENY Override: Authoritative over role defaults and allow overrides.
 * 6. Personal ALLOW Override: Grants capability if within branch ceiling.
 * 7. Temporary Elevation Grants: Unexpired grants elevate if within branch ceiling.
 * 8. Role Default Capabilities: Baseline granted by canonical role if within ceiling.
 * 9. Prerequisite Dependency Resolution: Recursive DAG check; fails closed if
 *    any prerequisite is missing or denied.
 * 10. Team Membership Invariant: Team memberships grant ZERO security permissions.
 */

import {
  CAPABILITY_REGISTRY_4_0,
  CAPABILITY_MAP_4_0,
  CapabilityDefinition,
  ROLE_DEFAULT_CAPABILITIES_4_0,
  BRANCH_CEILINGS_4_0,
  PERMANENT_INVARIANTS,
  PresentationPolicy,
} from "./capability-registry-4-0";

export type EvaluationReasonCode =
  | "FOUNDER_ABSOLUTE_AUTHORITY"
  | "PERMANENT_INVARIANT_BLOCKED"
  | "ACCOUNT_INACTIVE_OR_SUSPENDED"
  | "BRANCH_CEILING_BLOCKED"
  | "PERSONAL_DENY"
  | "PERSONAL_ALLOW"
  | "TEMPORARY_ELEVATION"
  | "ROLE_DEFAULT"
  | "MISSING_DEPENDENCY"
  | "DEFAULT_DENIED"
  | "UNKNOWN_CAPABILITY";

export interface UserContext40 {
  userId: string;
  name?: string | null;
  email?: string | null;
  role: string;
  status?: string | null; // "ACTIVE" | "SUSPENDED"
  staffStatus?: string | null; // "ACTIVE" | "SUSPENDED" | "REMOVED"
  branchCode?: string | null;
  superAdminClaimedAt?: Date | string | null;
  isTrueOwner?: boolean;
  roleCapabilities?: string[];
  branchCeilingCapabilities?: string[];
  overrides?: Record<string, "ALLOW" | "DENY" | "DEFAULT">;
  temporaryGrants?: Array<{
    capabilityId: string;
    expiresAt: Date | string;
    reason?: string;
  }>;
  teamMemberships?: Array<{ teamCode: string }>;
  previewRole?: string | null;
  previewBranch?: string | null;
}

export interface CapabilityExplanation {
  allowed: boolean;
  presentation: PresentationPolicy;
  capabilityId: string;
  capabilityName: string;
  section: string;
  page: string;
  reason: EvaluationReasonCode;
  explanation: string;
  adminTrace: {
    isOwner: boolean;
    roleDefault: "ALLOW" | "DENY";
    individualOverride: "ALLOW" | "DENY" | "DEFAULT";
    branchCeiling: "ALLOW" | "DENY";
    isCeilingRestricted: boolean;
    temporaryActive: boolean;
    dependencies: {
      passed: boolean;
      missing: string[];
    };
    authenticatedActor?: string;
    evaluationSubject?: string;
    evaluatedRole?: string;
    evaluatedBranch?: string | null;
    branchCeilingReason?: string;
    inheritedFromRole?: boolean;
    overriddenByStaff?: boolean;
    resolutionSource?: string;
    precedenceStep?: string;
  };
}

export interface EffectiveCapabilitiesResult40 {
  userId: string;
  role: string;
  branchCode: string | null;
  isOwner: boolean;
  isPreview: boolean;
  capabilities: Record<string, boolean>;
  presentations: Record<string, PresentationPolicy>;
  explanations?: Record<string, CapabilityExplanation>;
}

/**
 * Checks if a user is the authoritative platform Founder / Owner.
 */
export function isPlatformFounder(ctx: UserContext40): boolean {
  if (ctx.isTrueOwner !== undefined) return Boolean(ctx.isTrueOwner);
  if (!ctx.superAdminClaimedAt) return false;
  return ctx.role === "FOUNDER" || ctx.role === "SUPER_ADMIN";
}

/**
 * Evaluates access to a single capability with full structured explanation.
 */
export function explainCapability40(
  ctx: UserContext40,
  capabilityId: string,
  now: Date = new Date(),
  evaluatingSet: Set<string> = new Set()
): CapabilityExplanation {
  // 1. Permanent Invariants Gate (NEVER grantable under any circumstances)
  if (PERMANENT_INVARIANTS.has(capabilityId)) {
    return {
      allowed: false,
      presentation: "HIDDEN",
      capabilityId,
      capabilityName: "Permanent Platform Invariant",
      section: "Platform Security",
      page: "Invariants",
      reason: "PERMANENT_INVARIANT_BLOCKED",
      explanation: "This action represents a permanently disabled platform safety invariant.",
      adminTrace: {
        isOwner: isPlatformFounder(ctx),
        roleDefault: "DENY",
        individualOverride: "DENY",
        branchCeiling: "DENY",
        isCeilingRestricted: true,
        temporaryActive: false,
        dependencies: { passed: false, missing: [] },
        evaluationSubject: ctx.email || ctx.name || ctx.userId,
        evaluatedRole: ctx.previewRole || ctx.role,
        evaluatedBranch: ctx.previewBranch || ctx.branchCode,
        branchCeilingReason: "Permanent invariant cannot be granted to any branch",
        inheritedFromRole: false,
        overriddenByStaff: false,
        resolutionSource: "PERMANENT_INVARIANT",
        precedenceStep: "STEP_1_PERMANENT_INVARIANT",
      },
    };
  }

  const cap = CAPABILITY_MAP_4_0.get(capabilityId);

  // Fail closed on unknown capabilities
  if (!cap) {
    return {
      allowed: false,
      presentation: "HIDDEN",
      capabilityId,
      capabilityName: "Unknown Capability",
      section: "Unknown",
      page: "Unknown",
      reason: "UNKNOWN_CAPABILITY",
      explanation: "This capability does not exist in the 4.0 registry.",
      adminTrace: {
        isOwner: false,
        roleDefault: "DENY",
        individualOverride: "DEFAULT",
        branchCeiling: "DENY",
        isCeilingRestricted: false,
        temporaryActive: false,
        dependencies: { passed: false, missing: [] },
      },
    };
  }

  // 2. Account & Status Gate
  const isActive = (ctx.status === undefined || ctx.status === "ACTIVE") &&
                   (ctx.staffStatus === undefined || ctx.staffStatus === "ACTIVE");
  if (!isActive) {
    return {
      allowed: false,
      presentation: "LOCKED",
      capabilityId,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      reason: "ACCOUNT_INACTIVE_OR_SUSPENDED",
      explanation: "Staff account is suspended or inactive.",
      adminTrace: {
        isOwner: false,
        roleDefault: "DENY",
        individualOverride: "DEFAULT",
        branchCeiling: "DENY",
        isCeilingRestricted: false,
        temporaryActive: false,
        dependencies: { passed: false, missing: [] },
      },
    };
  }

  const isOwner = isPlatformFounder(ctx);
  const isPreview = Boolean(ctx.previewRole);
  const effectiveRole = ctx.previewRole || ctx.role;
  const effectiveBranch = ctx.previewBranch || ctx.branchCode;
  const evalSubject = ctx.email || ctx.name || ctx.userId;

  // 3. Founder / True Owner Boundary (Unconditional authority over all grantable capabilities)
  if (isOwner && !isPreview) {
    return {
      allowed: true,
      presentation: "AVAILABLE",
      capabilityId,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      reason: "FOUNDER_ABSOLUTE_AUTHORITY",
      explanation: "Platform Founder holds unconditional authority over this capability.",
      adminTrace: {
        isOwner: true,
        roleDefault: "ALLOW",
        individualOverride: "DEFAULT",
        branchCeiling: "ALLOW",
        isCeilingRestricted: false,
        temporaryActive: false,
        dependencies: { passed: true, missing: [] },
        evaluationSubject: evalSubject,
        evaluatedRole: effectiveRole,
        evaluatedBranch: effectiveBranch,
        branchCeilingReason: "Founder bypasses branch ceilings",
        inheritedFromRole: true,
        overriddenByStaff: false,
        resolutionSource: "FOUNDER_INVARIANT",
        precedenceStep: "STEP_3_FOUNDER_AUTHORITY",
      },
    };
  }

  // Co-Founder cannot access OWNER_ONLY capabilities
  if (effectiveRole === "CO_FOUNDER" && cap.sensitivity === "OWNER_ONLY") {
    return {
      allowed: false,
      presentation: "HIDDEN",
      capabilityId,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      reason: "DEFAULT_DENIED",
      explanation: "This capability is reserved exclusively for the platform Founder.",
      adminTrace: {
        isOwner: false,
        roleDefault: "DENY",
        individualOverride: "DEFAULT",
        branchCeiling: "DENY",
        isCeilingRestricted: true,
        temporaryActive: false,
        dependencies: { passed: true, missing: [] },
        evaluationSubject: evalSubject,
        evaluatedRole: effectiveRole,
        evaluatedBranch: effectiveBranch,
        branchCeilingReason: "Owner-only capability denied to Co-Founder",
        inheritedFromRole: false,
        overriddenByStaff: false,
        resolutionSource: "OWNER_ONLY_RESTRICTION",
        precedenceStep: "STEP_3B_COFOUNDER_RESTRICTION",
      },
    };
  }

  // 4. Branch Permission Ceiling Gate
  let ceilingAllowed = true;
  let ceilingReason = "No branch ceiling applied";
  const canonicalCeiling = effectiveBranch && BRANCH_CEILINGS_4_0[effectiveBranch]
    ? new Set(BRANCH_CEILINGS_4_0[effectiveBranch])
    : null;

  if (ctx.branchCeilingCapabilities && Array.isArray(ctx.branchCeilingCapabilities)) {
    const dbCeilingSet = new Set(ctx.branchCeilingCapabilities);
    // Defense-in-depth: DB ceiling can restrict (tighten) canonical ceiling,
    // but CANNOT expand beyond canonical branch boundaries (unless in EXECUTIVE_MANAGEMENT)
    const inDb = dbCeilingSet.has(capabilityId);
    const inCanonical = canonicalCeiling ? canonicalCeiling.has(capabilityId) : true;
    ceilingAllowed = inDb && inCanonical;
    ceilingReason = ceilingAllowed ? "Permitted by branch ceiling" : `Restricted by branch ceiling (${effectiveBranch || "Branch"})`;
  } else if (canonicalCeiling) {
    ceilingAllowed = canonicalCeiling.has(capabilityId);
    ceilingReason = ceilingAllowed ? "Permitted by branch ceiling" : `Restricted by branch ceiling (${effectiveBranch})`;
  }

  // 5. Personal Overrides
  const override = ctx.overrides?.[capabilityId] || "DEFAULT";

  // Role Default capabilities (checking loaded DB capabilities if present, else fallback)
  const roleDefaults = ctx.roleCapabilities !== undefined
    ? new Set(ctx.roleCapabilities)
    : new Set(ROLE_DEFAULT_CAPABILITIES_4_0[effectiveRole] || []);
  const roleDefaultAllowed = roleDefaults.has(capabilityId);

  // Personal DENY is authoritative!
  if (override === "DENY") {
    return {
      allowed: false,
      presentation: cap.presentationPolicy === "HIDDEN" ? "HIDDEN" : "LOCKED",
      capabilityId,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      reason: "PERSONAL_DENY",
      explanation: "Access revoked by explicit personal restriction.",
      adminTrace: {
        isOwner: false,
        roleDefault: roleDefaultAllowed ? "ALLOW" : "DENY",
        individualOverride: "DENY",
        branchCeiling: ceilingAllowed ? "ALLOW" : "DENY",
        isCeilingRestricted: !ceilingAllowed,
        temporaryActive: false,
        dependencies: { passed: true, missing: [] },
        evaluationSubject: evalSubject,
        evaluatedRole: effectiveRole,
        evaluatedBranch: effectiveBranch,
        branchCeilingReason: ceilingReason,
        inheritedFromRole: roleDefaultAllowed,
        overriddenByStaff: true,
        resolutionSource: "PERSONAL_DENY",
        precedenceStep: "STEP_5_PERSONAL_DENY",
      },
    };
  }

  // If blocked by branch ceiling, personal ALLOW or role defaults cannot bypass!
  if (!ceilingAllowed) {
    return {
      allowed: false,
      presentation: cap.presentationPolicy === "HIDDEN" ? "HIDDEN" : "LOCKED",
      capabilityId,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      reason: "BRANCH_CEILING_BLOCKED",
      explanation: "This capability is restricted by branch authority boundary.",
      adminTrace: {
        isOwner: false,
        roleDefault: roleDefaultAllowed ? "ALLOW" : "DENY",
        individualOverride: override,
        branchCeiling: "DENY",
        isCeilingRestricted: true,
        temporaryActive: false,
        dependencies: { passed: true, missing: [] },
        evaluationSubject: evalSubject,
        evaluatedRole: effectiveRole,
        evaluatedBranch: effectiveBranch,
        branchCeilingReason: ceilingReason,
        inheritedFromRole: roleDefaultAllowed,
        overriddenByStaff: override !== "DEFAULT",
        resolutionSource: "BRANCH_CEILING",
        precedenceStep: "STEP_4_BRANCH_CEILING",
      },
    };
  }

  // 6. Temporary Elevation Grants
  let hasActiveTempGrant = false;
  if (ctx.temporaryGrants && ctx.temporaryGrants.length > 0) {
    const activeGrant = ctx.temporaryGrants.find((g) => {
      if (g.capabilityId !== capabilityId) return false;
      const exp = new Date(g.expiresAt);
      return exp > now;
    });
    if (activeGrant) {
      hasActiveTempGrant = true;
    }
  }

  // Candidate evaluation
  let candidateAllowed = false;
  let candidateReason: EvaluationReasonCode = "DEFAULT_DENIED";

  if (override === "ALLOW") {
    candidateAllowed = true;
    candidateReason = "PERSONAL_ALLOW";
  } else if (hasActiveTempGrant) {
    candidateAllowed = true;
    candidateReason = "TEMPORARY_ELEVATION";
  } else if (roleDefaultAllowed) {
    candidateAllowed = true;
    candidateReason = "ROLE_DEFAULT";
  }

  if (!candidateAllowed) {
    return {
      allowed: false,
      presentation: cap.presentationPolicy === "HIDDEN" ? "HIDDEN" : "LOCKED",
      capabilityId,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      reason: "DEFAULT_DENIED",
      explanation: `Not included in ${effectiveRole} role.`,
      adminTrace: {
        isOwner: false,
        roleDefault: "DENY",
        individualOverride: override,
        branchCeiling: "ALLOW",
        isCeilingRestricted: false,
        temporaryActive: false,
        dependencies: { passed: true, missing: [] },
        evaluationSubject: evalSubject,
        evaluatedRole: effectiveRole,
        evaluatedBranch: effectiveBranch,
        branchCeilingReason: ceilingReason,
        inheritedFromRole: false,
        overriddenByStaff: override !== "DEFAULT",
        resolutionSource: "DEFAULT_DENIED",
        precedenceStep: "STEP_7_ROLE_DEFAULT_DENIED",
      },
    };
  }

  // 8. Prerequisite Dependencies Resolution (Recursive DAG check)
  // Prevent infinite loops in malformed graphs
  if (evaluatingSet.has(capabilityId)) {
    return {
      allowed: false,
      presentation: "LOCKED",
      capabilityId,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      reason: "MISSING_DEPENDENCY",
      explanation: "Cyclic dependency detected during evaluation.",
      adminTrace: {
        isOwner: false,
        roleDefault: roleDefaultAllowed ? "ALLOW" : "DENY",
        individualOverride: override,
        branchCeiling: "ALLOW",
        isCeilingRestricted: false,
        temporaryActive: hasActiveTempGrant,
        dependencies: { passed: false, missing: [capabilityId] },
        evaluationSubject: evalSubject,
        evaluatedRole: effectiveRole,
        evaluatedBranch: effectiveBranch,
        branchCeilingReason: ceilingReason,
        inheritedFromRole: roleDefaultAllowed,
        overriddenByStaff: override !== "DEFAULT",
        resolutionSource: "DEPENDENCY_CYCLE",
        precedenceStep: "STEP_8_PREREQUISITE_DEPENDENCY",
      },
    };
  }

  evaluatingSet.add(capabilityId);
  const missingDeps: string[] = [];

  for (const depId of cap.dependencies) {
    const depResult = explainCapability40(ctx, depId, now, evaluatingSet);
    if (!depResult.allowed) {
      missingDeps.push(depId);
    }
  }
  evaluatingSet.delete(capabilityId);

  if (missingDeps.length > 0) {
    const missingNames = missingDeps
      .map((d) => CAPABILITY_MAP_4_0.get(d)?.name || d)
      .join(", ");
    return {
      allowed: false,
      presentation: cap.presentationPolicy === "HIDDEN" ? "HIDDEN" : "LOCKED",
      capabilityId,
      capabilityName: cap.name,
      section: cap.section,
      page: cap.page,
      reason: "MISSING_DEPENDENCY",
      explanation: `Unavailable because required prerequisite (${missingNames}) is missing.`,
      adminTrace: {
        isOwner: false,
        roleDefault: roleDefaultAllowed ? "ALLOW" : "DENY",
        individualOverride: override,
        branchCeiling: "ALLOW",
        isCeilingRestricted: false,
        temporaryActive: hasActiveTempGrant,
        dependencies: { passed: false, missing: missingDeps },
        evaluationSubject: evalSubject,
        evaluatedRole: effectiveRole,
        evaluatedBranch: effectiveBranch,
        branchCeilingReason: ceilingReason,
        inheritedFromRole: roleDefaultAllowed,
        overriddenByStaff: override !== "DEFAULT",
        resolutionSource: "PREREQUISITE_MISSING",
        precedenceStep: "STEP_8_PREREQUISITE_DEPENDENCY",
      },
    };
  }

  return {
    allowed: true,
    presentation: "AVAILABLE",
    capabilityId,
    capabilityName: cap.name,
    section: cap.section,
    page: cap.page,
    reason: candidateReason,
    explanation: candidateReason === "PERSONAL_ALLOW"
      ? "Granted via explicit personal override."
      : candidateReason === "TEMPORARY_ELEVATION"
      ? "Granted via active temporary authorization."
      : `Granted by ${effectiveRole} canonical role.`,
    adminTrace: {
      isOwner: false,
      roleDefault: roleDefaultAllowed ? "ALLOW" : "DENY",
      individualOverride: override,
      branchCeiling: "ALLOW",
      isCeilingRestricted: false,
      temporaryActive: hasActiveTempGrant,
      dependencies: { passed: true, missing: [] },
      evaluationSubject: evalSubject,
      evaluatedRole: effectiveRole,
      evaluatedBranch: effectiveBranch,
      branchCeilingReason: ceilingReason,
      inheritedFromRole: roleDefaultAllowed,
      overriddenByStaff: override !== "DEFAULT",
      resolutionSource: candidateReason,
      precedenceStep: candidateReason === "PERSONAL_ALLOW"
        ? "STEP_5_PERSONAL_ALLOW"
        : candidateReason === "TEMPORARY_ELEVATION"
        ? "STEP_6_TEMPORARY_ELEVATION"
        : "STEP_7_ROLE_DEFAULT",
    },
  };
}

/**
 * Evaluates all capabilities in the registry for a given user context.
 */
export function evaluateAllEffectiveCapabilities40(
  ctx: UserContext40,
  options: { includeExplanations?: boolean } = {}
): EffectiveCapabilitiesResult40 {
  const capabilities: Record<string, boolean> = {};
  const presentations: Record<string, PresentationPolicy> = {};
  const explanations: Record<string, CapabilityExplanation> = {};
  const now = new Date();

  for (const cap of CAPABILITY_REGISTRY_4_0) {
    const exp = explainCapability40(ctx, cap.id, now);
    capabilities[cap.id] = exp.allowed;
    presentations[cap.id] = exp.presentation;
    if (options.includeExplanations) {
      explanations[cap.id] = exp;
    }
  }

  return {
    userId: ctx.userId,
    role: ctx.previewRole || ctx.role,
    branchCode: ctx.previewBranch || ctx.branchCode || null,
    isOwner: isPlatformFounder(ctx),
    isPreview: Boolean(ctx.previewRole),
    capabilities,
    presentations,
    ...(options.includeExplanations ? { explanations } : {}),
  };
}

/**
 * Recursively retrieves all prerequisites that must be satisfied for this capability.
 */
export function getAllPrerequisites40(capabilityId: string, visited: Set<string> = new Set()): string[] {
  if (visited.has(capabilityId)) return [];
  visited.add(capabilityId);

  const cap = CAPABILITY_MAP_4_0.get(capabilityId);
  if (!cap) return [];

  const prereqs: string[] = [];
  for (const depId of cap.dependencies) {
    if (!prereqs.includes(depId)) {
      prereqs.push(depId);
    }
    const recursive = getAllPrerequisites40(depId, visited);
    for (const r of recursive) {
      if (!prereqs.includes(r)) {
        prereqs.push(r);
      }
    }
  }
  return prereqs;
}

/**
 * Finds all capabilities in the registry that depend on capabilityId.
 */
export function getDependentCapabilities40(capabilityId: string): string[] {
  const dependents: string[] = [];
  for (const cap of CAPABILITY_REGISTRY_4_0) {
    if (cap.dependencies.includes(capabilityId)) {
      if (!dependents.includes(cap.id)) dependents.push(cap.id);
      const sub = getDependentCapabilities40(cap.id);
      for (const s of sub) {
        if (!dependents.includes(s)) {
          dependents.push(s);
        }
      }
    }
  }
  return dependents;
}

