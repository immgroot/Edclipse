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

// ============================================================================
// Phase 2.6: Desktop Staff Access Matrix & Remote Device Manager Contracts
// ============================================================================

export interface StaffDirectoryItemDTO {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  staffRole?: { id: string; code: string; name: string } | null;
  staffBranch?: { id: string; code: string; name: string } | null;
  status: string;
  staffStatus: string;
  isPlatformOwner: boolean;
  mfaEnabled: boolean;
  overridesCount: number;
  activeTemporaryGrantsCount: number;
  deviceCount: number;
  activeDeviceCount: number;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface StaffOverrideDTO {
  id: string;
  permission: string;
  effect: "ALLOW" | "DENY";
  reason?: string | null;
  createdAt?: string;
}

export interface StaffTemporaryGrantDTO {
  id: string;
  capabilityId: string;
  reason?: string | null;
  expiresAt: string;
  createdAt?: string;
  grantor?: { name: string | null; email: string | null } | null;
}

export interface DesktopDeviceItemDTO {
  id: string;
  userId: string;
  userName?: string | null;
  userEmail?: string | null;
  userRole?: string | null;
  clientDeviceId: string;
  deviceLabel: string;
  osVersion: string | null;
  appVersion: string | null;
  ipAddress: string | null;
  status: "ACTIVE" | "REVOKED";
  lastSeenAt: string | null;
  createdAt: string;
  revokedAt: string | null;
  revokedReason: string | null;
}

export interface EffectiveCapabilityItemDTO {
  id: string;
  name: string;
  description: string;
  section: string;
  page: string;
  type: CapabilityType;
  sensitivity: CapabilitySensitivity;
  presentationPolicy: PresentationPolicy;
  allowed: boolean;
  presentation: PresentationPolicy;
  reason: string;
  explanation: string;
  roleDefaultAllowed: boolean;
  individualOverride: "ALLOW" | "DENY" | "DEFAULT";
  temporaryActive: boolean;
  isCeilingRestricted: boolean;
  dependencies: string[];
}

export interface StaffAccessProfileDTO {
  user: {
    id: string;
    name: string | null;
    email: string | null;
    role: string;
    status: string;
    staffStatus: string;
    staffRole?: { id: string; code: string; name: string } | null;
    staffBranch?: { id: string; code: string; name: string } | null;
    isPlatformOwner: boolean;
    mfaEnabled: boolean;
    superAdminClaimedAt: string | null;
    createdAt: string;
    lastLoginAt: string | null;
  };
  overrides: StaffOverrideDTO[];
  temporaryGrants: StaffTemporaryGrantDTO[];
  devices: DesktopDeviceItemDTO[];
  capabilities: Record<string, boolean>;
  capabilityItems: EffectiveCapabilityItemDTO[];
  summary: {
    totalCapabilities: number;
    allowedCount: number;
    lockedCount: number;
    hiddenCount: number;
    overridesCount: number;
    temporaryGrantsCount: number;
    devicesCount: number;
    activeDevicesCount: number;
  };
}

export interface DesktopStaffDirectoryResponse {
  success: boolean;
  staff: StaffDirectoryItemDTO[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  branches: Array<{ code: string; name: string }>;
  roles: string[];
  error?: string;
  message?: string;
}

export interface DesktopStaffDetailResponse {
  success: boolean;
  profile?: StaffAccessProfileDTO;
  error?: string;
  message?: string;
}

export interface DesktopDevicesResponse {
  success: boolean;
  devices: DesktopDeviceItemDTO[];
  total: number;
  activeCount: number;
  revokedCount: number;
  error?: string;
  message?: string;
}

export interface StaffDirectoryFilterParams {
  search?: string;
  role?: string;
  branch?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface DesktopDevicesFilterParams {
  search?: string;
  status?: "ACTIVE" | "REVOKED" | "ALL";
  userId?: string;
}

