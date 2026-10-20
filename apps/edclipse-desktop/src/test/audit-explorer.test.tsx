import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import { AuditLogExplorerView } from "../views/AuditLogExplorerView";
import * as auditService from "../services/desktopAudit";
import * as desktopAdminSsoService from "../services/desktopAdminSso";
import {
  DesktopSession,
  AuditLogItemDTO,
  AuditLogDetailDTO,
} from "../types";

const mockAuditLogs: AuditLogItemDTO[] = [
  {
    id: "aud_01_sso_test",
    action: "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED",
    humanAction: "Desktop SSO Bridge Redeemed",
    category: "SECURITY",
    description: "Desktop SSO bridge token redeemed for workstation.",
    severity: "INFO",
    actor: {
      id: "usr_founder_01",
      name: "Omar Founder",
      email: "omar@edclipse.org",
      role: "FOUNDER",
    },
    targetResource: {
      type: "DesktopDevice",
      id: "dev_01_omar",
      label: "Founder Surface Studio",
    },
    ipAddress: "192.168.***.***",
    timestamp: "2026-10-19T14:30:00.000Z",
  },
  {
    id: "aud_02_device_revoked_test",
    action: "DESKTOP_DEVICE_REVOKED",
    humanAction: "Desktop Device Revoked",
    category: "SECURITY",
    description: "Device dev_04 revoked due to hardware decommissioning.",
    severity: "CRITICAL",
    actor: {
      id: "usr_admin_01",
      name: "Elena Rostova",
      email: "elena.r@edclipse.org",
      role: "HEAD_ADMINISTRATOR",
    },
    targetResource: {
      type: "DesktopDevice",
      id: "dev_04_revoked",
      label: "Old Travel Laptop",
    },
    ipAddress: "10.0.***.***",
    timestamp: "2026-10-19T13:15:00.000Z",
  },
  {
    id: "aud_03_payment_test",
    action: "PAYMENT_VERIFIED",
    humanAction: "Payment Verified",
    category: "BILLING",
    description: "Order ORD-2026-9812 verified.",
    severity: "INFO",
    actor: {
      id: "usr_billing_01",
      name: "Tariq Mansoor",
      email: "tariq.m@edclipse.org",
      role: "BILLING_ADMIN",
    },
    targetResource: {
      type: "PaymentOrder",
      id: "ORD-2026-9812",
      label: "Order #ORD-2026-9812",
    },
    ipAddress: "172.16.***.***",
    timestamp: "2026-10-19T10:20:00.000Z",
  },
];

const mockDetailItem: AuditLogDetailDTO = {
  ...mockAuditLogs[1],
  previousState: { status: "ACTIVE" },
  newState: { status: "REVOKED" },
  userAgent: "EdclipseDesktop/1.2.1 (Windows NT 10.0; Win64; x64)",
  rawMetadata: {
    deviceId: "dev_04_revoked",
    reason: "Hardware decommissioning",
    previousState: { status: "ACTIVE" },
    newState: { status: "REVOKED" },
  },
};

