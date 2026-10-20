/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — SECURITY AUDIT LOG EXPLORER API SERVICE (PHASE 2.7)
 * ============================================================================
 *
 * Implements server-authoritative communication with /api/desktop/admin/audit-logs/*
 *
 * Features:
 * - Read-only security audit event stream query with category/actor/date filtering
 * - Detailed single-event inspector with structured before/after state diffs
 * - Strict field-level redaction and privacy masking
 * - Automatic token renewal and remote revocation handling
 * - Isolated simulated fallback mode for offline and hermetic testing suites
 */

import {
  DesktopSession,
  DesktopAuditLogsResponse,
  DesktopAuditLogDetailResponse,
  AuditLogFilterParams,
  AuditLogItemDTO,
  AuditLogDetailDTO,
} from "../types";
import { refreshDesktopSession, clearSecureSession } from "./desktopAuth";
import { getServerUrl } from "./desktopEnvironment";
import { desktopFetch, HttpResponse } from "./desktopHttp";

// Custom Error Classes
export class AuditApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
    this.name = "AuditApiError";
  }
}

export class AuditPermissionDeniedError extends AuditApiError {
  constructor(public capability: string = "security.audit.view", message?: string) {
    super(
      message || `Insufficient authority: required capability "${capability}" is not granted.`,
      403,
      `INSUFFICIENT_CAPABILITY:${capability}`
    );
    this.name = "AuditPermissionDeniedError";
  }
}

export class AuditDeviceRevokedError extends AuditApiError {
  constructor(message?: string) {
    super(
      message || "Device trust has been revoked by platform security. Desktop session terminated.",
      403,
      "DEVICE_REVOKED"
    );
    this.name = "AuditDeviceRevokedError";
  }
}

export class AuditStaffRevokedError extends AuditApiError {
  constructor(message?: string) {
    super(
      message || "Staff account standing has been revoked by platform security. Desktop session terminated.",
      403,
      "STAFF_REVOKED"
    );
    this.name = "AuditStaffRevokedError";
  }
}

export class AuditSessionExpiredError extends AuditApiError {
  constructor(message?: string) {
    super(
      message || "Desktop staff session has expired. Please re-authenticate.",
      401,
      "SESSION_EXPIRED"
    );
    this.name = "AuditSessionExpiredError";
  }
}

// ============================================================================
// SIMULATED MOCK DATA (Hermetic / Offline Fallbacks)
// ============================================================================

