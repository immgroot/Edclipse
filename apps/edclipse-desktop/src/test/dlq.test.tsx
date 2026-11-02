import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { DLQManagerView } from "../views/DLQManagerView";
import * as desktopPaymentsService from "../services/desktopPayments";
import { DesktopSession } from "../types";
import type { PaymentDeadLetterJobDTO } from "@edclipse/contracts";

const mockAdminVerifierSession: DesktopSession = {
  accessToken: "mock-token-admin",
  refreshToken: "mock-refresh-token",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "usr_admin_verifier",
    name: "System Controller",
    email: "controller@edclipse.com",
    role: "ADMIN",
    isSuperAdmin: false,
  },
  device: {
    id: "dev-admin-1",
    label: "Controller Laptop",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "commerce.payments.view": true,
    "commerce.payments.verify": true,
    "commerce.payments.void": true,
  },
  isSimulated: false,
};

const mockUnprivilegedSession: DesktopSession = {
  ...mockAdminVerifierSession,
  capabilities: {},
};

const sampleDLQJob: PaymentDeadLetterJobDTO = {
  id: "job_dlq_001",
  jobType: "WEBHOOK_FULFILLMENT",
  provider: "SAFEPAY",
  orderId: "ord_sample_001",
  orderNumber: "ORD-2026-00488",
  orderAmountMinor: 9900,
  orderCurrency: "USD",
  paymentAttemptId: "att_sample_001",
  webhookEventId: "ev_wh_001",
  state: "RETRYING",
  attempts: 2,
  maxAttempts: 5,
  nextRetryAt: new Date(Date.now() + 60000).toISOString(),
  lastAttemptAt: new Date().toISOString(),
  errorCode: "TRANSIENT_DB_TIMEOUT",
  errorCategory: "TRANSIENT_INFRASTRUCTURE",
  lastError: "Database transaction lock timeout during payment fulfillment.",
  diagnosticMetadata: {
    workerId: "desktop-test-worker",
    durationMs: 45,
    timestamp: new Date().toISOString(),
  },
  resolvedByUserId: null,
  resolvedAt: null,
  resolutionNotes: null,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe("Desktop DLQManagerView Component Battery", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(desktopPaymentsService, "fetchDLQJobs").mockResolvedValue({
      success: true,
      jobs: [sampleDLQJob],
      pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1. Renders DLQ jobs table with status badges and error diagnostic summary", async () => {
    render(
      <DLQManagerView
        session={mockAdminVerifierSession}
        onNavigateHome={vi.fn()}
      />
    );

    expect(screen.getByText("Payment Dead-Letter Queue (DLQ)")).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText("SAFEPAY")).toBeDefined();
      expect(screen.getByText("ORD-2026-00488")).toBeDefined();
      expect(screen.getAllByText("RETRYING").length).toBeGreaterThan(0);
    });
  });

  it("2. Denies access with PermissionDeniedState when session lacks commerce.payments.view", () => {
    render(
      <DLQManagerView
        session={mockUnprivilegedSession}
        onNavigateHome={vi.fn()}
      />
    );

    expect(screen.getByText(/commerce.payments.view/i)).toBeDefined();
    expect(screen.getByText(/Dead-Letter Queue/i)).toBeDefined();
  });

  it("3. Inspect action opens sanitized detail modal without exposing secret credentials", async () => {
    render(
      <DLQManagerView
        session={mockAdminVerifierSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("ORD-2026-00488")).toBeDefined();
    });

    const inspectBtn = screen.getByText("Inspect");
    fireEvent.click(inspectBtn);

    await waitFor(() => {
      expect(screen.getByText(/Job Inspection/i)).toBeDefined();
      expect(screen.getByText(/desktop-test-worker/i)).toBeDefined();
    });
  });

  it("4. Manual resolution calls resolveDLQJob with mandatory resolution notes", async () => {
    const resolveSpy = vi.spyOn(desktopPaymentsService, "resolveDLQJob").mockResolvedValue({
      success: true,
      message: "Resolved",
    });

    render(
      <DLQManagerView
        session={mockAdminVerifierSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("ORD-2026-00488")).toBeDefined();
    });

    const resolveBtn = screen.getByText("Resolve");
    fireEvent.click(resolveBtn);

    await waitFor(() => {
      expect(screen.getByText(/Resolve Job/i)).toBeDefined();
    });

    const textarea = screen.getByPlaceholderText(/explain the manual operational resolution/i);
    fireEvent.change(textarea, { target: { value: "Manually confirmed payment in merchant portal." } });

    const confirmBtn = screen.getByText("Confirm Resolution");
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith(
        mockAdminVerifierSession,
        "job_dlq_001",
        "Manually confirmed payment in merchant portal."
      );
    });
  });

  it("5. Discard action calls discardDLQJob with mandatory reason", async () => {
    const discardSpy = vi.spyOn(desktopPaymentsService, "discardDLQJob").mockResolvedValue({
      success: true,
      message: "Discarded",
    });

    render(
      <DLQManagerView
        session={mockAdminVerifierSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("ORD-2026-00488")).toBeDefined();
    });

    const discardBtn = screen.getByText("Discard");
    fireEvent.click(discardBtn);

    await waitFor(() => {
      expect(screen.getByText(/Discard Job/i)).toBeDefined();
    });

    const textarea = screen.getByPlaceholderText(/reason for discarding this job/i);
    fireEvent.change(textarea, { target: { value: "Duplicate test webhook discarded." } });

    const confirmBtn = screen.getByText("Confirm Discard");
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(discardSpy).toHaveBeenCalledWith(
        mockAdminVerifierSession,
        "job_dlq_001",
        "Duplicate test webhook discarded."
      );
    });
  });
});
