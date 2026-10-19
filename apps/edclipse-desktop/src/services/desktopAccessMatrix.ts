/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — ACCESS MATRIX & DEVICE MANAGER API SERVICE (PHASE 2.6)
 * ============================================================================
 *
 * Implements server-authoritative communication with /api/desktop/admin/access-matrix/*
 *
 * Features:
 * - Read-only staff directory query with role/branch/search filtering
 * - Detailed staff access profile & 4.0 capability matrix evaluation
 * - Remote trusted device inventory inspection with field-level privacy masking
 * - Automatic token renewal and remote revocation handling
 * - Simulated fallback mode for offline and hermetic testing suites
 */

import {
  DesktopSession,
  DesktopStaffDirectoryResponse,
  DesktopStaffDetailResponse,
  DesktopDevicesResponse,
  StaffDirectoryFilterParams,
  DesktopDevicesFilterParams,
  StaffDirectoryItemDTO,
  StaffAccessProfileDTO,
  DesktopDeviceItemDTO,
  EffectiveCapabilityItemDTO,
} from "../types";
import { refreshDesktopSession, clearSecureSession } from "./desktopAuth";
import { getServerUrl } from "./desktopEnvironment";
import { desktopFetch, HttpResponse } from "./desktopHttp";

// Custom Error Classes
export class AccessMatrixApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
    this.name = "AccessMatrixApiError";
  }
}

export class AccessMatrixPermissionDeniedError extends AccessMatrixApiError {
  constructor(public capability: string, message?: string) {
    super(
      message || `Insufficient authority: required capability "${capability}" is not granted.`,
      403,
      `INSUFFICIENT_CAPABILITY:${capability}`
    );
    this.name = "AccessMatrixPermissionDeniedError";
  }
}

export class AccessMatrixDeviceRevokedError extends AccessMatrixApiError {
  constructor(message?: string) {
    super(
      message || "Device trust has been revoked by platform security. Desktop session terminated.",
      403,
      "DEVICE_REVOKED"
    );
    this.name = "AccessMatrixDeviceRevokedError";
  }
}

export class AccessMatrixSessionExpiredError extends AccessMatrixApiError {
  constructor(message?: string) {
    super(
      message || "Desktop staff session has expired. Please re-authenticate.",
      401,
      "SESSION_EXPIRED"
    );
    this.name = "AccessMatrixSessionExpiredError";
  }
}

// ============================================================================
// SIMULATED MOCK DATA (Hermetic / Offline Fallbacks)
// ============================================================================

const MOCK_STAFF_DIRECTORY: StaffDirectoryItemDTO[] = [
  {
    id: "usr_founder_01",
    name: "Dr. Alexander Wright",
    email: "founder@edclipse.org",
    role: "FOUNDER",
    staffRole: { id: "role_founder", code: "FOUNDER", name: "Platform Founder" },
    staffBranch: { id: "branch_exec", code: "EXECUTIVE", name: "Executive Directorate" },
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    isPlatformOwner: true,
    mfaEnabled: true,
    overridesCount: 0,
    activeTemporaryGrantsCount: 0,
    deviceCount: 2,
    activeDeviceCount: 2,
    lastLoginAt: "2026-10-19T14:30:00.000Z",
    createdAt: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "usr_superadmin_01",
    name: "Elena Rostova",
    email: "elena.r@edclipse.org",
    role: "SUPER_ADMIN",
    staffRole: { id: "role_superadmin", code: "SUPER_ADMIN", name: "Super Administrator" },
    staffBranch: { id: "branch_sec", code: "SECURITY", name: "Security & Operations" },
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    isPlatformOwner: false,
    mfaEnabled: true,
    overridesCount: 1,
    activeTemporaryGrantsCount: 1,
    deviceCount: 1,
    activeDeviceCount: 1,
    lastLoginAt: "2026-10-19T15:10:00.000Z",
    createdAt: "2026-02-15T08:00:00.000Z",
  },
  {
    id: "usr_billing_01",
    name: "Marcus Vance",
    email: "marcus.v@edclipse.org",
    role: "BILLING_ADMIN",
    staffRole: { id: "role_billing", code: "BILLING_ADMIN", name: "Billing Administrator" },
    staffBranch: { id: "branch_finance", code: "FINANCE", name: "Treasury & Finance" },
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    isPlatformOwner: false,
    mfaEnabled: true,
    overridesCount: 2,
    activeTemporaryGrantsCount: 0,
    deviceCount: 1,
    activeDeviceCount: 1,
    lastLoginAt: "2026-10-19T11:45:00.000Z",
    createdAt: "2026-03-20T10:00:00.000Z",
  },
  {
    id: "usr_support_01",
    name: "Sara Chen",
    email: "sara.c@edclipse.org",
    role: "SUPPORT_AGENT",
    staffRole: { id: "role_support", code: "SUPPORT_AGENT", name: "Tier 2 Support Agent" },
    staffBranch: { id: "branch_support", code: "SUPPORT", name: "Student Support" },
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    isPlatformOwner: false,
    mfaEnabled: false,
    overridesCount: 0,
    activeTemporaryGrantsCount: 1,
    deviceCount: 2,
    activeDeviceCount: 1,
    lastLoginAt: "2026-10-19T09:20:00.000Z",
    createdAt: "2026-04-10T12:00:00.000Z",
  },
  {
    id: "usr_content_01",
    name: "Liam O'Connor",
    email: "liam.o@edclipse.org",
    role: "PLATFORM_MANAGER",
    staffRole: { id: "role_manager", code: "PLATFORM_MANAGER", name: "Curriculum Manager" },
    staffBranch: { id: "branch_content", code: "CONTENT", name: "Curriculum & Media" },
    status: "ACTIVE",
    staffStatus: "SUSPENDED",
    isPlatformOwner: false,
    mfaEnabled: true,
    overridesCount: 0,
    activeTemporaryGrantsCount: 0,
    deviceCount: 1,
    activeDeviceCount: 0,
    lastLoginAt: "2026-10-12T16:00:00.000Z",
    createdAt: "2026-05-01T09:00:00.000Z",
  },
];

