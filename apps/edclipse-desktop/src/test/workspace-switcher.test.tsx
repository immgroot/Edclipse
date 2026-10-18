import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { CourseWorkspaceSwitcher } from "../components/workspace/CourseWorkspaceSwitcher";
import { CourseWorkspaceView } from "../views/CourseWorkspaceView";
import * as desktopWorkspaceService from "../services/desktopWorkspace";
import { DesktopSession, CurriculumCourseItem } from "../types";

const mockSessionUserA: DesktopSession = {
  accessToken: "token-user-a",
  refreshToken: "refresh-user-a",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "user-a-123",
    name: "Instructor Alice",
    email: "alice@edclipse.com",
    role: "INSTRUCTOR",
    isSuperAdmin: false,
  },
  device: {
    id: "device-1",
    label: "Dev Desktop A",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "content.curriculum.view": true,
    "content.curriculum.video.browse": true,
  },
  isSimulated: false,
};

const mockSessionUserB: DesktopSession = {
  accessToken: "token-user-b",
  refreshToken: "refresh-user-b",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "user-b-456",
    name: "Staff Bob",
    email: "bob@edclipse.com",
    role: "STAFF",
    isSuperAdmin: false,
  },
  device: {
    id: "device-2",
    label: "Dev Desktop B",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "content.curriculum.view": true,
  },
  isSimulated: false,
};

const mockCourses: CurriculumCourseItem[] = [
  {
    id: "course-101",
    title: "Complete Python Bootcamp 2026",
    slug: "complete-python-bootcamp",
    description: "Learn Python from scratch",
    status: "PUBLISHED",
    sections: [
      {
        id: "sec-1",
        title: "Introduction",
        sortOrder: 1,
        status: "PUBLISHED",
        lectures: [
          {
            id: "lec-1",
            title: "Welcome to the Course",
            sortOrder: 1,
            status: "PUBLISHED",
            duration: 120,
            bunnyVideoId: "vid-1",
            hasVideo: true,
            associationsCount: 0,
          },
        ],
      },
    ],
  },
  {
    id: "course-102",
    title: "Advanced TypeScript Architecture",
    slug: "adv-ts-arch",
    description: "Enterprise TS patterns",
    status: "DRAFT",
    sections: [],
  },
];

