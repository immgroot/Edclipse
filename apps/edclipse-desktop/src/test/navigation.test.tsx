import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { Sidebar } from "../components/Sidebar";
import { DesktopSession, DesktopAuthState } from "../types";

describe("Sidebar Navigation Component (Sidebar.tsx)", () => {
  const defaultProps = {
    activeView: "overview" as const,
    onSelectView: vi.fn(),
    hardware: null,
    session: null,
    authState: "SIGNED_OUT" as DesktopAuthState,
    onOpenAuth: vi.fn(),
    isCollapsed: false,
    onToggleCollapse: vi.fn(),
  };

  it("renders main navigation sections and titles", () => {
    render(<Sidebar {...defaultProps} />);

    expect(screen.getByText("HOME")).toBeInTheDocument();
    expect(screen.getByText("CONTENT MANAGEMENT")).toBeInTheDocument();
    expect(screen.getByText("PLATFORM MANAGEMENT")).toBeInTheDocument();
    expect(screen.getByText("SYSTEM")).toBeInTheDocument();

    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.getByText("AI Subtitle Studio")).toBeInTheDocument();
    expect(screen.getByText("Hardware & Resources")).toBeInTheDocument();
  });

  it("triggers onSelectView when a top-level nav item is clicked", () => {
    const onSelectView = vi.fn();
    render(<Sidebar {...defaultProps} onSelectView={onSelectView} />);

    const dashboardBtn = screen.getByText("Dashboard");
    fireEvent.click(dashboardBtn);

    expect(onSelectView).toHaveBeenCalledWith("overview");

    const hardwareBtn = screen.getByText("Hardware & Resources");
    fireEvent.click(hardwareBtn);

    expect(onSelectView).toHaveBeenCalledWith("hardware");
  });

  it("displays course sub-items and allows selecting course subviews", () => {
    const onSelectView = vi.fn();
    render(<Sidebar {...defaultProps} onSelectView={onSelectView} />);

    expect(screen.getByText("All Courses")).toBeInTheDocument();
    expect(screen.getByText("Media Library")).toBeInTheDocument();
    expect(screen.getByText("Course Workspace")).toBeInTheDocument();
    expect(screen.getByText("Smart Course Importer")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Smart Course Importer"));
    expect(onSelectView).toHaveBeenCalledWith("importer");
  });

  it("toggles course sub-menu collapse when My Courses button is clicked", () => {
    render(<Sidebar {...defaultProps} />);

    const myCoursesBtn = screen.getByText("My Courses");
    expect(screen.getByText("Smart Course Importer")).toBeInTheDocument();

    // Click to collapse
    fireEvent.click(myCoursesBtn);
    expect(screen.queryByText("Smart Course Importer")).not.toBeInTheDocument();

    // Click to re-expand
    fireEvent.click(myCoursesBtn);
    expect(screen.getByText("Smart Course Importer")).toBeInTheDocument();
  });

  it("shows Staff Sign In button when unauthenticated", () => {
    const onOpenAuth = vi.fn();
    render(
      <Sidebar
        {...defaultProps}
        authState="SIGNED_OUT"
        session={null}
        onOpenAuth={onOpenAuth}
      />
    );

    const signInBtn = screen.getByText("Staff Sign In");
    expect(signInBtn).toBeInTheDocument();

    fireEvent.click(signInBtn);
    expect(onOpenAuth).toHaveBeenCalledTimes(1);
  });

  it("displays staff user details and role pill when authenticated", () => {
    const mockSession: DesktopSession = {
      accessToken: "valid-jwt",
      refreshToken: "refresh-jwt",
      user: {
        id: "staff-99",
        name: "Dr. Jane Doe",
        email: "jane@edclipse.com",
        role: "ADMIN",
        isSuperAdmin: true,
      },
      device: {
        id: "dvc_99",
        label: "Admin Device",
        status: "ACTIVE",
        registeredAt: "2026-10-17T00:00:00Z",
        lastSeenAt: "2026-10-17T00:00:00Z",
      },
      capabilities: { "content.curriculum.view": true },
      expiresAt: Date.now() + 3600000,
      isSimulated: false,
    };

    render(
      <Sidebar
        {...defaultProps}
        authState="AUTHENTICATED"
        session={mockSession}
      />
    );

    expect(screen.getByText("Dr. Jane Doe")).toBeInTheDocument();
    expect(screen.getByText("ADMIN")).toBeInTheDocument();
    expect(screen.queryByText("Staff Sign In")).not.toBeInTheDocument();
  });
});