export const MOCK_AUDIT_LOG_ITEMS: AuditLogItemDTO[] = [
  {
    id: "aud_01_sso_redeemed",
    action: "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED",
    humanAction: "Desktop SSO Bridge Redeemed",
    category: "SECURITY",
    description: "Desktop SSO bridge token redeemed for workstation workstation_w11_hq01.",
    severity: "INFO",
    actor: {
      id: "usr_founder_01",
      name: "Omar Founder",
      email: "omar@edclipse.org",
      role: "FOUNDER",
      branchId: "branch_executive_01",
    },
    targetResource: {
      type: "DesktopDevice",
      id: "dev_01_omar_w11",
      label: "Founder Surface Laptop Studio",
    },
    targetUser: {
      id: "usr_founder_01",
      name: "Omar Founder",
      email: "omar@edclipse.org",
      role: "FOUNDER",
    },
    ipAddress: "192.168.***.***",
    device: {
      id: "dev_01_omar_w11",
      name: "Founder Surface Laptop Studio",
      platform: "Windows 11 Pro",
    },
    timestamp: "2026-10-19T14:30:00.000Z",
    metadataSummary: {
      clientDeviceId: "workstation_w11_hq01",
      osVersion: "Windows 11 Pro",
      appVersion: "1.2.1",
    },
    metadata: {
      clientDeviceId: "workstation_w11_hq01",
      osVersion: "Windows 11 Pro",
      appVersion: "1.2.1",
    },
  },
  {
    id: "aud_02_device_revoked",
    action: "DESKTOP_DEVICE_REVOKED",
    humanAction: "Desktop Device Revoked",
    category: "SECURITY",
    description: "Device dev_07_liam_revoked revoked due to administrative account review.",
    severity: "CRITICAL",
    actor: {
      id: "usr_admin_01",
      name: "Elena Rostova",
      email: "elena.r@edclipse.org",
      role: "HEAD_ADMINISTRATOR",
      branchId: "branch_admin_01",
    },
    targetResource: {
      type: "DesktopDevice",
      id: "dev_07_liam_revoked",
      label: "Media Studio Mac Studio",
    },
    targetUser: {
      id: "usr_content_01",
      name: "Liam O'Connor",
      email: "liam.o@edclipse.org",
      role: "PLATFORM_MANAGER",
    },
    ipAddress: "10.0.***.***",
    device: {
      id: "dev_02_elena_w11",
      name: "Executive Precision 5820",
      platform: "Windows 11 Enterprise",
    },
    timestamp: "2026-10-19T13:15:00.000Z",
    metadataSummary: {
      reason: "Account suspended pending administrative review",
      previousStatus: "ACTIVE",
      newStatus: "REVOKED",
    },
    metadata: {
      reason: "Account suspended pending administrative review",
      previousState: { status: "ACTIVE" },
      newState: { status: "REVOKED" },
    },
  },
  {
    id: "aud_03_role_override",
    action: "STAFF_OVERRIDE_UPDATED",
    humanAction: "Staff Permission Override Updated",
    category: "STAFF",
    description: "Granted commerce.payments.refund override to Tariq Mansoor.",
    severity: "WARN",
    actor: {
      id: "usr_admin_01",
      name: "Elena Rostova",
      email: "elena.r@edclipse.org",
      role: "HEAD_ADMINISTRATOR",
      branchId: "branch_admin_01",
    },
    targetResource: {
      type: "User",
      id: "usr_billing_01",
      label: "Tariq Mansoor",
    },
    targetUser: {
      id: "usr_billing_01",
      name: "Tariq Mansoor",
      email: "tariq.m@edclipse.org",
      role: "BILLING_ADMIN",
    },
    ipAddress: "10.0.***.***",
    device: null,
    timestamp: "2026-10-19T11:45:00.000Z",
    metadataSummary: {
      capability: "commerce.payments.refund",
      effect: "GRANT",
      reason: "Urgent dispute resolution escalation coverage",
    },
    metadata: {
      capability: "commerce.payments.refund",
      previousState: { effect: "DEFAULT_DENIED" },
      newState: { effect: "EXPLICIT_GRANT" },
      reason: "Urgent dispute resolution escalation coverage",
    },
  },
  {
    id: "aud_04_payment_verified",
    action: "PAYMENT_VERIFIED",
    humanAction: "Bank Wire Transfer Payment Verified",
    category: "BILLING",
    description: "Wire transfer payment ORD-2026-9812 verified for $249.00 USD.",
    severity: "INFO",
    actor: {
      id: "usr_billing_01",
      name: "Tariq Mansoor",
      email: "tariq.m@edclipse.org",
      role: "BILLING_ADMIN",
      branchId: "branch_finance_01",
    },
    targetResource: {
      type: "PaymentOrder",
      id: "ORD-2026-9812",
      label: "Order #ORD-2026-9812",
    },
    targetUser: {
      id: "usr_student_88",
      name: "Farhan Ali",
      email: "f***@gmail.com",
      role: "STUDENT",
      pricingRegion: "PK",
    },
    ipAddress: "172.16.***.***",
    device: null,
    timestamp: "2026-10-19T10:20:00.000Z",
    metadataSummary: {
      amountMinor: 24900,
      currency: "USD",
      paymentMethod: "WIRE_TRANSFER",
    },
    metadata: {
      amountMinor: 24900,
      currency: "USD",
      previousState: { status: "AWAITING_VERIFICATION" },
      newState: { status: "VERIFIED" },
    },
  },
  {
    id: "aud_05_ticket_escalated",
    action: "ESCALATE",
    humanAction: "Support Ticket Escalated",
    category: "SUPPORT",
    description: "Support ticket #TK-8419 escalated to Specialist Lead.",
    severity: "WARN",
    actor: {
      id: "usr_support_01",
      name: "Sara Chen",
      email: "sara.c@edclipse.org",
      role: "SUPPORT_AGENT",
      branchId: "branch_support_01",
    },
    targetResource: {
      type: "SupportTicket",
      id: "TK-8419",
      label: "Ticket #TK-8419",
    },
    targetUser: {
      id: "usr_student_92",
      name: "Zainab Malik",
      email: "z***@outlook.com",
      role: "STUDENT",
    },
    ipAddress: "192.168.***.***",
    device: null,
    timestamp: "2026-10-19T09:05:00.000Z",
    metadataSummary: {
      ticketId: "TK-8419",
      priority: "CRITICAL",
      reason: "Account locked after billing chargeback inquiry",
    },
    metadata: {
      ticketId: "TK-8419",
      previousState: { priority: "HIGH", assignedTo: "Sara Chen" },
      newState: { priority: "CRITICAL", assignedTo: "Specialist Lead" },
    },
  },
  {
    id: "aud_06_killswitch_check",
    action: "SET_GLOBAL",
    humanAction: "Global Platform Setting Updated",
    category: "SYSTEM",
    description: "Maintenance mode dry-run configuration toggled.",
    severity: "INFO",
    actor: {
      id: "usr_founder_01",
      name: "Omar Founder",
      email: "omar@edclipse.org",
      role: "FOUNDER",
    },
    targetResource: {
      type: "SiteSetting",
      id: "setting_maint_check",
      label: "Setting maintenance_dry_run",
    },
    targetUser: null,
    ipAddress: "192.168.***.***",
    device: null,
    timestamp: "2026-10-18T18:00:00.000Z",
    metadataSummary: {
      settingKey: "maintenance_dry_run",
      previousValue: "false",
      newValue: "true",
    },
    metadata: {
      settingKey: "maintenance_dry_run",
      previousState: { value: "false" },
      newState: { value: "true" },
    },
  },
];

