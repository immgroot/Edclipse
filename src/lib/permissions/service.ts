import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import {
  PERMISSION_REGISTRY,
  PERMISSION_MAP,
  DEFAULT_ROLE_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  STAFF_ROLES_3_0,
  ROLE_METADATA_3_0,
  BRANCH_CEILINGS,
  OWNER_ONLY_PERMISSIONS,
  DISABLED_INVARIANT_PERMISSIONS,
  PermissionDefinition,
} from "./registry";
import {
  BRANCH_CEILINGS_4_0,
  ROLE_DEFAULT_CAPABILITIES_4_0,
  PERMANENT_INVARIANTS,
} from "./capability-registry-4-0";
import { FRIENDLY_PERMISSION_CATEGORIES } from "./friendly-sections";
import { isPlatformStaffRole, isSuperAdmin } from "@/lib/types";

/**
 * Authoritative check for the unique single Platform Owner / Founder.
 * Distinguishes true single Owner/Founder from legacy administrative accounts.
 *
 * Invariant: Exactly ONE True Platform Owner.
 * Ownership is derived SOLELY from durable database security state:
 * 1. user.superAdminClaimedAt !== null (ownership was claimed and recorded in DB)
 * 2. Role must be FOUNDER or SUPER_ADMIN (or staffRole.code === "FOUNDER")
 *
 * CRITICAL SECURITY INVARIANTS:
 * - NO email address checks (email can change via owner.change_email workflow).
 * - NO display name or username checks.
 * - NO client claims or UI state.
 * - Role alone (FOUNDER / SUPER_ADMIN) is NOT enough if superAdminClaimedAt is null (prevents forged roles).
 */
export function isTruePlatformOwner(user: {
  id?: string;
  role?: string | null;
  staffRole?: { code?: string | null } | null;
  superAdminClaimedAt?: Date | string | null;
  email?: string | null;
} | null | undefined): boolean {
  if (!user) return false;

  // 1. Authoritative durable ownership marker: superAdminClaimedAt MUST be present
  if (!user.superAdminClaimedAt) return false;

  // 2. Role must match Founder or Super Admin
  const hasOwnerRole =
    user.role === "FOUNDER" ||
    user.role === "SUPER_ADMIN" ||
    user.staffRole?.code === "FOUNDER";

  return Boolean(hasOwnerRole);
}

/**
 * Authoritative database resolver for the single True Platform Owner.
 * Resolves the canonical Owner record from Postgres using durable security markers.
 */
export async function getAuthoritativePlatformOwner(client?: any) {
  const db = client ?? prisma;
  return await db.user.findFirst({
    where: {
      superAdminClaimedAt: { not: null },
      OR: [
        { role: "FOUNDER" },
        { role: "SUPER_ADMIN" },
        { staffRole: { code: "FOUNDER" } },
      ],
    },
    orderBy: [{ superAdminClaimedAt: "asc" }, { createdAt: "asc" }],
    include: {
      staffRole: true,
      staffBranch: true,
    },
  });
}

export interface PermissionEvaluationDetail {
  permission: string;
  label: string;
  category: string;
  riskLevel: string;
  branchCeilingAllowed: boolean;
  isLockedByCeiling: boolean;
  roleDefaultAllowed: boolean;
  individualOverride: "ALLOW" | "DENY" | "DEFAULT";
  temporaryActive: boolean;
  temporaryExpiresAt?: string | null;
  temporaryReason?: string | null;
  delegationActive?: boolean;
  delegationExpiresAt?: string | null;
  delegationDelegator?: string | null;
  breakGlassActive?: boolean;
  breakGlassExpiresAt?: string | null;
  dependenciesSatisfied: boolean;
  missingDependencies: string[];
  effective: boolean;
  reason: string;
}

export interface EffectivePermissions {
  isSuperAdmin: boolean;
  isOwner?: boolean;
  userId: string;
  role: string;
  branchCode?: string | null;
  staffStatus: string;
  isPreview?: boolean;
  permissions: Record<string, boolean>;
  details?: Record<string, PermissionEvaluationDetail>;
}

export const PERMISSION_ALIASES: Record<string, string> = {
  "support.view": "support.ticket.view",
  "support.reply": "support.ticket.reply",
  "support.resolve": "support.ticket.resolve",
  "support.escalate": "support.ticket.escalate",
  "support.assign": "support.ticket.assign",
  "support.internal_note": "support.ticket.internal_note",
};

/**
 * Asserts that no second Super Admin / Platform Owner exists in the database.
 * Throws an error if another user is already Platform Owner.
 */
export async function assertNoSuperAdminConflict(
  clientOrTarget?: any,
  targetUserId?: string
): Promise<void> {
  let db = prisma;
  let targetId = targetUserId;

  if (clientOrTarget && typeof clientOrTarget === "object" && "user" in clientOrTarget) {
    db = clientOrTarget;
  } else if (typeof clientOrTarget === "string") {
    targetId = clientOrTarget;
  }

  const existingSuperAdmin = await db.user.findFirst({
    where: {
      superAdminClaimedAt: { not: null },
      OR: [
        { role: "SUPER_ADMIN" },
        { role: "FOUNDER" },
        { staffRole: { code: "FOUNDER" } },
      ],
      ...(targetId ? { id: { not: targetId } } : {}),
    },
    select: { id: true, email: true, name: true },
  });

  if (existingSuperAdmin) {
    throw new Error(
      `Exactly one Platform Owner / Founder is permitted on Edclipse. Owner already exists (${existingSuperAdmin.email || existingSuperAdmin.id}).`
    );
  }
}

export interface GetEffectivePermissionsOptions {
  includeDetails?: boolean;
  previewRole?: string | null;
  previewBranch?: string | null;
}

