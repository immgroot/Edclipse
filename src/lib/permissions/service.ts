import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import {
  PERMISSION_REGISTRY,
  DEFAULT_ROLE_PERMISSIONS,
  PermissionDefinition,
} from "./registry";
import { isPlatformStaffRole, isSuperAdmin } from "@/lib/types";

export interface EffectivePermissions {
  isSuperAdmin: boolean;
  role: string;
  permissions: Record<string, boolean>;
}

/**
 * Asserts that no second Super Admin exists in the database.
 * Throws an error if another user is already SUPER_ADMIN.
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
      role: "SUPER_ADMIN",
      ...(targetId ? { id: { not: targetId } } : {}),
    },
    select: { id: true, email: true, name: true },
  });

  if (existingSuperAdmin) {
    throw new Error(
      `Exactly one SUPER_ADMIN is permitted on Edclipse. Super Admin already exists (${existingSuperAdmin.email || existingSuperAdmin.id}).`
    );
  }
}

/**
 * Resolves all effective permissions for a user.
 * Formula:
 * - If user is SUPER_ADMIN: returns TRUE for all permissions.
 * - If not platform staff: returns FALSE for all permissions.
 * - Otherwise:
 *     ALLOW override -> TRUE (unless permission is marked isOwnerOnly)
 *     DENY override  -> FALSE
 *     DEFAULT        -> Role Permission Default (from DB or fallback)
 */
export async function getEffectivePermissions(userId: string): Promise<EffectivePermissions> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, status: true },
  });

  if (!user || user.status !== "ACTIVE" || !isPlatformStaffRole(user.role)) {
    const allFalse: Record<string, boolean> = {};
    for (const p of PERMISSION_REGISTRY) {
      allFalse[p.id] = false;
    }
    return {
      isSuperAdmin: false,
      role: user?.role || "STUDENT",
      permissions: allFalse,
    };
  }

  // Legacy ADMIN or explicit SUPER_ADMIN holds all permissions
  if (user.role === "SUPER_ADMIN" || user.role === "ADMIN") {
    const allTrue: Record<string, boolean> = {};
    for (const p of PERMISSION_REGISTRY) {
      allTrue[p.id] = true;
    }
    return {
      isSuperAdmin: true,
      role: user.role,
      permissions: allTrue,
    };
  }

  // 1. Fetch DB role defaults
  const dbRoleDefaults = await prisma.rolePermission.findMany({
    where: { role: user.role },
  });
  const roleDefaultMap = new Map<string, boolean>();
  for (const rd of dbRoleDefaults) {
    roleDefaultMap.set(rd.permission, rd.enabled);
  }

  // 2. Fallback to hardcoded defaults for any unconfigured permissions
  const hardcodedDefaults = new Set(DEFAULT_ROLE_PERMISSIONS[user.role] || []);

  // 3. Fetch individual overrides for this staff user
  const dbOverrides = await prisma.staffPermissionOverride.findMany({
    where: { userId: user.id },
  });
  const overrideMap = new Map<string, string>();
  for (const ov of dbOverrides) {
    overrideMap.set(ov.permission, ov.effect);
  }

  const effective: Record<string, boolean> = {};

  for (const p of PERMISSION_REGISTRY) {
    // Owner-only permissions can NEVER be granted to lower staff
    if (p.isOwnerOnly) {
      effective[p.id] = false;
      continue;
    }

    const override = overrideMap.get(p.id);
    if (override === "ALLOW") {
      effective[p.id] = true;
    } else if (override === "DENY") {
      effective[p.id] = false;
    } else {
      // Default resolution
      if (roleDefaultMap.has(p.id)) {
        effective[p.id] = Boolean(roleDefaultMap.get(p.id));
      } else {
        effective[p.id] = hardcodedDefaults.has(p.id);
      }
    }
  }

  return {
    isSuperAdmin: false,
    role: user.role,
    permissions: effective,
  };
}

/**
 * Checks if a user has a specific platform permission.
 */
export async function hasPlatformPermission(
  userId: string,
  permission: string
): Promise<boolean> {
  const effective = await getEffectivePermissions(userId);
  return Boolean(effective.permissions[permission]);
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
 * Server-side guard strictly requiring SUPER_ADMIN role.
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

  if (user.role !== "SUPER_ADMIN" && user.role !== "ADMIN") {
    return {
      authorized: false as const,
      error: "Access denied. Platform Owner authority required.",
      status: 403,
      user,
    };
  }

  return { authorized: true as const, user };
}