export const MOCK_AUDIT_LOG_DETAILS: Record<string, AuditLogDetailDTO> = {
  aud_01_sso_redeemed: {
    ...MOCK_AUDIT_LOG_ITEMS[0],
    previousState: null,
    newState: { status: "ACTIVE", tokenExpiresIn: 900 },
    userAgent: "EdclipseDesktop/1.2.1 (Windows NT 10.0; Win64; x64)",
    rawMetadata: {
      clientDeviceId: "workstation_w11_hq01",
      osVersion: "Windows 11 Pro",
      appVersion: "1.2.1",
      bridgeTicketHash: "[REDACTED]",
    },
  },
  aud_02_device_revoked: {
    ...MOCK_AUDIT_LOG_ITEMS[1],
    previousState: { status: "ACTIVE", refreshTokenActive: true },
    newState: { status: "REVOKED", revokedAt: "2026-10-19T13:15:00.000Z" },
    userAgent: "EdclipseDesktop/1.2.1 (Windows NT 10.0; Win64; x64)",
    rawMetadata: {
      targetDeviceId: "dev_07_liam_revoked",
      reason: "Account suspended pending administrative review",
      previousState: { status: "ACTIVE" },
      newState: { status: "REVOKED" },
    },
  },
  aud_03_role_override: {
    ...MOCK_AUDIT_LOG_ITEMS[2],
    previousState: { effect: "DEFAULT_DENIED" },
    newState: { effect: "EXPLICIT_GRANT" },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/129.0",
    rawMetadata: {
      capability: "commerce.payments.refund",
      previousState: { effect: "DEFAULT_DENIED" },
      newState: { effect: "EXPLICIT_GRANT" },
      reason: "Urgent dispute resolution escalation coverage",
    },
  },
  aud_04_payment_verified: {
    ...MOCK_AUDIT_LOG_ITEMS[3],
    previousState: { status: "AWAITING_VERIFICATION", verifiedAt: null },
    newState: { status: "VERIFIED", verifiedAt: "2026-10-19T10:20:00.000Z" },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/129.0",
    rawMetadata: {
      amountMinor: 24900,
      currency: "USD",
      previousState: { status: "AWAITING_VERIFICATION" },
      newState: { status: "VERIFIED" },
    },
  },
  aud_05_ticket_escalated: {
    ...MOCK_AUDIT_LOG_ITEMS[4],
    previousState: { priority: "HIGH", assignedTo: "Sara Chen" },
    newState: { priority: "CRITICAL", assignedTo: "Specialist Lead" },
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/129.0",
    rawMetadata: {
      ticketId: "TK-8419",
      previousState: { priority: "HIGH", assignedTo: "Sara Chen" },
      newState: { priority: "CRITICAL", assignedTo: "Specialist Lead" },
    },
  },
  aud_06_killswitch_check: {
    ...MOCK_AUDIT_LOG_ITEMS[5],
    previousState: { value: "false" },
    newState: { value: "true" },
    userAgent: "EdclipseDesktop/1.2.1 (Windows NT 10.0; Win64; x64)",
    rawMetadata: {
      settingKey: "maintenance_dry_run",
      previousState: { value: "false" },
      newState: { value: "true" },
    },
  },
};