const MOCK_DEVICES: DesktopDeviceItemDTO[] = [
  {
    id: "dev_01_founder",
    userId: "usr_founder_01",
    userName: "Dr. Alexander Wright",
    userEmail: "founder@edclipse.org",
    userRole: "FOUNDER",
    clientDeviceId: "workstation_primary_01",
    deviceLabel: "Founder Workstation Pro (Windows 11)",
    osVersion: "Windows 11 Pro 24H2",
    appVersion: "1.2.1",
    ipAddress: "[REDACTED]",
    status: "ACTIVE",
    lastSeenAt: "2026-10-19T16:30:00.000Z",
    createdAt: "2026-01-05T10:00:00.000Z",
    revokedAt: null,
    revokedReason: null,
  },
  {
    id: "dev_02_founder",
    userId: "usr_founder_01",
    userName: "Dr. Alexander Wright",
    userEmail: "founder@edclipse.org",
    userRole: "FOUNDER",
    clientDeviceId: "laptop_travel_02",
    deviceLabel: "Founder ThinkPad X1 Carbon",
    osVersion: "Windows 11 Pro",
    appVersion: "1.2.1",
    ipAddress: "[REDACTED]",
    status: "ACTIVE",
    lastSeenAt: "2026-10-18T20:15:00.000Z",
    createdAt: "2026-03-12T14:00:00.000Z",
    revokedAt: null,
    revokedReason: null,
  },
  {
    id: "dev_03_elena",
    userId: "usr_superadmin_01",
    userName: "Elena Rostova",
    userEmail: "elena.r@edclipse.org",
    userRole: "SUPER_ADMIN",
    clientDeviceId: "ops_desktop_01",
    deviceLabel: "SecOps Primary Terminal",
    osVersion: "Windows 11 Enterprise",
    appVersion: "1.2.1",
    ipAddress: "[REDACTED]",
    status: "ACTIVE",
    lastSeenAt: "2026-10-19T15:10:00.000Z",
    createdAt: "2026-02-15T09:30:00.000Z",
    revokedAt: null,
    revokedReason: null,
  },
  {
    id: "dev_04_marcus",
    userId: "usr_billing_01",
    userName: "Marcus Vance",
    userEmail: "marcus.v@edclipse.org",
    userRole: "BILLING_ADMIN",
    clientDeviceId: "finance_laptop_01",
    deviceLabel: "Treasury XPS 15",
    osVersion: "Windows 11 Pro",
    appVersion: "1.2.1",
    ipAddress: "[REDACTED]",
    status: "ACTIVE",
    lastSeenAt: "2026-10-19T11:45:00.000Z",
    createdAt: "2026-03-20T11:00:00.000Z",
    revokedAt: null,
    revokedReason: null,
  },
  {
    id: "dev_05_sara_active",
    userId: "usr_support_01",
    userName: "Sara Chen",
    userEmail: "sara.c@edclipse.org",
    userRole: "SUPPORT_AGENT",
    clientDeviceId: "support_desk_22",
    deviceLabel: "Support Workstation 22",
    osVersion: "Windows 10 Enterprise",
    appVersion: "1.2.1",
    ipAddress: "[REDACTED]",
    status: "ACTIVE",
    lastSeenAt: "2026-10-19T09:20:00.000Z",
    createdAt: "2026-04-10T12:30:00.000Z",
    revokedAt: null,
    revokedReason: null,
  },
  {
    id: "dev_06_sara_revoked",
    userId: "usr_support_01",
    userName: "Sara Chen",
    userEmail: "sara.c@edclipse.org",
    userRole: "SUPPORT_AGENT",
    clientDeviceId: "support_home_laptop",
    deviceLabel: "Personal Laptop (Home)",
    osVersion: "Windows 10 Home",
    appVersion: "1.1.8",
    ipAddress: "[REDACTED]",
    status: "REVOKED",
    lastSeenAt: "2026-08-01T17:00:00.000Z",
    createdAt: "2026-05-15T09:00:00.000Z",
    revokedAt: "2026-08-01T17:05:00.000Z",
    revokedReason: "Replaced with company-issued hardware",
  },
  {
    id: "dev_07_liam_revoked",
    userId: "usr_content_01",
    userName: "Liam O'Connor",
    userEmail: "liam.o@edclipse.org",
    userRole: "PLATFORM_MANAGER",
    clientDeviceId: "content_macbook_01",
    deviceLabel: "Media Studio Mac Studio",
    osVersion: "macOS Sequoia",
    appVersion: "1.2.0",
    ipAddress: "[REDACTED]",
    status: "REVOKED",
    lastSeenAt: "2026-10-12T16:00:00.000Z",
    createdAt: "2026-05-01T10:00:00.000Z",
    revokedAt: "2026-10-12T16:30:00.000Z",
    revokedReason: "Account suspended pending administrative review",
  },
];

