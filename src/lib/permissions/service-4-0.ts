/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — SERVICE BRIDGE
 * ============================================================================
 * 
 * Bridges durable database security state to the pure 4.0 Capability Engine
 * (explainCapability40, evaluateAllEffectiveCapabilities40).
 * 
 * Guarantees:
 * - Server-side authoritative evaluation from Postgres records.
 * - Zero trust of client claims.
 * - Automatic legacy-to-4.0 override translation without privilege escalation.
 * - Single Platform Founder durable invariance (superAdminClaimedAt !== null).
 * - Fail-closed error handling.
 */

import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { headers } from "next/headers";
import { isPlatformStaffRole } from "@/lib/types";
import { isTruePlatformOwner } from "./service";
import {
  UserContext40,
  explainCapability40,
  CapabilityExplanation,
  evaluateAllEffectiveCapabilities40,
  EffectiveCapabilitiesResult40,
} from "./effective-4-0";
import { translateLegacyOverridesTo40 } from "./legacy-mapping-4-0";
import { CAPABILITY_MAP_4_0 } from "./capability-registry-4-0";

/**
 * Loads authoritative UserContext40 for a user from Postgres.
 */
export async function loadUserContext40(
  userId: string,
  options: { previewRole?: string | null; previewBranch?: string | null } = {}
): Promise<UserContext40 | null> {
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
      staffRole: { select: { code: true } },
    },
  });

  if (!user) return null;

  const now = new Date();
  const effectiveRole = options.previewRole || user.staffRole?.code || user.role || "STUDENT";
  const branchCode = options.previewBranch || user.staffBranch?.code || null;
  const isTrueOwner = isTruePlatformOwner(user);

  const shouldLoadOverrides = Boolean(!user.superAdminClaimedAt || options.previewRole);

  // Load durable DB role permissions, overrides, active temporary grants, and team memberships in parallel
  const [dbRoleRows, rawOverrides, rawGrants, rawTeams] = await Promise.all([
    prisma.rolePermission
      .findMany({
        where: { role: effectiveRole },
        select: { permission: true, enabled: true },
      })
      .catch(() => [] as Array<{ permission: string; enabled: boolean }>),
    shouldLoadOverrides
      ? prisma.staffPermissionOverride.findMany({
          where: { userId },
          select: { permission: true, effect: true },
        })
      : Promise.resolve([] as Array<{ permission: string; effect: string }>),
    prisma.temporaryPermissionGrant.findMany({
      where: {
        userId,
        status: "ACTIVE",
        expiresAt: { gt: now },
      },
      select: { permission: true, expiresAt: true, reason: true },
    }),
    prisma.staffTeamMembership.findMany({
      where: { userId },
      select: { team: { select: { code: true } } },
    }),
  ]);

  let roleCapabilities: string[] | undefined = undefined;
  if (dbRoleRows.length > 0) {
    // If DB records exist for this role, they are authoritative over static code defaults.
    // Filter enabled permissions and ignore sentinel rows (e.g. "__NONE__").
    // If all rows are disabled or empty, roleCapabilities is [], NOT undefined.
    roleCapabilities = dbRoleRows
      .filter((rp) => rp.enabled && !rp.permission.startsWith("__"))
      .map((rp) => rp.permission);
  }

  // Parse branch ceiling capabilities from database if present
  let branchCeilingCapabilities: string[] | undefined = undefined;
  if (user.staffBranch?.ceilingJson) {
    try {
      const parsed = JSON.parse(user.staffBranch.ceilingJson);
      if (Array.isArray(parsed)) {
        branchCeilingCapabilities = parsed;
      }
    } catch {
      // fallback handled by engine
    }
  }

  // If previewing or not owner, evaluate durable DB overrides
  const overrides: Record<string, "ALLOW" | "DENY" | "DEFAULT"> = {};
  if (shouldLoadOverrides) {
    const legacyMap: Record<string, "ALLOW" | "DENY" | "DEFAULT"> = {};
    for (const ov of rawOverrides) {
      if (ov.effect === "ALLOW" || ov.effect === "DENY" || ov.effect === "DEFAULT") {
        legacyMap[ov.permission] = ov.effect as "ALLOW" | "DENY" | "DEFAULT";
      }
    }

    // Safely translate legacy 3.4 overrides into 4.0 capabilities (no privilege escalation!)
    const translated = translateLegacyOverridesTo40(legacyMap);
    Object.assign(overrides, translated);

    // Also check if any direct 4.0 capability overrides were stored
    for (const ov of rawOverrides) {
      if (CAPABILITY_MAP_4_0.has(ov.permission)) {
        overrides[ov.permission] = ov.effect as "ALLOW" | "DENY" | "DEFAULT";
      }
    }
  }

  const temporaryGrants = rawGrants.map((g) => ({
    capabilityId: g.permission,
    expiresAt: g.expiresAt,
    reason: g.reason,
  }));

  const teamMemberships = rawTeams.map((t) => ({ teamCode: t.team.code }));

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    role: effectiveRole,
    status: user.status,
    staffStatus: user.staffStatus,
    branchCode,
    superAdminClaimedAt: user.superAdminClaimedAt,
    isTrueOwner,
    roleCapabilities,
    branchCeilingCapabilities,
    overrides,
    temporaryGrants,
    teamMemberships,
    previewRole: options.previewRole || null,
    previewBranch: options.previewBranch || null,
  };
}