// ============================================================================
// API CLIENT IMPLEMENTATIONS
// ============================================================================

export interface DesktopAuditRequestOptions {
  signal?: AbortSignal;
  onSessionUpdate?: (newSession: DesktopSession) => void;
}

/**
 * Queries authoritative security audit logs with filtering and pagination.
 */
export async function fetchDesktopAuditLogs(
  session: DesktopSession,
  filterParams?: AuditLogFilterParams,
  options: DesktopAuditRequestOptions = {}
): Promise<DesktopAuditLogsResponse> {
  const isMock = Boolean(session.isSimulated || session.user.id.startsWith("sim_"));

  if (isMock) {
    let items = [...MOCK_AUDIT_LOG_ITEMS];

    if (filterParams?.category && filterParams.category !== "ALL") {
      items = items.filter((item) => item.category === filterParams.category);
    }
    if (filterParams?.action && filterParams.action !== "ALL") {
      items = items.filter((item) => item.action === filterParams.action);
    }
    if (filterParams?.actorId) {
      items = items.filter((item) => item.actor?.id === filterParams.actorId);
    }
    if (filterParams?.severity && filterParams.severity !== "ALL") {
      items = items.filter((item) => item.severity === filterParams.severity);
    }
    if (filterParams?.search) {
      const q = filterParams.search.toLowerCase();
      items = items.filter(
        (item) =>
          item.action.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.actor?.name.toLowerCase().includes(q) ||
          item.actor?.email?.toLowerCase().includes(q) ||
          item.targetResource?.label?.toLowerCase().includes(q)
      );
    }

    const page = Math.max(1, filterParams?.page || 1);
    const limit = Math.max(1, filterParams?.limit || 20);
    const total = items.length;
    const paginatedItems = items.slice((page - 1) * limit, page * limit);

    return {
      success: true,
      items: paginatedItems,
      categoryCounts: {
        ALL: MOCK_AUDIT_LOG_ITEMS.length,
        SECURITY: MOCK_AUDIT_LOG_ITEMS.filter((i) => i.category === "SECURITY").length,
        STAFF: MOCK_AUDIT_LOG_ITEMS.filter((i) => i.category === "STAFF").length,
        BILLING: MOCK_AUDIT_LOG_ITEMS.filter((i) => i.category === "BILLING").length,
        USERS: MOCK_AUDIT_LOG_ITEMS.filter((i) => i.category === "USERS").length,
        SUPPORT: MOCK_AUDIT_LOG_ITEMS.filter((i) => i.category === "SUPPORT").length,
        SYSTEM: MOCK_AUDIT_LOG_ITEMS.filter((i) => i.category === "SYSTEM").length,
        MEMBERSHIP: 0,
        COURSES: 0,
      },
      actors: [
        { id: "usr_founder_01", name: "Omar Founder", email: "omar@edclipse.org", role: "FOUNDER" },
        { id: "usr_admin_01", name: "Elena Rostova", email: "elena.r@edclipse.org", role: "HEAD_ADMINISTRATOR" },
        { id: "usr_billing_01", name: "Tariq Mansoor", email: "tariq.m@edclipse.org", role: "BILLING_ADMIN" },
        { id: "usr_support_01", name: "Sara Chen", email: "sara.c@edclipse.org", role: "SUPPORT_AGENT" },
      ],
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  // Construct query URL
  const serverUrl = getServerUrl();
  const url = new URL("/api/desktop/admin/audit-logs", serverUrl);
  if (filterParams?.page) url.searchParams.set("page", String(filterParams.page));
  if (filterParams?.limit) url.searchParams.set("limit", String(filterParams.limit));
  if (filterParams?.category) url.searchParams.set("category", filterParams.category);
  if (filterParams?.action) url.searchParams.set("action", filterParams.action);
  if (filterParams?.actorId) url.searchParams.set("actorId", filterParams.actorId);
  if (filterParams?.targetId) url.searchParams.set("targetId", filterParams.targetId);
  if (filterParams?.startDate) url.searchParams.set("startDate", filterParams.startDate);
  if (filterParams?.endDate) url.searchParams.set("endDate", filterParams.endDate);
  if (filterParams?.search) url.searchParams.set("search", filterParams.search);
  if (filterParams?.severity) url.searchParams.set("severity", filterParams.severity);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    "Content-Type": "application/json",
  };

  let response: HttpResponse<DesktopAuditLogsResponse>;
  try {
    response = await desktopFetch(url.toString(), {
      method: "GET",
      headers,
      signal: options.signal,
    });
  } catch (netErr: any) {
    if (netErr.name === "AbortError" || netErr.message === "REQUEST_ABORTED") {
      throw netErr;
    }
    throw new AuditApiError(
      `Failed to connect to Edclipse server at ${serverUrl}.`,
      0,
      "NETWORK_ERROR"
    );
  }

  // Handle 401 Unauthorized
  if (response.status === 401) {
    const errData: any = response.data && typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Unauthorized.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new AuditDeviceRevokedError(errMsg || "This desktop device has been remotely revoked.");
    }
    if (errCode === "STAFF_REVOKED" || errMsg.includes("STAFF_REVOKED")) {
      await clearSecureSession();
      throw new AuditStaffRevokedError("Your staff account standing has been revoked.");
    }

    // Token refresh attempt
    let refreshed: DesktopSession;
    try {
      refreshed = await refreshDesktopSession(session);
      if (options.onSessionUpdate) {
        options.onSessionUpdate(refreshed);
      }
    } catch (refreshErr: any) {
      if (
        refreshErr instanceof AuditDeviceRevokedError ||
        refreshErr.message?.includes("DEVICE_REVOKED")
      ) {
        await clearSecureSession();
        throw new AuditDeviceRevokedError();
      }
      if (refreshErr?.message === "SESSION_REFRESH_CANCELLED") {
        throw refreshErr;
      }
      const status = refreshErr?.status;
      if (status !== 401 && status !== 403) {
        throw new AuditApiError(
          "Unable to renew desktop session. Check connectivity and retry.",
          status || 0,
          "NETWORK_ERROR"
        );
      }
      await clearSecureSession();
      throw new AuditSessionExpiredError();
    }

    // Retry once with new token
    headers.Authorization = `Bearer ${refreshed.accessToken}`;
    try {
      response = await desktopFetch(url.toString(), {
        method: "GET",
        headers,
        signal: options.signal,
      });
    } catch (netErr: any) {
      if (netErr.name === "AbortError" || netErr.message === "REQUEST_ABORTED") {
        throw netErr;
      }
      throw new AuditApiError(
        `Failed to connect to Edclipse server at ${serverUrl}.`,
        0,
        "NETWORK_ERROR"
      );
    }

    if (response.status === 401) {
      const retryErrData: any = response.data && typeof response.data === "object" ? response.data : {};
      const retryErrCode = typeof retryErrData.error === "string" ? retryErrData.error : "";
      const retryErrMsg = typeof retryErrData.message === "string" ? retryErrData.message : "Unauthorized.";
      if (retryErrCode === "DEVICE_REVOKED" || retryErrMsg.includes("DEVICE_REVOKED")) {
        await clearSecureSession();
        throw new AuditDeviceRevokedError(retryErrMsg || "This desktop device has been remotely revoked.");
      }
      if (retryErrCode === "STAFF_REVOKED" || retryErrMsg.includes("STAFF_REVOKED")) {
        await clearSecureSession();
        throw new AuditStaffRevokedError("Your staff account standing has been revoked.");
      }
      await clearSecureSession();
      throw new AuditSessionExpiredError();
    }
  }

  // Handle 403 Forbidden
  if (response.status === 403) {
    const errData: any = response.data && typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Forbidden.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new AuditDeviceRevokedError(errMsg);
    }

    if (errCode === "STAFF_REVOKED" || errMsg.includes("STAFF_REVOKED")) {
      await clearSecureSession();
      throw new AuditStaffRevokedError("Your staff account standing has been revoked.");
    }

    const matchCap = errCode.match(/^INSUFFICIENT_CAPABILITY:(.+)$/);
    const requiredCap = (errData as any).requiredCapability || (matchCap ? matchCap[1] : "security.audit.view");
    throw new AuditPermissionDeniedError(requiredCap, errMsg);
  }

  // Handle Server Errors
  if (response.status >= 500) {
    const errData: any = response.data && typeof response.data === "object" ? response.data : {};
    const errMsg = typeof errData.message === "string" ? errData.message : "Internal server error querying audit logs.";
    throw new AuditApiError(errMsg, response.status, "INTERNAL_ERROR");
  }

  if (response.status !== 200 || !response.data) {
    throw new AuditApiError("Unexpected response querying audit logs.", response.status);
  }

  return response.data;
}

