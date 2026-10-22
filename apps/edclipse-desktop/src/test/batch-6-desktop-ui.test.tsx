import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { TitleBar } from "../components/TitleBar";
import { Sidebar } from "../components/Sidebar";
import { PlaceholderView } from "../components/ui/PlaceholderView";
import { AdminQuickNav } from "../components/AdminQuickNav";
import { LockedWelcomeScreen } from "../components/auth/LockedWelcomeScreen";
import { HardwareStatusView } from "../views/HardwareStatusView";
import { minimizeWindow, toggleMaximizeWindow, closeWindow } from "../services/tauri";
import * as desktopAdminSso from "../services/desktopAdminSso";
import { HardwareInfo, DesktopSession, DesktopAuthState } from "../types";

vi.mock("../services/tauri", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/tauri")>();
  return {
    ...actual,
    minimizeWindow: vi.fn(),
    toggleMaximizeWindow: vi.fn(),
    closeWindow: vi.fn(),
  };
});

vi.mock("../services/desktopEnvironment", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/desktopEnvironment")>();
  return {
    ...actual,
    checkServerConnectivity: vi.fn().mockResolvedValue({ online: true, latencyMs: 12 }),
  };
});

describe("Phase 2.8 Batch 6: Desktop Shell & Native Window Controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockGpuHardware: HardwareInfo = {
    os: "Windows 11 Pro 64-bit",
    python_version: "3.11.9",
    ctranslate2_version: "4.5.0",
    cpu_model: "AMD Ryzen 9 7945HX",
    cpu_logical_cores: 16,
    supported_cpu_types: ["float32", "int8", "int16"],
    gpu_detected: true,
    gpu_name: "NVIDIA GeForce RTX 5080 Laptop GPU",
    gpu_vram_total_mb: 16384,
    gpu_vram_free_mb: 12288,
    gpu_driver_version: "572.70",
    gpu_cuda_version: "12.8",
    supported_cuda_types: ["float16", "int8_float16"],
    gpu_compatible: true,
    gpu_verified: true,
  };

  const mockCpuHardware: HardwareInfo = {
    os: "Windows 11 Pro 64-bit",
    python_version: "3.11.9",
    ctranslate2_version: "4.5.0",
    cpu_model: "Intel Core i7-11800H",
    cpu_logical_cores: 8,
    supported_cpu_types: ["float32", "int8"],
    gpu_detected: false,
    gpu_name: null,
    gpu_vram_total_mb: 0,
    gpu_vram_free_mb: 0,
    gpu_driver_version: null,
    gpu_cuda_version: null,
    supported_cuda_types: [],
    gpu_compatible: false,
    gpu_verified: false,
  };

  const mockUnverifiedGpuHardware: HardwareInfo = {
    ...mockGpuHardware,
    gpu_verified: false,
  };

  const mockSession: DesktopSession = {
    accessToken: "mock-access-token-abc",
    refreshToken: "mock-refresh-xyz",
    expiresAt: Date.now() + 3600000,
    user: {
      id: "usr-admin-1",
      name: "Omar Founder",
      email: "founder@edclipse.org",
      role: "FOUNDER",
      isSuperAdmin: true,
    },
    capabilities: {
      "platform.users.view": true,
      "support.tickets.view": true,
      "commerce.payments.view": true,
      "staff.roster.view": true,
    },
    device: {
      id: "dev-1",
      label: "Admin-Rig-1",
      status: "ACTIVE",
      registeredAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    },
  };

  describe("TitleBar Component (Frameless Windows 11)", () => {
    it("renders brand symbol, application title, and active view name", () => {
      render(
        <TitleBar
          activeView="overview"
          hardware={mockGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
          theme="dark"
          onToggleTheme={vi.fn()}
          session={mockSession}
        />
      );

      expect(screen.getByText("EDCLIPSE DESKTOP")).toBeInTheDocument();
      expect(screen.getByText("Overview")).toBeInTheDocument();
    });

    it("displays dynamic GPU hardware telemetry when dedicated GPU is detected", () => {
      render(
        <TitleBar
          activeView="overview"
          hardware={mockGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
          theme="dark"
          onToggleTheme={vi.fn()}
          session={mockSession}
        />
      );

      expect(screen.getByText(/RTX 5080/i)).toBeInTheDocument();
    });

    it("gracefully falls back to CPU multi-core hardware pill when GPU is absent", () => {
      render(
        <TitleBar
          activeView="overview"
          hardware={mockCpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
          theme="dark"
          onToggleTheme={vi.fn()}
          session={mockSession}
        />
      );

      expect(screen.getByText(/CPU int8/i)).toBeInTheDocument();
    });

    it("displays live connectivity status beacon", () => {
      const { rerender } = render(
        <TitleBar
          activeView="overview"
          hardware={mockGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
          theme="dark"
          onToggleTheme={vi.fn()}
          session={mockSession}
        />
      );

      expect(screen.getByText("ONLINE (WATCHDOG 60s)")).toBeInTheDocument();

      const simSession: DesktopSession = {
        ...mockSession,
        isSimulated: true,
      };
      rerender(
        <TitleBar
          activeView="overview"
          hardware={mockGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
          theme="dark"
          onToggleTheme={vi.fn()}
          session={simSession}
        />
      );
      expect(screen.getByText("SIMULATION (UNVERIFIED)")).toBeInTheDocument();

      rerender(
        <TitleBar
          activeView="overview"
          hardware={mockGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
          theme="dark"
          onToggleTheme={vi.fn()}
          session={null}
        />
      );
      expect(screen.getByText("OFFLINE (LOCAL WORKSPACE SAFE)")).toBeInTheDocument();
    });

    it("triggers native window controls on minimize, maximize, and close button clicks", () => {
      render(
        <TitleBar
          activeView="overview"
          hardware={mockGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
          theme="dark"
          onToggleTheme={vi.fn()}
          session={mockSession}
        />
      );

      const minimizeBtn = screen.getByTitle("Minimize");
      fireEvent.click(minimizeBtn);
      expect(minimizeWindow).toHaveBeenCalledTimes(1);

      const maximizeBtn = screen.getByTitle("Maximize / Restore");
      fireEvent.click(maximizeBtn);
      expect(toggleMaximizeWindow).toHaveBeenCalledTimes(1);

      const closeBtn = screen.getByTitle("Close");
      fireEvent.click(closeBtn);
      expect(closeWindow).toHaveBeenCalledTimes(1);
    });

    it("calls onToggleTheme when the theme toggle button is clicked", () => {
      const toggleThemeMock = vi.fn();
      render(
        <TitleBar
          activeView="overview"
          hardware={mockGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
          theme="dark"
          onToggleTheme={toggleThemeMock}
          session={mockSession}
        />
      );

      const themeBtn = screen.getByTitle(/Switch Theme/i);
      fireEvent.click(themeBtn);
      expect(toggleThemeMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("Sidebar Navigation Component & Proposed Students View", () => {
    it("renders Students navigation item with (Proposed) status badge", () => {
      render(
        <Sidebar
          activeView="overview"
          onSelectView={vi.fn()}
          hardware={mockGpuHardware}
          session={mockSession}
          authState={"AUTHENTICATED" as DesktopAuthState}
          onOpenAuth={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
        />
      );

      expect(screen.getByText("Students")).toBeInTheDocument();
      expect(screen.getByText("Proposed")).toBeInTheDocument();
    });

    it("displays dynamic inference badge matching hardware", () => {
      const { rerender } = render(
        <Sidebar
          activeView="overview"
          onSelectView={vi.fn()}
          hardware={mockGpuHardware}
          session={mockSession}
          authState={"AUTHENTICATED" as DesktopAuthState}
          onOpenAuth={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
        />
      );

      expect(screen.getByText("RTX")).toBeInTheDocument();

      rerender(
        <Sidebar
          activeView="overview"
          onSelectView={vi.fn()}
          hardware={mockCpuHardware}
          session={mockSession}
          authState={"AUTHENTICATED" as DesktopAuthState}
          onOpenAuth={vi.fn()}
          isCollapsed={false}
          onToggleCollapse={vi.fn()}
        />
      );

      expect(screen.getByText("CPU")).toBeInTheDocument();
    });
  });

  describe("PlaceholderView Component (Proposal & SSO Delegation)", () => {
    it("renders proposal notice banner, requirements and single-click SSO launch button", async () => {
      const launchSpy = vi.spyOn(desktopAdminSso, "launchAdminPortal").mockResolvedValue({ success: true });

      render(
        <PlaceholderView
          title="Students Directory & Enrollment Operations"
          targetPhase="Phase 2.8 Batch 6 (Proposed Specification)"
          requiredCapability="users.directory.view"
          description="Detailed directory of enrolled students, course access grants, and subscription status."
          session={mockSession}
          features={[
            "Server-authoritative residency badge derivation (PK / IN / GLOBAL)",
            "Strict PII redaction for phone numbers, payment tokens, and raw IP logs",
          ]}
        />
      );

      expect(screen.getByText("Students Directory & Enrollment Operations")).toBeInTheDocument();
      expect(screen.getByText("STAGE 1 DESIGN PROPOSAL")).toBeInTheDocument();
      expect(screen.getByText("Founder Governance & Zero Backend Invention Rule")).toBeInTheDocument();

      const ssoButton = screen.getByText("Open in Web Admin");
      expect(ssoButton).toBeInTheDocument();

      fireEvent.click(ssoButton);
      await waitFor(() => {
        expect(launchSpy).toHaveBeenCalledWith("/admin/users", mockSession);
      });
    });

    it("hides SSO launch button when user lacks required capability", () => {
      const unprivilegedSession: DesktopSession = {
        ...mockSession,
        user: {
          ...mockSession.user!,
          role: "STAFF",
          isSuperAdmin: false,
        },
        capabilities: {},
      };

      render(
        <PlaceholderView
          title="Students Directory & Enrollment Operations"
          targetPhase="Phase 2.8 Batch 6"
          requiredCapability="users.directory.view"
          description="Student directory"
          features={["Directory search", "Residency validation"]}
          session={unprivilegedSession}
        />
      );

      expect(screen.queryByText("Open in Web Admin")).not.toBeInTheDocument();
    });

    it("hides SSO launch button when staff session is expired", () => {
      const expiredSession: DesktopSession = {
        ...mockSession,
        expiresAt: Date.now() - 60000,
      };

      render(
        <PlaceholderView
          title="Students Directory & Enrollment Operations"
          targetPhase="Phase 2.8 Batch 6"
          requiredCapability="users.directory.view"
          description="Student directory"
          features={["Directory search", "Residency validation"]}
          session={expiredSession}
        />
      );

      expect(screen.queryByText("Open in Web Admin")).not.toBeInTheDocument();
    });
  });

  describe("LockedWelcomeScreen Component (Fail-Closed State)", () => {
    it("renders locked screen with authentication trigger and notice when locked", () => {
      render(
        <LockedWelcomeScreen
          onLoginSuccess={vi.fn()}
          initialError="Session revoked by administrator"
        />
      );

      expect(screen.getByText("Sign In with Staff Account")).toBeInTheDocument();
      expect(screen.getByText("Authentication Notice")).toBeInTheDocument();
      expect(screen.getByText("Session revoked by administrator")).toBeInTheDocument();
    });
  });

  describe("HardwareStatusView Component (Dynamic Detection & Telemetry)", () => {
    it("renders unverified warning badge when GPU is detected but unverified", () => {
      render(
        <HardwareStatusView
          hardware={mockUnverifiedGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
        />
      );

      expect(screen.getByText("GPU Detected (Unverified)")).toBeInTheDocument();
    });

    it("renders CPU fallback badge when GPU is absent", () => {
      render(
        <HardwareStatusView
          hardware={mockCpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
        />
      );

      expect(screen.getByText("CPU Fallback Active")).toBeInTheDocument();
    });

    it("renders live verified CUDA badge when GPU is detected and verified", () => {
      render(
        <HardwareStatusView
          hardware={mockGpuHardware}
          onRefreshHardware={vi.fn()}
          isRefreshing={false}
        />
      );

      expect(screen.getByText("Live Verified (CUDA)")).toBeInTheDocument();
      expect(screen.getAllByText(/RTX 5080/i).length).toBeGreaterThan(0);
    });
  });

  describe("AdminQuickNav Component (SSO Bridge & Capability Protection)", () => {
    it("renders dropdown button and toggles portal menu on click", () => {
      render(<AdminQuickNav session={mockSession} />);

      const toggleButton = screen.getByRole("button", { name: /Admin Portals/i });
      expect(toggleButton).toBeInTheDocument();
      expect(screen.queryByText("Web Admin Consoles")).not.toBeInTheDocument();

      fireEvent.click(toggleButton);
      expect(screen.getByText("Web Admin Consoles")).toBeInTheDocument();
      expect(screen.getByText("Student Directory")).toBeInTheDocument();
    });

    it("delegates to launchAdminPortal when authorized portal item is clicked", async () => {
      const launchSpy = vi.spyOn(desktopAdminSso, "launchAdminPortal").mockResolvedValue({ success: true });

      render(<AdminQuickNav session={mockSession} />);

      const toggleButton = screen.getByRole("button", { name: /Admin Portals/i });
      fireEvent.click(toggleButton);

      const studentPortalBtn = screen.getByText("Student Directory").closest("button")!;
      fireEvent.click(studentPortalBtn);

      await waitFor(() => {
        expect(launchSpy).toHaveBeenCalledWith("/admin/users", mockSession);
      });
    });
  });
});