function buildMockCapabilityItems(userRole: string): EffectiveCapabilityItemDTO[] {
  const isSuper = userRole === "SUPER_ADMIN" || userRole === "FOUNDER";
  const isBilling = userRole === "BILLING_ADMIN";
  const isSupport = userRole === "SUPPORT_AGENT";

  return [
    {
      id: "console.dashboard.view",
      name: "Platform Dashboard Access",
      description: "Access the unified administrative telemetry overview.",
      section: "Console",
      page: "Dashboard",
      type: "ENTRY",
      sensitivity: "STANDARD",
      presentationPolicy: "AVAILABLE",
      allowed: true,
      presentation: "AVAILABLE",
      reason: isSuper ? "FOUNDER_ABSOLUTE_AUTHORITY" : "ROLE_DEFAULT",
      explanation: "Granted by canonical role baseline.",
      roleDefaultAllowed: true,
      individualOverride: "DEFAULT",
      temporaryActive: false,
      isCeilingRestricted: false,
      dependencies: [],
    },
    {
      id: "commerce.payments.view",
      name: "Payments & Ledger Inspection",
      description: "View financial payment records, invoices, and settlement queues.",
      section: "Commerce",
      page: "Payments",
      type: "VIEW",
      sensitivity: "SENSITIVE",
      presentationPolicy: "AVAILABLE",
      allowed: isSuper || isBilling,
      presentation: isSuper || isBilling ? "AVAILABLE" : "LOCKED",
      reason: isSuper
        ? "FOUNDER_ABSOLUTE_AUTHORITY"
        : isBilling
        ? "ROLE_DEFAULT"
        : "DEFAULT_DENIED",
      explanation: isSuper || isBilling
        ? "Granted by role baseline."
        : "Requires billing admin authorization.",
      roleDefaultAllowed: isSuper || isBilling,
      individualOverride: "DEFAULT",
      temporaryActive: false,
      isCeilingRestricted: false,
      dependencies: ["console.dashboard.view"],
    },
    {
      id: "support.ticket.view",
      name: "Support Desk Queue Access",
      description: "Inspect customer tickets and student support conversations.",
      section: "Support",
      page: "Desk",
      type: "VIEW",
      sensitivity: "STANDARD",
      presentationPolicy: "AVAILABLE",
      allowed: isSuper || isSupport,
      presentation: isSuper || isSupport ? "AVAILABLE" : "LOCKED",
      reason: isSuper
        ? "FOUNDER_ABSOLUTE_AUTHORITY"
        : isSupport
        ? "ROLE_DEFAULT"
        : "DEFAULT_DENIED",
      explanation: isSuper || isSupport
        ? "Granted by role baseline."
        : "Requires support agent authorization.",
      roleDefaultAllowed: isSuper || isSupport,
      individualOverride: "DEFAULT",
      temporaryActive: false,
      isCeilingRestricted: false,
      dependencies: ["console.dashboard.view"],
    },
    {
      id: "staff.roster.view",
      name: "Staff Roster Inspection",
      description: "Inspect active staff accounts, roles, and device posture.",
      section: "Staff",
      page: "Access Matrix",
      type: "VIEW",
      sensitivity: "SENSITIVE",
      presentationPolicy: "AVAILABLE",
      allowed: isSuper,
      presentation: isSuper ? "AVAILABLE" : "LOCKED",
      reason: isSuper ? "FOUNDER_ABSOLUTE_AUTHORITY" : "DEFAULT_DENIED",
      explanation: isSuper
        ? "Full administrative authority."
        : "Requires staff administration role.",
      roleDefaultAllowed: isSuper,
      individualOverride: "DEFAULT",
      temporaryActive: false,
      isCeilingRestricted: false,
      dependencies: ["console.dashboard.view"],
    },
    {
      id: "security.audit.view",
      name: "Security Audit Log Inspection",
      description: "Inspect immutable security audit event timeline.",
      section: "Security",
      page: "Audit Logs",
      type: "VIEW",
      sensitivity: "HIGH_RISK",
      presentationPolicy: "AVAILABLE",
      allowed: isSuper,
      presentation: isSuper ? "AVAILABLE" : "LOCKED",
      reason: isSuper ? "FOUNDER_ABSOLUTE_AUTHORITY" : "DEFAULT_DENIED",
      explanation: isSuper
        ? "Full administrative authority."
        : "Requires high-risk security capability.",
      roleDefaultAllowed: isSuper,
      individualOverride: "DEFAULT",
      temporaryActive: false,
      isCeilingRestricted: false,
      dependencies: ["console.dashboard.view"],
    },
  ];
}

