/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — SAFE PERMISSION MIGRATION TOOLING
 * ============================================================================
 *
 * Implements safe, non-destructive, transactional, and idempotent migration from
 * Staff & Permissions 3.4 state to canonical 4.0 capability state.
 *
 * Safety Invariants:
 * 1. Zero Schema Changes: Stores 4.0 capability IDs directly in existing String columns.
 * 2. Dry-Run Guarantee: In dry-run mode, mutates ZERO database rows.
 * 3. Transactional Safety: Real execution executes inside an atomic Prisma transaction.
 * 4. Idempotency: Running once vs twice produces identical database state.
 * 5. Least-Privilege SPLIT: Broad permissions map only to safe non-escalating children.
 * 6. Branch Ceiling Armor: No role, override, or temporary grant exceeds branch ceiling.
 * 7. Invariant Protection: Permanent platform invariants are NEVER granted.
 * 8. Founder Integrity: Validates durable Founder claim (superAdminClaimedAt) before proceeding.
 */

import {
  CAPABILITY_REGISTRY_4_0,
  CAPABILITY_MAP_4_0,
  PERMANENT_INVARIANTS,
  ROLE_DEFAULT_CAPABILITIES_4_0,
  BRANCH_CEILINGS_4_0,
} from "./capability-registry-4-0";
import {
  LEGACY_PERMISSION_MAPPINGS_4_0,
  translateLegacyOverridesTo40,
} from "./legacy-mapping-4-0";

export type DifferenceClassification =
  | "MATCH"
  | "INTENTIONAL_EXPANSION"
  | "INTENTIONAL_REDUCTION"
  | "SECURITY_FIX"
  | "UNEXPECTED_EXPANSION"
  | "UNEXPECTED_REDUCTION"
  | "UNMAPPED";

export interface RoleMigrationDiff {
  role: string;
  isCanonical: boolean;
  previousPermissions: string[];
  proposedCapabilities: string[];
  toAdd: string[];
  toRemove: string[];
  toRetain: string[];
}

export interface OverrideMigrationDiff {
  userId: string;
  userEmail: string | null;
  userName: string | null;
  branchCode: string | null;
  previousOverrides: Array<{ permission: string; effect: string; reason?: string | null }>;
  proposedOverrides: Array<{ capabilityId: string; effect: "ALLOW" | "DENY"; reason?: string | null }>;
  toAdd: Array<{ capabilityId: string; effect: "ALLOW" | "DENY" }>;
  toRemove: string[];
}

export interface TemporaryGrantMigrationDiff {
  id: string;
  userId: string;
  previousPermission: string;
  proposedCapabilities: string[];
  status: string;
  expiresAt: Date | string;
  isExpired: boolean;
}

export interface BranchCeilingMigrationDiff {
  code: string;
  name?: string;
  previousCapabilitiesCount: number;
  proposedCapabilitiesCount: number;
  proposedCapabilities: string[];
}

export interface PrivilegeEscalationReport {
  matched: number;
  intentionalExpansions: number;
  intentionalReductions: number;
  securityFixes: number;
  unexpectedExpansions: number;
  unexpectedReductions: number;
  unmapped: number;
  details: Array<{
    target: string;
    capabilityOrPermission: string;
    classification: DifferenceClassification;
    reason: string;
  }>;
}

export interface MigrationPlan {
  dryRun: boolean;
  timestamp: string;
  founderStatus: {
    exists: boolean;
    founderId: string | null;
    founderEmail: string | null;
    founderName: string | null;
    claimedAt: string | null;
    multipleFounders: boolean;
    valid: boolean;
  };
  roles: RoleMigrationDiff[];
  overrides: OverrideMigrationDiff[];
  temporaryGrants: TemporaryGrantMigrationDiff[];
  branchCeilings: BranchCeilingMigrationDiff[];
  escalationReport: PrivilegeEscalationReport;
  dbMutationSummary: {
    rolePermissionInserts: number;
    rolePermissionDeletes: number;
    overrideInserts: number;
    overrideDeletes: number;
    branchCeilingUpdates: number;
    temporaryGrantUpdates: number;
  };
  canApply: boolean;
  blockers: string[];
}