/**
 * Retrieves forensic details and state diff for a single audit event.
 */
export async function fetchDesktopAuditLogDetail(
  session: DesktopSession,
  logId: string,
  options: DesktopAuditRequestOptions = {}
): Promise<DesktopAuditLogDetailResponse> {
  const isMock = Boolean(session.isSimulated || session.user.id.startsWith("sim_"));

  if (isMock) {
    const log = MOCK_AUDIT_LOG_DETAILS[logId];
    if (!log) {
      throw new AuditApiError(`Audit log entry "${logId}" not found.`, 404, "NOT_FOUND");
    }
    return {
      success: true,
      log,
    };
  }

  const serverUrl = getServerUrl();
  const url = new URL(
    `/api/desktop/admin/audit-logs/${encodeURIComponent(logId)}`,
    serverUrl
  ).toString();

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    "Content-Type": "application/json",
  };

  let response: HttpResponse<DesktopAuditLogDetailResponse>;
  try {
    response = await desktopFetch(url, {
      method: "GET",
      headers,
      signal: options.signal,
    });
  } catch (netErr: any) {
    if (netErr.name === "AbortError" || netErr.message === "REQUEST_ABORTED") {
      throw netErr;
    }
    throw new AuditApiError(
      `Failed to connect to Edclipse server at ${serverUrl}.`,
      0,
      "NETWORK_ERROR"
    );
  }

  // Handle 401 Unauthorized
  if (response.status === 401) {
    const errData: any = response.data && typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Unauthorized.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new AuditDeviceRevokedError(errMsg || "This desktop device has been remotely revoked.");
    }
    if (errCode === "STAFF_REVOKED" || errMsg.includes("STAFF_REVOKED")) {
      await clearSecureSession();
      throw new AuditStaffRevokedError("Your staff account standing has been revoked.");
    }

    // Refresh token
    let refreshed: DesktopSession;
    try {
      refreshed = await refreshDesktopSession(session);
      if (options.onSessionUpdate) {
        options.onSessionUpdate(refreshed);
      }
    } catch (refreshErr: any) {
      if (
        refreshErr instanceof AuditDeviceRevokedError ||
        refreshErr.message?.includes("DEVICE_REVOKED")
      ) {
        await clearSecureSession();
        throw new AuditDeviceRevokedError();
      }
      if (refreshErr?.message === "SESSION_REFRESH_CANCELLED") {
        throw refreshErr;
      }
      const status = refreshErr?.status;
      if (status !== 401 && status !== 403) {
        throw new AuditApiError(
          "Unable to renew desktop session. Check connectivity and retry.",
          status || 0,
          "NETWORK_ERROR"
        );
      }
      await clearSecureSession();
      throw new AuditSessionExpiredError();
    }

    // Retry once
    headers.Authorization = `Bearer ${refreshed.accessToken}`;
    try {
      response = await desktopFetch(url, {
        method: "GET",
        headers,
        signal: options.signal,
      });
    } catch (netErr: any) {
      if (netErr.name === "AbortError" || netErr.message === "REQUEST_ABORTED") {
        throw netErr;
      }
      throw new AuditApiError(
        `Failed to connect to Edclipse server at ${serverUrl}.`,
        0,
        "NETWORK_ERROR"
      );
    }

    if (response.status === 401) {
      const retryErrData: any = response.data && typeof response.data === "object" ? response.data : {};
      const retryErrCode = typeof retryErrData.error === "string" ? retryErrData.error : "";
      const retryErrMsg = typeof retryErrData.message === "string" ? retryErrData.message : "Unauthorized.";
      if (retryErrCode === "DEVICE_REVOKED" || retryErrMsg.includes("DEVICE_REVOKED")) {
        await clearSecureSession();
        throw new AuditDeviceRevokedError(retryErrMsg || "This desktop device has been remotely revoked.");
      }
      if (retryErrCode === "STAFF_REVOKED" || retryErrMsg.includes("STAFF_REVOKED")) {
        await clearSecureSession();
        throw new AuditStaffRevokedError("Your staff account standing has been revoked.");
      }
      await clearSecureSession();
      throw new AuditSessionExpiredError();
    }
  }

  // Handle 404 Not Found
  if (response.status === 404) {
    const errData: any = response.data && typeof response.data === "object" ? response.data : {};
    const errMsg = typeof errData.message === "string" ? errData.message : "Audit log entry not found.";
    throw new AuditApiError(errMsg, 404, "NOT_FOUND");
  }

  // Handle 403 Forbidden
  if (response.status === 403) {
    const errData: any = response.data && typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Forbidden.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new AuditDeviceRevokedError(errMsg);
    }

    if (errCode === "STAFF_REVOKED" || errMsg.includes("STAFF_REVOKED")) {
      await clearSecureSession();
      throw new AuditStaffRevokedError("Your staff account standing has been revoked.");
    }

    const matchCap = errCode.match(/^INSUFFICIENT_CAPABILITY:(.+)$/);
    const requiredCap = (errData as any).requiredCapability || (matchCap ? matchCap[1] : "security.audit.view");
    throw new AuditPermissionDeniedError(requiredCap, errMsg);
  }

  // Handle 500
  if (response.status >= 500) {
    const errData: any = response.data && typeof response.data === "object" ? response.data : {};
    const errMsg = typeof errData.message === "string" ? errData.message : "Internal server error retrieving audit log detail.";
    throw new AuditApiError(errMsg, response.status, "INTERNAL_ERROR");
  }

  if (response.status !== 200 || !response.data) {
    throw new AuditApiError("Unexpected response retrieving audit log detail.", response.status);
  }

  return response.data;
}
