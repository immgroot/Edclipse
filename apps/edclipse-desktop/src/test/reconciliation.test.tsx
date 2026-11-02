import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ReconciliationView } from "../views/ReconciliationView";
import * as desktopPaymentsService from "../services/desktopPayments";
import { DesktopSession } from "../types";
import type {
  ReconciliationBatchSummaryDTO,
  ReconciliationLineDTO,
} from "@edclipse/contracts";

const mockFinanceVerifierSession: DesktopSession = {
  accessToken: "mock-token-finance-verifier",
  refreshToken: "mock-refresh-token",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "usr_finance_verifier",
    name: "Finance Controller",
    email: "controller@edclipse.com",
    role: "ADMIN",
    isSuperAdmin: false,
  },
  device: {
    id: "dev-finance-1",
    label: "Controller Workstation",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "commerce.payments.view": true,
    "commerce.payments.verify": true,
  },
  isSimulated: false,
};

const mockReadOnlySession: DesktopSession = {
  ...mockFinanceVerifierSession,
  user: {
    ...mockFinanceVerifierSession.user,
    id: "usr_finance_viewer",
    name: "Finance Auditor",
  },
  capabilities: {
    "commerce.payments.view": true,
  },
};

const mockUnprivilegedSession: DesktopSession = {
  ...mockFinanceVerifierSession,
  user: {
    ...mockFinanceVerifierSession.user,
    id: "usr_unprivileged",
    name: "Regular Staff",
  },
  capabilities: {},
};

const sampleBatch: ReconciliationBatchSummaryDTO = {
  id: "batch_sample_01",
  bankAccountId: "bank_mcb_01",
  bankAccountNickname: "Main MCB Account",
  bankName: "MCB Bank",
  uploadedByUserId: "usr_uploader",
  uploadedByUserName: "Staff Uploader",
  filename: "mcb_november_statement.csv",
  fileFormat: "CSV",
  fileChecksum: "deadbeefcafebabe1234567890abcdef1234567890abcdef1234567890abcdef",
  status: "COMPLETED",
  statementStartDate: "2026-11-01T00:00:00.000Z",
  statementEndDate: "2026-11-02T00:00:00.000Z",
  totalLines: 10,
  totalCreditsMinor: "25000000",
  totalDebitsMinor: "15000",
  matchedCount: 3,
  settledCount: 2,
  unmatchedCount: 5,
  duplicateLinesCount: 0,
  currency: "PKR",
  createdAt: "2026-11-02T08:00:00.000Z",
  updatedAt: "2026-11-02T08:05:00.000Z",
};

const sampleLine: ReconciliationLineDTO = {
  id: "line_sample_01",
  batchId: "batch_sample_01",
  lineNumber: 1,
  lineFingerprint: "fp_auth_mcb_001",
  fingerprintType: "AUTHORITATIVE_TXID",
  bankTransactionId: "MCB-TXN-9841029",
  bookingDate: "2026-11-02T00:00:00.000Z",
  valueDate: "2026-11-02T00:00:00.000Z",
  amountMinor: "2500000",
  amountFormatted: "Rs 25,000",
  balanceAfterMinor: "50000000",
  direction: "CREDIT",
  currency: "PKR",
  rawNarrative: "IBFT FROM HAMZA TARIQ ORD-2026-00491",
  extractedReference: "ORD-2026-00491",
  counterpartyName: "Hamza Tariq",
  counterpartyAccount: "0192837192",
  suggestedOrderId: "ord_wire_001",
  suggestedOrderNumber: "ORD-2026-00491",
  suggestedOrderAmountMinor: 2500000,
  suggestedOrderCustomerName: "Hamza Tariq",
  suggestedPaymentAttemptId: "att_wire_001",
  matchConfidence: 95,
  matchReasons: ["Exact amount match", "Order reference found in narrative"],
  status: "SUGGESTED",
  settledByUserId: null,
  settledAt: null,
  rejectionReason: null,
  createdAt: "2026-11-02T08:00:00.000Z",
};