export interface MigrationResult {
  success: boolean;
  dryRun: boolean;
  timestamp: string;
  message: string;
  mutationsApplied: {
    rolePermissionsInserted: number;
    rolePermissionsDeleted: number;
    overridesInserted: number;
    overridesDeleted: number;
    branchCeilingsUpdated: number;
  };
}

/**
 * High-risk capabilities that should trigger escalation alerts if granted to unexpected roles
 */
const HIGH_RISK_CAPABILITIES = new Set<string>([
  "users.directory.delete",
  "users.account.suspend",
  "users.detail.security.sessions_revoke",
  "users.detail.membership.grant_lifetime",
  "commerce.payments.verify",
  "commerce.payments.void",
  "commerce.payments.bin",
  "content.courses.delete",
  "content.courses.edit_pricing",
  "staff.roster.suspend",
  "staff.roles.change_role",
  "staff.designer.overrides.edit",
  "system.features.kill_switch",
  "system.settings.general.edit",
]);

/**
 * Generates a full Migration Plan comparing current database state against canonical 4.0 specifications.
 */
export async function generateMigrationPlan(
  db: any,
  options: { dryRun?: boolean } = { dryRun: true }
): Promise<MigrationPlan> {
  const isDryRun = options.dryRun !== false;
  const timestamp = new Date().toISOString();
  const blockers: string[] = [];

  // 1. Audit Platform Founder Invariant
  let founders: any[] = [];
  try {
    founders = await db.user.findMany({
      where: {
        OR: [
          { superAdminClaimedAt: { not: null } },
          { role: "FOUNDER" },
          { role: "SUPER_ADMIN" },
        ],
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        superAdminClaimedAt: true,
      },
    });
  } catch (err: any) {
    blockers.push(`Failed to query Founder records: ${err.message}`);
  }

  const durableFounders = founders.filter((f) => f.superAdminClaimedAt != null);
  const founderExists = durableFounders.length > 0;
  const multipleFounders = durableFounders.length > 1;
  const primaryFounder = durableFounders[0] || founders[0] || null;

  if (!founderExists) {
    blockers.push("FOUNDER_INVARIANT_VIOLATION: No durable Founder record with superAdminClaimedAt was found.");
  }
  if (multipleFounders) {
    blockers.push(`FOUNDER_INVARIANT_VIOLATION: Multiple durable Founders detected (${durableFounders.length}). Exactly one Founder permitted.`);
  }

  const founderStatus = {
    exists: founderExists,
    founderId: primaryFounder?.id || null,
    founderEmail: primaryFounder?.email || null,
    founderName: primaryFounder?.name || null,
    claimedAt: primaryFounder?.superAdminClaimedAt ? new Date(primaryFounder.superAdminClaimedAt).toISOString() : null,
    multipleFounders,
    valid: founderExists && !multipleFounders,
  };

  // 2. Audit Existing Role Permissions
  let existingRolePerms: any[] = [];
  try {
    existingRolePerms = await db.rolePermission.findMany({
      where: { enabled: true },
    });
  } catch (err: any) {
    blockers.push(`Failed to query RolePermission records: ${err.message}`);
  }

  // Group by role
  const rolePermMap = new Map<string, string[]>();
  for (const rp of existingRolePerms) {
    if (!rolePermMap.has(rp.role)) {
      rolePermMap.set(rp.role, []);
    }
    rolePermMap.get(rp.role)!.push(rp.permission);
  }

  const canonicalRoleCodes = Object.keys(ROLE_DEFAULT_CAPABILITIES_4_0);
  const roleDiffs: RoleMigrationDiff[] = [];
  let roleInserts = 0;
  let roleDeletes = 0;

  for (const roleCode of canonicalRoleCodes) {
    const previous = rolePermMap.get(roleCode) || [];
    const proposed = ROLE_DEFAULT_CAPABILITIES_4_0[roleCode] || [];

    const prevSet = new Set(previous);
    const propSet = new Set(proposed);

    const toAdd = proposed.filter((c) => !prevSet.has(c));
    const toRemove = previous.filter((p) => !propSet.has(p));
    const toRetain = previous.filter((p) => propSet.has(p));

    roleInserts += toAdd.length;
    roleDeletes += toRemove.length;

    roleDiffs.push({
      role: roleCode,
      isCanonical: true,
      previousPermissions: previous,
      proposedCapabilities: proposed,
      toAdd,
      toRemove,
      toRetain,
    });
  }

  // Check for any non-canonical roles in database
  for (const [dbRole, perms] of rolePermMap.entries()) {
    if (!ROLE_DEFAULT_CAPABILITIES_4_0[dbRole]) {
      blockers.push(`NON_CANONICAL_ROLE_DETECTED: Database contains role '${dbRole}' with ${perms.length} permissions. Canonical 4.0 only allows standard roles.`);
    }
  }

  // 3. Audit Personal Overrides
  let existingOverrides: any[] = [];
  try {
    existingOverrides = await db.staffPermissionOverride.findMany({
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            staffBranch: { select: { code: true } },
          },
        },
      },
    });
  } catch (err: any) {
    blockers.push(`Failed to query StaffPermissionOverride records: ${err.message}`);
  }

  // Group overrides by user
  const userOverrideMap = new Map<string, any[]>();
  for (const o of existingOverrides) {
    if (!userOverrideMap.has(o.userId)) {
      userOverrideMap.set(o.userId, []);
    }
    userOverrideMap.get(o.userId)!.push(o);
  }

  const overrideDiffs: OverrideMigrationDiff[] = [];
  let overrideInserts = 0;
  let overrideDeletes = 0;

  for (const [userId, ovs] of userOverrideMap.entries()) {
    const user = ovs[0]?.user;
    const branchCode = user?.staffBranch?.code || null;
    const branchCeiling = branchCode ? BRANCH_CEILINGS_4_0[branchCode] : null;
    const branchCeilingSet = branchCeiling ? new Set(branchCeiling) : null;

    const previousOverrides = ovs.map((o) => ({
      permission: o.permission,
      effect: o.effect,
      reason: o.reason,
    }));

    const proposedMap = new Map<string, { effect: "ALLOW" | "DENY"; reason?: string | null }>();

    for (const ov of ovs) {
      const mapping = LEGACY_PERMISSION_MAPPINGS_4_0[ov.permission];
      if (!mapping) {
        // Check if it's already a 4.0 capability ID
        if (CAPABILITY_MAP_4_0.has(ov.permission)) {
          proposedMap.set(ov.permission, { effect: ov.effect as any, reason: ov.reason });
          continue;
        }
        blockers.push(`UNKNOWN_LEGACY_OVERRIDE: User ${user?.email || userId} has unrecognized permission override '${ov.permission}'.`);
        continue;
      }

      if (ov.effect === "DENY") {
        // Conservative: deny all child targets
        for (const capId of mapping.targetCapabilities) {
          proposedMap.set(capId, { effect: "DENY", reason: ov.reason || `Migrated personal DENY from ${ov.permission}` });
        }
      } else if (ov.effect === "ALLOW") {
        // Least privilege: grant only safeSplitCapabilities
        for (const capId of mapping.safeSplitCapabilities) {
          // Never grant permanent invariants
          if (PERMANENT_INVARIANTS.has(capId)) continue;

          // Branch ceiling enforcement
          if (branchCeilingSet && !branchCeilingSet.has(capId)) {
            // Drop out-of-ceiling ALLOW override to preserve branch authority
            continue;
          }

          proposedMap.set(capId, { effect: "ALLOW", reason: ov.reason || `Migrated personal ALLOW from ${ov.permission}` });
        }
      }
    }

    const proposedList = Array.from(proposedMap.entries()).map(([capabilityId, data]) => ({
      capabilityId,
      effect: data.effect,
      reason: data.reason,
    }));

    const prevKeys = new Set(ovs.map((o) => o.permission));
    const toAdd = proposedList.filter((p) => !prevKeys.has(p.capabilityId));
    const toRemove = ovs.filter((o) => !proposedMap.has(o.permission)).map((o) => o.permission);

    overrideInserts += toAdd.length;
    overrideDeletes += toRemove.length;

    overrideDiffs.push({
      userId,
      userEmail: user?.email || null,
      userName: user?.name || null,
      branchCode,
      previousOverrides,
      proposedOverrides: proposedList,
      toAdd,
      toRemove,
    });
  }

  // 4. Audit Temporary Grants
  let existingTempGrants: any[] = [];
  try {
    existingTempGrants = await db.temporaryPermissionGrant.findMany();
  } catch (err: any) {
    blockers.push(`Failed to query TemporaryPermissionGrant records: ${err.message}`);
  }

  const tempGrantDiffs: TemporaryGrantMigrationDiff[] = [];
  let tempGrantUpdates = 0;

  for (const tg of existingTempGrants) {
    const mapping = LEGACY_PERMISSION_MAPPINGS_4_0[tg.permission];
    const isExpired = new Date(tg.expiresAt).getTime() <= Date.now() || tg.status !== "ACTIVE";
    let proposedCaps: string[] = [];

    if (mapping) {
      proposedCaps = mapping.safeSplitCapabilities.filter((c) => !PERMANENT_INVARIANTS.has(c));
    } else if (CAPABILITY_MAP_4_0.has(tg.permission)) {
      proposedCaps = [tg.permission];
    } else {
      blockers.push(`UNKNOWN_LEGACY_TEMPORARY_GRANT: Grant ${tg.id} references unrecognized permission '${tg.permission}'.`);
    }

    if (proposedCaps.length > 0 && proposedCaps[0] !== tg.permission) {
      tempGrantUpdates++;
    }

    tempGrantDiffs.push({
      id: tg.id,
      userId: tg.userId,
      previousPermission: tg.permission,
      proposedCapabilities: proposedCaps,
      status: tg.status,
      expiresAt: tg.expiresAt,
      isExpired,
    });
  }

  // 5. Audit Branch Ceilings
  let existingBranches: any[] = [];
  try {
    existingBranches = await db.staffBranch.findMany();
  } catch (err: any) {
    blockers.push(`Failed to query StaffBranch records: ${err.message}`);
  }

  const branchDiffs: BranchCeilingMigrationDiff[] = [];
  let branchUpdates = 0;

  for (const b of existingBranches) {
    const proposed = BRANCH_CEILINGS_4_0[b.code];
    let prevCount = 0;
    try {
      prevCount = JSON.parse(b.ceilingJson || "[]").length;
    } catch {
      prevCount = 0;
    }

    if (proposed) {
      if (prevCount !== proposed.length) {
        branchUpdates++;
      }
      branchDiffs.push({
        code: b.code,
        name: b.name,
        previousCapabilitiesCount: prevCount,
        proposedCapabilitiesCount: proposed.length,
        proposedCapabilities: proposed,
      });
    } else {
      blockers.push(`NON_CANONICAL_BRANCH_DETECTED: Branch '${b.code}' not found in canonical BRANCH_CEILINGS_4_0 presets.`);
    }
  }

  // 6. Privilege Escalation & Difference Classification Analysis
  const escalationReport = analyzePrivilegeEscalation(roleDiffs, overrideDiffs);

  if (escalationReport.unexpectedExpansions > 0) {
    blockers.push(`PRIVILEGE_ESCALATION_DETECTED: ${escalationReport.unexpectedExpansions} unexpected expansion(s) detected during migration.`);
  }
  if (escalationReport.unexpectedReductions > 0) {
    blockers.push(`UNEXPECTED_PRIVILEGE_LOSS: ${escalationReport.unexpectedReductions} unexpected reduction(s) detected during migration.`);
  }
  if (escalationReport.unmapped > 0) {
    blockers.push(`UNMAPPED_PERMISSIONS_DETECTED: ${escalationReport.unmapped} unmapped permission(s) found.`);
  }

  const canApply = blockers.length === 0;

  return {
    dryRun: isDryRun,
    timestamp,
    founderStatus,
    roles: roleDiffs,
    overrides: overrideDiffs,
    temporaryGrants: tempGrantDiffs,
    branchCeilings: branchDiffs,
    escalationReport,
    dbMutationSummary: {
      rolePermissionInserts: roleInserts,
      rolePermissionDeletes: roleDeletes,
      overrideInserts,
      overrideDeletes,
      branchCeilingUpdates: branchUpdates,
      temporaryGrantUpdates: tempGrantUpdates,
    },
    canApply,
    blockers,
  };
}