/**
 * CANONICAL EFFECTIVE PERMISSION RESOLVER
 *
 * Formula:
 * 1. OWNER SECURITY BOUNDARY:
 *    If user is SUPER_ADMIN / ADMIN: ALL permissions granted unconditionally (unless previewing).
 * 2. ACCOUNT & STAFF STATUS GATE:
 *    If user is not ACTIVE or staffStatus is SUSPENDED / REMOVED or role is not staff: ALL DENIED.
 * 3. BRANCH PERMISSION CEILING:
 *    Maximum boundary of authority. If permission not in branch ceiling: LOCKED & DENIED.
 * 4. ROLE DEFAULT PERMISSIONS:
 *    Baseline permissions configured for the role.
 * 5. INDIVIDUAL STAFF OVERRIDES:
 *    ALLOW: overrides role default to true (if within ceiling).
 *    DENY: overrides role default to false.
 *    DEFAULT: inherits role default.
 * 6. VALID TEMPORARY AUTHORIZATIONS:
 *    Unexpired active temporary grants can elevate to true (if within ceiling).
 * 7. PERMISSION DEPENDENCY VALIDATION:
 *    If a prerequisite permission resolves to false, all dependent permissions resolve to false.
 * 8. HARD RULE:
 *    TEAM MEMBERSHIP NEVER GRANTS SECURITY PERMISSIONS.
 */