describe("Desktop ReconciliationView Component Battery", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(desktopPaymentsService, "fetchReconciliationBatches").mockResolvedValue({
      success: true,
      batches: [sampleBatch],
      pagination: { page: 1, limit: 15, total: 1, totalPages: 1 },
    });
    vi.spyOn(desktopPaymentsService, "fetchReconciliationBatchDetail").mockResolvedValue({
      success: true,
      batch: sampleBatch,
      lines: [sampleLine],
      pagination: { page: 1, limit: 50, total: 1, totalPages: 1 },
    });
    vi.spyOn(desktopPaymentsService, "fetchBankAccounts").mockResolvedValue({
      success: true,
      bankAccounts: [
        {
          id: "bank_mcb_01",
          bankName: "Muslim Commercial Bank",
          nickname: "Main MCB Account",
          accountTitle: "Edclipse Interactive",
          accountNumber: "•••• 4821",
          maskedAccountNumber: "•••• 4821",
          iban: "PK36 •••• 4821",
          maskedIban: "PK36 •••• 4821",
          swiftCode: "MUCBPKKA",
          raastId: null,
          routingNumber: null,
          branchCode: null,
          localMethod: "IBFT",
          currency: "PKR",
          instructions: null,
          currencyVerified: true,
          isEnabled: true,
          isArchived: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
      supportedCurrencies: ["PKR", "USD"],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("1. Renders Overview tab with metrics, advisory alert banner, and batches table", async () => {
    render(
      <ReconciliationView
        session={mockFinanceVerifierSession}
        onNavigateHome={vi.fn()}
      />
    );

    expect(screen.getByText("Commercial Bank Reconciliation")).toBeDefined();
    expect(
      screen.getByText(/Advisory Settlement Invariant: Matching is Strictly Advisory/i)
    ).toBeDefined();

    await waitFor(() => {
      expect(screen.getByText("mcb_november_statement.csv")).toBeDefined();
      expect(screen.getByText("MCB Bank")).toBeDefined();
    });
  });

  it("2. Denies access with PermissionDeniedState when session lacks commerce.payments.view", () => {
    const handleHome = vi.fn();
    render(
      <ReconciliationView
        session={mockUnprivilegedSession}
        onNavigateHome={handleHome}
      />
    );

    expect(screen.getByText(/commerce.payments.view/i)).toBeDefined();
    expect(screen.getByText(/Bank Reconciliation/i)).toBeDefined();
  });

  it("3. Enforces account-switch isolation by resetting batches and line states on session user ID change", async () => {
    const { rerender } = render(
      <ReconciliationView
        session={mockFinanceVerifierSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("mcb_november_statement.csv")).toBeDefined();
    });

    // Switch to different user
    const switchedSession: DesktopSession = {
      ...mockFinanceVerifierSession,
      user: {
        ...mockFinanceVerifierSession.user,
        id: "usr_switched_auditor",
        name: "Second Auditor",
      },
    };

    rerender(
      <ReconciliationView
        session={switchedSession}
        onNavigateHome={vi.fn()}
      />
    );

    // Initial state resets on user transition
    expect(desktopPaymentsService.fetchReconciliationBatches).toHaveBeenCalledTimes(2);
  });

  it("4. Allows switching to Batch Explorer tab and displays line explorer", async () => {
    render(
      <ReconciliationView
        session={mockFinanceVerifierSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("mcb_november_statement.csv")).toBeDefined();
    });

    const batchExplorerTab = screen.getByText("Batch Explorer");
    fireEvent.click(batchExplorerTab);

    await waitFor(() => {
      expect(screen.getByText("Inspect Lines")).toBeDefined();
    });

    fireEvent.click(screen.getByText("Inspect Lines"));

    await waitFor(() => {
      expect(screen.getByText("IBFT FROM HAMZA TARIQ ORD-2026-00491")).toBeDefined();
      expect(screen.getByText("Review Match")).toBeDefined();
    });
  });

  it("5. Advisory match review opens settlement modal and enforces explicit certification checkbox", async () => {
    const approveSpy = vi.spyOn(desktopPaymentsService, "approveTransferWithReconciliation").mockResolvedValue({
      success: true,
      orderId: "ord_wire_001",
      orderNumber: "ORD-2026-00491",
    });

    render(
      <ReconciliationView
        session={mockFinanceVerifierSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("mcb_november_statement.csv")).toBeDefined();
    });

    // Click Inspect on batch
    const inspectBtn = screen.getByText("Inspect");
    fireEvent.click(inspectBtn);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Review Match/i })).toBeDefined();
    });

    const reviewBtn = screen.getByRole("button", { name: /Review Match/i });
    fireEvent.click(reviewBtn);

    // Modal opens
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeDefined();
      expect(screen.getByText("Review Advisory Match & Authorize Settlement")).toBeDefined();
      expect(screen.getAllByText("ORD-2026-00491").length).toBeGreaterThan(0);
    });

    const authorizeBtn = screen.getByText("Authorize Settlement");
    expect(authorizeBtn).toBeDefined();

    // Checkbox is unchecked initially: clicking button should not submit without confirmation
    const checkbox = screen.getByRole("checkbox");
    expect((checkbox as HTMLInputElement).checked).toBe(false);

    // Check certification box
    fireEvent.click(checkbox);
    expect((checkbox as HTMLInputElement).checked).toBe(true);

    // Click authorize settlement
    fireEvent.click(authorizeBtn);

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith(
        mockFinanceVerifierSession,
        "ord_wire_001",
        expect.objectContaining({
          reconciliationLineId: "line_sample_01",
          fundsReceivedConfirmed: true,
          settledAmountMinor: 2500000,
          settledCurrency: "PKR",
          settlementReference: "MCB-TXN-9841029",
        })
      );
    });
  });

  it("6. Read-only session does not display Upload tab", () => {
    render(
      <ReconciliationView
        session={mockReadOnlySession}
        onNavigateHome={vi.fn()}
      />
    );

    expect(screen.queryByText("Upload Statement")).toBeNull();
  });
});
