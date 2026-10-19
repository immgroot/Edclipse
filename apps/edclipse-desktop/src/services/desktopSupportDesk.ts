/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — SECURE SUPPORT DESK API CLIENT SERVICE (PHASE 2.2)
 * ============================================================================
 *
 * Implements server-authoritative communication with /api/desktop/admin/support/*
 * Features:
 * - Queue filtering, search, and pagination
 * - Authoritative read tracking & internal note confidentiality enforcement
 * - Single-step ticket replies and internal notes with capability gates
 * - Optimistic concurrency protection on staff assignment
 * - Simulated fallback mode for offline/headless UI testing
 * - Automatic token renewal and remote device revocation handling
 */

import {
  DesktopSession,
  SupportTicketFilterParams,
  SupportTicketListResponse,
  SupportTicketDetailResponse,
  SupportReplyRequest,
  SupportStatusUpdateRequest,
  SupportActionResponse,
  StaffMemberOptionDTO,
  SupportTicketSummaryDTO,
  SupportTicketDetailDTO,
} from "../types";
import { refreshDesktopSession, clearSecureSession } from "./desktopAuth";
import { getServerUrl } from "./desktopEnvironment";
import { desktopFetch, HttpResponse } from "./desktopHttp";

// Custom Error Classes
export class SupportApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
    this.name = "SupportApiError";
  }
}

export class SupportPermissionDeniedError extends SupportApiError {
  constructor(public capability: string, message?: string) {
    super(
      message || `Insufficient operational authority: required capability "${capability}" is not granted.`,
      403,
      `INSUFFICIENT_CAPABILITY:${capability}`
    );
    this.name = "SupportPermissionDeniedError";
  }
}

export class SupportDeviceRevokedError extends SupportApiError {
  constructor(message?: string) {
    super(
      message || "Device trust has been revoked by platform security. Desktop session terminated.",
      403,
      "DEVICE_REVOKED"
    );
    this.name = "SupportDeviceRevokedError";
  }
}

export class SupportSessionExpiredError extends SupportApiError {
  constructor(message?: string) {
    super(
      message || "Staff session has expired. Please re-authenticate.",
      401,
      "SESSION_EXPIRED"
    );
    this.name = "SupportSessionExpiredError";
  }
}

export class SupportConcurrencyConflictError extends SupportApiError {
  constructor(message?: string) {
    super(
      message || "Concurrency conflict: Ticket was modified concurrently by another staff member.",
      409,
      "CONCURRENCY_CONFLICT"
    );
    this.name = "SupportConcurrencyConflictError";
  }
}

// ============================================================================
// SIMULATED MOCK DATA FOR HEADLESS DEV & OFFLINE TESTING
// ============================================================================