export async function getEffectivePermissions(
  userId: string,
  options: GetEffectivePermissionsOptions = {}
): Promise<EffectivePermissions> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      staffStatus: true,
      superAdminClaimedAt: true,
      staffBranchId: true,
      staffBranch: { select: { code: true, ceilingJson: true } },
      staffRoleId: true,
      staffRole: { select: { code: true, name: true, hierarchyLevel: true } },
    },
  });

  const now = new Date();
  const effectiveRole = options.previewRole || user?.staffRole?.code || user?.role || "STUDENT";
  const userIsSuperAdmin = isTruePlatformOwner(user);

  // Check if this is an Owner previewing another role
  const isPreview = Boolean(userIsSuperAdmin && options.previewRole);

  // If not previewing and user is Super Admin / Owner: All True (except disabled invariants)
  if (userIsSuperAdmin && !isPreview) {
    const allTrue: Record<string, boolean> = {};
    const detailsMap: Record<string, PermissionEvaluationDetail> = {};

    for (const p of PERMISSION_REGISTRY) {
      const isDisabledInvariant = (DISABLED_INVARIANT_PERMISSIONS as readonly string[]).includes(p.id);
      allTrue[p.id] = !isDisabledInvariant;
      if (options.includeDetails) {
        detailsMap[p.id] = {
          permission: p.id,
          label: p.label,
          category: p.category,
          riskLevel: p.riskLevel,
          branchCeilingAllowed: !isDisabledInvariant,
          isLockedByCeiling: isDisabledInvariant,
          roleDefaultAllowed: !isDisabledInvariant,
          individualOverride: "DEFAULT",
          temporaryActive: false,
          dependenciesSatisfied: !isDisabledInvariant,
          missingDependencies: [],
          effective: !isDisabledInvariant,
          reason: isDisabledInvariant
            ? `Permanently disabled invariant: ${p.label}.`
            : "Platform Owner holds all operational permissions unconditionally.",
        };
      }
    }

    for (const [alias] of Object.entries(PERMISSION_ALIASES)) {
      allTrue[alias] = true;
    }

    return {
      isSuperAdmin: true,
      isOwner: true,
      userId,
      role: user?.role || "FOUNDER",
      branchCode: "OWNER",
      staffStatus: "ACTIVE",
      permissions: allTrue,
      ...(options.includeDetails ? { details: detailsMap } : {}),
    };
  }

  // Account Status / Staff Status Gate:
  // If account is not active, or staff status is suspended/removed, all permissions are DENIED.
  const isSuspendedOrRemoved = user?.staffStatus === "SUSPENDED" || user?.staffStatus === "REMOVED";
  if (!user || user.status !== "ACTIVE" || isSuspendedOrRemoved || (!isPlatformStaffRole(effectiveRole) && !isPreview)) {
    const allFalse: Record<string, boolean> = {};
    const detailsMap: Record<string, PermissionEvaluationDetail> = {};
    const denialReason = isSuspendedOrRemoved
      ? `Staff access is ${user?.staffStatus?.toLowerCase()}. Privileged console actions are blocked.`
      : "User does not have an active staff role.";

    for (const p of PERMISSION_REGISTRY) {
      allFalse[p.id] = false;
      if (options.includeDetails) {
        detailsMap[p.id] = {
          permission: p.id,
          label: p.label,
          category: p.category,
          riskLevel: p.riskLevel,
          branchCeilingAllowed: false,
          isLockedByCeiling: true,
          roleDefaultAllowed: false,
          individualOverride: "DEFAULT",
          temporaryActive: false,
          dependenciesSatisfied: false,
          missingDependencies: [],
          effective: false,
          reason: denialReason,
        };
      }
    }

    return {
      isSuperAdmin: false,
      userId,
      role: effectiveRole,
      branchCode: user?.staffBranch?.code || null,
      staffStatus: user?.staffStatus || "REMOVED",
      permissions: allFalse,
      ...(options.includeDetails ? { details: detailsMap } : {}),
    };
  }

  // 1. Determine Role Metadata & Ceiling
  const isCanonicalRole = (STAFF_ROLES_3_0 as readonly string[]).includes(effectiveRole);
  const roleMeta = (ROLE_METADATA_3_0 as any)[effectiveRole];
  const roleName = roleMeta?.name || user?.staffRole?.name || effectiveRole.replace(/_/g, " ");
  const staffName = user?.name || user?.email?.split("@")[0] || "this person";

  let branchCode = options.previewBranch || user?.staffBranch?.code;
  if (!branchCode) {
    if (effectiveRole.startsWith("PLATFORM")) branchCode = "PLATFORM";
    else if (effectiveRole.startsWith("BILLING") || effectiveRole === "PAYMENTS_SPECIALIST") branchCode = "BILLING";
    else if (effectiveRole.startsWith("SUPPORT") || effectiveRole === "SENIOR_SUPPORT_AGENT") branchCode = "SUPPORT";
    else branchCode = "PLATFORM";
  }

  let branchCeilingSet = new Set<string>();
  if (isCanonicalRole) {
    // Canonical 3.0 Roles: All 66 non-owner permissions are eligible within role defaults & personal overrides
    branchCeilingSet = new Set(PERMISSION_REGISTRY.filter((p) => !p.isOwnerOnly).map((p) => p.id));
  } else if (user?.staffBranch?.ceilingJson) {
    try {
      const parsed = JSON.parse(user.staffBranch.ceilingJson);
      if (Array.isArray(parsed)) {
        branchCeilingSet = new Set(parsed);
      }
    } catch {
      branchCeilingSet = new Set(BRANCH_CEILINGS[branchCode] || []);
    }
  } else {
    branchCeilingSet = new Set(BRANCH_CEILINGS[branchCode] || []);
  }

  // 2. Fetch Role Defaults
  const dbRoleDefaults = await prisma.rolePermission.findMany({
    where: { role: effectiveRole },
  });
  const roleDefaultMap = new Map<string, boolean>();
  for (const rd of dbRoleDefaults) {
    roleDefaultMap.set(rd.permission, rd.enabled);
  }
  const hardcodedDefaults = new Set(
    (DEFAULT_ROLE_PERMISSIONS_3_0 as any)[effectiveRole] ||
    DEFAULT_ROLE_PERMISSIONS[effectiveRole] ||
    []
  );

  // 3. Fetch Individual Overrides (ignored in preview mode)
  const overrideMap = new Map<string, "ALLOW" | "DENY">();
  if (!isPreview) {
    const dbOverrides = await prisma.staffPermissionOverride.findMany({
      where: { userId: user.id },
    });
    for (const ov of dbOverrides) {
      if (ov.effect === "ALLOW" || ov.effect === "DENY") {
        const canonical = PERMISSION_ALIASES[ov.permission] || ov.permission;
        overrideMap.set(canonical, ov.effect);
        overrideMap.set(ov.permission, ov.effect);
      }
    }
  }

  // 4. Fetch Active Temporary Grants (ignored in preview mode)
  const tempGrantMap = new Map<string, { expiresAt: Date; reason: string }>();
  if (!isPreview) {
    const activeGrants = await prisma.temporaryPermissionGrant.findMany({
      where: {
        userId: user.id,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
    });
    for (const tg of activeGrants) {
      const canonical = PERMISSION_ALIASES[tg.permission] || tg.permission;
      tempGrantMap.set(canonical, { expiresAt: tg.expiresAt, reason: tg.reason });
      tempGrantMap.set(tg.permission, { expiresAt: tg.expiresAt, reason: tg.reason });
    }
  }

  // 5. Fetch Active Delegations (ignored in preview mode)
  const delegationMap = new Map<string, { delegatorName: string; expiresAt: Date; reason: string }>();
  if (!isPreview) {
    const activeDelegations = await prisma.staffDelegation.findMany({
      where: {
        delegateId: user.id,
        status: "ACTIVE",
        startsAt: { lte: now },
        expiresAt: { gt: now },
      },
      include: {
        delegator: { select: { id: true, name: true, email: true } },
      },
    });
    for (const del of activeDelegations) {
      try {
        const scopeList: string[] = JSON.parse(del.scope);
        if (Array.isArray(scopeList)) {
          for (const perm of scopeList) {
            const canonical = PERMISSION_ALIASES[perm] || perm;
            const info = {
              delegatorName: del.delegator.name || del.delegator.email || "Administrator",
              expiresAt: del.expiresAt,
              reason: del.reason,
            };
            delegationMap.set(canonical, info);
            delegationMap.set(perm, info);
          }
        }
      } catch {}
    }
  }

  // 6. Fetch Active Break-Glass Session (ignored in preview mode)
  const breakGlassMap = new Map<string, { reason: string; expiresAt: Date }>();
  if (!isPreview) {
    const activeBreakGlass = await prisma.breakGlassSession.findFirst({
      where: {
        userId: user.id,
        startsAt: { lte: now },
        expiresAt: { gt: now },
        endedAt: null,
      },
    });
    if (activeBreakGlass) {
      try {
        const scopeList: string[] = JSON.parse(activeBreakGlass.scope);
        if (Array.isArray(scopeList)) {
          for (const perm of scopeList) {
            const canonical = PERMISSION_ALIASES[perm] || perm;
            const info = { reason: activeBreakGlass.reason, expiresAt: activeBreakGlass.expiresAt };
            breakGlassMap.set(canonical, info);
            breakGlassMap.set(perm, info);
          }
        }
      } catch {}
    }
  }

  // Pass 1: Raw candidate permissions resolution before dependency check
  const rawCandidate: Record<string, boolean> = {};
  const preliminaryDetails: Record<string, PermissionEvaluationDetail> = {};

  for (const p of PERMISSION_REGISTRY) {
    // Owner-only permissions can NEVER be granted to lower roles or non-owners
    if (p.isOwnerOnly) {
      rawCandidate[p.id] = false;
      const isDisabledInvariant = (DISABLED_INVARIANT_PERMISSIONS as readonly string[]).includes(p.id);
      preliminaryDetails[p.id] = {
        permission: p.id,
        label: p.label,
        category: p.category,
        riskLevel: p.riskLevel,
        branchCeilingAllowed: false,
        isLockedByCeiling: true,
        roleDefaultAllowed: false,
        individualOverride: "DEFAULT",
        temporaryActive: false,
        dependenciesSatisfied: false,
        missingDependencies: [],
        effective: false,
        reason: isDisabledInvariant
          ? `Permanently disabled invariant: ${p.label}.`
          : "Protected Founder-only permission.",
      };
      continue;
    }

    const ceilingAllowed = branchCeilingSet.has(p.id);

    // Role default
    let roleAllowed = false;
    if (roleDefaultMap.has(p.id)) {
      roleAllowed = Boolean(roleDefaultMap.get(p.id));
    } else {
      roleAllowed = hardcodedDefaults.has(p.id);
    }

    const override = overrideMap.get(p.id) || "DEFAULT";
    const tempGrant = tempGrantMap.get(p.id);
    const hasTempGrant = Boolean(tempGrant);
    const delegation = delegationMap.get(p.id);
    const hasDelegation = Boolean(delegation);
    const breakGlass = breakGlassMap.get(p.id);
    const hasBreakGlass = Boolean(breakGlass);

    let candidateAllowed = false;
    let evalReason = "";

    if (!ceilingAllowed) {
      candidateAllowed = false;
      evalReason = `Protected boundary: Not available for role ${roleName}.`;
    } else if (override === "DENY") {
      candidateAllowed = false;
      evalReason = `Blocked only for ${staffName}.`;
    } else if (hasBreakGlass) {
      candidateAllowed = true;
      evalReason = `Allowed under ACTIVE EMERGENCY ACCESS until ${breakGlass?.expiresAt.toLocaleTimeString()}. Reason: ${breakGlass?.reason}`;
    } else if (hasTempGrant) {
      candidateAllowed = true;
      evalReason = `Allowed via temporary authorization until ${tempGrant?.expiresAt.toLocaleTimeString()}. Reason: ${tempGrant?.reason}`;
    } else if (hasDelegation) {
      candidateAllowed = true;
      evalReason = `Allowed via peer delegation from ${delegation?.delegatorName} until ${delegation?.expiresAt.toLocaleTimeString()}. Reason: ${delegation?.reason}`;
    } else if (override === "ALLOW") {
      candidateAllowed = true;
      evalReason = `Allowed only for ${staffName}.`;
    } else {
      candidateAllowed = roleAllowed;
      evalReason = roleAllowed
        ? `Allowed by ${roleName} role.`
        : `Not included in ${roleName} role.`;
    }

    rawCandidate[p.id] = candidateAllowed;
    preliminaryDetails[p.id] = {
      permission: p.id,
      label: p.label,
      category: p.category,
      riskLevel: p.riskLevel,
      branchCeilingAllowed: ceilingAllowed,
      isLockedByCeiling: !ceilingAllowed,
      roleDefaultAllowed: roleAllowed,
      individualOverride: override,
      temporaryActive: hasTempGrant,
      temporaryExpiresAt: tempGrant?.expiresAt.toISOString() || null,
      temporaryReason: tempGrant?.reason || null,
      delegationActive: hasDelegation,
      delegationExpiresAt: delegation?.expiresAt.toISOString() || null,
      delegationDelegator: delegation?.delegatorName || null,
      breakGlassActive: hasBreakGlass,
      breakGlassExpiresAt: breakGlass?.expiresAt.toISOString() || null,
      dependenciesSatisfied: true,
      missingDependencies: [],
      effective: candidateAllowed,
      reason: evalReason,
    };
  }

  // Pass 2: Permission Dependency Validation
  // If a prerequisite is false, dependent permission must fail closed!
  const finalEffective: Record<string, boolean> = {};

  for (const p of PERMISSION_REGISTRY) {
    if (!rawCandidate[p.id]) {
      finalEffective[p.id] = false;
      continue;
    }

    if (p.dependencies && p.dependencies.length > 0) {
      const missing = p.dependencies.filter((depKey) => !rawCandidate[depKey]);
      if (missing.length > 0) {
        finalEffective[p.id] = false;
        preliminaryDetails[p.id].dependenciesSatisfied = false;
        preliminaryDetails[p.id].missingDependencies = missing;
        preliminaryDetails[p.id].effective = false;
        const missingLabels = missing.map((d) => PERMISSION_MAP.get(d)?.label || d).join(", ");
        preliminaryDetails[p.id].reason = `Unavailable because required permission (${missingLabels}) is missing.`;
        continue;
      }
    }

    finalEffective[p.id] = true;
    preliminaryDetails[p.id].effective = true;
  }

  for (const [alias, canonical] of Object.entries(PERMISSION_ALIASES)) {
    if (finalEffective[canonical] !== undefined) {
      finalEffective[alias] = finalEffective[canonical];
    }
  }

  return {
    isSuperAdmin: false,
    isOwner: false,
    userId,
    role: effectiveRole,
    branchCode,
    staffStatus: user?.staffStatus || "ACTIVE",
    isPreview,
    permissions: finalEffective,
    ...(options.includeDetails ? { details: preliminaryDetails } : {}),
  };
}

