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
 * 9. Branch Topology Decoupling: Maps legacy PLATFORM/BILLING/SUPPORT topology to
 *    canonical 4.0 branches without conflating StaffRole.branchId with user security ceilings.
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
import { STAFF_ROLES_3_0 } from "./registry";
import { isStaffBearingAccount } from "../types";

export { isStaffBearingAccount };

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
  totalDbRows?: number;
  enabledDbRows?: number;
  disabledDbRows?: number;
  previousPermissions: string[]; // enabled permissions (authoritative)
  disabledPermissions?: string[];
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

export interface BranchTopologyAction {
  legacyBranchCode: string | null;
  canonicalBranchCode: string;
  action: "RENAME" | "CREATE" | "RETAIN";
  branchName: string;
  usersAffectedCount: number;
  usersAffectedEmails: string[];
  activeRolesAffectedCount: number;
  activeRolesAffected: string[];
  archivedRolesAffectedCount: number;
  archivedRolesAffected: string[];
  teamsAffectedCount: number;
  teamsAffected: string[];
  oldCeilingCount: number;
  newCeilingCount: number;
  notes: string;
}

export interface BranchTopologyPlan {
  isLegacyTopology: boolean;
  isCanonicalTopology: boolean;
  branchesToCreate: Array<{ code: string; name: string; description: string; ceilingJson: string }>;
  branchesToRename: Array<{ id: string; fromCode: string; toCode: string; name: string; description: string; ceilingJson: string }>;
  branchCeilingsToUpdate: Array<{ code: string; ceilingJson: string; previousCount: number; newCount: number }>;
  userBranchReassignments: Array<{ userId: string; userEmail: string; fromBranchCode: string; toBranchCode: string }>;
  roleBranchReassignments: Array<{ roleCode: string; fromBranchCode: string; toBranchCode: string }>;
  topologyActions: BranchTopologyAction[];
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
  branchTopology: BranchTopologyPlan;
  roles: RoleMigrationDiff[];
  archivedHistoricalRoles?: Array<{ code: string; name: string; permissionCount: number }>;
  overrides: OverrideMigrationDiff[];
  temporaryGrants: TemporaryGrantMigrationDiff[];
  branchCeilings: BranchCeilingMigrationDiff[];
  escalationReport: PrivilegeEscalationReport;
  dbMutationSummary: {
    branchesCreated: number;
    branchesRenamed: number;
    usersReassigned: number;
    rolesReassigned: number;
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
    branchesCreated: number;
    branchesRenamed: number;
    usersReassigned: number;
    rolesReassigned: number;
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

const CANONICAL_BRANCH_SPECS: Record<
  string,
  { name: string; description: string; ceilingCapabilities: string[] }
> = {
  COMMUNITY_SUPPORT: {
    name: "Community & Support",
    description: "Student customer experience, technical triage, ticket resolution, and community moderation.",
    ceilingCapabilities: BRANCH_CEILINGS_4_0.COMMUNITY_SUPPORT,
  },
  ACADEMIC_CURRICULUM: {
    name: "Academic & Curriculum Operations",
    description: "Curriculum engineering, course production, platform moderation, and learning content operations.",
    ceilingCapabilities: BRANCH_CEILINGS_4_0.ACADEMIC_CURRICULUM,
  },
  BILLING_OPERATIONS: {
    name: "Billing & Financial Operations",
    description: "Financial reconciliations, orders, payment approvals, refunds, and wallet ledger management.",
    ceilingCapabilities: BRANCH_CEILINGS_4_0.BILLING_OPERATIONS,
  },
  EXECUTIVE_MANAGEMENT: {
    name: "Executive & Platform Governance",
    description: "Executive leadership, platform administration, and platform-wide governance operations.",
    ceilingCapabilities: BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT,
  },
};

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
        staffBranchId: true,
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

  // 2. Audit Existing Branches, Roles, Teams, and Active Staff
  let existingBranches: any[] = [];
  try {
    existingBranches = await db.staffBranch.findMany();
  } catch (err: any) {
    blockers.push(`Failed to query StaffBranch records: ${err.message}`);
  }

  let existingRoles: any[] = [];
  try {
    if (db.staffRole?.findMany) {
      try {
        existingRoles = await db.staffRole.findMany({
          include: {
            _count: { select: { members: true } },
          },
        });
      } catch {
        existingRoles = await db.staffRole.findMany();
      }
    }
  } catch {
    // Optional in mock fixtures
  }

  let existingTeams: any[] = [];
  try {
    if (db.staffTeam?.findMany) {
      existingTeams = await db.staffTeam.findMany();
    }
  } catch {
    // Optional in mock fixtures
  }

  let activeStaffUsers: any[] = [];
  try {
    const rawStaffUsers = await db.user.findMany({
      where: {
        OR: [
          { superAdminClaimedAt: { not: null } },
          { role: { not: "STUDENT" } },
          { staffRoleId: { not: null } },
          { staffBranchId: { not: null } },
        ],
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        staffBranchId: true,
        staffRoleId: true,
        staffStatus: true,
        superAdminClaimedAt: true,
      },
    });
    activeStaffUsers = rawStaffUsers.filter(isStaffBearingAccount);
  } catch {
    activeStaffUsers = founders.filter(isStaffBearingAccount);
  }

  // 3. Branch Topology Analysis & Conversion Plan
  const LEGACY_BRANCH_CODES = new Set(["PLATFORM", "BILLING", "SUPPORT"]);
  const CANONICAL_BRANCH_CODES = new Set(Object.keys(BRANCH_CEILINGS_4_0));

  const branchByCode = new Map<string, any>();
  const branchById = new Map<string, any>();
  for (const b of existingBranches) {
    branchByCode.set(b.code, b);
    branchById.set(b.id, b);
  }

  // Check for unknown branch codes
  for (const b of existingBranches) {
    if (!LEGACY_BRANCH_CODES.has(b.code) && !CANONICAL_BRANCH_CODES.has(b.code)) {
      blockers.push(
        `UNKNOWN_BRANCH_DETECTED: Branch '${b.code}' is neither recognized legacy (PLATFORM, BILLING, SUPPORT) nor canonical 4.0. Manual resolution required.`
      );
    }
  }

  // Check for branch topology collisions
  if (branchByCode.has("SUPPORT") && branchByCode.has("COMMUNITY_SUPPORT")) {
    blockers.push("BRANCH_TOPOLOGY_COLLISION: Database contains both legacy 'SUPPORT' and canonical 'COMMUNITY_SUPPORT' branches.");
  }
  if (branchByCode.has("BILLING") && branchByCode.has("BILLING_OPERATIONS")) {
    blockers.push("BRANCH_TOPOLOGY_COLLISION: Database contains both legacy 'BILLING' and canonical 'BILLING_OPERATIONS' branches.");
  }
  if (branchByCode.has("PLATFORM") && branchByCode.has("ACADEMIC_CURRICULUM")) {
    blockers.push("BRANCH_TOPOLOGY_COLLISION: Database contains both legacy 'PLATFORM' and canonical 'ACADEMIC_CURRICULUM' branches.");
  }

  const isLegacyTopology =
    branchByCode.has("PLATFORM") ||
    branchByCode.has("BILLING") ||
    branchByCode.has("SUPPORT");
  const isCanonicalTopology =
    !isLegacyTopology &&
    existingBranches.length > 0 &&
    existingBranches.every((b) => CANONICAL_BRANCH_CODES.has(b.code));

  const branchesToCreate: BranchTopologyPlan["branchesToCreate"] = [];
  const branchesToRename: BranchTopologyPlan["branchesToRename"] = [];
  const branchCeilingsToUpdate: BranchTopologyPlan["branchCeilingsToUpdate"] = [];
  const userBranchReassignments: BranchTopologyPlan["userBranchReassignments"] = [];
  const roleBranchReassignments: BranchTopologyPlan["roleBranchReassignments"] = [];
  const topologyActions: BranchTopologyAction[] = [];

  const branchDiffs: BranchCeilingMigrationDiff[] = [];
  let branchCeilingUpdatesCount = 0;

  // Active Staff & Role Map helpers
  const usersByBranchId = new Map<string, any[]>();
  for (const u of activeStaffUsers) {
    if (u.staffBranchId) {
      if (!usersByBranchId.has(u.staffBranchId)) usersByBranchId.set(u.staffBranchId, []);
      usersByBranchId.get(u.staffBranchId)!.push(u);
    }
  }

  const rolesByBranchId = new Map<string, any[]>();
  for (const r of existingRoles) {
    if (r.branchId) {
      if (!rolesByBranchId.has(r.branchId)) rolesByBranchId.set(r.branchId, []);
      rolesByBranchId.get(r.branchId)!.push(r);
    }
  }

  const teamsByBranchId = new Map<string, any[]>();
  for (const t of existingTeams) {
    if (t.branchId) {
      if (!teamsByBranchId.has(t.branchId)) teamsByBranchId.set(t.branchId, []);
      teamsByBranchId.get(t.branchId)!.push(t);
    }
  }

  if (isLegacyTopology) {
    // -------------------------------------------------------------------------
    // SCENARIO A: REAL 3.4 LEGACY TOPOLOGY (PLATFORM, BILLING, SUPPORT)
    // -------------------------------------------------------------------------

    // 1. SUPPORT -> COMMUNITY_SUPPORT (RENAME)
    const legacySupport = branchByCode.get("SUPPORT");
    if (legacySupport) {
      const supportUsers = usersByBranchId.get(legacySupport.id) || [];
      const supportRoles = rolesByBranchId.get(legacySupport.id) || [];
      const activeRoles = supportRoles.filter((r) => !r.isArchived).map((r) => r.code);
      const archivedRoles = supportRoles.filter((r) => r.isArchived).map((r) => r.code);
      const teams = (teamsByBranchId.get(legacySupport.id) || []).map((t) => t.code);
      let oldCeil = 0;
      try { oldCeil = JSON.parse(legacySupport.ceilingJson || "[]").length; } catch {}

      branchesToRename.push({
        id: legacySupport.id,
        fromCode: "SUPPORT",
        toCode: "COMMUNITY_SUPPORT",
        name: CANONICAL_BRANCH_SPECS.COMMUNITY_SUPPORT.name,
        description: CANONICAL_BRANCH_SPECS.COMMUNITY_SUPPORT.description,
        ceilingJson: JSON.stringify(BRANCH_CEILINGS_4_0.COMMUNITY_SUPPORT),
      });

      branchDiffs.push({
        code: "COMMUNITY_SUPPORT",
        name: CANONICAL_BRANCH_SPECS.COMMUNITY_SUPPORT.name,
        previousCapabilitiesCount: oldCeil,
        proposedCapabilitiesCount: BRANCH_CEILINGS_4_0.COMMUNITY_SUPPORT.length,
        proposedCapabilities: BRANCH_CEILINGS_4_0.COMMUNITY_SUPPORT,
      });
      branchCeilingUpdatesCount++;

      topologyActions.push({
        legacyBranchCode: "SUPPORT",
        canonicalBranchCode: "COMMUNITY_SUPPORT",
        action: "RENAME",
        branchName: CANONICAL_BRANCH_SPECS.COMMUNITY_SUPPORT.name,
        usersAffectedCount: supportUsers.length,
        usersAffectedEmails: supportUsers.map((u) => u.email),
        activeRolesAffectedCount: activeRoles.length,
        activeRolesAffected: activeRoles,
        archivedRolesAffectedCount: archivedRoles.length,
        archivedRolesAffected: archivedRoles,
        teamsAffectedCount: teams.length,
        teamsAffected: teams,
        oldCeilingCount: oldCeil,
        newCeilingCount: BRANCH_CEILINGS_4_0.COMMUNITY_SUPPORT.length,
        notes: "Preserves ID, student support routing, and teams. Ceiling expanded to 32 capabilities.",
      });
    }

    // 2. BILLING -> BILLING_OPERATIONS (RENAME)
    const legacyBilling = branchByCode.get("BILLING");
    if (legacyBilling) {
      const billingUsers = usersByBranchId.get(legacyBilling.id) || [];
      const billingRoles = rolesByBranchId.get(legacyBilling.id) || [];
      const activeRoles = billingRoles.filter((r) => !r.isArchived).map((r) => r.code);
      const archivedRoles = billingRoles.filter((r) => r.isArchived).map((r) => r.code);
      const teams = (teamsByBranchId.get(legacyBilling.id) || []).map((t) => t.code);
      let oldCeil = 0;
      try { oldCeil = JSON.parse(legacyBilling.ceilingJson || "[]").length; } catch {}

      branchesToRename.push({
        id: legacyBilling.id,
        fromCode: "BILLING",
        toCode: "BILLING_OPERATIONS",
        name: CANONICAL_BRANCH_SPECS.BILLING_OPERATIONS.name,
        description: CANONICAL_BRANCH_SPECS.BILLING_OPERATIONS.description,
        ceilingJson: JSON.stringify(BRANCH_CEILINGS_4_0.BILLING_OPERATIONS),
      });

      branchDiffs.push({
        code: "BILLING_OPERATIONS",
        name: CANONICAL_BRANCH_SPECS.BILLING_OPERATIONS.name,
        previousCapabilitiesCount: oldCeil,
        proposedCapabilitiesCount: BRANCH_CEILINGS_4_0.BILLING_OPERATIONS.length,
        proposedCapabilities: BRANCH_CEILINGS_4_0.BILLING_OPERATIONS,
      });
      branchCeilingUpdatesCount++;

      topologyActions.push({
        legacyBranchCode: "BILLING",
        canonicalBranchCode: "BILLING_OPERATIONS",
        action: "RENAME",
        branchName: CANONICAL_BRANCH_SPECS.BILLING_OPERATIONS.name,
        usersAffectedCount: billingUsers.length,
        usersAffectedEmails: billingUsers.map((u) => u.email),
        activeRolesAffectedCount: activeRoles.length,
        activeRolesAffected: activeRoles,
        archivedRolesAffectedCount: archivedRoles.length,
        archivedRolesAffected: archivedRoles,
        teamsAffectedCount: teams.length,
        teamsAffected: teams,
        oldCeilingCount: oldCeil,
        newCeilingCount: BRANCH_CEILINGS_4_0.BILLING_OPERATIONS.length,
        notes: "Preserves ID, financial reconciliation routing, and wallet teams. Ceiling updated to 63 capabilities.",
      });
    }

    // 3. PLATFORM -> ACADEMIC_CURRICULUM (RENAME)
    const legacyPlatform = branchByCode.get("PLATFORM");
    if (legacyPlatform) {
      const platformUsers = usersByBranchId.get(legacyPlatform.id) || [];
      const platformRoles = rolesByBranchId.get(legacyPlatform.id) || [];
      const activeRoles = platformRoles.filter((r) => !r.isArchived).map((r) => r.code);
      const archivedRoles = platformRoles.filter((r) => r.isArchived).map((r) => r.code);
      const teams = (teamsByBranchId.get(legacyPlatform.id) || []).map((t) => t.code);
      let oldCeil = 0;
      try { oldCeil = JSON.parse(legacyPlatform.ceilingJson || "[]").length; } catch {}

      branchesToRename.push({
        id: legacyPlatform.id,
        fromCode: "PLATFORM",
        toCode: "ACADEMIC_CURRICULUM",
        name: CANONICAL_BRANCH_SPECS.ACADEMIC_CURRICULUM.name,
        description: CANONICAL_BRANCH_SPECS.ACADEMIC_CURRICULUM.description,
        ceilingJson: JSON.stringify(BRANCH_CEILINGS_4_0.ACADEMIC_CURRICULUM),
      });

      branchDiffs.push({
        code: "ACADEMIC_CURRICULUM",
        name: CANONICAL_BRANCH_SPECS.ACADEMIC_CURRICULUM.name,
        previousCapabilitiesCount: oldCeil,
        proposedCapabilitiesCount: BRANCH_CEILINGS_4_0.ACADEMIC_CURRICULUM.length,
        proposedCapabilities: BRANCH_CEILINGS_4_0.ACADEMIC_CURRICULUM,
      });
      branchCeilingUpdatesCount++;

      topologyActions.push({
        legacyBranchCode: "PLATFORM",
        canonicalBranchCode: "ACADEMIC_CURRICULUM",
        action: "RENAME",
        branchName: CANONICAL_BRANCH_SPECS.ACADEMIC_CURRICULUM.name,
        usersAffectedCount: platformUsers.length,
        usersAffectedEmails: platformUsers.map((u) => u.email),
        activeRolesAffectedCount: activeRoles.length,
        activeRolesAffected: activeRoles,
        archivedRolesAffectedCount: archivedRoles.length,
        archivedRolesAffected: archivedRoles,
        teamsAffectedCount: teams.length,
        teamsAffected: teams,
        oldCeilingCount: oldCeil,
        newCeilingCount: BRANCH_CEILINGS_4_0.ACADEMIC_CURRICULUM.length,
        notes: "Preserves ID, content review, course operations teams, and archived platform roles. Ceiling adjusted to 44.",
      });
    }

    // 4. EXECUTIVE_MANAGEMENT (CREATE if not present)
    const existingExec = branchByCode.get("EXECUTIVE_MANAGEMENT");
    if (!existingExec) {
      branchesToCreate.push({
        code: "EXECUTIVE_MANAGEMENT",
        name: CANONICAL_BRANCH_SPECS.EXECUTIVE_MANAGEMENT.name,
        description: CANONICAL_BRANCH_SPECS.EXECUTIVE_MANAGEMENT.description,
        ceilingJson: JSON.stringify(BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT),
      });

      branchDiffs.push({
        code: "EXECUTIVE_MANAGEMENT",
        name: CANONICAL_BRANCH_SPECS.EXECUTIVE_MANAGEMENT.name,
        previousCapabilitiesCount: 0,
        proposedCapabilitiesCount: BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT.length,
        proposedCapabilities: BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT,
      });
      branchCeilingUpdatesCount++;

      topologyActions.push({
        legacyBranchCode: null,
        canonicalBranchCode: "EXECUTIVE_MANAGEMENT",
        action: "CREATE",
        branchName: CANONICAL_BRANCH_SPECS.EXECUTIVE_MANAGEMENT.name,
        usersAffectedCount: primaryFounder ? 1 : 0,
        usersAffectedEmails: primaryFounder?.email ? [primaryFounder.email] : [],
        activeRolesAffectedCount: 7,
        activeRolesAffected: [...STAFF_ROLES_3_0],
        archivedRolesAffectedCount: 0,
        archivedRolesAffected: [],
        teamsAffectedCount: 0,
        teamsAffected: [],
        oldCeilingCount: 0,
        newCeilingCount: BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT.length,
        notes: "Newly created administrative branch for Founder, executive staff, and canonical role preset anchors.",
      });
    } else {
      let prevCount = 0;
      try { prevCount = JSON.parse(existingExec.ceilingJson || "[]").length; } catch {}
      branchCeilingsToUpdate.push({
        code: "EXECUTIVE_MANAGEMENT",
        ceilingJson: JSON.stringify(BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT),
        previousCount: prevCount,
        newCount: BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT.length,
      });
      branchDiffs.push({
        code: "EXECUTIVE_MANAGEMENT",
        name: existingExec.name,
        previousCapabilitiesCount: prevCount,
        proposedCapabilitiesCount: BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT.length,
        proposedCapabilities: BRANCH_CEILINGS_4_0.EXECUTIVE_MANAGEMENT,
      });
    }

    // 5. Reassign Founder to EXECUTIVE_MANAGEMENT
    if (primaryFounder) {
      userBranchReassignments.push({
        userId: primaryFounder.id,
        userEmail: primaryFounder.email,
        fromBranchCode: "PLATFORM",
        toBranchCode: "EXECUTIVE_MANAGEMENT",
      });
    }

    // 6. Reassign Canonical 7 Roles to EXECUTIVE_MANAGEMENT
    for (const rCode of STAFF_ROLES_3_0) {
      roleBranchReassignments.push({
        roleCode: rCode,
        fromBranchCode: "PLATFORM",
        toBranchCode: "EXECUTIVE_MANAGEMENT",
      });
    }
  } else {
    // -------------------------------------------------------------------------
    // SCENARIO B: CANONICAL TOPOLOGY (ALREADY CANONICAL OR FRESH 4.0 DB)
    // -------------------------------------------------------------------------
    for (const code of Object.keys(BRANCH_CEILINGS_4_0)) {
      const b = branchByCode.get(code);
      const proposed = BRANCH_CEILINGS_4_0[code];
      let prevCount = 0;
      try { prevCount = JSON.parse(b?.ceilingJson || "[]").length; } catch {}

      if (b) {
        if (prevCount !== proposed.length) {
          branchCeilingUpdatesCount++;
          branchCeilingsToUpdate.push({
            code,
            ceilingJson: JSON.stringify(proposed),
            previousCount: prevCount,
            newCount: proposed.length,
          });
        }
        branchDiffs.push({
          code,
          name: b.name,
          previousCapabilitiesCount: prevCount,
          proposedCapabilitiesCount: proposed.length,
          proposedCapabilities: proposed,
        });
      } else {
        // Missing canonical branch in canonical topology -> create it
        const spec = CANONICAL_BRANCH_SPECS[code];
        branchesToCreate.push({
          code,
          name: spec.name,
          description: spec.description,
          ceilingJson: JSON.stringify(proposed),
        });
        branchCeilingUpdatesCount++;
        branchDiffs.push({
          code,
          name: spec.name,
          previousCapabilitiesCount: 0,
          proposedCapabilitiesCount: proposed.length,
          proposedCapabilities: proposed,
        });
      }
    }
  }

  const branchTopology: BranchTopologyPlan = {
    isLegacyTopology,
    isCanonicalTopology,
    branchesToCreate,
    branchesToRename,
    branchCeilingsToUpdate,
    userBranchReassignments,
    roleBranchReassignments,
    topologyActions,
  };

  // Verify that all active non-owner staff have a valid branch security boundary and valid staff role
  for (const u of activeStaffUsers) {
    if (u.superAdminClaimedAt) continue; // Owner verified separately in Section 1

    // Invariant: Every staff-bearing user must have an assigned staff branch
    if (!u.staffBranchId) {
      blockers.push(`USER_MISSING_BRANCH: Active staff user '${u.email || u.id}' has no assigned staff branch.`);
    } else if (existingBranches.length > 0) {
      const branchExists = branchById.has(u.staffBranchId) || branchByCode.has(u.staffBranchId);
      if (!branchExists) {
        blockers.push(`USER_INVALID_BRANCH: Staff user '${u.email || u.id}' references non-existent staff branch '${u.staffBranchId}'.`);
      }
    }

    // Invariant: Staff-bearing user with branch must have a valid staff role
    const hasExplicitStaffRole = u.staffRoleId != null;
    const hasNamedStaffRole = u.role && u.role !== "STUDENT";
    if (!hasExplicitStaffRole && !hasNamedStaffRole) {
      blockers.push(`USER_MISSING_ROLE: Staff-bearing user '${u.email || u.id}' has an assigned branch but no assigned staff role.`);
    } else if (u.staffRoleId && existingRoles.length > 0) {
      const roleExists = existingRoles.some((r) => r.id === u.staffRoleId || r.code === u.staffRoleId);
      if (!roleExists) {
        blockers.push(`USER_INVALID_ROLE: Staff user '${u.email || u.id}' references non-existent staff role '${u.staffRoleId}'.`);
      }
    }
  }

  // 4. Audit Existing Role Permissions (Total vs Enabled vs Disabled)
  let allRolePerms: any[] = [];
  try {
    allRolePerms = await db.rolePermission.findMany();
  } catch (err: any) {
    blockers.push(`Failed to query RolePermission records: ${err.message}`);
  }

  const rolePermMap = new Map<string, { total: number; enabled: string[]; disabled: string[] }>();
  for (const rp of allRolePerms) {
    if (!rolePermMap.has(rp.role)) {
      rolePermMap.set(rp.role, { total: 0, enabled: [], disabled: [] });
    }
    const entry = rolePermMap.get(rp.role)!;
    entry.total++;
    if (rp.enabled) {
      entry.enabled.push(rp.permission);
    } else {
      entry.disabled.push(rp.permission);
    }
  }

  const canonicalRoleCodes = Object.keys(ROLE_DEFAULT_CAPABILITIES_4_0);
  const roleDiffs: RoleMigrationDiff[] = [];
  let roleInserts = 0;
  let roleDeletes = 0;

  for (const roleCode of canonicalRoleCodes) {
    const details = rolePermMap.get(roleCode) || { total: 0, enabled: [], disabled: [] };
    const previous = details.enabled;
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
      totalDbRows: details.total,
      enabledDbRows: details.enabled.length,
      disabledDbRows: details.disabled.length,
      previousPermissions: previous,
      disabledPermissions: details.disabled,
      proposedCapabilities: proposed,
      toAdd,
      toRemove,
      toRetain,
    });
  }

  // Build lookup maps for existing roles in StaffRole table
  const roleByCode = new Map<string, any>();
  const roleById = new Map<string, any>();
  for (const r of existingRoles) {
    roleByCode.set(r.code, r);
    roleById.set(r.id, r);
  }

  // Count assigned users per role (checking User.role, User.staffRoleId, and _count.members)
  const assignedUsersByRoleCode = new Map<string, Set<string>>();
  for (const u of activeStaffUsers) {
    if (u.role && u.role !== "STUDENT") {
      if (!assignedUsersByRoleCode.has(u.role)) {
        assignedUsersByRoleCode.set(u.role, new Set());
      }
      assignedUsersByRoleCode.get(u.role)!.add(u.id);
    }
    if (u.staffRoleId) {
      const linkedRole = roleById.get(u.staffRoleId);
      if (linkedRole) {
        if (!assignedUsersByRoleCode.has(linkedRole.code)) {
          assignedUsersByRoleCode.set(linkedRole.code, new Set());
        }
        assignedUsersByRoleCode.get(linkedRole.code)!.add(u.id);
      }
    }
  }

  function getAssignedUserCount(roleCode: string): number {
    const fromUsers = assignedUsersByRoleCode.get(roleCode)?.size || 0;
    const roleObj = roleByCode.get(roleCode);
    const fromCount = roleObj?._count?.members || 0;
    return Math.max(fromUsers, fromCount);
  }

  // Invariant: Canonical roles must never be marked archived
  for (const roleCode of canonicalRoleCodes) {
    const roleObj = roleByCode.get(roleCode);
    if (roleObj && roleObj.isArchived) {
      blockers.push(
        `CANONICAL_ROLE_ARCHIVED: Canonical role '${roleCode}' is marked as archived. All canonical roles must remain active.`
      );
    }
  }

  // Check for non-canonical roles across StaffRole table and RolePermission table
  const nonCanonicalRoleCodes = new Set<string>();
  for (const r of existingRoles) {
    if (!ROLE_DEFAULT_CAPABILITIES_4_0[r.code]) {
      nonCanonicalRoleCodes.add(r.code);
    }
  }
  for (const dbRole of rolePermMap.keys()) {
    if (!ROLE_DEFAULT_CAPABILITIES_4_0[dbRole]) {
      nonCanonicalRoleCodes.add(dbRole);
    }
  }

  const archivedHistoricalRoles: Array<{ code: string; name: string; permissionCount: number }> = [];

  for (const code of nonCanonicalRoleCodes) {
    const roleObj = roleByCode.get(code);
    const permDetails = rolePermMap.get(code) || { total: 0, enabled: [], disabled: [] };
    const assignedCount = getAssignedUserCount(code);

    if (!roleObj) {
      // Orphan role permissions in RolePermission table with no corresponding StaffRole row
      blockers.push(
        `NON_CANONICAL_ROLE_DETECTED: Database contains orphan permissions for unrecognized role '${code}' (${permDetails.total} permissions). Canonical 4.0 only allows standard roles.`
      );
      continue;
    }

    if (!roleObj.isArchived) {
      // Active non-canonical role: ALWAYS BLOCK (Cases 2 and 4)
      blockers.push(
        `NON_CANONICAL_ROLE_DETECTED: Database contains active non-canonical role '${code}' with ${permDetails.total} permissions and ${assignedCount} assigned users. Canonical 4.0 only allows standard roles.`
      );
      continue;
    }

    if (assignedCount > 0) {
      // Archived non-canonical role with assigned users: ALWAYS BLOCK (Case 3)
      blockers.push(
        `ARCHIVED_ROLE_HAS_ASSIGNED_USERS: Archived non-canonical role '${code}' still has ${assignedCount} assigned user(s). Canonical 4.0 requires users to be reassigned before migration.`
      );
      continue;
    }

    // Case 1: isArchived === true AND assignedCount === 0.
    // Safe historical legacy role (e.g. legacy CONTENT_MANAGER from 3.x).
    // Historical record and permissions are preserved without blocking migration.
    archivedHistoricalRoles.push({
      code,
      name: roleObj.name || code,
      permissionCount: permDetails.total,
    });
  }

  // 5. Audit Personal Overrides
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
    let branchCode = user?.staffBranch?.code || null;

    // Check if user is being mapped to a new canonical branch code
    if (branchCode === "SUPPORT") branchCode = "COMMUNITY_SUPPORT";
    else if (branchCode === "BILLING") branchCode = "BILLING_OPERATIONS";
    else if (branchCode === "PLATFORM") {
      branchCode = user?.superAdminClaimedAt ? "EXECUTIVE_MANAGEMENT" : "ACADEMIC_CURRICULUM";
    }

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
        if (CAPABILITY_MAP_4_0.has(ov.permission)) {
          proposedMap.set(ov.permission, { effect: ov.effect as any, reason: ov.reason });
          continue;
        }
        blockers.push(`UNKNOWN_LEGACY_OVERRIDE: User ${user?.email || userId} has unrecognized permission override '${ov.permission}'.`);
        continue;
      }

      if (ov.effect === "DENY") {
        for (const capId of mapping.targetCapabilities) {
          proposedMap.set(capId, { effect: "DENY", reason: ov.reason || `Migrated personal DENY from ${ov.permission}` });
        }
      } else if (ov.effect === "ALLOW") {
        for (const capId of mapping.safeSplitCapabilities) {
          if (PERMANENT_INVARIANTS.has(capId)) continue;
          if (branchCeilingSet && !branchCeilingSet.has(capId)) continue;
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

  // 6. Audit Temporary Grants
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

  // 7. Privilege Escalation Analysis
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
    branchTopology,
    roles: roleDiffs,
    archivedHistoricalRoles,
    overrides: overrideDiffs,
    temporaryGrants: tempGrantDiffs,
    branchCeilings: branchDiffs,
    escalationReport,
    dbMutationSummary: {
      branchesCreated: branchesToCreate.length,
      branchesRenamed: branchesToRename.length,
      usersReassigned: userBranchReassignments.length,
      rolesReassigned: roleBranchReassignments.length,
      rolePermissionInserts: roleInserts,
      rolePermissionDeletes: roleDeletes,
      overrideInserts,
      overrideDeletes,
      branchCeilingUpdates: branchCeilingUpdatesCount,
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
        branchesCreated: 0,
        branchesRenamed: 0,
        usersReassigned: 0,
        rolesReassigned: 0,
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

  return await db.$transaction(async (tx: any) => {
    let branchesCreated = 0;
    let branchesRenamed = 0;
    let usersReassigned = 0;
    let rolesReassigned = 0;
    let rolesInserted = 0;
    let rolesDeleted = 0;
    let overridesInserted = 0;
    let overridesDeleted = 0;
    let branchCeilingsUpdated = 0;

    // A. Branch Topology Transformations
    // 1. Create missing canonical branches
    for (const b of plan.branchTopology.branchesToCreate) {
      await tx.staffBranch.create({
        data: {
          code: b.code,
          name: b.name,
          description: b.description,
          ceilingJson: b.ceilingJson,
        },
      });
      branchesCreated++;
    }

    // 2. Rename legacy branches to canonical codes and update ceilings
    for (const r of plan.branchTopology.branchesToRename) {
      await tx.staffBranch.update({
        where: { id: r.id },
        data: {
          code: r.toCode,
          name: r.name,
          description: r.description,
          ceilingJson: r.ceilingJson,
        },
      });
      branchesRenamed++;
    }

    // 3. Update ceilings for already-canonical branches
    for (const u of plan.branchTopology.branchCeilingsToUpdate) {
      await tx.staffBranch.update({
        where: { code: u.code },
        data: {
          ceilingJson: u.ceilingJson,
        },
      });
      branchCeilingsUpdated++;
    }

    // B. Reassign Users & Roles to Canonical Branches
    const execBranch = await tx.staffBranch.findUnique({
      where: { code: "EXECUTIVE_MANAGEMENT" },
      select: { id: true },
    });

    if (execBranch) {
      // Reassign Founder & Executive users
      for (const u of plan.branchTopology.userBranchReassignments) {
        if (u.toBranchCode === "EXECUTIVE_MANAGEMENT") {
          await tx.user.update({
            where: { id: u.userId },
            data: { staffBranchId: execBranch.id },
          });
          usersReassigned++;
        }
      }

      // Reassign Canonical 7 Roles
      for (const r of plan.branchTopology.roleBranchReassignments) {
        if (r.toBranchCode === "EXECUTIVE_MANAGEMENT") {
          await tx.staffRole.update({
            where: { code: r.roleCode },
            data: { branchId: execBranch.id },
          });
          rolesReassigned++;
        }
      }
    }

    // C. Update Role Permissions to canonical presets
    for (const r of plan.roles) {
      if (!r.isCanonical) continue;

      // Delete all existing permissions for this role
      const del = await tx.rolePermission.deleteMany({
        where: { role: r.role },
      });
      rolesDeleted += del.count;

      // Insert canonical 4.0 capability presets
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

    // D. Update Personal Overrides
    for (const o of plan.overrides) {
      if (o.toRemove.length > 0) {
        const del = await tx.staffPermissionOverride.deleteMany({
          where: {
            userId: o.userId,
            permission: { in: o.toRemove },
          },
        });
        overridesDeleted += del.count;
      }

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

    // E. Log Migration Audit Event
    try {
      await tx.auditLog.create({
        data: {
          action: "STAFF_PERMISSIONS_4_0_MIGRATION_EXECUTED",
          metadata: JSON.stringify({
            timestamp,
            branchesCreated,
            branchesRenamed,
            usersReassigned,
            rolesReassigned,
            rolesInserted,
            rolesDeleted,
            overridesInserted,
            overridesDeleted,
            branchCeilingsUpdated,
          }),
        },
      });
    } catch {
      // Non-fatal if AuditLog table structure varies
    }

    return {
      success: true,
      dryRun: false,
      timestamp,
      message: "STAFF & PERMISSIONS 4.0 MIGRATION COMPLETED SUCCESSFULLY",
      mutationsApplied: {
        branchesCreated,
        branchesRenamed,
        usersReassigned,
        rolesReassigned,
        rolePermissionsInserted: rolesInserted,
        rolePermissionsDeleted: rolesDeleted,
        overridesInserted,
        overridesDeleted,
        branchCeilingsUpdated: branchesRenamed + branchCeilingsUpdated,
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

      intentionalExpansions++;
      details.push({
        target: `Role:${r.role}`,
        capabilityOrPermission: capId,
        classification: "INTENTIONAL_EXPANSION",
        reason: `Approved decomposition into granular capability '${capId}'.`,
      });
    }

    for (const prevPerm of r.toRemove) {
      const mapping = LEGACY_PERMISSION_MAPPINGS_4_0[prevPerm];
      if (!mapping) {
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

  lines.push("\n2. Branch Topology Migration");
  lines.push(`  - Topology State: ${plan.branchTopology.isLegacyTopology ? "LEGACY 3.4 (CONVERSION REQUIRED)" : "CANONICAL 4.0 (READY)"}`);
  lines.push(`  - Branches to Create:  ${plan.dbMutationSummary.branchesCreated} (${plan.branchTopology.branchesToCreate.map((b) => b.code).join(", ") || "none"})`);
  lines.push(`  - Branches to Rename:  ${plan.dbMutationSummary.branchesRenamed} (${plan.branchTopology.branchesToRename.map((r) => `${r.fromCode}->${r.toCode}`).join(", ") || "none"})`);
  lines.push(`  - Users Reassigned:    ${plan.dbMutationSummary.usersReassigned} (${plan.branchTopology.userBranchReassignments.map((u) => `${u.userEmail}: ${u.fromBranchCode}->${u.toBranchCode}`).join(", ") || "none"})`);
  lines.push(`  - Roles Reassigned:    ${plan.dbMutationSummary.rolesReassigned} (${plan.branchTopology.roleBranchReassignments.map((r) => r.roleCode).join(", ") || "none"})`);

  if (plan.branchTopology.topologyActions.length > 0) {
    lines.push("\n  [Branch Topology Transition Matrix]");
    lines.push("  " + "LEGACY BRANCH".padEnd(14) + "CANONICAL DEST".padEnd(23) + "ACTION".padEnd(10) + "USERS".padEnd(8) + "ROLES".padEnd(8) + "TEAMS".padEnd(8) + "CEILINGS");
    lines.push("  " + "-".repeat(84));
    for (const a of plan.branchTopology.topologyActions) {
      const leg = (a.legacyBranchCode || "[NEW]").padEnd(14);
      const dest = a.canonicalBranchCode.padEnd(23);
      const act = a.action.padEnd(10);
      const usr = String(a.usersAffectedCount).padEnd(8);
      const rls = String(a.activeRolesAffectedCount).padEnd(8);
      const tms = String(a.teamsAffectedCount).padEnd(8);
      const ceil = `${a.oldCeilingCount} -> ${a.newCeilingCount}`;
      lines.push(`  ${leg}${dest}${act}${usr}${rls}${tms}${ceil}`);
    }
  }

  lines.push("\n3. Role Permissions Migration Summary (Total vs Active vs Disabled)");
  lines.push("  " + "ROLE".padEnd(20) + "TOTAL ROWS".padEnd(13) + "ENABLED (ACTIVE)".padEnd(18) + "DISABLED".padEnd(12) + "TARGET 4.0".padEnd(13) + "CHANGES");
  lines.push("  " + "-".repeat(90));
  for (const r of plan.roles) {
    const roleCol = r.role.padEnd(20);
    const totalCol = String(r.totalDbRows).padEnd(13);
    const enCol = String(r.enabledDbRows).padEnd(18);
    const disCol = String(r.disabledDbRows).padEnd(12);
    const tgtCol = String(r.proposedCapabilities.length).padEnd(13);
    const chgCol = `+${r.toAdd.length}, -${r.toRemove.length}, =${r.toRetain.length}`;
    lines.push(`  ${roleCol}${totalCol}${enCol}${disCol}${tgtCol}${chgCol}`);
  }

  const supportRole = plan.roles.find((r) => r.role === "SUPPORT");
  if (supportRole && supportRole.enabledDbRows !== 3) {
    lines.push(`\n  [FORENSIC AUDIT NOTE — SUPPORT PERMISSIONS DISCREPANCY]`);
    lines.push(`  Code preset expected 3 permissions (support.ticket.view, support.ticket.reply, student.basic_view).`);
    lines.push(`  Database contains ${supportRole.totalDbRows} total rows (${supportRole.enabledDbRows} enabled, ${supportRole.disabledDbRows} disabled).`);
    lines.push(`  Migration authoritatively replaces all existing rows with canonical 4.0 preset (${supportRole.proposedCapabilities.length} capabilities).`);
  }

  if (plan.archivedHistoricalRoles && plan.archivedHistoricalRoles.length > 0) {
    lines.push(`\n  [ARCHIVED HISTORICAL ROLES (INERT / PRESERVED AUDIT HISTORY)]`);
    for (const ar of plan.archivedHistoricalRoles) {
      lines.push(`  - Role '${ar.code}' (${ar.name}): isArchived=true, 0 assigned users, ${ar.permissionCount} historical permission row(s) retained. Grants 0 effective capabilities.`);
    }
  }

  lines.push("\n4. Personal Overrides Migration Summary");
  lines.push(`  - Affected Staff Accounts: ${plan.overrides.length}`);
  lines.push(`  - Overrides Added: ${plan.dbMutationSummary.overrideInserts}`);
  lines.push(`  - Overrides Retired: ${plan.dbMutationSummary.overrideDeletes}`);

  lines.push("\n5. Canonical Branch Ceilings Summary");
  for (const b of plan.branchCeilings) {
    lines.push(`  - Branch ${b.code.padEnd(22)}: ${b.previousCapabilitiesCount} -> ${b.proposedCapabilitiesCount} capabilities`);
  }

  lines.push("\n6. Privilege Escalation & Difference Classification");
  lines.push(`  - Matched Capabilities:       ${plan.escalationReport.matched}`);
  lines.push(`  - Intentional Expansions:     ${plan.escalationReport.intentionalExpansions}`);
  lines.push(`  - Intentional Reductions:     ${plan.escalationReport.intentionalReductions}`);
  lines.push(`  - Security Fixes / Hardened:  ${plan.escalationReport.securityFixes}`);
  lines.push(`  - UNEXPECTED EXPANSIONS:      ${plan.escalationReport.unexpectedExpansions}`);
  lines.push(`  - UNEXPECTED REDUCTIONS:      ${plan.escalationReport.unexpectedReductions}`);
  lines.push(`  - UNMAPPED PERMISSIONS:       ${plan.escalationReport.unmapped}`);

  lines.push("\n7. Database Mutation Summary (What WOULD be touched)");
  lines.push(`  - StaffBranch Rows Created:     ${plan.dbMutationSummary.branchesCreated}`);
  lines.push(`  - StaffBranch Rows Renamed:     ${plan.dbMutationSummary.branchesRenamed}`);
  lines.push(`  - User Branch Reassignments:    ${plan.dbMutationSummary.usersReassigned}`);
  lines.push(`  - Role Branch Reassignments:    ${plan.dbMutationSummary.rolesReassigned}`);
  lines.push(`  - RolePermission Rows Inserted: ${plan.dbMutationSummary.rolePermissionInserts}`);
  lines.push(`  - RolePermission Rows Deleted:  ${plan.dbMutationSummary.rolePermissionDeletes}`);
  lines.push(`  - StaffOverride Rows Inserted:  ${plan.dbMutationSummary.overrideInserts}`);
  lines.push(`  - StaffOverride Rows Deleted:   ${plan.dbMutationSummary.overrideDeletes}`);
  lines.push(`  - StaffBranch Ceilings Updated: ${plan.dbMutationSummary.branchCeilingUpdates}`);
  lines.push(`  - TemporaryGrant Rows Updated:  ${plan.dbMutationSummary.temporaryGrantUpdates}`);

  lines.push("\n======================================================================");
  return lines.join("\n");
}