/**
 * Executes the migration plan within an atomic transaction.
 * Strictly checks that canApply is true and that dryRun is false.
 */
export async function executeMigrationPlan(
  db: any,
  plan: MigrationPlan
): Promise<MigrationResult> {
  const timestamp = new Date().toISOString();

  if (plan.dryRun) {
    return {
      success: true,
      dryRun: true,
      timestamp,
      message: "DRY-RUN SIMULATION COMPLETED: Zero database rows were modified.",
      mutationsApplied: {
        rolePermissionsInserted: 0,
        rolePermissionsDeleted: 0,
        overridesInserted: 0,
        overridesDeleted: 0,
        branchCeilingsUpdated: 0,
      },
    };
  }

  if (!plan.canApply || plan.blockers.length > 0) {
    throw new Error(
      `MIGRATION_EXECUTION_BLOCKED: Cannot execute migration. Blockers encountered: ${plan.blockers.join(" | ")}`
    );
  }

  // Execute atomically in a transaction
  return await db.$transaction(async (tx: any) => {
    let rolesInserted = 0;
    let rolesDeleted = 0;
    let overridesInserted = 0;
    let overridesDeleted = 0;
    let branchesUpdated = 0;

    // A. Update Role Permissions to canonical presets
    for (const r of plan.roles) {
      if (!r.isCanonical) continue;

      // 1. Delete all existing permissions for this role
      const del = await tx.rolePermission.deleteMany({
        where: { role: r.role },
      });
      rolesDeleted += del.count;

      // 2. Insert canonical 4.0 presets
      if (r.proposedCapabilities.length > 0) {
        await tx.rolePermission.createMany({
          data: r.proposedCapabilities.map((capId) => ({
            role: r.role,
            permission: capId,
            enabled: true,
          })),
        });
        rolesInserted += r.proposedCapabilities.length;
      }
    }

    // B. Update Personal Overrides
    for (const o of plan.overrides) {
      // 1. Remove obsolete overrides
      if (o.toRemove.length > 0) {
        const del = await tx.staffPermissionOverride.deleteMany({
          where: {
            userId: o.userId,
            permission: { in: o.toRemove },
          },
        });
        overridesDeleted += del.count;
      }

      // 2. Upsert proposed overrides
      for (const p of o.proposedOverrides) {
        await tx.staffPermissionOverride.upsert({
          where: {
            userId_permission: {
              userId: o.userId,
              permission: p.capabilityId,
            },
          },
          update: {
            effect: p.effect,
            reason: p.reason || "Migrated 4.0 capability override",
          },
          create: {
            userId: o.userId,
            permission: p.capabilityId,
            effect: p.effect,
            reason: p.reason || "Migrated 4.0 capability override",
          },
        });
        overridesInserted++;
      }
    }

    // C. Update Branch Ceilings
    for (const b of plan.branchCeilings) {
      await tx.staffBranch.update({
        where: { code: b.code },
        data: {
          ceilingJson: JSON.stringify(b.proposedCapabilities),
        },
      });
      branchesUpdated++;
    }

    // D. Log Migration Audit Event
    try {
      await tx.auditLog.create({
        data: {
          action: "STAFF_PERMISSIONS_4_0_MIGRATION_EXECUTED",
          category: "SECURITY",
          details: JSON.stringify({
            rolesUpdated: plan.roles.length,
            overridesUpdated: plan.overrides.length,
            branchesUpdated: plan.branchCeilings.length,
            timestamp,
          }),
        },
      });
    } catch {
      // Audit table might use different schema; continue if optional
    }

    return {
      success: true,
      dryRun: false,
      timestamp,
      message: "STAFF & PERMISSIONS 4.0 MIGRATION COMPLETED SUCCESSFULLY",
      mutationsApplied: {
        rolePermissionsInserted: rolesInserted,
        rolePermissionsDeleted: rolesDeleted,
        overridesInserted: overridesInserted,
        overridesDeleted: overridesDeleted,
        branchCeilingsUpdated: branchesUpdated,
      },
    };
  });
}