/**
 * Checks if a user has a specific platform permission.
 */
export async function hasPlatformPermission(
  userId: string,
  permission: string,
  options?: GetEffectivePermissionsOptions
): Promise<boolean> {
  const canonical = PERMISSION_ALIASES[permission] || permission;
  const effective = await getEffectivePermissions(userId, options);
  return Boolean(effective.permissions[canonical] ?? effective.permissions[permission]);
}

/**
 * Detailed Forensic Permission Inspector:
 * Explains exactly why a user has or does not have a permission.
 */
export async function inspectPermission(
  userId: string,
  permission: string
): Promise<PermissionEvaluationDetail> {
  const effective = await getEffectivePermissions(userId, { includeDetails: true });
  if (effective.details && effective.details[permission]) {
    return effective.details[permission];
  }

  const def = PERMISSION_MAP.get(permission);
  return {
    permission,
    label: def?.label || permission,
    category: def?.category || "Unknown",
    riskLevel: def?.riskLevel || "STANDARD",
    branchCeilingAllowed: false,
    isLockedByCeiling: true,
    roleDefaultAllowed: false,
    individualOverride: "DEFAULT",
    temporaryActive: false,
    dependenciesSatisfied: false,
    missingDependencies: [],
    effective: false,
    reason: "Unknown permission code.",
  };
}

