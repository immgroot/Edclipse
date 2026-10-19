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
});
