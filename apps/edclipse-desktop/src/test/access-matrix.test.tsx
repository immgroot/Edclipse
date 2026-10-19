import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AccessMatrixView } from "../views/AccessMatrixView";
import * as accessMatrixService from "../services/desktopAccessMatrix";
import * as desktopAdminSsoService from "../services/desktopAdminSso";
import {
  DesktopSession,
  StaffDirectoryItemDTO,
  StaffAccessProfileDTO,
  DesktopDeviceItemDTO,
} from "../types";

const mockStaffDirectory: StaffDirectoryItemDTO[] = [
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
    overridesCount: 1,
    activeTemporaryGrantsCount: 0,
    deviceCount: 1,
    activeDeviceCount: 1,
    lastLoginAt: "2026-10-19T11:45:00.000Z",
    createdAt: "2026-03-20T10:00:00.000Z",
  },
];

const mockBillingProfile: StaffAccessProfileDTO = {
  user: {
    id: "usr_billing_01",
    name: "Marcus Vance",
    email: "marcus.v@edclipse.org",
    role: "BILLING_ADMIN",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    staffRole: { id: "role_billing", code: "BILLING_ADMIN", name: "Billing Administrator" },
    staffBranch: { id: "branch_finance", code: "FINANCE", name: "Treasury & Finance" },
    isPlatformOwner: false,
    mfaEnabled: true,
    superAdminClaimedAt: null,
    createdAt: "2026-03-20T10:00:00.000Z",
    lastLoginAt: "2026-10-19T11:45:00.000Z",
  },
  overrides: [
    {
      id: "ovr_01",
      permission: "commerce.payments.refund.execute",
      effect: "ALLOW",
      reason: "Approved by Founder for expedited dispute resolution.",
      createdAt: "2026-03-25T10:00:00.000Z",
    },
  ],
  temporaryGrants: [],
  devices: [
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
  ],
  capabilities: {
    "console.dashboard.view": true,
    "commerce.payments.view": true,
    "commerce.payments.refund.execute": true,
  },
  capabilityItems: [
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
      reason: "ROLE_DEFAULT",
      explanation: "Granted by canonical role baseline.",
      roleDefaultAllowed: true,
      individualOverride: "DEFAULT",
      temporaryActive: false,
      isCeilingRestricted: false,
      dependencies: [],
    },
    {
      id: "commerce.payments.refund.execute",
      name: "Execute Customer Refunds",
      description: "Issue immediate financial disbursements and payment refunds.",
      section: "Commerce",
      page: "Disputes",
      type: "ACTION",
      sensitivity: "HIGH_RISK",
      presentationPolicy: "AVAILABLE",
      allowed: true,
      presentation: "AVAILABLE",
      reason: "PERSONAL_ALLOW",
      explanation: "Granted via explicit personal override.",
      roleDefaultAllowed: false,
      individualOverride: "ALLOW",
      temporaryActive: false,
      isCeilingRestricted: false,
      dependencies: ["commerce.payments.view"],
    },
  ],
  summary: {
    totalCapabilities: 2,
    allowedCount: 2,
    lockedCount: 0,
    hiddenCount: 0,
    overridesCount: 1,
    temporaryGrantsCount: 0,
    devicesCount: 1,
    activeDevicesCount: 1,
  },
};

const mockDevices: DesktopDeviceItemDTO[] = [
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
];

const mockSuperAdminSession: DesktopSession = {
  accessToken: "mock-token-super",
  refreshToken: "mock-refresh-super",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "usr_superadmin",
    name: "Super Admin",
    email: "super@edclipse.org",
    role: "SUPER_ADMIN",
    isSuperAdmin: true,
  },
  device: {
    id: "dev_super_1",
    label: "Admin Terminal",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "staff.roster.view": true,
    "commerce.matrix.view": true,
  },
  isSimulated: false,
};

const mockUnprivilegedSession: DesktopSession = {
  ...mockSuperAdminSession,
  user: {
    ...mockSuperAdminSession.user,
    id: "usr_student",
    role: "STUDENT",
    isSuperAdmin: false,
  },
  capabilities: {},
};