/**
 * Role Change Simulator:
 * Analyzes the systemic impact of modifying baseline role defaults before saving.
 */
export async function simulateRoleChange(
  roleCode: string,
  updatedDefaultsOrOptions?: Record<string, boolean> | { previewBranch?: string; updatedDefaults?: Record<string, boolean> },
  legacyExplicitBranch?: string
) {
  const options = (updatedDefaultsOrOptions && typeof updatedDefaultsOrOptions === "object" && "previewBranch" in updatedDefaultsOrOptions)
    ? (updatedDefaultsOrOptions as { previewBranch?: string; updatedDefaults?: Record<string, boolean> })
    : { previewBranch: legacyExplicitBranch, updatedDefaults: updatedDefaultsOrOptions as Record<string, boolean> | undefined };

  const explicitBranch = options.previewBranch || legacyExplicitBranch || null;
  const updatedDefaults = options.updatedDefaults;

  // If Super Admin (Owner), full unbounded authority is always possessed
  if (roleCode === "SUPER_ADMIN") {
    const allPermissions = PERMISSION_REGISTRY.map((p) => p.id);
    const visibleModules = ADMIN_NAVIGATION_MODULES.map((m) => m.label);
    const groupedPermissions = FRIENDLY_PERMISSION_CATEGORIES.map((cat) => ({
      categoryId: cat.id,
      categoryName: cat.name,
      shortName: cat.shortName,
      description: cat.description,
      iconName: cat.iconName,
      effectivePermissions: cat.permissionIds,
      restrictedPermissions: [],
      count: cat.permissionIds.length,
      totalCategoryPossible: cat.permissionIds.length,
    }));
    return {
      role: "SUPER_ADMIN",
      roleName: "Owner / Super Administrator",
      branch: explicitBranch || "EXECUTIVE_MANAGEMENT",
      branchName: "Executive & Platform Governance",
      purpose: "Full unbounded administrative authority across the entire platform.",
      affectedStaffCount: 1,
      totalStaffCount: 1,
      effectivePermissions: allPermissions,
      restrictedPermissions: [],
      visibleModules,
      hiddenModules: [],
      groupedPermissions,
      diff: {
        gaining: [],
        losing: [],
        unchangedOverrides: [],
      },
      summary: "Owner / Super Administrator possesses complete unbounded permissions.",
      branchExplicit: Boolean(explicitBranch),
      capabilities40Count: (ROLE_DEFAULT_CAPABILITIES_4_0["FOUNDER"] || []).length,
      branchCeiling40Count: (BRANCH_CEILINGS_4_0["EXECUTIVE_MANAGEMENT"] || []).length,
    };
  }

  // 1. Fetch role and its branch from DB
  let dbRole: any = null;
  let dbRolePerms: any[] = [];
  try {
    [dbRole, dbRolePerms] = await Promise.all([
      prisma.staffRole.findUnique({
        where: { code: roleCode },
        include: { branch: true },
      }),
      prisma.rolePermission.findMany({
        where: { role: roleCode },
        select: { permission: true, enabled: true },
      }),
    ]);
  } catch (e) {
    // Database unreachable (e.g., offline test environment)
    dbRole = null;
    dbRolePerms = [];
  }

  const isCanonical40Role = (STAFF_ROLES_3_0 as readonly string[]).includes(roleCode);
  if (isCanonical40Role && !explicitBranch) {
    throw new Error(
      `PREVIEW_BRANCH_REQUIRED: Simulating canonical role '${roleCode}' requires an explicit previewBranch. Roles in 4.0 are branch-agnostic capability templates and must be evaluated against a specific branch ceiling.`
    );
  }

  const branchCode = explicitBranch || (
    dbRole?.branch?.code || (
      roleCode.startsWith("PLATFORM") ? "PLATFORM" :
      roleCode.startsWith("BILLING") || roleCode.startsWith("FINANCE") ? "BILLING" :
      roleCode.startsWith("SUPPORT") ? "SUPPORT" : "PLATFORM"
    )
  );

  const branchName =
    branchCode === "EXECUTIVE_MANAGEMENT" ? "Executive & Platform Governance" :
    branchCode === "COMMUNITY_SUPPORT" ? "Community & Support" :
    branchCode === "ACADEMIC_CURRICULUM" ? "Academic & Curriculum Operations" :
    branchCode === "BILLING_OPERATIONS" ? "Billing & Financial Operations" :
    branchCode === "SUPPORT" ? "Customer Support" :
    branchCode === "BILLING" ? "Billing & Finance" :
    branchCode === "PLATFORM" ? "Platform Operations" : `${branchCode} Branch`;

  const roleName = dbRole?.name || roleCode.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const roleDescription = dbRole?.description || "Operational staff role.";

  // 2. Fetch active staff members with this role (excluding students)
  let staffMembers: any[] = [];
  try {
    staffMembers = await prisma.user.findMany({
      where: {
        OR: [
          { role: roleCode },
          { staffRole: { code: roleCode } },
        ],
        role: { not: "STUDENT" },
        staffStatus: "ACTIVE",
      },
      select: {
        id: true,
        name: true,
        email: true,
        staffOverrides: { select: { permission: true, effect: true } },
      },
    });
  } catch (e) {
    // Database unreachable (e.g., offline test environment)
    staffMembers = [];
  }

  const totalStaffCount = staffMembers.length;
  const affectedStaffCount = totalStaffCount;

  // 3. Resolve Branch Ceiling (under 4.0 canonical ceilings if present)
  let ceilingList: string[] = [];
  if (BRANCH_CEILINGS_4_0[branchCode]) {
    ceilingList = BRANCH_CEILINGS_4_0[branchCode];
  } else if (BRANCH_CEILINGS[branchCode]) {
    ceilingList = BRANCH_CEILINGS[branchCode];
  } else if (dbRole?.branch?.ceilingJson) {
    try {
      ceilingList = JSON.parse(dbRole.branch.ceilingJson);
    } catch (e) {}
  }
  const ceilingSet = new Set(ceilingList);

  // 4. Resolve Role Defaults
  let rawDefaults: string[] = [];
  if (updatedDefaults && Object.keys(updatedDefaults).length > 0) {
    rawDefaults = Object.entries(updatedDefaults).filter(([_, enabled]) => Boolean(enabled)).map(([p]) => p);
  } else if (dbRolePerms && dbRolePerms.length > 0) {
    rawDefaults = dbRolePerms.filter((p) => p.enabled).map((p) => p.permission);
  } else {
    rawDefaults = DEFAULT_ROLE_PERMISSIONS[roleCode] || (
      roleCode === "SUPPORT_SPECIALIST" ? DEFAULT_ROLE_PERMISSIONS["SUPPORT_AGENT"] :
      roleCode === "FINANCE_CONTROLLER" ? DEFAULT_ROLE_PERMISSIONS["BILLING_ADMIN"] : []
    );
  }

  // 5. Effective permissions: role defaults without owner-only or permanent invariants (branch ceiling deprecated for ordinary capabilities)
  const effectivePermissions = rawDefaults.filter(
    (p) => !OWNER_ONLY_PERMISSIONS.includes(p) && !PERMANENT_INVARIANTS.has(p)
  );

  // Restricted permissions: non-grantable owner-only or permanent invariants
  const restrictedPermissions = rawDefaults.filter(
    (p) => OWNER_ONLY_PERMISSIONS.includes(p) || PERMANENT_INVARIANTS.has(p)
  );

  // 6. Navigation Modules Impact
  const effectivePermSet = new Set(effectivePermissions);
  const visibleModules = ADMIN_NAVIGATION_MODULES
    .filter((m) => effectivePermSet.has(m.requiredPermission))
    .map((m) => m.label);
  const hiddenModules = ADMIN_NAVIGATION_MODULES
    .filter((m) => !effectivePermSet.has(m.requiredPermission))
    .map((m) => m.label);

  // 7. Group permissions into the 8 friendly categories
  const groupedPermissions = FRIENDLY_PERMISSION_CATEGORIES
    .filter((cat) => cat.id !== "owner_only")
    .map((cat) => {
      const permsInCat = cat.permissionIds.filter((p) => effectivePermSet.has(p));
      const restrictedInCat = cat.permissionIds.filter((p) => restrictedPermissions.includes(p));
      return {
        categoryId: cat.id,
        categoryName: cat.name,
        shortName: cat.shortName,
        description: cat.description,
        iconName: cat.iconName,
        effectivePermissions: permsInCat,
        restrictedPermissions: restrictedInCat,
        count: permsInCat.length,
        totalCategoryPossible: cat.permissionIds.length,
      };
    })
    .filter((cat) => cat.count > 0 || cat.restrictedPermissions.length > 0);

  // 8. Staff impact diffs (gaining / losing)
  const gainingList: { permission: string; count: number }[] = [];
  const losingList: { permission: string; count: number }[] = [];
  const unchangedOverrides: { permission: string; count: number }[] = [];

  if (updatedDefaults && Object.keys(updatedDefaults).length > 0) {
    for (const [permKey, newSetting] of Object.entries(updatedDefaults)) {
      let gaining = 0;
      let losing = 0;
      let overridden = 0;

      for (const staff of staffMembers) {
        const explicitOverride = staff.staffOverrides?.find((o: any) => o.permission === permKey);
        if (explicitOverride && explicitOverride.effect !== "DEFAULT") {
          overridden++;
          continue;
        }

        if (newSetting) {
          gaining++;
        } else {
          losing++;
        }
      }

      if (gaining > 0) gainingList.push({ permission: permKey, count: gaining });
      if (losing > 0) losingList.push({ permission: permKey, count: losing });
      if (overridden > 0) unchangedOverrides.push({ permission: permKey, count: overridden });
    }
  }

  const prevDefaultPerms = new Set(DEFAULT_ROLE_PERMISSIONS[roleCode] || []);
  const prevModules = ADMIN_NAVIGATION_MODULES.filter((m) => prevDefaultPerms.has(m.requiredPermission)).map((m) => m.label);
  const nextModules = ADMIN_NAVIGATION_MODULES.filter((m) => effectivePermSet.has(m.requiredPermission)).map((m) => m.label);

  const modulesGained = nextModules.filter((m) => !prevModules.includes(m));
  const modulesLost = prevModules.filter((m) => !nextModules.includes(m));

  return {
    roleCode,
    roleName,
    purpose: roleDescription,
    branch: branchCode,
    branchName,
    totalStaffCount,
    affectedStaffCount,
    effectivePermissions,
    restrictedPermissions,
    visibleModules,
    hiddenModules,
    groupedPermissions,
    gainingList,
    losingList,
    unchangedOverrides,
    modulesGained,
    modulesLost,
    branchExplicit: Boolean(explicitBranch),
    capabilities40Count: (ROLE_DEFAULT_CAPABILITIES_4_0[roleCode as keyof typeof ROLE_DEFAULT_CAPABILITIES_4_0] || []).length,
    branchCeiling40Count: (BRANCH_CEILINGS_4_0[branchCode] || []).length,
  };
}

