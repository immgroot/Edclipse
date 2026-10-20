/**
 * @edclipse/contracts/audit — Security Audit Log Shared Types & DTOs
 *
 * Canonical contracts for security event inspection, forensic actor filtering,
 * tamper-evident pagination, and sensitive field redaction across web and desktop.
 */

export type AuditCategory =
  | "ALL"
  | "STAFF"
  | "USERS"
  | "BILLING"
  | "MEMBERSHIP"
  | "COURSES"
  | "SECURITY"
  | "SUPPORT"
  | "SYSTEM"
  | "AUTH"
  | "RBAC"
  | "COMMERCE";

export type AuditLogSeverity = "INFO" | "WARN" | "CRITICAL";

export interface AuditCategoryDef {
  id: AuditCategory;
  label: string;
  description: string;
}

export interface AuditLogActorDTO {
  id: string;
  name: string;
  email: string | null;
  role: string;
  branchId?: string | null;
}

export interface AuditLogTargetResourceDTO {
  type: string;
  id: string;
  label?: string | null;
}

export interface AuditLogDeviceDTO {
  id: string;
  name: string;
  platform: string;
}

export interface AuditLogTargetUserDTO {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  pricingRegion?: string | null;
}

export interface AuditLogItemDTO {
  id: string;
  action: string;
  category: string;
  description: string;
  severity: AuditLogSeverity;
  actor: AuditLogActorDTO | null;
  targetResource?: AuditLogTargetResourceDTO | null;
  targetUser?: AuditLogTargetUserDTO | null;
  ipAddress: string; // Redacted or masked
  device?: AuditLogDeviceDTO | null;
  timestamp: string; // ISO 8601
  metadataSummary?: Record<string, any> | null;
  humanAction?: string;
  metadata?: Record<string, any> | null;
}

export interface AuditLogDetailDTO extends AuditLogItemDTO {
  previousState?: Record<string, any> | null;
  newState?: Record<string, any> | null;
  userAgent?: string | null;
  rawMetadata?: Record<string, any> | null;
}

export interface DesktopAuditLogsPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface DesktopAuditLogsResponse {
  success: boolean;
  items: AuditLogItemDTO[];
  categoryCounts: Record<string, number>;
  actors: Array<{
    id: string;
    name: string | null;
    email: string | null;
    role: string;
  }>;
  pagination: DesktopAuditLogsPagination;
  error?: string;
  message?: string;
}

export interface DesktopAuditLogDetailResponse {
  success: boolean;
  log?: AuditLogDetailDTO;
  error?: string;
  message?: string;
}

export interface AuditLogFilterParams {
  page?: number;
  limit?: number;
  category?: string;
  action?: string;
  actorId?: string;
  targetId?: string;
  startDate?: string;
  endDate?: string;
  search?: string;
  severity?: AuditLogSeverity | "ALL";
}

export const CANONICAL_AUDIT_CATEGORIES: AuditCategoryDef[] = [
  { id: "ALL", label: "All Activity", description: "Complete authoritative administrative event stream" },
  { id: "SECURITY", label: "Security & Sessions", description: "Owner invariants, sessions, break-glass, MFA, and SSO" },
  { id: "STAFF", label: "Staff & RBAC", description: "Roles, promotions, overrides, and staff status" },
  { id: "USERS", label: "Users & Accounts", description: "Student verification, accounts, and regional settings" },
  { id: "BILLING", label: "Billing & Commerce", description: "Payments, wallet adjustments, orders, and settlements" },
  { id: "MEMBERSHIP", label: "Memberships", description: "Tier purchases, passes, allowances, and access matrix" },
  { id: "SUPPORT", label: "Support Desk", description: "Ticket assignments, escalations, and SLA policies" },
  { id: "COURSES", label: "Courses & Content", description: "Curricula, lectures, enrollments, and homepage updates" },
  { id: "SYSTEM", label: "System & Health", description: "Feature flags, remediation tasks, and global settings" },
];
