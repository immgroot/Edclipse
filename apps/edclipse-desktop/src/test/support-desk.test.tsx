import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import { SupportDeskView } from "../views/SupportDeskView";
import * as desktopSupportDeskService from "../services/desktopSupportDesk";
import * as desktopAdminSsoService from "../services/desktopAdminSso";
import {
  DesktopSession,
  SupportTicketSummaryDTO,
  SupportTicketDetailDTO,
  StaffMemberOptionDTO,
} from "../types";

const mockStaffSession: DesktopSession = {
  accessToken: "mock-access-token-staff",
  refreshToken: "mock-refresh-token-staff",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "usr_staff_alex",
    name: "Dr. Alex Vance",
    email: "alex.vance@edclipse.com",
    role: "ADMINISTRATOR",
    isSuperAdmin: false,
  },
  device: {
    id: "device-test-1",
    label: "Staff Workstation",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "support.ticket.view": true,
    "support.desk.queue.view": true,
    "support.ticket.reply": true,
    "support.ticket.internal_notes.post": true,
    "support.ticket.internal_notes.view": true,
    "support.ticket.status.change": true,
    "support.ticket.assign_agent": true,
  },
  isSimulated: false,
};

const mockUnprivilegedSession: DesktopSession = {
  ...mockStaffSession,
  user: {
    ...mockStaffSession.user,
    id: "usr_limited_staff",
    name: "Limited Staff",
  },
  capabilities: {},
};

const mockSampleTickets: SupportTicketSummaryDTO[] = [
  {
    id: "tkt_alpha_1",
    reference: "#SUP-001",
    subject: "Video playback audio sync delay",
    category: "COURSE_VIDEO",
    status: "OPEN",
    priority: "HIGH",
    slaStatus: "ON_TRACK",
    calculatedSlaStatus: "HEALTHY",
    userId: "usr_student_1",
    userName: "Jordan Lee",
    userEmail: "jordan@example.com",
    assignedStaffId: "usr_staff_alex",
    assignedStaffName: "Dr. Alex Vance",
    teamId: null,
    teamName: null,
    messagesCount: 3,
    attachmentsCount: 0,
    isUnreadForStaff: true,
    createdAt: "2026-10-18T10:00:00.000Z",
    updatedAt: "2026-10-18T12:00:00.000Z",
  },
  {
    id: "tkt_beta_2",
    reference: "#SUP-002",
    subject: "Refund request for duplicate charge",
    category: "PAYMENT",
    status: "WAITING_FOR_USER",
    priority: "URGENT",
    slaStatus: "BREACHED",
    calculatedSlaStatus: "BREACHED",
    userId: "usr_student_2",
    userName: "Elena Rostova",
    userEmail: "elena@example.com",
    assignedStaffId: null,
    assignedStaffName: null,
    teamId: null,
    teamName: null,
    messagesCount: 1,
    attachmentsCount: 0,
    isUnreadForStaff: false,
    createdAt: "2026-10-18T08:00:00.000Z",
    updatedAt: "2026-10-18T09:00:00.000Z",
  },
];

const mockTicketDetail: SupportTicketDetailDTO = {
  id: "tkt_alpha_1",
  reference: "#SUP-001",
  subject: "Video playback audio sync delay",
  category: "COURSE_VIDEO",
  status: "OPEN",
  priority: "HIGH",
  slaStatus: "ON_TRACK",
  calculatedSlaStatus: "HEALTHY",
  user: {
    id: "usr_student_1",
    name: "Jordan Lee",
    email: "jordan@example.com",
    status: "ACTIVE",
    membershipType: "PRO_PLUS",
    createdAt: "2026-08-01T10:00:00.000Z",
  },
  assignedStaff: {
    id: "usr_staff_alex",
    name: "Dr. Alex Vance",
    email: "alex.vance@edclipse.com",
    role: "ADMINISTRATOR",
  },
  team: null,
  messages: [
    {
      id: "msg_1",
      body: "The audio delays behind video after 10 minutes of watching.",
      senderType: "USER",
      isInternalNote: false,
      senderId: "usr_student_1",
      senderName: "Jordan Lee",
      createdAt: "2026-10-18T10:00:00.000Z",
    },
    {
      id: "msg_2",
      body: "Internal Note: Checked transcoder chunk timestamps. Re-encoding job queued.",
      senderType: "STAFF",
      isInternalNote: true,
      senderId: "usr_staff_alex",
      senderName: "Dr. Alex Vance",
      createdAt: "2026-10-18T10:15:00.000Z",
    },
  ],
  attachments: [],
  createdAt: "2026-10-18T10:00:00.000Z",
  updatedAt: "2026-10-18T12:00:00.000Z",
  isUnreadForStaff: false,
};

