/**
 * Edclipse Contracts — RBAC 4.0 Roles, Capabilities & Authorizations
 * Canonical capability definitions, types, and role helpers shared between web and desktop.
 */


export type CapabilityType = "ENTRY" | "VIEW" | "DATA" | "ACTION";
export type PresentationPolicy = "AVAILABLE" | "LOCKED" | "HIDDEN";
export type CapabilitySensitivity = "STANDARD" | "SENSITIVE" | "HIGH_RISK" | "OWNER_ONLY";

export interface CapabilityDefinition {
  id: string;
  name: string;
  description: string;
  section: string;
  page: string;
  parent: string | null;
  type: CapabilityType;
  sensitivity: CapabilitySensitivity;
  presentationPolicy: PresentationPolicy;
  dependencies: string[];
  routes: string[];
  apiEndpoints: string[];
  auditLabel: string;
  dangerWarning?: string;
}

export interface StaffRoleSummary {
  id: string;
  name: string;
  code: string;
  description?: string | null;
  isSystem?: boolean;
}

export interface StaffBranchSummary {
  id: string;
  name: string;
  code: string;
}

export const STAFF_ROLE_SET = new Set<string>([
  "ADMIN",
  "SUPER_ADMIN",
  "PLATFORM_ADMIN",
  "BILLING_ADMIN",
  "SUPPORT_AGENT",
  "SUPPORT",
  "MODERATOR",
  "HEAD_MODERATOR",
  "ADMINISTRATOR",
  "HEAD_ADMINISTRATOR",
  "CO_FOUNDER",
  "FOUNDER",
]);

export function isPlatformStaffRole(role?: string | null): boolean {
  if (!role) return false;
  return STAFF_ROLE_SET.has(role);
}

export function isSuperAdmin(role?: string | null): boolean {
  return role === "SUPER_ADMIN" || role === "FOUNDER";
}

/**
 * Authoritative predicate to determine if a User account holds staff-bearing authority.
 *
 * An account is staff-bearing if:
 * 1. Has durable Founder / Super Admin claim (superAdminClaimedAt !== null)
 * 2. Has non-STUDENT platform role (e.g., FOUNDER, SUPPORT, ADMINISTRATOR, etc.)
 * 3. Is assigned to a staff role (staffRoleId !== null)
 * 4. Is assigned to a staff branch (staffBranchId !== null)
 */
export function isStaffBearingAccount(user?: {
  role?: string | null;
  staffRoleId?: string | null;
  staffBranchId?: string | null;
  superAdminClaimedAt?: Date | string | null;
} | null): boolean {
  if (!user) return false;
  if (user.superAdminClaimedAt != null) return true;
  if (user.role && user.role !== "STUDENT") return true;
  if (user.staffRoleId != null) return true;
  if (user.staffBranchId != null) return true;
  return false;
}