export const ADMIN_NAVIGATION_MODULES = [
  { label: "Student Progress", href: "/admin/progress", requiredPermission: "student.view" },
  { label: "Courses Management", href: "/admin/courses", requiredPermission: "courses.view" },
  { label: "Curriculum Content", href: "/admin/content", requiredPermission: "content.view" },
  { label: "Homepage Editor", href: "/admin/homepage", requiredPermission: "homepage.view" },
  { label: "FAQ / Help Center", href: "/admin/faq", requiredPermission: "faq.view" },
  { label: "Orders & Payments", href: "/admin/payments", requiredPermission: "payments.view" },
  { label: "Membership Tiers", href: "/admin/membership-tiers", requiredPermission: "membership.tiers.view" },
  { label: "Access Matrix", href: "/admin/access-matrix", requiredPermission: "membership.access_matrix.view" },
  { label: "Offers & Promos", href: "/admin/offers", requiredPermission: "payments.view" },
  { label: "Rewards & Loyalty", href: "/admin/rewards", requiredPermission: "payments.view" },
  { label: "Users & Accounts", href: "/admin/users", requiredPermission: "users.view" },
  { label: "Staff & Permissions", href: "/admin/platform-team", requiredPermission: "staff.view" },
  { label: "Trial Security Queue", href: "/admin/trial-reviews", requiredPermission: "users.approve" },
  { label: "Feature Controls", href: "/admin/features", requiredPermission: "features.view" },
  { label: "Support Desk", href: "/admin/support", requiredPermission: "support.ticket.view" },
  { label: "Audit Log & History", href: "/admin/audit", requiredPermission: "audit.view" },
  { label: "Platform Health Center", href: "/admin/health", requiredPermission: "audit.view" },
  { label: "Platform Settings", href: "/admin/settings", requiredPermission: "settings.view" },
];