describe("Phase 2.6: AccessMatrixView Native Desktop Component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();

    vi.spyOn(accessMatrixService, "fetchStaffDirectory").mockResolvedValue({
      success: true,
      staff: mockStaffDirectory,
      total: mockStaffDirectory.length,
      page: 1,
      pageSize: 20,
      totalPages: 1,
      branches: [
        { code: "EXECUTIVE", name: "Executive Directorate" },
        { code: "FINANCE", name: "Treasury & Finance" },
      ],
      roles: ["FOUNDER", "BILLING_ADMIN"],
    });

    vi.spyOn(accessMatrixService, "fetchStaffDetail").mockResolvedValue({
      success: true,
      profile: mockBillingProfile,
    });

    vi.spyOn(accessMatrixService, "fetchDesktopDevices").mockResolvedValue({
      success: true,
      devices: mockDevices,
      total: 2,
      activeCount: 1,
      revokedCount: 1,
    });

    vi.spyOn(desktopAdminSsoService, "launchAdminPortal").mockResolvedValue({ success: true });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders the AccessMatrixView header, read-only foundation badge, and governance banner", async () => {
    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    expect(screen.getByText("Staff Access Matrix & Remote Device Manager")).toBeInTheDocument();
    expect(screen.getByText("Phase 2.6 Native")).toBeInTheDocument();
    expect(screen.getByText("Read-Only Foundation")).toBeInTheDocument();
    expect(screen.getByText("MUTATIONS_DISABLED")).toBeInTheDocument();
  });

  it("loads and displays the staff directory list with badges", async () => {
    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Dr. Alexander Wright")).toBeInTheDocument();
      expect(screen.getByText("Marcus Vance")).toBeInTheDocument();
    });

    expect(screen.getByText("founder@edclipse.org")).toBeInTheDocument();
    expect(screen.getByText("marcus.v@edclipse.org")).toBeInTheDocument();
    expect(screen.getByText("Founder")).toBeInTheDocument();
  });

  it("switches to Remote Device Manager tab and shows device status badges", async () => {
    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    const devicesTab = screen.getByText("Remote Device Manager");
    fireEvent.click(devicesTab);

    await waitFor(() => {
      expect(screen.getByText("Founder Workstation Pro (Windows 11)")).toBeInTheDocument();
      expect(screen.getByText("Personal Laptop (Home)")).toBeInTheDocument();
    });

    expect(screen.getByText("ACTIVE TRUST")).toBeInTheDocument();
    expect(screen.getByText("REVOKED")).toBeInTheDocument();
    expect(screen.getByText("1 Active")).toBeInTheDocument();
    expect(screen.getByText("1 Revoked")).toBeInTheDocument();
  });

  it("navigates into detailed staff profile and renders capability matrix & overrides", async () => {
    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Marcus Vance")).toBeInTheDocument();
    });

    // Click on Marcus Vance to inspect 360
    fireEvent.click(screen.getByText("Marcus Vance"));

    await waitFor(() => {
      expect(screen.getByText("Return to Staff Directory")).toBeInTheDocument();
      expect(screen.getByText("Execute Customer Refunds")).toBeInTheDocument();
      expect(screen.getByText("OVERRIDE: ALLOW")).toBeInTheDocument();
    });

    expect(screen.getByText("Approved by Founder for expedited dispute resolution.")).toBeInTheDocument();
    expect(screen.getByText("Granted via explicit personal override.")).toBeInTheDocument();

    // Verify Return to Directory button
    fireEvent.click(screen.getByText("Return to Staff Directory"));

    await waitFor(() => {
      expect(screen.getByText("Staff Directory")).toBeInTheDocument();
    });
  });

  it("renders PermissionDeniedState if user lacks required capability", () => {
    render(
      <AccessMatrixView
        session={mockUnprivilegedSession}
        onNavigateHome={vi.fn()}
      />
    );

    expect(screen.getByText(/Staff Roster View/i)).toBeInTheDocument();
    expect(screen.getByText("staff.roster.view")).toBeInTheDocument();
  });

  it("renders clear error state and retry button instead of false empty state when device loading fails", async () => {
    vi.spyOn(accessMatrixService, "fetchDesktopDevices").mockRejectedValueOnce(
      new Error("Backend database service temporarily unavailable")
    );

    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    const devicesTab = screen.getByText("Remote Device Manager");
    fireEvent.click(devicesTab);

    await waitFor(() => {
      expect(screen.getByText("Failed to load device inventory")).toBeInTheDocument();
      expect(
        screen.getAllByText("Backend database service temporarily unavailable").length
      ).toBeGreaterThanOrEqual(1);
    });

    // Invariant: Must NOT falsely display empty search message
    expect(screen.queryByText("No desktop devices match search query.")).not.toBeInTheDocument();

    // Verify Retry button is present
    const retryButtons = screen.getAllByRole("button", { name: /retry/i });
    expect(retryButtons.length).toBeGreaterThan(0);
  });

  it("renders clear error state and retry button instead of false empty state when staff directory loading fails", async () => {
    vi.spyOn(accessMatrixService, "fetchStaffDirectory").mockRejectedValueOnce(
      new Error("Database connection timed out")
    );

    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Failed to load staff directory")).toBeInTheDocument();
      expect(
        screen.getAllByText("Database connection timed out").length
      ).toBeGreaterThanOrEqual(1);
    });

    // Invariant: Must NOT falsely display empty criteria message
    expect(screen.queryByText("No staff accounts matched criteria.")).not.toBeInTheDocument();

    // Verify Retry button is present
    const retryButtons = screen.getAllByRole("button", { name: /retry/i });
    expect(retryButtons.length).toBeGreaterThan(0);
  });

  it("ensures independent error states: device failure does not leak into directory view or global banner", async () => {
    vi.spyOn(accessMatrixService, "fetchDesktopDevices").mockRejectedValueOnce(
      new Error("Device inventory database unreachable")
    );

    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    // Initial directory load succeeds
    await waitFor(() => {
      expect(screen.getByText("Dr. Alexander Wright")).toBeInTheDocument();
    });

    // Switch to devices tab, which fails
    const devicesTab = screen.getByText("Remote Device Manager");
    fireEvent.click(devicesTab);

    await waitFor(() => {
      expect(screen.getByText("Failed to load device inventory")).toBeInTheDocument();
    });

    // Invariant: Global SSO banner must NOT be visible for device error
    expect(screen.queryByText("Dismiss")).not.toBeInTheDocument();

    // Switch back to Directory tab
    const dirTab = screen.getByText("Staff Directory");
    fireEvent.click(dirTab);

    // Invariant: Directory table must NOT display "Failed to load device inventory"
    await waitFor(() => {
      expect(screen.getByText("Dr. Alexander Wright")).toBeInTheDocument();
      expect(screen.queryByText("Failed to load device inventory")).not.toBeInTheDocument();
    });
  });

  it("debounces staff search input and passes AbortSignal for stale request cancellation", async () => {
    const fetchSpy = vi.spyOn(accessMatrixService, "fetchStaffDirectory");

    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalled();
    });
    fetchSpy.mockClear();

    const searchInput = screen.getByPlaceholderText(/search staff by name/i);
    // Rapidly type 3 characters
    fireEvent.change(searchInput, { target: { value: "a" } });
    fireEvent.change(searchInput, { target: { value: "al" } });
    fireEvent.change(searchInput, { target: { value: "ale" } });

    // Immediately after typing, fetch should NOT have fired yet due to 300ms debounce
    expect(fetchSpy).not.toHaveBeenCalled();

    // After 350ms, fetch should fire once with the final debounced query
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ search: "ale" }),
        expect.objectContaining({ signal: expect.any(Object) })
      );
    }, { timeout: 1000 });
  });

  it("resets profile inspector selection and partitioned error states upon account switching", async () => {
    const { rerender } = render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Marcus Vance")).toBeInTheDocument();
    });

    // Click Marcus Vance to open profile inspector
    fireEvent.click(screen.getByText("Marcus Vance"));

    await waitFor(() => {
      expect(screen.getByText("Return to Staff Directory")).toBeInTheDocument();
    });

    // Re-render with a switched user account session
    const switchedSession: DesktopSession = {
      ...mockSuperAdminSession,
      user: {
        id: "usr_operator_02",
        name: "Second Admin",
        email: "second.admin@edclipse.org",
        role: "SUPER_ADMIN",
        isSuperAdmin: true,
      },
    };

    rerender(
      <AccessMatrixView
        session={switchedSession}
        onNavigateHome={vi.fn()}
      />
    );

    // Invariant: Profile drawer is closed, returning to staff directory
    await waitFor(() => {
      expect(screen.queryByText("Return to Staff Directory")).not.toBeInTheDocument();
      expect(screen.getByText("Staff Directory")).toBeInTheDocument();
    });
  });

  it("aborts in-flight profile requests and prevents out-of-order race conditions when switching staff", async () => {
    let resolveStaffA: (value: any) => void;
    const staffAPromise = new Promise((resolve) => {
      resolveStaffA = resolve;
    });

    const mockFounderProfile: StaffAccessProfileDTO = {
      ...mockBillingProfile,
      user: {
        ...mockBillingProfile.user,
        id: "usr_founder_01",
        name: "Dr. Alexander Wright",
        role: "FOUNDER",
      },
      capabilityItems: [
        {
          ...mockBillingProfile.capabilityItems[0],
          id: "founder.exclusive.view",
          name: "Founder Exclusive Capability",
        },
      ],
    };

    vi.spyOn(accessMatrixService, "fetchStaffDetail").mockImplementation(
      async (_session, staffId, options) => {
        if (staffId === "usr_founder_01") {
          await staffAPromise;
          if (options?.signal?.aborted) {
            throw new Error("REQUEST_ABORTED");
          }
          return { success: true, profile: mockFounderProfile };
        }
        return { success: true, profile: mockBillingProfile };
      }
    );

    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Dr. Alexander Wright")).toBeInTheDocument();
    });

    // 1. Click Staff A (Founder), whose request is delayed
    fireEvent.click(screen.getByText("Dr. Alexander Wright"));

    // 2. Click Return to directory
    const returnBtn = await screen.findByText("Return to Staff Directory");
    fireEvent.click(returnBtn);

    // 3. Immediately click Staff B (Marcus Vance), whose request resolves immediately
    await waitFor(() => {
      expect(screen.getByText("Marcus Vance")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Marcus Vance"));

    await waitFor(() => {
      expect(screen.getByText("Execute Customer Refunds")).toBeInTheDocument();
    });

    // 4. Now resolve Staff A's stale delayed request
    resolveStaffA!({ success: true, profile: mockFounderProfile });
    await staffAPromise;
    await new Promise((r) => setTimeout(r, 0));

    // Invariant: Staff B's profile must NOT be overwritten by Staff A's stale response
    expect(screen.getByText("Execute Customer Refunds")).toBeInTheDocument();
    expect(screen.queryByText("Founder Exclusive Capability")).not.toBeInTheDocument();
  });

  it("resets isDenied permission-denied state when switching from unprivileged to privileged account", async () => {
    // 1. Initial render with unprivileged session (denied state)
    const { rerender } = render(
      <AccessMatrixView
        session={mockUnprivilegedSession}
        onNavigateHome={vi.fn()}
      />
    );

    expect(screen.getByText("staff.roster.view")).toBeInTheDocument();

    // 2. Re-render with privileged session
    rerender(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    // Invariant: isDenied is reset, and Staff Directory is displayed
    await waitFor(() => {
      expect(screen.queryByText("staff.roster.view")).not.toBeInTheDocument();
      expect(screen.getByText("Dr. Alexander Wright")).toBeInTheDocument();
    });
  });

  it("renders 'Never seen' when device lastSeenAt is null", async () => {
    const mockDeviceNeverSeen: DesktopDeviceItemDTO = {
      id: "dev_never",
      userId: "usr_founder_01",
      userName: "Dr. Alexander Wright",
      userEmail: "founder@edclipse.org",
      userRole: "FOUNDER",
      clientDeviceId: "dev_brand_new",
      deviceLabel: "Unboxed Workstation",
      osVersion: "Windows 11",
      appVersion: "1.2.3",
      ipAddress: "[REDACTED]",
      status: "ACTIVE",
      lastSeenAt: null, // Device never checked in
      createdAt: "2026-10-19T00:00:00.000Z",
      revokedAt: null,
      revokedReason: null,
    };

    vi.spyOn(accessMatrixService, "fetchDesktopDevices").mockResolvedValueOnce({
      success: true,
      devices: [mockDeviceNeverSeen],
      total: 1,
      activeCount: 1,
      revokedCount: 0,
    });

    render(
      <AccessMatrixView
        session={mockSuperAdminSession}
        onNavigateHome={vi.fn()}
      />
    );

    const devicesTab = screen.getByText("Remote Device Manager");
    fireEvent.click(devicesTab);

    await waitFor(() => {
      expect(screen.getByText("Unboxed Workstation")).toBeInTheDocument();
      expect(screen.getByText(/Last Seen: Never seen/i)).toBeInTheDocument();
    });
  });
});