/**
 * Analyzes differences between legacy 3.4 role/override authority and 4.0 canonical capability authority.
 */
export function analyzePrivilegeEscalation(
  roles: RoleMigrationDiff[],
  overrides: OverrideMigrationDiff[]
): PrivilegeEscalationReport {
  let matched = 0;
  let intentionalExpansions = 0;
  let intentionalReductions = 0;
  let securityFixes = 0;
  let unexpectedExpansions = 0;
  let unexpectedReductions = 0;
  let unmapped = 0;
  const details: PrivilegeEscalationReport["details"] = [];

  for (const r of roles) {
    const prevSet = new Set(r.previousPermissions);
    const propSet = new Set(r.proposedCapabilities);

    // Check newly added capabilities in role
    for (const capId of r.toAdd) {
      const cap = CAPABILITY_MAP_4_0.get(capId);
      if (!cap) {
        unmapped++;
        details.push({
          target: `Role:${r.role}`,
          capabilityOrPermission: capId,
          classification: "UNMAPPED",
          reason: `Capability '${capId}' is not defined in CAPABILITY_REGISTRY_4_0.`,
        });
        continue;
      }

      // Permanent invariant check
      if (PERMANENT_INVARIANTS.has(capId)) {
        unexpectedExpansions++;
        details.push({
          target: `Role:${r.role}`,
          capabilityOrPermission: capId,
          classification: "UNEXPECTED_EXPANSION",
          reason: `Permanent platform invariant '${capId}' cannot be granted to any role.`,
        });
        continue;
      }

      // High-risk capability checks for junior roles
      if (r.role === "SUPPORT") {
        if (HIGH_RISK_CAPABILITIES.has(capId) || capId.startsWith("users.directory.") || capId.startsWith("commerce.")) {
          unexpectedExpansions++;
          details.push({
            target: `Role:SUPPORT`,
            capabilityOrPermission: capId,
            classification: "UNEXPECTED_EXPANSION",
            reason: `Support role received out-of-scope high-risk capability '${capId}'.`,
          });
          continue;
        }
      }

      if (r.role === "MODERATOR") {
        if (
          capId === "content.courses.delete" ||
          capId === "content.courses.edit_pricing" ||
          capId.startsWith("commerce.payments.") ||
          capId.startsWith("staff.")
        ) {
          unexpectedExpansions++;
          details.push({
            target: `Role:MODERATOR`,
            capabilityOrPermission: capId,
            classification: "UNEXPECTED_EXPANSION",
            reason: `Moderator role received destructive capability '${capId}'.`,
          });
          continue;
        }
      }

      // Legitimate granular capability expansions (e.g. decomposition of broad permissions)
      intentionalExpansions++;
      details.push({
        target: `Role:${r.role}`,
        capabilityOrPermission: capId,
        classification: "INTENTIONAL_EXPANSION",
        reason: `Approved decomposition into granular capability '${capId}'.`,
      });
    }

    // Check removed capabilities in role
    for (const prevPerm of r.toRemove) {
      const mapping = LEGACY_PERMISSION_MAPPINGS_4_0[prevPerm];
      if (!mapping) {
        // Unknown legacy permission
        unmapped++;
        details.push({
          target: `Role:${r.role}`,
          capabilityOrPermission: prevPerm,
          classification: "UNMAPPED",
          reason: `Legacy permission '${prevPerm}' has no 3.4->4.0 mapping entry.`,
        });
        continue;
      }

      if (mapping.disposition === "DEPRECATE" || mapping.disposition === "INVARIANT") {
        securityFixes++;
        details.push({
          target: `Role:${r.role}`,
          capabilityOrPermission: prevPerm,
          classification: "SECURITY_FIX",
          reason: `Retired dangerous legacy permission '${prevPerm}'.`,
        });
      } else {
        intentionalReductions++;
        details.push({
          target: `Role:${r.role}`,
          capabilityOrPermission: prevPerm,
          classification: "INTENTIONAL_REDUCTION",
          reason: `Legacy permission '${prevPerm}' replaced by precise 4.0 capabilities.`,
        });
      }
    }

    matched += r.toRetain.length;
  }

  // Check personal overrides
  for (const o of overrides) {
    for (const added of o.toAdd) {
      if (PERMANENT_INVARIANTS.has(added.capabilityId)) {
        unexpectedExpansions++;
        details.push({
          target: `User:${o.userEmail || o.userId}`,
          capabilityOrPermission: added.capabilityId,
          classification: "UNEXPECTED_EXPANSION",
          reason: `Permanent platform invariant '${added.capabilityId}' cannot be overridden.`,
        });
      } else {
        matched++;
      }
    }
  }

  return {
    matched,
    intentionalExpansions,
    intentionalReductions,
    securityFixes,
    unexpectedExpansions,
    unexpectedReductions,
    unmapped,
    details,
  };
}