const MOCK_TICKETS: SupportTicketDetailDTO[] = [
  {
    id: "cm1support0001mock",
    reference: "#SUP-001",
    subject: "Video playback stuttering in Module 4 High-Bitrate Lecture",
    category: "COURSE_VIDEO",
    status: "OPEN",
    priority: "HIGH",
    slaStatus: "ON_TRACK",
    calculatedSlaStatus: "HEALTHY",
    user: {
      id: "usr_student_alpha",
      name: "Jordan Lee",
      email: "jordan.lee@example.com",
      status: "ACTIVE",
      membershipType: "PRO_PLUS",
      createdAt: "2026-08-15T10:00:00.000Z",
    },
    assignedStaff: {
      id: "usr_lead_admin",
      name: "Dr. Alex Vance",
      email: "alex.vance@edclipse.com",
      role: "ADMINISTRATOR",
    },
    team: {
      id: "team_media",
      name: "Media Engineering",
      code: "MEDIA_OPS",
    },
    messages: [
      {
        id: "msg_mock_001",
        body: "Hello, when streaming Lecture 4.2 in 4K resolution on Chrome Windows, the audio drops out every 30 seconds while video continues playing smoothly.",
        senderType: "USER",
        isInternalNote: false,
        senderId: "usr_student_alpha",
        senderName: "Jordan Lee",
        createdAt: "2026-10-18T14:30:00.000Z",
        attachments: [],
      },
      {
        id: "msg_mock_002",
        body: "[INVESTIGATION NOTE] Checked Bunny Stream encoding logs for library 384484. The 4K renditions have normal CBR audio chunks. Asked user for browser version and GPU acceleration status.",
        senderType: "STAFF",
        isInternalNote: true,
        senderId: "usr_lead_admin",
        senderName: "Dr. Alex Vance",
        createdAt: "2026-10-18T14:45:00.000Z",
        attachments: [],
      },
      {
        id: "msg_mock_003",
        body: "Hi Jordan! Thanks for reporting this. We're investigating the audio track synchronization. In the meantime, could you try toggling Hardware Acceleration in your browser settings to see if the issue persists?",
        senderType: "STAFF",
        isInternalNote: false,
        senderId: "usr_lead_admin",
        senderName: "Dr. Alex Vance",
        createdAt: "2026-10-18T14:50:00.000Z",
        attachments: [],
      },
    ],
    attachments: [],
    createdAt: "2026-10-18T14:30:00.000Z",
    updatedAt: "2026-10-18T14:50:00.000Z",
    firstResponseAt: "2026-10-18T14:50:00.000Z",
    isUnreadForStaff: false,
  },
  {
    id: "cm1support0002mock",
    reference: "#SUP-002",
    subject: "Regional subscription billing currency adjustment request",
    category: "PAYMENT",
    status: "WAITING_FOR_USER",
    priority: "URGENT",
    slaStatus: "APPROACHING_BREACH",
    calculatedSlaStatus: "WARNING",
    user: {
      id: "usr_student_beta",
      name: "Elena Rostova",
      email: "elena.r@example.com",
      status: "ACTIVE",
      membershipType: "ANNUAL_STANDARD",
      createdAt: "2026-09-01T08:00:00.000Z",
    },
    assignedStaff: null,
    team: null,
    messages: [
      {
        id: "msg_mock_004",
        body: "I recently relocated and my bank is in EUR now instead of USD. Could you please update my billing currency so I avoid foreign transaction fees?",
        senderType: "USER",
        isInternalNote: false,
        senderId: "usr_student_beta",
        senderName: "Elena Rostova",
        createdAt: "2026-10-18T12:15:00.000Z",
        attachments: [],
      },
    ],
    attachments: [],
    createdAt: "2026-10-18T12:15:00.000Z",
    updatedAt: "2026-10-18T12:15:00.000Z",
    isUnreadForStaff: true,
  },
  {
    id: "cm1support0003mock",
    reference: "#SUP-003",
    subject: "Offline subtitle sync issue on mobile download",
    category: "TECHNICAL",
    status: "RESOLVED",
    priority: "NORMAL",
    slaStatus: "ON_TRACK",
    calculatedSlaStatus: "HEALTHY",
    user: {
      id: "usr_student_gamma",
      name: "Marcus Chen",
      email: "marcus.c@example.com",
      status: "ACTIVE",
      membershipType: "MONTHLY_STANDARD",
      createdAt: "2026-07-20T11:00:00.000Z",
    },
    assignedStaff: {
      id: "usr_lead_admin",
      name: "Dr. Alex Vance",
      email: "alex.vance@edclipse.com",
      role: "ADMINISTRATOR",
    },
    team: null,
    messages: [
      {
        id: "msg_mock_005",
        body: "Downloaded lectures for offline study don't seem to load Spanish subtitles.",
        senderType: "USER",
        isInternalNote: false,
        senderId: "usr_student_gamma",
        senderName: "Marcus Chen",
        createdAt: "2026-10-17T09:00:00.000Z",
        attachments: [],
      },
      {
        id: "msg_mock_006",
        body: "Hi Marcus, the Spanish VTT track had an unescaped tag. We have re-synced the subtitles package. Please re-download the lecture in the app.",
        senderType: "STAFF",
        isInternalNote: false,
        senderId: "usr_lead_admin",
        senderName: "Dr. Alex Vance",
        createdAt: "2026-10-17T11:30:00.000Z",
        attachments: [],
      },
    ],
    attachments: [],
    createdAt: "2026-10-17T09:00:00.000Z",
    updatedAt: "2026-10-17T11:30:00.000Z",
    resolvedAt: "2026-10-17T11:30:00.000Z",
    resolvedByStaffId: "usr_lead_admin",
    isUnreadForStaff: false,
  },
];