// ============================================================================
// HTTP DISPATCH WRAPPER WITH REAUTH & ERROR PARSING
// ============================================================================

interface RequestOptions {
  signal?: AbortSignal;
  onSessionUpdate?: (newSession: DesktopSession) => void;
}

async function requestAccessMatrixApi<T>(
  session: DesktopSession | null,
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const isSimulated = Boolean(session?.isSimulated);
  const serverUrl = getServerUrl();

  // If running in simulated mode, bypass network and return simulated responses
  if (isSimulated) {
    return handleSimulatedRequest<T>(path);
  }

  if (!session?.accessToken) {
    throw new AccessMatrixSessionExpiredError();
  }

  const url = `${serverUrl}${path}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  let response: HttpResponse;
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
    throw new AccessMatrixApiError(
      `Failed to connect to Edclipse server at ${serverUrl}.`,
      0,
      "NETWORK_ERROR"
    );
  }

  // 1. Handle 401 Unauthorized (Expired token or revoked device)
  if (response.status === 401) {
    const errData = response.data && typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Unauthorized.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new AccessMatrixDeviceRevokedError(errMsg || "This desktop device has been remotely revoked.");
    }
    if (errCode === "STAFF_REVOKED" || errMsg.includes("STAFF_REVOKED")) {
      await clearSecureSession();
      throw new AccessMatrixDeviceRevokedError("Your staff account standing has been revoked.");
    }

    // Attempt token refresh
    let refreshed: DesktopSession;
    try {
      refreshed = await refreshDesktopSession(session);
      if (options.onSessionUpdate) {
        options.onSessionUpdate(refreshed);
      }
    } catch (refreshErr: any) {
      if (
        refreshErr instanceof AccessMatrixDeviceRevokedError ||
        refreshErr.message?.includes("DEVICE_REVOKED")
      ) {
        await clearSecureSession();
        throw new AccessMatrixDeviceRevokedError();
      }
      if (refreshErr?.message === "SESSION_REFRESH_CANCELLED") {
        throw refreshErr;
      }
      const status = refreshErr?.status;
      if (status !== 401 && status !== 403) {
        throw new AccessMatrixApiError(
          "Unable to renew desktop session. Check connectivity and retry.",
          status || 0,
          "NETWORK_ERROR"
        );
      }
      await clearSecureSession();
      throw new AccessMatrixSessionExpiredError();
    }

    // Retry once with new token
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
      throw new AccessMatrixApiError(
        `Failed to connect to Edclipse server at ${serverUrl}.`,
        0,
        "NETWORK_ERROR"
      );
    }

    if (response.status === 401) {
      await clearSecureSession();
      throw new AccessMatrixSessionExpiredError();
    }
  }

  // 2. Handle 403 Forbidden
  if (response.status === 403) {
    const errData = response.data && typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Forbidden.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new AccessMatrixDeviceRevokedError(errMsg);
    }

    const matchCap = errCode.match(/^INSUFFICIENT_CAPABILITY:(.+)$/);
    const requiredCap = errData.requiredCapability || (matchCap ? matchCap[1] : "staff.roster.view");
    throw new AccessMatrixPermissionDeniedError(requiredCap, errMsg);
  }

  if (!response.ok) {
    throw new AccessMatrixApiError(
      response.data?.message || response.data?.error || `Access Matrix server error: HTTP ${response.status}`,
      response.status,
      response.data?.error || response.data?.code
    );
  }

  return response.data as T;
}

function handleSimulatedRequest<T>(path: string): T {
  const urlObj = new URL(path, "http://localhost");
  const pathname = urlObj.pathname;
  const searchParams = urlObj.searchParams;

  if (pathname === "/api/desktop/admin/access-matrix/staff") {
    const search = searchParams.get("search")?.toLowerCase().trim();
    const role = searchParams.get("role");
    const status = searchParams.get("status");

    let filtered = [...MOCK_STAFF_DIRECTORY];
    if (search) {
      filtered = filtered.filter(
        (s) =>
          (s.name && s.name.toLowerCase().includes(search)) ||
          (s.email && s.email.toLowerCase().includes(search))
      );
    }
    if (role && role !== "ALL") {
      filtered = filtered.filter((s) => s.role === role);
    }
    if (status && status !== "ALL") {
      filtered = filtered.filter((s) => s.staffStatus === status);
    }

    const res: DesktopStaffDirectoryResponse = {
      success: true,
      staff: filtered,
      total: filtered.length,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      branches: [
        { code: "EXECUTIVE", name: "Executive Directorate" },
        { code: "SECURITY", name: "Security & Operations" },
        { code: "FINANCE", name: "Treasury & Finance" },
        { code: "SUPPORT", name: "Student Support" },
        { code: "CONTENT", name: "Curriculum & Media" },
      ],
      roles: [
        "FOUNDER",
        "SUPER_ADMIN",
        "BILLING_ADMIN",
        "SUPPORT_AGENT",
        "PLATFORM_MANAGER",
      ],
    };
    return res as unknown as T;
  }

  if (pathname.startsWith("/api/desktop/admin/access-matrix/staff/")) {
    const staffId = pathname.split("/").pop() || "";
    const member = MOCK_STAFF_DIRECTORY.find((s) => s.id === staffId) || MOCK_STAFF_DIRECTORY[0];
    const userDevices = MOCK_DEVICES.filter((d) => d.userId === member.id);
    const capabilityItems = buildMockCapabilityItems(member.role);

    const profile: StaffAccessProfileDTO = {
      user: {
        id: member.id,
        name: member.name,
        email: member.email,
        role: member.role,
        status: member.status,
        staffStatus: member.staffStatus,
        staffRole: member.staffRole,
        staffBranch: member.staffBranch,
        isPlatformOwner: member.isPlatformOwner,
        mfaEnabled: member.mfaEnabled,
        superAdminClaimedAt: member.isPlatformOwner ? "2026-01-01T00:00:00.000Z" : null,
        createdAt: member.createdAt,
        lastLoginAt: member.lastLoginAt,
      },
      overrides: member.overridesCount > 0 ? [
        {
          id: "ovr_01",
          permission: "commerce.payments.refund.execute",
          effect: "ALLOW",
          reason: "Approved by Founder for expedited dispute resolution.",
          createdAt: "2026-03-25T10:00:00.000Z",
        },
      ] : [],
      temporaryGrants: member.activeTemporaryGrantsCount > 0 ? [
        {
          id: "tmp_01",
          capabilityId: "support.ticket.assign_agent",
          reason: "Weekend on-call escalation supervisor duty",
          expiresAt: "2026-10-25T23:59:59.000Z",
          createdAt: "2026-10-18T00:00:00.000Z",
          grantor: { name: "Elena Rostova", email: "elena.r@edclipse.org" },
        },
      ] : [],
      devices: userDevices,
      capabilities: capabilityItems.reduce((acc, c) => {
        acc[c.id] = c.allowed;
        return acc;
      }, {} as Record<string, boolean>),
      capabilityItems,
      summary: {
        totalCapabilities: capabilityItems.length,
        allowedCount: capabilityItems.filter((c) => c.allowed).length,
        lockedCount: capabilityItems.filter((c) => c.presentation === "LOCKED").length,
        hiddenCount: capabilityItems.filter((c) => c.presentation === "HIDDEN").length,
        overridesCount: member.overridesCount,
        temporaryGrantsCount: member.activeTemporaryGrantsCount,
        devicesCount: userDevices.length,
        activeDevicesCount: userDevices.filter((d) => d.status === "ACTIVE").length,
      },
    };

    const res: DesktopStaffDetailResponse = {
      success: true,
      profile,
    };
    return res as unknown as T;
  }

  if (pathname === "/api/desktop/admin/access-matrix/devices") {
    const userId = searchParams.get("userId");
    const status = searchParams.get("status");
    const search = searchParams.get("search")?.toLowerCase().trim();

    let filtered = [...MOCK_DEVICES];
    if (userId) {
      filtered = filtered.filter((d) => d.userId === userId);
    }
    if (status && status !== "ALL") {
      filtered = filtered.filter((d) => d.status === status);
    }
    if (search) {
      filtered = filtered.filter(
        (d) =>
          d.deviceLabel.toLowerCase().includes(search) ||
          (d.userName && d.userName.toLowerCase().includes(search)) ||
          (d.userEmail && d.userEmail.toLowerCase().includes(search)) ||
          d.clientDeviceId.toLowerCase().includes(search)
      );
    }

    const res: DesktopDevicesResponse = {
      success: true,
      devices: filtered,
      total: filtered.length,
      activeCount: filtered.filter((d) => d.status === "ACTIVE").length,
      revokedCount: filtered.filter((d) => d.status === "REVOKED").length,
    };
    return res as unknown as T;
  }

  throw new AccessMatrixApiError(`Unrecognized simulated path: ${path}`, 404, "NOT_FOUND");
}

// ============================================================================
// PUBLIC SERVICE API METHODS
// ============================================================================

/**
 * Fetches paginated staff directory list with search and filter parameters.
 */
export async function fetchStaffDirectory(
  session: DesktopSession | null,
  params: StaffDirectoryFilterParams = {},
  options: RequestOptions = {}
): Promise<DesktopStaffDirectoryResponse> {
  const qs = new URLSearchParams();
  if (params.search) qs.set("search", params.search);
  if (params.role) qs.set("role", params.role);
  if (params.branch) qs.set("branch", params.branch);
  if (params.status) qs.set("status", params.status);
  if (params.page) qs.set("page", String(params.page));
  if (params.pageSize) qs.set("pageSize", String(params.pageSize));

  const path = `/api/desktop/admin/access-matrix/staff${qs.toString() ? `?${qs.toString()}` : ""}`;
  return requestAccessMatrixApi<DesktopStaffDirectoryResponse>(session, path, options);
}

/**
 * Fetches detailed staff profile, canonical RBAC 4.0 evaluation, and registered devices.
 */
export async function fetchStaffDetail(
  session: DesktopSession | null,
  staffId: string,
  options: RequestOptions = {}
): Promise<DesktopStaffDetailResponse> {
  if (!staffId) {
    throw new AccessMatrixApiError("Staff user ID is required.", 400, "INVALID_PARAMETERS");
  }
  const path = `/api/desktop/admin/access-matrix/staff/${encodeURIComponent(staffId)}`;
  return requestAccessMatrixApi<DesktopStaffDetailResponse>(session, path, options);
}

/**
 * Fetches platform-wide or staff-specific trusted desktop devices.
 */
export async function fetchDesktopDevices(
  session: DesktopSession | null,
  params: DesktopDevicesFilterParams = {},
  options: RequestOptions = {}
): Promise<DesktopDevicesResponse> {
  const qs = new URLSearchParams();
  if (params.userId) qs.set("userId", params.userId);
  if (params.status) qs.set("status", params.status);
  if (params.search) qs.set("search", params.search);

  const path = `/api/desktop/admin/access-matrix/devices${qs.toString() ? `?${qs.toString()}` : ""}`;
  return requestAccessMatrixApi<DesktopDevicesResponse>(session, path, options);
}