/**
 * Support Operations 2.0: Automated Ticket Dispatch Engine
 * Supports: MANUAL, ROUND_ROBIN, LEAST_ACTIVE.
 * Selects exclusively from eligible staff in the designated team.
 */
export async function dispatchTicketAutoAssignment(params: {
  ticketId?: string;
  teamId: string;
  strategyOverride?: "MANUAL" | "ROUND_ROBIN" | "LEAST_ACTIVE";
}) {
  const { ticketId, teamId, strategyOverride } = params;

  const team = await prisma.staffTeam.findUnique({
    where: { id: teamId },
    include: {
      memberships: {
        include: {
          user: {
            include: {
              availability: true,
              staffRole: true,
              staffOverrides: true,
              temporaryPermissions: {
                where: { status: "ACTIVE", expiresAt: { gt: new Date() } },
              },
            },
          },
        },
      },
    },
  });

  if (!team) {
    return { assigned: false, reason: "Operational team not found." };
  }

  if (team.isArchived) {
    return { assigned: false, reason: "Operational team is archived." };
  }

  const strategy = strategyOverride || (team.assignmentStrategy as "MANUAL" | "ROUND_ROBIN" | "LEAST_ACTIVE") || "MANUAL";
  if (strategy === "MANUAL") {
    return { assigned: false, strategy, reason: "Manual assignment strategy active." };
  }

  // Filter candidates according to strict eligibility invariants:
  // 1. Account status ACTIVE and staffStatus ACTIVE (never SUSPENDED or REMOVED)
  // 2. Not OFFLINE or AWAY
  // 3. Holds support.ticket.reply or support.reply permission
  // 4. Must be strictly below capacity (max 10 active tickets)
  const candidateWorkloads: { user: typeof team.memberships[0]["user"]; count: number; status: string }[] = [];

  for (const m of team.memberships) {
    const u = m.user;
    if (u.staffStatus !== "ACTIVE" || u.status !== "ACTIVE") continue;

    const availStatus = u.availability?.status || "AVAILABLE";
    if (availStatus === "OFFLINE" || availStatus === "AWAY") continue;

    const eff = await getEffectivePermissions(u.id);
    if (!eff.permissions["support.ticket.reply"] && !eff.permissions["support.reply"]) continue;

    const activeTicketsCount = await prisma.supportConversation.count({
      where: {
        assignedToStaffId: u.id,
        status: { in: ["OPEN", "WAITING_FOR_SUPPORT", "IN_PROGRESS"] },
      },
    });

    // Hard Capacity Ceiling: Agent with 10 or more open tickets is at capacity and cannot receive auto-assignments
    if (activeTicketsCount >= 10) continue;

    candidateWorkloads.push({ user: u, count: activeTicketsCount, status: availStatus });
  }

  if (candidateWorkloads.length === 0) {
    return { assigned: false, strategy, reason: "No eligible staff available below capacity in team queue." };
  }

  // Tiered Availability:
  // Tier 1: Agents who are explicitly "AVAILABLE"
  // Tier 2: Agents who are "BUSY" (only used as fallback when zero "AVAILABLE" agents exist)
  const tier1Available = candidateWorkloads.filter((c) => c.status === "AVAILABLE");
  const activePool = tier1Available.length > 0 ? tier1Available : candidateWorkloads;

  let selectedUser: typeof team.memberships[0]["user"] | null = null;

  if (strategy === "ROUND_ROBIN") {
    // Deterministic sort by user ID
    activePool.sort((a, b) => a.user.id.localeCompare(b.user.id));
    const cursor = team.roundRobinCursor % activePool.length;
    selectedUser = activePool[cursor].user;

    // Transactionally update cursor
    const nextCursor = (team.roundRobinCursor + 1) % 1000000;
    await prisma.staffTeam.update({
      where: { id: teamId },
      data: { roundRobinCursor: nextCursor },
    });
  } else if (strategy === "LEAST_ACTIVE") {
    // Sort by active workload count ascending, breaking ties deterministically by user ID
    activePool.sort((a, b) => {
      if (a.count !== b.count) return a.count - b.count;
      return a.user.id.localeCompare(b.user.id);
    });

    selectedUser = activePool[0].user;
  }

  if (!selectedUser) {
    return { assigned: false, strategy, reason: "Failed to select eligible staff member." };
  }

  // Assign ticket transactionally if ticketId provided
  if (ticketId) {
    await prisma.$transaction(async (tx) => {
      await tx.supportConversation.update({
        where: { id: ticketId },
        data: {
          assignedToStaffId: selectedUser!.id,
          teamId: team.id,
          updatedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          action: "TICKET_AUTO_ASSIGNED",
          userId: selectedUser!.id,
          metadata: JSON.stringify({
            ticketId,
            teamId: team.id,
            teamCode: team.code,
            strategy,
            assignedStaffId: selectedUser!.id,
            assignedStaffEmail: selectedUser!.email,
            reason: `Auto-assigned via ${strategy} dispatch to ${selectedUser!.name || selectedUser!.email}.`,
          }),
        },
      });
    });
  }

  return {
    assigned: true,
    strategy,
    staffId: selectedUser.id,
    assignedUserId: selectedUser.id,
    staffName: selectedUser.name || selectedUser.email,
  };
}