const MOCK_STAFF_LIST: StaffMemberOptionDTO[] = [
  {
    id: "usr_lead_admin",
    name: "Dr. Alex Vance",
    email: "alex.vance@edclipse.com",
    role: "ADMINISTRATOR",
    activeTicketsCount: 1,
  },
  {
    id: "usr_staff_sarah",
    name: "Sarah Connor",
    email: "sarah.c@edclipse.com",
    role: "ADMIN",
    activeTicketsCount: 0,
  },
  {
    id: "usr_staff_james",
    name: "James Holden",
    email: "james.h@edclipse.com",
    role: "INSTRUCTOR",
    activeTicketsCount: 0,
  },
];

// ============================================================================
// CORE AUTHENTICATED REQUEST DISPATCHER
// ============================================================================

async function sendSupportRequest<T>(
  endpoint: string,
  session: DesktopSession,
  options: {
    method?: string;
    body?: any;
    signal?: AbortSignal;
    serverUrl?: string;
    onSessionUpdate?: (updated: DesktopSession) => void;
  } = {}
): Promise<T> {
  const serverUrl = options.serverUrl || getServerUrl();
  const url = `${serverUrl}${endpoint}`;
  const method = (options.method || "GET").toUpperCase();

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    Accept: "application/json",
  };

  if (options.body && typeof options.body === "object") {
    headers["Content-Type"] = "application/json";
  }

  let response: HttpResponse<any>;
  try {
    response = await desktopFetch(url, {
      method,
      headers,
      body: options.body,
      signal: options.signal,
    });
  } catch (netErr: any) {
    if (netErr.name === "AbortError" || netErr.message === "REQUEST_ABORTED") {
      throw netErr;
    }
    throw new SupportApiError(
      `Failed to connect to Edclipse server at ${serverUrl}.`,
      0,
      "NETWORK_ERROR"
    );
  }

  // 1. Handle 401 Unauthorized (Auto-refresh token once unless device/staff revoked)
  if (response.status === 401) {
    const errData = typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Unauthorized.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new SupportDeviceRevokedError(errMsg || "This desktop device has been remotely revoked.");
    }
    if (errCode === "STAFF_REVOKED" || errMsg.includes("STAFF_REVOKED")) {
      await clearSecureSession();
      throw new SupportSessionExpiredError("Staff access has been revoked.");
    }

    if (session.refreshToken) {
      try {
        const refreshed = await refreshDesktopSession(session, serverUrl);
        options.onSessionUpdate?.(refreshed);

        const retryRes = await desktopFetch(url, {
          method,
          headers: {
            ...headers,
            Authorization: `Bearer ${refreshed.accessToken}`,
          },
          body: options.body,
          signal: options.signal,
        });

        if (retryRes.ok) {
          return retryRes.data as T;
        }
      } catch {
        await clearSecureSession();
        throw new SupportSessionExpiredError();
      }
    }
    await clearSecureSession();
    throw new SupportSessionExpiredError();
  }

  // 2. Handle 403 Forbidden & Revocations
  if (response.status === 403) {
    const errData = typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "FORBIDDEN";
    const errMsg = typeof errData.message === "string" ? errData.message : "Access denied.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new SupportDeviceRevokedError(errMsg || "This desktop device has been remotely revoked.");
    }
    if (errCode === "STAFF_REVOKED" || errMsg.includes("STAFF_REVOKED")) {
      await clearSecureSession();
      throw new SupportSessionExpiredError("Staff access has been revoked.");
    }
    if (
      errCode === "INSUFFICIENT_CAPABILITY" ||
      errCode.startsWith("INSUFFICIENT_CAPABILITY:")
    ) {
      const cap =
        errData.requiredCapability ||
        (errCode.includes(":") ? errCode.split(":")[1] : "unknown");
      throw new SupportPermissionDeniedError(cap, errMsg);
    }
    throw new SupportApiError(errMsg, 403, errCode);
  }

  // 3. Handle 409 Concurrency Conflict
  if (response.status === 409) {
    const errData = typeof response.data === "object" ? response.data : {};
    throw new SupportConcurrencyConflictError(errData.message);
  }

  // 4. Handle other HTTP errors
  if (!response.ok) {
    const errData = typeof response.data === "object" ? response.data : {};
    throw new SupportApiError(
      errData.message || response.statusText || `Request failed with HTTP ${response.status}`,
      response.status,
      errData.error || "API_ERROR"
    );
  }

  return response.data as T;
}