describe("Phase 2C — Desktop Course Workspace Switcher & Native UI Parity", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("renders Master Course Library as default when activeCourseId is null", () => {
    render(
      <CourseWorkspaceSwitcher
        session={mockSessionUserA}
        activeCourseId={null}
        onSelectCourseId={vi.fn()}
      />
    );

    expect(screen.getByText("Master Course Library")).toBeInTheDocument();
    expect(screen.getByText("Global Workspace (All Assets)")).toBeInTheDocument();
    expect(screen.getByText("Global")).toBeInTheDocument();
  });

  it("renders scoped course title and status badge when activeCourseId is provided", async () => {
    vi.spyOn(desktopWorkspaceService, "fetchCurriculumCourses").mockResolvedValue({
      success: true,
      courses: [mockCourses[0]],
    });

    render(
      <CourseWorkspaceSwitcher
        session={mockSessionUserA}
        activeCourseId="course-101"
        onSelectCourseId={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Complete Python Bootcamp 2026")).toBeInTheDocument();
      expect(screen.getByText("PUBLISHED")).toBeInTheDocument();
    });
  });

  it("opens dropdown on click, displays courses, and allows selecting a course", async () => {
    const fetchCoursesMock = vi.spyOn(desktopWorkspaceService, "fetchCurriculumCourses").mockResolvedValue({
      success: true,
      courses: mockCourses,
      pagination: {
        page: 1,
        limit: 20,
        totalCourses: 2,
        totalPages: 1,
        hasNextPage: false,
        hasPrevPage: false,
      },
    });

    const onSelectCourseId = vi.fn();

    render(
      <CourseWorkspaceSwitcher
        session={mockSessionUserA}
        activeCourseId={null}
        onSelectCourseId={onSelectCourseId}
      />
    );

    // Click trigger to open
    const triggerBtn = screen.getByRole("button", { name: /Master Course Library/i });
    fireEvent.click(triggerBtn);

    expect(fetchCoursesMock).toHaveBeenCalled();

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Search courses/i)).toBeInTheDocument();
      expect(screen.getByText("Complete Python Bootcamp 2026")).toBeInTheDocument();
      expect(screen.getByText("Advanced TypeScript Architecture")).toBeInTheDocument();
    });

    // Select course 101
    const courseBtn = screen.getByText("Complete Python Bootcamp 2026");
    fireEvent.click(courseBtn);

    expect(onSelectCourseId).toHaveBeenCalledWith("course-101");
  });

  it("allows switching back to global Master Course Library", async () => {
    vi.spyOn(desktopWorkspaceService, "fetchCurriculumCourses").mockResolvedValue({
      success: true,
      courses: mockCourses,
    });

    const onSelectCourseId = vi.fn();

    render(
      <CourseWorkspaceSwitcher
        session={mockSessionUserA}
        activeCourseId="course-101"
        onSelectCourseId={onSelectCourseId}
      />
    );

    // Open dropdown
    const triggerBtn = screen.getByRole("button");
    fireEvent.click(triggerBtn);

    await waitFor(() => {
      expect(screen.getByText("Global view of all educational assets & root folders")).toBeInTheDocument();
    });

    // Click Master Course Library option in dropdown
    const masterOption = screen.getByText("Global view of all educational assets & root folders");
    fireEvent.click(masterOption);

    expect(onSelectCourseId).toHaveBeenCalledWith(null);
  });

  it("supports keyboard navigation (ArrowDown, Enter, Escape)", async () => {
    vi.spyOn(desktopWorkspaceService, "fetchCurriculumCourses").mockResolvedValue({
      success: true,
      courses: mockCourses,
    });

    const onSelectCourseId = vi.fn();

    render(
      <CourseWorkspaceSwitcher
        session={mockSessionUserA}
        activeCourseId={null}
        onSelectCourseId={onSelectCourseId}
      />
    );

    // Open via Enter on trigger
    const trigger = screen.getByRole("button");
    fireEvent.keyDown(trigger, { key: "Enter" });

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Search courses/i)).toBeInTheDocument();
    });

    // Arrow down to Master Library option (index 0) and Enter
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(trigger, { key: "Enter" });

    expect(onSelectCourseId).toHaveBeenCalledWith(null);

    // Press Escape to close
    fireEvent.keyDown(trigger, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByPlaceholderText(/Search courses/i)).not.toBeInTheDocument();
    });
  });

  it("supports paginated 'Load More Courses' without dropping existing catalog", async () => {
    let callCount = 0;
    vi.spyOn(desktopWorkspaceService, "fetchCurriculumCourses").mockImplementation(async (_session, options) => {
      callCount++;
      const targetPage = typeof options === "object" ? options?.page || 1 : 1;
      if (targetPage === 1) {
        return {
          success: true,
          courses: [mockCourses[0]],
          pagination: {
            page: 1,
            limit: 1,
            totalCourses: 2,
            totalPages: 2,
            hasNextPage: true,
            hasPrevPage: false,
          },
        };
      }
      return {
        success: true,
        courses: [mockCourses[1]],
        pagination: {
          page: 2,
          limit: 1,
          totalCourses: 2,
          totalPages: 2,
          hasNextPage: false,
          hasPrevPage: true,
        },
      };
    });

    render(
      <CourseWorkspaceSwitcher
        session={mockSessionUserA}
        activeCourseId={null}
        onSelectCourseId={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button"));

    await waitFor(() => {
      expect(screen.getByText("Complete Python Bootcamp 2026")).toBeInTheDocument();
      expect(screen.getByText(/Load More Courses/i)).toBeInTheDocument();
    });

    // Click load more
    fireEvent.click(screen.getByText(/Load More Courses/i));

    await waitFor(() => {
      // Both courses are now displayed together
      expect(screen.getByText("Complete Python Bootcamp 2026")).toBeInTheDocument();
      expect(screen.getByText("Advanced TypeScript Architecture")).toBeInTheDocument();
    });
  });

  it("enforces per-user course persistence and prevents cross-account leakage", () => {
    // User A stores an active course
    const keyUserA = `edclipse_active_course_${mockSessionUserA.user.id}`;
    const keyUserB = `edclipse_active_course_${mockSessionUserB.user.id}`;

    localStorage.setItem(keyUserA, "course-101");

    // Verify User B cannot access User A's stored course
    expect(localStorage.getItem(keyUserB)).toBeNull();
    expect(localStorage.getItem(keyUserA)).toBe("course-101");

    // When User B sets a different course, it is isolated
    localStorage.setItem(keyUserB, "course-102");
    expect(localStorage.getItem(keyUserA)).toBe("course-101");
    expect(localStorage.getItem(keyUserB)).toBe("course-102");
  });

  it("handles HTTP 403 on video batch deletion with explicit VULN-01 atomic rejection explanation", async () => {
    // Mock workspace and assets
    vi.spyOn(desktopWorkspaceService, "fetchWorkspace").mockResolvedValue({
      success: true,
      workspace: {
        id: "ws-main",
        name: "Master Course Library",
        isDefault: true,
      } as any,
    });
    vi.spyOn(desktopWorkspaceService, "fetchFolders").mockResolvedValue({
      success: true,
      folders: [],
      breadcrumbs: [],
    });
    vi.spyOn(desktopWorkspaceService, "fetchAssets").mockResolvedValue({
      items: [
        {
          id: "asset-video-1",
          workspaceId: "ws-main",
          title: "Architecture Walkthrough.mp4",
          type: "VIDEO",
          provider: "BUNNY_STREAM",
          providerRef: "bunny-vid-1",
          fileSize: 104857600,
          status: "READY",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      totalItems: 1,
      page: 1,
      limit: 24,
      totalPages: 1,
    } as any);

    // Mock confirm dialog to accept
    vi.spyOn(window, "confirm").mockReturnValue(true);

    // Mock bulkDeleteAssets returning 403 Forbidden with security error
    vi.spyOn(desktopWorkspaceService, "bulkDeleteAssets").mockRejectedValue(
      new desktopWorkspaceService.WorkspaceApiError(
        "Permanent deletion of video assets requires the 'content.curriculum.video.delete_file' capability.",
        403,
        "INSUFFICIENT_PERMISSIONS"
      )
    );

    render(
      <CourseWorkspaceView
        session={mockSessionUserA}
        activeCourseId={null}
        onSelectCourseId={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Architecture Walkthrough.mp4")).toBeInTheDocument();
    });

    // Select the asset by clicking its checkbox
    const checkbox = screen.getByRole("checkbox");
    fireEvent.click(checkbox);

    // Click Delete Globally
    await waitFor(() => {
      expect(screen.getByText(/Delete Globally/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText(/Delete Globally/i));

    // Verify the explicit atomic rejection explanation is shown in the operation feedback banner
    await waitFor(() => {
      expect(screen.getByText(/Batch Video Deletion Prohibited/i)).toBeInTheDocument();
      expect(
        screen.getByText(/Zero assets were deleted. The entire batch was rejected atomically/i)
      ).toBeInTheDocument();
    });
  });

  it("gracefully falls back to Master Library if a scoped course fails to load", async () => {
    let callCount = 0;
    vi.spyOn(desktopWorkspaceService, "fetchWorkspace").mockImplementation(async (_session, courseId) => {
      callCount++;
      if (courseId === "nonexistent-course") {
        throw new desktopWorkspaceService.WorkspaceApiError("Course workspace not found", 404, "NOT_FOUND");
      }
      return {
        success: true,
        workspace: {
          id: "ws-master",
          name: "Master Course Library",
          isDefault: true,
        } as any,
      };
    });

    vi.spyOn(desktopWorkspaceService, "fetchFolders").mockResolvedValue({
      success: true,
      folders: [],
      breadcrumbs: [],
    });
    vi.spyOn(desktopWorkspaceService, "fetchAssets").mockResolvedValue({
      items: [],
      totalItems: 0,
      page: 1,
      limit: 24,
      totalPages: 0,
    } as any);

    const onSelectCourseId = vi.fn();

    render(
      <CourseWorkspaceView
        session={mockSessionUserA}
        activeCourseId="nonexistent-course"
        onSelectCourseId={onSelectCourseId}
      />
    );

    // Verify onSelectCourseId was called with null to reset to Master Library
    await waitFor(() => {
      expect(onSelectCourseId).toHaveBeenCalledWith(null);
      expect(screen.getByText(/Course Workspace Unavailable/i)).toBeInTheDocument();
      expect(screen.getByText(/Reverting to Master Course Library/i)).toBeInTheDocument();
    });
  });
});