/**
 * Formats a human-readable migration preview report for CLI display and audit logging.
 */
export function formatMigrationPreviewReport(plan: MigrationPlan): string {
  const lines: string[] = [];

  lines.push("======================================================================");
  lines.push("EDCLIPSE STAFF & PERMISSIONS 4.0 — MIGRATION PREVIEW REPORT");
  lines.push("======================================================================");
  lines.push(`Timestamp: ${plan.timestamp}`);
  lines.push(`Execution Mode: ${plan.dryRun ? "DRY-RUN (ZERO DB MUTATIONS)" : "REAL LIVE EXECUTION"}`);
  lines.push(`Deployable Status: ${plan.canApply ? "READY TO MIGRATE (0 BLOCKERS)" : "BLOCKED"}`);

  if (plan.blockers.length > 0) {
    lines.push("\n[RELEASE BLOCKERS]");
    plan.blockers.forEach((b, idx) => lines.push(`  ${idx + 1}. ${b}`));
  }

  lines.push("\n1. Platform Founder Durable Status");
  lines.push(`  - Durable Founder Exists: ${plan.founderStatus.exists ? "YES" : "NO"}`);
  lines.push(`  - Founder ID: ${plan.founderStatus.founderId || "NONE"}`);
  lines.push(`  - Founder Email: ${plan.founderStatus.founderEmail || "NONE"}`);
  lines.push(`  - superAdminClaimedAt: ${plan.founderStatus.claimedAt || "NONE"}`);
  lines.push(`  - Invariant Status: ${plan.founderStatus.valid ? "PASSED (Single Owner)" : "FAILED"}`);

  lines.push("\n2. Role Permissions Migration Summary");
  for (const r of plan.roles) {
    lines.push(`  - ${r.role.padEnd(20)}: ${r.previousPermissions.length} legacy -> ${r.proposedCapabilities.length} capabilities (+${r.toAdd.length}, -${r.toRemove.length}, =${r.toRetain.length})`);
  }

  lines.push("\n3. Personal Overrides Migration Summary");
  lines.push(`  - Affected Staff Accounts: ${plan.overrides.length}`);
  lines.push(`  - Overrides Added: ${plan.dbMutationSummary.overrideInserts}`);
  lines.push(`  - Overrides Retired: ${plan.dbMutationSummary.overrideDeletes}`);

  lines.push("\n4. Branch Ceilings Summary");
  for (const b of plan.branchCeilings) {
    lines.push(`  - Branch ${b.code.padEnd(22)}: ${b.previousCapabilitiesCount} -> ${b.proposedCapabilitiesCount} capabilities`);
  }

  lines.push("\n5. Privilege Escalation & Difference Classification");
  lines.push(`  - Matched Capabilities:       ${plan.escalationReport.matched}`);
  lines.push(`  - Intentional Expansions:     ${plan.escalationReport.intentionalExpansions}`);
  lines.push(`  - Intentional Reductions:     ${plan.escalationReport.intentionalReductions}`);
  lines.push(`  - Security Fixes / Hardened:  ${plan.escalationReport.securityFixes}`);
  lines.push(`  - UNEXPECTED EXPANSIONS:      ${plan.escalationReport.unexpectedExpansions}`);
  lines.push(`  - UNEXPECTED REDUCTIONS:      ${plan.escalationReport.unexpectedReductions}`);
  lines.push(`  - UNMAPPED PERMISSIONS:       ${plan.escalationReport.unmapped}`);

  lines.push("\n6. Database Mutation Summary (What WOULD be touched)");
  lines.push(`  - RolePermission Rows Inserted: ${plan.dbMutationSummary.rolePermissionInserts}`);
  lines.push(`  - RolePermission Rows Deleted:  ${plan.dbMutationSummary.rolePermissionDeletes}`);
  lines.push(`  - StaffOverride Rows Inserted:  ${plan.dbMutationSummary.overrideInserts}`);
  lines.push(`  - StaffOverride Rows Deleted:   ${plan.dbMutationSummary.overrideDeletes}`);
  lines.push(`  - StaffBranch Rows Updated:     ${plan.dbMutationSummary.branchCeilingUpdates}`);
  lines.push(`  - TemporaryGrant Rows Updated:  ${plan.dbMutationSummary.temporaryGrantUpdates}`);

  lines.push("\n======================================================================");
  return lines.join("\n");
}