// ============================================================================
// SERVICE API METHODS
// ============================================================================

/**
 * Fetches the paginated support ticket queue with filter parameters.
 */
export async function fetchSupportQueue(
  params: SupportTicketFilterParams,
  session: DesktopSession,
  serverUrl?: string,
  signal?: AbortSignal
): Promise<SupportTicketListResponse> {
  if (session.isSimulated) {
    // Simulated offline fallback
    let filtered = [...MOCK_TICKETS];
    if (params.status && params.status !== "ALL") {
      if (params.status === "ACTIVE") {
        filtered = filtered.filter((t) => t.status !== "RESOLVED" && t.status !== "CLOSED");
      } else if (params.status === "RESOLVED") {
        filtered = filtered.filter((t) => t.status === "RESOLVED" || t.status === "CLOSED");
      } else {
        filtered = filtered.filter((t) => t.status === params.status);
      }
    }
    if (params.priority && params.priority !== "ALL") {
      if (params.priority === "URGENT_HIGH") {
        filtered = filtered.filter((t) => t.priority === "URGENT" || t.priority === "HIGH");
      } else {
        filtered = filtered.filter((t) => t.priority === params.priority);
      }
    }
    if (params.assignedTo === "ME") {
      filtered = filtered.filter((t) => t.assignedStaff?.id === session.user.id);
    } else if (params.assignedTo === "UNASSIGNED") {
      filtered = filtered.filter((t) => !t.assignedStaff);
    }
    if (params.q) {
      const q = params.q.toLowerCase().replace(/^#/, "");
      filtered = filtered.filter(
        (t) =>
          t.id.toLowerCase().includes(q) ||
          t.subject.toLowerCase().includes(q) ||
          (t.user.name && t.user.name.toLowerCase().includes(q)) ||
          (t.user.email && t.user.email.toLowerCase().includes(q))
      );
    }

    const summaries: SupportTicketSummaryDTO[] = filtered.map((t) => ({
      id: t.id,
      reference: t.reference,
      subject: t.subject,
      category: t.category,
      status: t.status,
      priority: t.priority,
      slaStatus: t.slaStatus,
      calculatedSlaStatus: t.calculatedSlaStatus,
      userId: t.user.id,
      userName: t.user.name,
      userEmail: t.user.email,
      assignedStaffId: t.assignedStaff?.id || null,
      assignedStaffName: t.assignedStaff?.name || null,
      teamId: t.team?.id || null,
      teamName: t.team?.name || null,
      messagesCount: t.messages.length,
      attachmentsCount: t.attachments.length,
      isUnreadForStaff: t.isUnreadForStaff,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    }));

    return {
      success: true,
      queueCounts: {
        ACTIVE: MOCK_TICKETS.filter((t) => t.status !== "RESOLVED" && t.status !== "CLOSED").length,
        RESOLVED: MOCK_TICKETS.filter((t) => t.status === "RESOLVED" || t.status === "CLOSED").length,
        ME: MOCK_TICKETS.filter((t) => t.assignedStaff?.id === session.user.id).length,
        URGENT_HIGH: MOCK_TICKETS.filter((t) => t.priority === "URGENT" || t.priority === "HIGH").length,
      },
      tickets: summaries,
      pagination: {
        total: summaries.length,
        page: params.page || 1,
        limit: params.limit || 25,
        totalPages: 1,
      },
    };
  }

  const queryParams = new URLSearchParams();
  if (params.status) queryParams.set("status", params.status);
  if (params.priority) queryParams.set("priority", params.priority);
  if (params.category) queryParams.set("category", params.category);
  if (params.assignedTo) queryParams.set("assignedTo", params.assignedTo);
  if (params.slaStatus) queryParams.set("slaStatus", params.slaStatus);
  if (params.q) queryParams.set("q", params.q);
  if (params.page) queryParams.set("page", String(params.page));
  if (params.limit) queryParams.set("limit", String(params.limit));

  const qs = queryParams.toString();
  const endpoint = `/api/desktop/admin/support${qs ? `?${qs}` : ""}`;

  return await sendSupportRequest<SupportTicketListResponse>(endpoint, session, {
    method: "GET",
    serverUrl,
    signal,
  });
}

/**
 * Fetches complete ticket details, messages, and attachments.
 */
export async function fetchTicketDetails(
  ticketId: string,
  session: DesktopSession,
  serverUrl?: string,
  signal?: AbortSignal
): Promise<SupportTicketDetailResponse> {
  if (session.isSimulated) {
    const found = MOCK_TICKETS.find((t) => t.id === ticketId);
    if (!found) {
      return { success: false, error: "Ticket not found." };
    }
    // Filter internal notes if staff lacks capability
    const canInternal = Boolean(
      session.user.role === "SUPER_ADMIN" ||
      session.user.role === "FOUNDER" ||
      session.capabilities?.["support.ticket.internal_notes.view"]
    );
    const filteredMessages = canInternal
      ? found.messages
      : found.messages.filter((m) => !m.isInternalNote);

    return {
      success: true,
      ticket: {
        ...found,
        messages: filteredMessages,
      },
    };
  }

  return await sendSupportRequest<SupportTicketDetailResponse>(
    `/api/desktop/admin/support/${encodeURIComponent(ticketId)}`,
    session,
    {
      method: "GET",
      serverUrl,
      signal,
    }
  );
}

/**
 * Sends a staff reply or posts an internal note to a ticket.
 */
export async function sendTicketReply(
  ticketId: string,
  request: SupportReplyRequest,
  session: DesktopSession,
  serverUrl?: string
): Promise<SupportActionResponse> {
  if (session.isSimulated) {
    const ticket = MOCK_TICKETS.find((t) => t.id === ticketId);
    if (ticket) {
      ticket.messages.push({
        id: `msg_mock_${Date.now()}`,
        body: request.body,
        senderType: "STAFF",
        isInternalNote: Boolean(request.isInternalNote),
        senderId: session.user.id,
        senderName: session.user.name,
        createdAt: new Date().toISOString(),
        attachments: [],
      });
      if (!request.isInternalNote) {
        ticket.status = request.statusUpdate || "WAITING_FOR_USER";
      } else if (request.statusUpdate) {
        ticket.status = request.statusUpdate;
      }
      ticket.updatedAt = new Date().toISOString();
    }
    return {
      success: true,
      message: request.isInternalNote ? "Internal note posted." : "Reply sent.",
    };
  }

  return await sendSupportRequest<SupportActionResponse>(
    `/api/desktop/admin/support/${encodeURIComponent(ticketId)}/reply`,
    session,
    {
      method: "POST",
      body: request,
      serverUrl,
    }
  );
}

/**
 * Updates ticket status, priority, or staff assignment.
 */
export async function updateTicketStatus(
  ticketId: string,
  request: SupportStatusUpdateRequest,
  session: DesktopSession,
  serverUrl?: string
): Promise<SupportActionResponse> {
  if (session.isSimulated) {
    const ticket = MOCK_TICKETS.find((t) => t.id === ticketId);
    if (ticket) {
      if (request.status) ticket.status = request.status;
      if (request.priority) ticket.priority = request.priority;
      if (request.assignedToStaffId !== undefined) {
        if (request.assignedToStaffId === null) {
          ticket.assignedStaff = null;
        } else {
          const staff = MOCK_STAFF_LIST.find((s) => s.id === request.assignedToStaffId);
          if (staff) {
            ticket.assignedStaff = {
              id: staff.id,
              name: staff.name,
              email: staff.email,
              role: staff.role,
            };
          }
        }
      }
      ticket.updatedAt = new Date().toISOString();
    }
    return {
      success: true,
      message: "Ticket updated successfully.",
      ticket,
    };
  }

  return await sendSupportRequest<SupportActionResponse>(
    `/api/desktop/admin/support/${encodeURIComponent(ticketId)}`,
    session,
    {
      method: "PATCH",
      body: request,
      serverUrl,
    }
  );
}

/**
 * Retrieves the active staff directory for ticket reassignment options.
 */
export async function fetchStaffOptions(
  session: DesktopSession,
  serverUrl?: string
): Promise<{ success: boolean; staff: StaffMemberOptionDTO[]; error?: string }> {
  if (session.isSimulated) {
    return {
      success: true,
      staff: MOCK_STAFF_LIST,
    };
  }

  return await sendSupportRequest<{ success: boolean; staff: StaffMemberOptionDTO[] }>(
    "/api/desktop/admin/support/staff",
    session,
    {
      method: "GET",
      serverUrl,
    }
  );
}