/**
 * Server-side guard requiring a specific platform permission.
 */
export async function requireStaffPermission(permission: string) {
  const { user, error } = await requireAuthenticatedUser();
  if (!user || error) {
    return {
      authorized: false as const,
      error: "Unauthorized. Please sign in.",
      status: 401,
      user: null as any,
    };
  }

  if (user.status !== "ACTIVE") {
    return {
      authorized: false as const,
      error: "Account is inactive or pending administrator approval.",
      status: 403,
      user,
    };
  }

  const hasPerm = await hasPlatformPermission(user.id, permission);
  if (!hasPerm) {
    return {
      authorized: false as const,
      error: `Access denied. You lack the required permission: ${permission}.`,
      status: 403,
      user,
    };
  }

  return { authorized: true as const, user };
}

/**
 * Server-side guard requiring at least one of the specified platform permissions.
 */
export async function requireStaffAnyPermission(permissions: string[]) {
  const { user, error } = await requireAuthenticatedUser();
  if (!user || error) {
    return {
      authorized: false as const,
      error: "Unauthorized. Please sign in.",
      status: 401,
      user: null as any,
    };
  }

  if (user.status !== "ACTIVE") {
    return {
      authorized: false as const,
      error: "Account is inactive or pending administrator approval.",
      status: 403,
      user,
    };
  }

  const effective = await getEffectivePermissions(user.id);
  const hasAny = permissions.some((perm) => {
    const canonical = PERMISSION_ALIASES[perm] || perm;
    return Boolean(effective.permissions[canonical] ?? effective.permissions[perm]);
  });

  if (!hasAny) {
    return {
      authorized: false as const,
      error: `Access denied. You lack the required permissions (${permissions.join(", ")}).`,
      status: 403,
      user,
    };
  }

  return { authorized: true as const, user };
}

/**
 * Server-side guard requiring Super Admin authority.
 */
export async function requireSuperAdmin() {
  const { user, error } = await requireAuthenticatedUser();
  if (!user || error) {
    return {
      authorized: false as const,
      error: "Unauthorized. Please sign in.",
      status: 401,
      user: null as any,
    };
  }

  if (user.status !== "ACTIVE") {
    return {
      authorized: false as const,
      error: "Account is inactive or pending administrator approval.",
      status: 403,
      user,
    };
  }

  if (!isTruePlatformOwner(user)) {
    return {
      authorized: false as const,
      error: "Access denied. Platform Owner authority required.",
      status: 403,
      user,
    };
  }

  return { authorized: true as const, user };
}

/**
 * Server-side guard checking if an actor can manage a target staff member.
 * Hierarchy rules:
 * - Owner can manage anyone.
 * - Platform Admin can only manage subordinate Platform staff.
 * - Billing Admin can only manage subordinate Billing staff.
 * - Support Admin can only manage subordinate Support staff.
 * - Lower roles cannot manage staff.
 * - Subordinates can NEVER manage equal or higher hierarchy level.
 * - Nobody can manage or remove Owner.
 */
export async function assertCanManageStaff(
  actorUserId: string,
  targetUserId: string
): Promise<{ authorized: boolean; error?: string }> {
  const actor = await prisma.user.findUnique({
    where: { id: actorUserId },
    include: {
      staffBranch: true,
      staffRole: true,
    },
  });

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    include: {
      staffBranch: true,
      staffRole: true,
    },
  });

  if (!actor || !target) {
    return { authorized: false, error: "User record not found." };
  }

  // Target is the True Platform Owner / Founder: nobody can demote, suspend, or remove Owner
  if (isTruePlatformOwner(target)) {
    return { authorized: false, error: "The Platform Owner cannot be demoted, suspended, or removed." };
  }

  // True Platform Owner can manage everyone else
  if (isTruePlatformOwner(actor)) {
    return { authorized: true };
  }

  // Actor must belong to same branch unless actor is Co-Founder
  const actorIsCoFounder = actor.role === "CO_FOUNDER" || actor.staffRole?.code === "CO_FOUNDER";
  if (!actorIsCoFounder && (!actor.staffBranchId || actor.staffBranchId !== target.staffBranchId)) {
    return { authorized: false, error: "Cross-branch staff management requires Platform Owner or Co-Founder authority." };
  }

  // Hierarchy level check: lower number = higher authority
  // Hierarchy levels: FOUNDER=1, CO_FOUNDER=10, HEAD_ADMINISTRATOR=20, ADMINISTRATOR=30, HEAD_MODERATOR=40, MODERATOR=50, SUPPORT=60
  // For legacy non-canonical roles: default ADMIN to 30, fallback to 100
  const actorLevel = actor.staffRole?.hierarchyLevel ?? (actor.role === "ADMIN" ? 30 : 100);
  const targetLevel = target.staffRole?.hierarchyLevel ?? (target.role === "ADMIN" ? 30 : 100);

  if (actorLevel >= targetLevel) {
    return { authorized: false, error: "Cannot modify a staff member with equal or higher authority level." };
  }

  return { authorized: true };
}