const mockStaffList: StaffMemberOptionDTO[] = [
  {
    id: "usr_staff_alex",
    name: "Dr. Alex Vance",
    email: "alex.vance@edclipse.com",
    role: "ADMINISTRATOR",
    activeTicketsCount: 1,
  },
  {
    id: "usr_staff_sarah",
    name: "Sarah Connor",
    email: "sarah@edclipse.com",
    role: "ADMIN",
    activeTicketsCount: 0,
  },
];

describe("Phase 2.2 — Native Desktop Support Desk Management Console", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.spyOn(desktopSupportDeskService, "fetchSupportQueue").mockResolvedValue({
      success: true,
      queueCounts: {
        ACTIVE: 1,
        RESOLVED: 0,
        ME: 1,
        URGENT_HIGH: 1,
      },
      tickets: mockSampleTickets,
      pagination: {
        total: 2,
        page: 1,
        limit: 25,
        totalPages: 1,
      },
    });

    vi.spyOn(desktopSupportDeskService, "fetchTicketDetails").mockResolvedValue({
      success: true,
      ticket: mockTicketDetail,
    });

    vi.spyOn(desktopSupportDeskService, "fetchStaffOptions").mockResolvedValue({
      success: true,
      staff: mockStaffList,
    });
  });

  it("1. Renders authentication required prompt when session is null", () => {
    const handleAuth = vi.fn();
    render(
      <SupportDeskView
        session={null}
        onNavigateHome={vi.fn()}
        onOpenAuth={handleAuth}
      />
    );

    expect(screen.getByText("Staff Authentication Required")).toBeDefined();
    const loginBtn = screen.getByRole("button", { name: /sign in as staff/i });
    fireEvent.click(loginBtn);
    expect(handleAuth).toHaveBeenCalledOnce();
  });

  it("2. Renders PermissionDeniedState when staff lacks support.ticket.view capability", () => {
    const handleHome = vi.fn();
    render(
      <SupportDeskView
        session={mockUnprivilegedSession}
        onNavigateHome={handleHome}
      />
    );

    expect(screen.getByText("support.ticket.view")).toBeDefined();
    expect(screen.getByText(/Return to Overview/i)).toBeDefined();
  });

  it("3. Loads queue and automatically selects first ticket when authorized", async () => {
    render(
      <SupportDeskView
        session={mockStaffSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(desktopSupportDeskService.fetchSupportQueue).toHaveBeenCalled();
      expect(screen.getByText("Support Desk Control Center")).toBeDefined();
      const queuePane = screen.getByTestId("support-queue-pane");
      expect(within(queuePane).getByText("#SUP-001")).toBeDefined();
      expect(within(queuePane).getByText("#SUP-002")).toBeDefined();
    });

    // Verify detail pane loaded first ticket
    await waitFor(() => {
      const detailPane = screen.getByTestId("support-detail-pane");
      expect(within(detailPane).getByRole("heading", { level: 2, name: /Video playback audio sync delay/i })).toBeDefined();
      expect(within(detailPane).getAllByText("Jordan Lee").length).toBeGreaterThan(0);
    });
  });

  it("4. Displays SLA status and priority badges correctly", async () => {
    render(
      <SupportDeskView
        session={mockStaffSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      const queuePane = screen.getByTestId("support-queue-pane");
      expect(within(queuePane).getByText("SLA HEALTHY")).toBeDefined();
      expect(within(queuePane).getByText("SLA BREACH")).toBeDefined();
      expect(within(queuePane).getByText("HIGH")).toBeDefined();
      expect(within(queuePane).getByText("URGENT")).toBeDefined();
    });
  });

  it("5. Internal Note Confidentiality: hides internal notes when staff lacks support.ticket.internal_notes.view", async () => {
    const sessionWithoutNoteView: DesktopSession = {
      ...mockStaffSession,
      capabilities: {
        ...mockStaffSession.capabilities,
        "support.ticket.internal_notes.view": false,
      },
    };

    render(
      <SupportDeskView
        session={sessionWithoutNoteView}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      const detailPane = screen.getByTestId("support-detail-pane");
      expect(within(detailPane).getByRole("heading", { level: 2, name: /Video playback audio sync delay/i })).toBeDefined();
    });

    // Public message should be visible
    expect(screen.getByText("The audio delays behind video after 10 minutes of watching.")).toBeDefined();

    // Internal note must NOT be rendered in the DOM
    expect(screen.queryByText(/\[INTERNAL NOTE — STAFF ONLY\]/i)).toBeNull();
    expect(screen.queryByText(/Transcoder chunk timestamps/i)).toBeNull();
  });

  it("6. Submits public ticket reply and refreshes message thread", async () => {
    const sendReplySpy = vi.spyOn(desktopSupportDeskService, "sendTicketReply").mockResolvedValue({
      success: true,
      message: "Reply sent.",
    });

    render(
      <SupportDeskView
        session={mockStaffSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      const detailPane = screen.getByTestId("support-detail-pane");
      expect(within(detailPane).getByRole("heading", { level: 2, name: /Video playback audio sync delay/i })).toBeDefined();
    });

    const replyInput = screen.getByPlaceholderText(/Type public reply to student/i);
    fireEvent.change(replyInput, { target: { value: "We have purged and re-encoded the video stream." } });

    const submitBtn = screen.getByRole("button", { name: /Send Reply/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(sendReplySpy).toHaveBeenCalledWith(
        "tkt_alpha_1",
        {
          body: "We have purged and re-encoded the video stream.",
          isInternalNote: false,
          statusUpdate: undefined,
        },
        mockStaffSession
      );
    });
  });

  it("7. Submits internal staff note when Internal Note mode is activated", async () => {
    const sendReplySpy = vi.spyOn(desktopSupportDeskService, "sendTicketReply").mockResolvedValue({
      success: true,
      message: "Internal note posted.",
    });

    render(
      <SupportDeskView
        session={mockStaffSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      const detailPane = screen.getByTestId("support-detail-pane");
      expect(within(detailPane).getByRole("heading", { level: 2, name: /Video playback audio sync delay/i })).toBeDefined();
    });

    // Switch to Internal Staff Note tab
    const noteTabBtn = screen.getByRole("button", { name: /Internal Staff Note/i });
    fireEvent.click(noteTabBtn);

    const noteInput = screen.getByPlaceholderText(/Type internal investigation notes/i);
    fireEvent.change(noteInput, { target: { value: "Re-encoding confirmed fixed at 1080p." } });

    const submitBtn = screen.getByRole("button", { name: /Post Internal Note/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(sendReplySpy).toHaveBeenCalledWith(
        "tkt_alpha_1",
        {
          body: "Re-encoding confirmed fixed at 1080p.",
          isInternalNote: true,
          statusUpdate: undefined,
        },
        mockStaffSession
      );
    });
  });

  it("8. Reassigns staff member and gracefully displays optimistic concurrency conflict (409)", async () => {
    const updateSpy = vi
      .spyOn(desktopSupportDeskService, "updateTicketStatus")
      .mockRejectedValueOnce(
        new desktopSupportDeskService.SupportConcurrencyConflictError(
          "Assignment changed concurrently."
        )
      );

    render(
      <SupportDeskView
        session={mockStaffSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      const detailPane = screen.getByTestId("support-detail-pane");
      expect(within(detailPane).getByRole("heading", { level: 2, name: /Video playback audio sync delay/i })).toBeDefined();
    });

    // Change assignee to Sarah Connor
    const assigneeSelect = screen.getByDisplayValue(/Dr. Alex Vance/i);
    fireEvent.change(assigneeSelect, { target: { value: "usr_staff_sarah" } });

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        "tkt_alpha_1",
        {
          assignedToStaffId: "usr_staff_sarah",
          expectedPreviousAssigneeId: "usr_staff_alex",
        },
        mockStaffSession
      );
      expect(screen.getByText(/Concurrency Conflict/i)).toBeDefined();
    });
  });

  it("9. Seamless Web SSO Fallback: invokes launchAdminPortal with /admin/support destination", async () => {
    const ssoSpy = vi.spyOn(desktopAdminSsoService, "launchAdminPortal").mockResolvedValue({
      success: true,
    });

    render(
      <SupportDeskView
        session={mockStaffSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Open in Web Portal")).toBeDefined();
    });

    const webPortalBtn = screen.getByRole("button", { name: /Open in Web Portal/i });
    fireEvent.click(webPortalBtn);

    await waitFor(() => {
      expect(ssoSpy).toHaveBeenCalledWith("/admin/support", mockStaffSession);
    });
  });

  it("10. Retry Loading and Conflict Reload trigger fresh network fetch even when selectedTicketId is unchanged", async () => {
    const fetchDetailSpy = vi.spyOn(desktopSupportDeskService, "fetchTicketDetails");

    render(
      <SupportDeskView
        session={mockStaffSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(fetchDetailSpy).toHaveBeenCalled();
    });

    const initialCallCount = fetchDetailSpy.mock.calls.length;

    // Trigger conflict banner
    vi.spyOn(desktopSupportDeskService, "updateTicketStatus").mockRejectedValueOnce(
      new desktopSupportDeskService.SupportConcurrencyConflictError("Conflict")
    );
    const assigneeSelect = screen.getByDisplayValue(/Dr. Alex Vance/i);
    fireEvent.change(assigneeSelect, { target: { value: "usr_staff_sarah" } });

    await waitFor(() => {
      expect(screen.getByText(/Concurrency Conflict/i)).toBeDefined();
    });

    // Click Reload button on the conflict banner
    const reloadBtn = screen.getByRole("button", { name: /^Reload$/i });
    fireEvent.click(reloadBtn);

    await waitFor(() => {
      expect(fetchDetailSpy.mock.calls.length).toBeGreaterThan(initialCallCount);
    });
  });

  it("11. Priority dropdown disabled condition respects support.ticket.priority.change capability", async () => {
    // 11a: Session with capability allows priority change
    const sessionWithPriority: DesktopSession = {
      ...mockStaffSession,
      capabilities: {
        ...mockStaffSession.capabilities,
        "support.ticket.priority.change": true,
      },
    };

    const { unmount } = render(
      <SupportDeskView
        session={sessionWithPriority}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      const detailPane = screen.getByTestId("support-detail-pane");
      expect(within(detailPane).getByRole("heading", { level: 2, name: /Video playback audio sync delay/i })).toBeDefined();
    });

    const prioritySelect = screen.getByTitle("Ticket Priority") as HTMLSelectElement;
    expect(prioritySelect.disabled).toBe(false);

    unmount();

    // 11b: Session without capability disables priority change for non-super
    const sessionWithoutPriority: DesktopSession = {
      ...mockStaffSession,
      user: {
        ...mockStaffSession.user,
        isSuperAdmin: false,
      },
      capabilities: {
        ...mockStaffSession.capabilities,
        "support.ticket.priority.change": false,
      },
    };

    render(
      <SupportDeskView
        session={sessionWithoutPriority}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      const detailPane = screen.getByTestId("support-detail-pane");
      expect(within(detailPane).getByRole("heading", { level: 2, name: /Video playback audio sync delay/i })).toBeDefined();
    });

    const prioritySelectDisabled = screen.getByTitle("Ticket Priority") as HTMLSelectElement;
    expect(prioritySelectDisabled.disabled).toBe(true);
  });
});