describe("AuditLogExplorerView Component Battery", () => {
  const defaultSession: DesktopSession = {
    accessToken: "test_access_token",
    refreshToken: "test_refresh_token",
    expiresAt: Date.now() + 900_000,
    user: {
      id: "usr_founder_01",
      name: "Omar Founder",
      email: "omar@edclipse.org",
      role: "FOUNDER",
      isSuperAdmin: true,
    },
    device: {
      id: "dev_01_founder",
      label: "Founder Surface Studio",
      status: "ACTIVE",
      registeredAt: "2026-01-01T00:00:00.000Z",
      lastSeenAt: "2026-10-19T14:30:00.000Z",
    },
    capabilities: {
      "security.audit.view": true,
    },
  };

  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(auditService, "fetchDesktopAuditLogs").mockResolvedValue({
      success: true,
      items: mockAuditLogs,
      categoryCounts: {
        ALL: 3,
        SECURITY: 2,
        BILLING: 1,
        STAFF: 0,
        USERS: 0,
        SUPPORT: 0,
        SYSTEM: 0,
        MEMBERSHIP: 0,
        COURSES: 0,
      },
      actors: [
        { id: "usr_founder_01", name: "Omar Founder", email: "omar@edclipse.org", role: "FOUNDER" },
        { id: "usr_admin_01", name: "Elena Rostova", email: "elena.r@edclipse.org", role: "HEAD_ADMINISTRATOR" },
      ],
      pagination: {
        page: 1,
        limit: 30,
        total: 3,
        totalPages: 1,
      },
    });

    vi.spyOn(auditService, "fetchDesktopAuditLogDetail").mockResolvedValue({
      success: true,
      log: mockDetailItem,
    });

    vi.spyOn(desktopAdminSsoService, "launchAdminPortal").mockResolvedValue(undefined as any);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders header, KPI cards, and audit event stream", async () => {
    render(<AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />);

    expect(screen.getByText("Security Audit Log Explorer")).toBeInTheDocument();
    expect(screen.getByText("Phase 2.7 Native")).toBeInTheDocument();
    expect(screen.getByText("Read-Only Forensic")).toBeInTheDocument();
    expect(screen.getByText("Authoritative Events")).toBeInTheDocument();
    expect(screen.getByText("Critical (this page)")).toBeInTheDocument();
    expect(screen.getByText("Warnings (this page)")).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED")).toBeInTheDocument();
      expect(screen.getByText("DESKTOP_DEVICE_REVOKED")).toBeInTheDocument();
      expect(screen.getByText("PAYMENT_VERIFIED")).toBeInTheDocument();
    });
  });

  it("enforces RBAC capability gating and renders PermissionDeniedState when unauthorized", () => {
    const unprivilegedSession: DesktopSession = {
      accessToken: "unprivileged_token",
      refreshToken: "unprivileged_refresh",
      expiresAt: Date.now() + 900_000,
      user: {
        id: "usr_billing_01",
        name: "Tariq Mansoor",
        email: "tariq.m@edclipse.org",
        role: "BILLING_ADMIN",
        isSuperAdmin: false,
      },
      device: {
        id: "dev_03_billing",
        label: "Finance XPS 15",
        status: "ACTIVE",
        registeredAt: "2026-03-20T00:00:00.000Z",
        lastSeenAt: "2026-10-19T14:30:00.000Z",
      },
      capabilities: {
        "security.audit.view": false,
      },
    };

    render(<AuditLogExplorerView session={unprivilegedSession} onNavigateHome={vi.fn()} />);

    expect(screen.getByText("security.audit.view")).toBeInTheDocument();
  });

  it("filters event stream when category pill is selected", async () => {
    render(<AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED")).toBeInTheDocument();
    });

    const secFilterBtn = screen.getByRole("button", { name: /Security & Sessions/i });
    fireEvent.click(secFilterBtn);

    await waitFor(() => {
      expect(auditService.fetchDesktopAuditLogs).toHaveBeenCalledWith(
        defaultSession,
        expect.objectContaining({ category: "SECURITY" }),
        expect.anything()
      );
    });
  });

  it("debounces free-text search by 300ms before issuing API query", async () => {
    const fetchSpy = vi.spyOn(auditService, "fetchDesktopAuditLogs");
    render(<AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />);

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalled();
    });
    fetchSpy.mockClear();

    const searchInput = screen.getByPlaceholderText(/Search by action, actor/i);
    fireEvent.change(searchInput, { target: { value: "Decom" } });
    fireEvent.change(searchInput, { target: { value: "Decommissioning" } });

    // Immediately after typing, fetch should NOT have fired yet due to 300ms debounce
    expect(fetchSpy).not.toHaveBeenCalled();

    // After 350ms, fetch should fire once with the final debounced query
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        defaultSession,
        expect.objectContaining({ search: "Decommissioning" }),
        expect.anything()
      );
    });
  });

  it("opens inspector drawer on row click and displays structured before/after diff", async () => {
    render(<AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("DESKTOP_DEVICE_REVOKED")).toBeInTheDocument();
    });

    const revokedAction = screen.getByText("DESKTOP_DEVICE_REVOKED");
    fireEvent.click(revokedAction);

    await waitFor(() => {
      expect(screen.getByText("Forensic Event Inspector")).toBeInTheDocument();
      expect(screen.getByText("PREVIOUS STATE")).toBeInTheDocument();
      expect(screen.getByText("NEW STATE")).toBeInTheDocument();
      expect(screen.getByText("Sanitized Event Metadata")).toBeInTheDocument();
    });
  });

  it("displays isolated error state with retry button when server call fails", async () => {
    vi.spyOn(auditService, "fetchDesktopAuditLogs").mockRejectedValueOnce(
      new Error("Failed to query audit logs from database.")
    );

    render(<AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("Failed to query audit logs from database.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
    });
  });

  it("launches Web Admin SSO bridge when Open Web Admin is clicked", async () => {
    render(<AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED")).toBeInTheDocument();
    });

    const openAdminBtn = screen.getByRole("button", { name: /Open Web Admin/i });
    fireEvent.click(openAdminBtn);

    await waitFor(() => {
      expect(desktopAdminSsoService.launchAdminPortal).toHaveBeenCalledWith("audit", defaultSession);
    });
  });

  it("aborted requests do not overwrite newer audit records when completed out-of-order", async () => {
    let resolveFirst: any;
    const firstPromise = new Promise<any>((resolve) => {
      resolveFirst = resolve;
    });

    const secondData = {
      success: true,
      items: [
        {
          id: "aud_99_new_request",
          action: "EMERGENCY_ACCESS_REVOKED",
          humanAction: "Emergency Access Revoked",
          category: "SECURITY",
          severity: "CRITICAL",
          timestamp: new Date().toISOString(),
        },
      ],
      pagination: { total: 1, page: 1, limit: 30, totalPages: 1 },
      categoryCounts: { ALL: 1, SECURITY: 1 },
    };

    // First call hangs, second call resolves immediately with new data
    vi.spyOn(auditService, "fetchDesktopAuditLogs")
      .mockReturnValueOnce(firstPromise)
      .mockResolvedValueOnce(secondData as any);

    render(<AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />);

    // Trigger second request by clicking a category pill
    const staffPill = screen.getByRole("button", { name: /Staff/i });
    fireEvent.click(staffPill);

    // Second request commits
    await waitFor(() => {
      expect(screen.getByText("EMERGENCY_ACCESS_REVOKED")).toBeInTheDocument();
    });

    // Now resolve first request late with old data and flush microtasks inside act
    await act(async () => {
      resolveFirst({
        success: true,
        items: [mockAuditLogs[0]],
        pagination: { total: 1, page: 1, limit: 30, totalPages: 1 },
      });
      await firstPromise;
      await new Promise((r) => setTimeout(r, 0));
    });

    // The newer request must remain committed, not overwritten by late response
    expect(screen.getByText("EMERGENCY_ACCESS_REVOKED")).toBeInTheDocument();
    expect(screen.queryByText("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED")).not.toBeInTheDocument();
  });

  it("account switching aborts prior session requests and resets table state", async () => {
    const { rerender } = render(<AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED")).toBeInTheDocument();
    });

    const sessionB: DesktopSession = {
      ...defaultSession,
      user: {
        id: "usr_admin_99_different",
        name: "Different Admin",
        email: "different@edclipse.org",
        role: "ADMINISTRATOR",
        isSuperAdmin: false,
      },
    };

    const sessionBLogs = [
      {
        id: "aud_b_01",
        action: "STAFF_INVITATION_CREATED",
        humanAction: "Staff Invitation Created",
        category: "STAFF",
        severity: "INFO",
        timestamp: new Date().toISOString(),
      },
    ];

    vi.spyOn(auditService, "fetchDesktopAuditLogs").mockResolvedValueOnce({
      success: true,
      items: sessionBLogs as any,
      actors: [],
      pagination: { total: 1, page: 1, limit: 30, totalPages: 1 },
      categoryCounts: { ALL: 1, STAFF: 1 },
    });

    // Re-render with new user session
    rerender(<AuditLogExplorerView session={sessionB} onNavigateHome={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText("STAFF_INVITATION_CREATED")).toBeInTheDocument();
      expect(screen.queryByText("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED")).not.toBeInTheDocument();
    });
  });

  it("forwards onSessionUpdate callback to fetchDesktopAuditLogs", async () => {
    const onSessionUpdate = vi.fn();
    let capturedOptions: any;
    const fetchSpy = vi.spyOn(auditService, "fetchDesktopAuditLogs").mockImplementation(async (_sess, _filters, opts) => {
      capturedOptions = opts;
      return {
        success: true,
        items: mockAuditLogs,
        actors: [],
        pagination: { total: 3, page: 1, limit: 30, totalPages: 1 },
        categoryCounts: { ALL: 3 },
      };
    });

    render(
      <AuditLogExplorerView
        session={defaultSession}
        onNavigateHome={vi.fn()}
        onSessionUpdate={onSessionUpdate}
      />
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalled();
    });

    expect(capturedOptions?.onSessionUpdate).toBeDefined();
    capturedOptions.onSessionUpdate(defaultSession);
    expect(onSessionUpdate).toHaveBeenCalledWith(defaultSession);
  });

  it("invokes onSessionRevoked when AuditDeviceRevokedError is encountered", async () => {
    const onSessionRevoked = vi.fn();
    vi.spyOn(auditService, "fetchDesktopAuditLogs").mockRejectedValueOnce(
      new auditService.AuditDeviceRevokedError("Workstation revoked")
    );

    render(
      <AuditLogExplorerView
        session={defaultSession}
        onNavigateHome={vi.fn()}
        onSessionRevoked={onSessionRevoked}
      />
    );

    await waitFor(() => {
      expect(onSessionRevoked).toHaveBeenCalledWith("DEVICE_REVOKED");
    });
  });

  it("invokes onSessionRevoked when AuditSessionExpiredError is encountered", async () => {
    const onSessionRevoked = vi.fn();
    vi.spyOn(auditService, "fetchDesktopAuditLogs").mockRejectedValueOnce(
      new auditService.AuditSessionExpiredError("Session timed out")
    );

    render(
      <AuditLogExplorerView
        session={defaultSession}
        onNavigateHome={vi.fn()}
        onSessionRevoked={onSessionRevoked}
      />
    );

    await waitFor(() => {
      expect(onSessionRevoked).toHaveBeenCalledWith("SESSION_EXPIRED");
    });
  });

  it("resets filter states and search queries on account switch", async () => {
    vi.spyOn(auditService, "fetchDesktopAuditLogs").mockResolvedValue({
      success: true,
      items: mockAuditLogs,
      actors: [],
      pagination: { total: 3, page: 1, limit: 30, totalPages: 1 },
      categoryCounts: { ALL: 3, SECURITY: 2, BILLING: 1 },
    });

    const { rerender } = render(
      <AuditLogExplorerView session={defaultSession} onNavigateHome={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED")).toBeInTheDocument();
    });

    // Enter a search term
    const searchInput = screen.getByPlaceholderText(/Search by action/i) as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "emergency" } });
    expect(searchInput.value).toBe("emergency");

    // Switch to another user account
    const sessionB: DesktopSession = {
      ...defaultSession,
      user: {
        id: "usr_admin_42_second",
        name: "Second Admin",
        email: "second@edclipse.org",
        role: "ADMINISTRATOR",
        isSuperAdmin: false,
      },
    };

    rerender(
      <AuditLogExplorerView session={sessionB} onNavigateHome={vi.fn()} />
    );

    // Search query should be reset to empty
    await waitFor(() => {
      expect(searchInput.value).toBe("");
    });
  });

  it("unrelated re-renders with new callback instances do not trigger redundant re-fetches", async () => {
    const fetchSpy = vi.spyOn(auditService, "fetchDesktopAuditLogs").mockResolvedValue({
      success: true,
      items: mockAuditLogs,
      actors: [],
      pagination: { total: 3, page: 1, limit: 30, totalPages: 1 },
      categoryCounts: { ALL: 3 },
    });

    // Initial render with initial callback instances
    const { rerender } = render(
      <AuditLogExplorerView
        session={defaultSession}
        onNavigateHome={vi.fn()}
        onSessionUpdate={() => {}}
        onSessionRevoked={() => {}}
      />
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    // Re-render with newly generated inline callback instances (simulating App re-render)
    rerender(
      <AuditLogExplorerView
        session={defaultSession}
        onNavigateHome={vi.fn()}
        onSessionUpdate={() => {}}
        onSessionRevoked={() => {}}
      />
    );

    // Wait a tick to ensure no redundant call is queued
    await new Promise((r) => setTimeout(r, 50));

    // Must still be exactly 1 call (no spurious abort/refetch)
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("ordinary 403 AuditPermissionDeniedError renders denied UI without triggering onSessionRevoked", async () => {
    const onSessionRevoked = vi.fn();
    vi.spyOn(auditService, "fetchDesktopAuditLogs").mockRejectedValueOnce(
      new auditService.AuditPermissionDeniedError("security.audit.view")
    );

    render(
      <AuditLogExplorerView
        session={defaultSession}
        onNavigateHome={vi.fn()}
        onSessionRevoked={onSessionRevoked}
      />
    );

    await waitFor(() => {
      // Must display permission denied banner, NOT trigger revocation logout
      expect(screen.getByText("security.audit.view")).toBeInTheDocument();
      expect(screen.getByText("Security & Immutable Audit Trail Access")).toBeInTheDocument();
      expect(onSessionRevoked).not.toHaveBeenCalled();
    });
  });

  it("permission recovery: resets isDenied to false on subsequent successful fetch", async () => {
    // 1st call rejects with 403
    vi.spyOn(auditService, "fetchDesktopAuditLogs")
      .mockRejectedValueOnce(new auditService.AuditPermissionDeniedError("security.audit.view"))
      .mockResolvedValueOnce({
        success: true,
        items: mockAuditLogs,
        actors: [],
        pagination: { total: 3, page: 1, limit: 30, totalPages: 1 },
        categoryCounts: { ALL: 3 },
      });

    const { rerender } = render(
      <AuditLogExplorerView
        session={defaultSession}
        onNavigateHome={vi.fn()}
      />
    );

    // Initial state: Permission denied
    await waitFor(() => {
      expect(screen.getByText("security.audit.view")).toBeInTheDocument();
      expect(screen.getByText("Security & Immutable Audit Trail Access")).toBeInTheDocument();
    });

    // Simulate session capability elevation / account refresh triggering reload
    const elevatedSession: DesktopSession = {
      ...defaultSession,
      capabilities: { "security.audit.view": true },
    };
    rerender(
      <AuditLogExplorerView
        session={elevatedSession}
        onNavigateHome={vi.fn()}
      />
    );

    // Wait for successful fetch and verify permission denied banner is cleared
    await waitFor(() => {
      expect(screen.getByText("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED")).toBeInTheDocument();
    });
    expect(screen.queryByText("Security & Immutable Audit Trail Access")).not.toBeInTheDocument();
  });

  it("invokes onSessionRevoked with STAFF_REVOKED when AuditStaffRevokedError is encountered", async () => {
    const onSessionRevoked = vi.fn();
    vi.spyOn(auditService, "fetchDesktopAuditLogs").mockRejectedValueOnce(
      new auditService.AuditStaffRevokedError("Staff standing revoked")
    );

    render(
      <AuditLogExplorerView
        session={defaultSession}
        onNavigateHome={vi.fn()}
        onSessionRevoked={onSessionRevoked}
      />
    );

    await waitFor(() => {
      expect(onSessionRevoked).toHaveBeenCalledWith("STAFF_REVOKED");
    });
  });
});