/**
 * Evaluates whether a user has a specific 4.0 capability.
 */
export async function checkUserCapability40(
  userId: string,
  capabilityId: string
): Promise<CapabilityExplanation> {
  let previewRole: string | null = null;
  let previewBranch: string | null = null;
  try {
    const reqHeaders = await headers();
    const hdrRole = reqHeaders.get("x-edclipse-preview-role");
    const hdrBranch = reqHeaders.get("x-edclipse-preview-branch");
    const session = await getSession();
    if (session && session.userId === userId && (session.role === "SUPER_ADMIN" || session.role === "FOUNDER") && hdrRole) {
      previewRole = hdrRole;
      previewBranch = hdrBranch || null;
    }
  } catch {}

  const ctx = await loadUserContext40(userId, { previewRole, previewBranch });
  if (!ctx) {
    return {
      allowed: false,
      presentation: "HIDDEN",
      capabilityId,
      capabilityName: "Unknown User",
      section: "Unknown",
      page: "Unknown",
      reason: "ACCOUNT_INACTIVE_OR_SUSPENDED",
      explanation: "User record does not exist.",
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

  return explainCapability40(ctx, capabilityId);
}

/**
 * Server-side API guard for a 4.0 capability.
 * Returns authenticated staff actor or structured HTTP rejection.
 */
export async function requireStaffCapability40(capabilityId: string) {
  const session = await getSession();
  if (!session || !session.userId) {
    return {
      authorized: false as const,
      status: 401,
      error: "Authentication required",
      user: null,
      context: null,
      explanation: null,
    };
  }

  if (!isPlatformStaffRole(session.role)) {
    return {
      authorized: false as const,
      status: 403,
      error: "Staff access required",
      user: null,
      context: null,
      explanation: null,
    };
  }

  // Simulation mode detection & mutation guard
  let previewRole: string | null = null;
  let previewBranch: string | null = null;
  let isMutationBlocked = false;

  try {
    const reqHeaders = await headers();
    const hdrRole = reqHeaders.get("x-edclipse-preview-role");
    const hdrBranch = reqHeaders.get("x-edclipse-preview-branch");
    const hdrMutation = reqHeaders.get("x-edclipse-mutation");

    if (hdrRole && (session.role === "SUPER_ADMIN" || session.role === "FOUNDER")) {
      previewRole = hdrRole;
      previewBranch = hdrBranch || null;
      if (hdrMutation === "true") {
        isMutationBlocked = true;
      }
    }
  } catch {}

  if (isMutationBlocked) {
    return {
      authorized: false as const,
      status: 403,
      error: "Console Simulation Active: Mutation actions are disabled in preview mode.",
      user: null,
      context: null,
      explanation: null,
    };
  }

  const ctx = await loadUserContext40(session.userId, { previewRole, previewBranch });
  if (!ctx) {
    return {
      authorized: false as const,
      status: 403,
      error: "Staff account not found",
      user: null,
      context: null,
      explanation: null,
    };
  }

  const explanation = explainCapability40(ctx, capabilityId);
  if (!explanation.allowed) {
    return {
      authorized: false as const,
      status: 403,
      error: explanation.explanation || "Insufficient capability for this operation",
      user: { id: session.userId, name: ctx.name || null, email: ctx.email || null, role: ctx.role },
      context: ctx,
      explanation,
    };
  }

  return {
    authorized: true as const,
    status: 200,
    error: null,
    user: { id: session.userId, name: ctx.name || null, email: ctx.email || null, role: ctx.role },
    context: ctx,
    explanation,
  };
}

/**
 * Standard PII Email Masker
 * e.g., 'john.doe@example.com' -> 'j***@example.com'
 */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const parts = email.split("@");
  if (parts.length !== 2) return "***@***.***";
  const [local, domain] = parts;
  if (local.length <= 1) return `*@${domain}`;
  return `${local[0]}***@${domain}`;
}

/**
 * Server-side API guard for at least one of the specified 4.0 capabilities.
 */
export async function requireStaffAnyCapability40(capabilityIds: string[]) {
  const session = await getSession();
  if (!session || !session.userId) {
    return {
      authorized: false as const,
      status: 401,
      error: "Authentication required",
      user: null,
      context: null,
      matchedCapability: null as string | null,
    };
  }

  if (!isPlatformStaffRole(session.role)) {
    return {
      authorized: false as const,
      status: 403,
      error: "Staff access required",
      user: null,
      context: null,
      matchedCapability: null as string | null,
    };
  }

  let previewRole: string | null = null;
  let previewBranch: string | null = null;
  let isMutationBlocked = false;

  try {
    const reqHeaders = await headers();
    const hdrRole = reqHeaders.get("x-edclipse-preview-role");
    const hdrBranch = reqHeaders.get("x-edclipse-preview-branch");
    const hdrMutation = reqHeaders.get("x-edclipse-mutation");

    if (hdrRole && (session.role === "SUPER_ADMIN" || session.role === "FOUNDER")) {
      previewRole = hdrRole;
      previewBranch = hdrBranch || null;
      if (hdrMutation === "true") {
        isMutationBlocked = true;
      }
    }
  } catch {}

  if (isMutationBlocked) {
    return {
      authorized: false as const,
      status: 403,
      error: "Console Simulation Active: Mutation actions are disabled in preview mode.",
      user: null,
      context: null,
      matchedCapability: null as string | null,
    };
  }

  const ctx = await loadUserContext40(session.userId, { previewRole, previewBranch });
  if (!ctx) {
    return {
      authorized: false as const,
      status: 403,
      error: "Staff account not found",
      user: null,
      context: null,
      matchedCapability: null as string | null,
    };
  }

  for (const cap of capabilityIds) {
    const explanation = explainCapability40(ctx, cap);
    if (explanation.allowed) {
      return {
        authorized: true as const,
        status: 200,
        error: null,
        user: { id: session.userId, name: ctx.name || null, email: ctx.email || null, role: ctx.role },
        context: ctx,
        matchedCapability: cap,
        explanation,
      };
    }
  }

  return {
    authorized: false as const,
    status: 403,
    error: `Missing required capability. Requires one of: ${capabilityIds.join(", ")}`,
    user: { id: session.userId, name: ctx.name || null, email: ctx.email || null, role: ctx.role },
    context: ctx,
    matchedCapability: null as string | null,
  };
}

/**
 * Server-side API guard for ALL specified 4.0 capabilities.
 */
export async function requireStaffAllCapabilities40(capabilityIds: string[]) {
  const session = await getSession();
  if (!session || !session.userId) {
    return {
      authorized: false as const,
      status: 401,
      error: "Authentication required",
      user: null,
      context: null,
      failedCapability: null as string | null,
    };
  }

  if (!isPlatformStaffRole(session.role)) {
    return {
      authorized: false as const,
      status: 403,
      error: "Staff access required",
      user: null,
      context: null,
      failedCapability: null as string | null,
    };
  }

  const ctx = await loadUserContext40(session.userId);
  if (!ctx) {
    return {
      authorized: false as const,
      status: 403,
      error: "Staff account not found",
      user: null,
      context: null,
      failedCapability: null as string | null,
    };
  }

  for (const cap of capabilityIds) {
    const explanation = explainCapability40(ctx, cap);
    if (!explanation.allowed) {
      return {
        authorized: false as const,
        status: 403,
        error: explanation.explanation || `Missing required capability: ${cap}`,
        user: { id: session.userId, name: ctx.name || null, email: ctx.email || null, role: ctx.role },
        context: ctx,
        failedCapability: cap,
        explanation,
      };
    }
  }

  return {
    authorized: true as const,
    status: 200,
    error: null,
    user: { id: session.userId, name: ctx.name || null, email: ctx.email || null, role: ctx.role },
    context: ctx,
    failedCapability: null as string | null,
  };
}

/**
 * Authoritative check if a staff member has a 4.0 capability.
 */
export async function hasStaffCapability40(userId: string, capabilityId: string): Promise<boolean> {
  const res = await checkUserCapability40(userId, capabilityId);
  return res.allowed;
}

