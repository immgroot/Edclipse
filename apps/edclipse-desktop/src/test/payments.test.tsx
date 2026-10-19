import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PaymentsLedgerView } from "../views/PaymentsLedgerView";
import * as desktopPaymentsService from "../services/desktopPayments";
import * as desktopAdminSsoService from "../services/desktopAdminSso";
import * as desktopHttp from "../services/desktopHttp";
import * as desktopAuth from "../services/desktopAuth";
import {
  PaymentPermissionDeniedError,
  PaymentSessionExpiredError,
} from "../services/desktopPayments";
import {
  DesktopSession,
  PaymentLedgerOrderDTO,
  BankAccountRecordDTO,
  WireTransferQueueItemDTO,
} from "../types";

const mockFinanceSession: DesktopSession = {
  accessToken: "mock-access-token-finance",
  refreshToken: "mock-refresh-token-finance",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "usr_finance_admin",
    name: "Sarah Connor",
    email: "sarah.c@edclipse.com",
    role: "ADMIN",
    isSuperAdmin: false,
  },
  device: {
    id: "device-finance-1",
    label: "Finance Workstation",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "commerce.payments.view": true,
    "commerce.payments.data.receipts": true,
    "commerce.payments.edit_details": true,
  },
  isSimulated: false,
};

const mockUnprivilegedSession: DesktopSession = {
  ...mockFinanceSession,
  user: {
    ...mockFinanceSession.user,
    id: "usr_regular_instructor",
    name: "Regular Instructor",
  },
  capabilities: {},
};

const mockSampleOrders: PaymentLedgerOrderDTO[] = [
  {
    id: "ord_wire_001",
    orderNumber: "ORD-2026-00491",
    purpose: "COURSE_PURCHASE",
    status: "PROCESSING",
    amountMinor: 1500000,
    currency: "PKR",
    amountFormatted: "Rs 15,000",
    settlementAmountMinor: 1500000,
    settlementCurrency: "PKR",
    settlementAmountFormatted: "Rs 15,000",
    subMethod: "RAAST",
    productTitle: "Advanced Next.js 15 & AI Engineering Architecture",
    pricingRegion: "PK",
    regionalRuleSnapshot: null,
    createdAt: "2026-10-18T14:20:00.000Z",
    paidAt: null,
    fulfilledAt: null,
    user: {
      id: "usr_student_hamza",
      name: "Hamza Tariq",
      email: "hamza@example.com",
      pricingRegion: "PK",
    },
    latestAttempt: {
      id: "att_wire_001",
      orderId: "ord_wire_001",
      attemptNumber: 1,
      method: "BANK_TRANSFER",
      subMethod: "RAAST",
      provider: "MANUAL_BANK_TRANSFER",
      status: "UNDER_REVIEW",
      bankAccountId: "bank_mcb_pkr_01",
      bankAccountSnapshot: null,
      settlementAmountMinor: 1500000,
      settlementCurrency: "PKR",
      settlementAmountFormatted: "Rs 15,000",
      fxRateMicros: null,
      fxRateSource: null,
      fxRoundingMode: null,
      quoteExpiresAt: null,
      settledAmountMinor: null,
      settledCurrency: null,
      settlementReference: "MCB-TXN-9841029",
      fundsVerifiedAt: null,
      receiptUrl: "https://edclipse.local/receipts/wire-01.jpg",
      receiptKey: "receipts/wire-01.jpg",
      hasReceipt: true,
      failureReason: null,
      createdAt: "2026-10-18T14:22:00.000Z",
    },
  },
  {
    id: "ord_card_002",
    orderNumber: "ORD-2026-00488",
    purpose: "COURSE_PURCHASE",
    status: "FULFILLED",
    amountMinor: 9900,
    currency: "USD",
    amountFormatted: "$99.00",
    settlementAmountMinor: 9900,
    settlementCurrency: "USD",
    settlementAmountFormatted: "$99.00",
    subMethod: "VISA",
    productTitle: "Enterprise Microservices with Go & Kafka",
    pricingRegion: "GLOBAL",
    regionalRuleSnapshot: null,
    createdAt: "2026-10-18T11:05:00.000Z",
    paidAt: "2026-10-18T11:06:12.000Z",
    fulfilledAt: "2026-10-18T11:06:15.000Z",
    user: {
      id: "usr_student_elena",
      name: "Elena Rostova",
      email: "elena@example.com",
      pricingRegion: "GLOBAL",
    },
    latestAttempt: {
      id: "att_card_002",
      orderId: "ord_card_002",
      attemptNumber: 1,
      method: "CARD",
      subMethod: "VISA",
      provider: "SAFEPAY",
      status: "PAID",
      bankAccountId: null,
      bankAccountSnapshot: null,
      settlementAmountMinor: 9900,
      settlementCurrency: "USD",
      settlementAmountFormatted: "$99.00",
      fxRateMicros: null,
      fxRateSource: null,
      fxRoundingMode: null,
      quoteExpiresAt: null,
      settledAmountMinor: 9900,
      settledCurrency: "USD",
      settlementReference: "ch_safepay_9281048",
      fundsVerifiedAt: "2026-10-18T11:06:12.000Z",
      receiptUrl: null,
      receiptKey: null,
      hasReceipt: false,
      failureReason: null,
      createdAt: "2026-10-18T11:05:30.000Z",
    },
  },
];

const mockBankAccounts: BankAccountRecordDTO[] = [
  {
    id: "bank_mcb_pkr_01",
    nickname: "MCB Main Corporate Account",
    bankName: "Muslim Commercial Bank (MCB)",
    accountTitle: "Edclipse Interactive Ltd",
    accountNumber: "•••• 4821",
    maskedAccountNumber: "•••• 4821",
    iban: "PK36 •••• 4821",
    maskedIban: "PK36 •••• 4821",
    swiftCode: "MUCBPKKA",
    raastId: "edclipse@mcb",
    routingNumber: null,
    branchCode: null,
    localMethod: "RAAST / IBFT",
    currency: "PKR",
    instructions: "Mention order number in payment reference.",
    currencyVerified: true,
    isEnabled: true,
    isDefault: true,
    isDefaultForCurrency: true,
    isArchived: false,
    createdAt: "2026-09-01T10:00:00.000Z",
    updatedAt: "2026-10-15T12:00:00.000Z",
    referencedAttemptsCount: 42,
  },
];

const mockWireItems: WireTransferQueueItemDTO[] = [
  {
    orderId: "ord_wire_001",
    orderNumber: "ORD-2026-00491",
    attemptId: "att_wire_001",
    user: {
      id: "usr_student_hamza",
      name: "Hamza Tariq",
      email: "hamza@example.com",
    },
    productTitle: "Advanced Next.js 15 & AI Engineering Architecture",
    amountMinor: 1500000,
    currency: "PKR",
    amountFormatted: "Rs 15,000",
    settlementAmountMinor: 1500000,
    settlementCurrency: "PKR",
    settlementAmountFormatted: "Rs 15,000",
    bankAccountId: "bank_mcb_pkr_01",
    bankAccountSnapshot: mockBankAccounts[0],
    settlementReference: "MCB-TXN-9841029",
    receiptKey: "receipts/wire-01.jpg",
    receiptUrl: "https://edclipse.local/receipts/wire-01.jpg",
    hasReceipt: true,
    status: "UNDER_REVIEW",
    createdAt: "2026-10-18T14:22:00.000Z",
  },
];

describe("PaymentsLedgerView Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    vi.spyOn(desktopPaymentsService, "fetchPaymentOrders").mockResolvedValue({
      success: true,
      orders: mockSampleOrders,
      totalCount: 2,
      underReviewCount: 1,
      summary: {
        totalOrders: 2,
        underReviewCount: 1,
        fulfilledCount: 1,
        pendingCount: 1,
        failedCount: 0,
        currencyTotals: [
          { currency: "PKR", totalMinor: 1500000, settledMinor: 1500000, count: 1, totalFormatted: "Rs 15,000", settledFormatted: "Rs 15,000" },
          { currency: "USD", totalMinor: 9900, settledMinor: 9900, count: 1, totalFormatted: "$99.00", settledFormatted: "$99.00" },
          { currency: "INR", totalMinor: 0, settledMinor: 0, count: 0, totalFormatted: "₹0", settledFormatted: "₹0" },
        ],
      },
      pagination: { page: 1, limit: 25, totalPages: 1 },
    });

    vi.spyOn(desktopPaymentsService, "fetchPaymentOrderDetail").mockImplementation(async (_session, id) => {
      const found = mockSampleOrders.find((o) => o.id === id) || mockSampleOrders[0];
      return {
        success: true,
        order: {
          ...found,
          paymentAttempts: found.latestAttempt ? [found.latestAttempt] : [],
        },
      };
    });

    vi.spyOn(desktopPaymentsService, "fetchWireQueue").mockResolvedValue({
      success: true,
      items: mockWireItems,
      totalCount: 1,
    });

    vi.spyOn(desktopPaymentsService, "fetchBankAccounts").mockResolvedValue({
      success: true,
      bankAccounts: mockBankAccounts,
      supportedCurrencies: ["PKR", "USD", "INR"],
    });

    vi.spyOn(desktopAdminSsoService, "launchAdminPortal").mockResolvedValue({
      success: true,
    });
  });

  it("renders permission denied when user lacks commerce.payments.view", () => {
    render(
      <PaymentsLedgerView
        session={mockUnprivilegedSession}
        onNavigateHome={vi.fn()}
      />
    );

    expect(screen.getByText("Commerce & Financial Ledger Access")).toBeInTheDocument();
    expect(screen.getByText(/commerce\.payments\.view/)).toBeInTheDocument();
  });

  it("renders financial ledger with KPI summary cards and orders table", async () => {
    render(
      <PaymentsLedgerView
        session={mockFinanceSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Payments & Financial Ledger")).toBeInTheDocument();
    });

    // KPI cards
    expect(screen.getByText("Total Orders")).toBeInTheDocument();
    expect(screen.getByText("Wire Review")).toBeInTheDocument();
    expect(screen.getByText("PKR Settled")).toBeInTheDocument();
    expect(screen.getByText("USD Settled")).toBeInTheDocument();

    // Table rows
    expect(screen.getByText("ORD-2026-00491")).toBeInTheDocument();
    expect(screen.getByText("ORD-2026-00488")).toBeInTheDocument();
    expect(screen.getAllByText("Rs 15,000").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("$99.00").length).toBeGreaterThanOrEqual(1);
  });

  it("opens order inspector drawer when an order is clicked", async () => {
    render(
      <PaymentsLedgerView
        session={mockFinanceSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("ORD-2026-00491")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("ORD-2026-00491"));

    await waitFor(() => {
      expect(screen.getByText("Gross Amount:")).toBeInTheDocument();
      expect(screen.getByText("Payment Attempts")).toBeInTheDocument();
      expect(screen.getByText("Read-Only Audit Mode")).toBeInTheDocument();
    });
  });

  it("switches to Wire Review Queue tab and displays pending wire transfers", async () => {
    render(
      <PaymentsLedgerView
        session={mockFinanceSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Wire Review Queue")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Wire Review Queue"));

    await waitFor(() => {
      expect(screen.getByText(/Wire Verification Protocol/)).toBeInTheDocument();
      expect(screen.getByText("Ref: MCB-TXN-9841029")).toBeInTheDocument();
      expect(screen.getByText("View Receipt")).toBeInTheDocument();
    });
  });

  it("switches to Institutional Bank Rails tab and displays masked accounts", async () => {
    render(
      <PaymentsLedgerView
        session={mockFinanceSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Institutional Bank Rails")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Institutional Bank Rails"));

    await waitFor(() => {
      expect(screen.getByText("Muslim Commercial Bank (MCB)")).toBeInTheDocument();
      expect(screen.getByText("•••• 4821")).toBeInTheDocument();
      expect(screen.getByText("PK36 •••• 4821")).toBeInTheDocument();
      expect(screen.getByText("DEFAULT")).toBeInTheDocument();
    });
  });

  it("launches web admin portal via SSO bridge when clicking Open Web Admin", async () => {
    render(
      <PaymentsLedgerView
        session={mockFinanceSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Open Web Admin")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText("Open Web Admin"));

    await waitFor(() => {
      expect(desktopAdminSsoService.launchAdminPortal).toHaveBeenCalledWith(
        "payments",
        mockFinanceSession
      );
    });
  });

  it("debounces search query before triggering loadOrders with an AbortSignal", async () => {
    render(
      <PaymentsLedgerView
        session={mockFinanceSession}
        onNavigateHome={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Search order #/)).toBeInTheDocument();
    });

    const searchInput = screen.getByPlaceholderText(/Search order #/);
    fireEvent.change(searchInput, { target: { value: "ORD-2026-00491" } });

    await waitFor(
      () => {
        expect(desktopPaymentsService.fetchPaymentOrders).toHaveBeenCalledWith(
          mockFinanceSession,
          expect.objectContaining({
            search: "ORD-2026-00491",
            page: 1,
          }),
          expect.objectContaining({
            signal: expect.any(AbortSignal),
          })
        );
      },
      { timeout: 1000 }
    );
  });
});

describe("desktopPayments Service Remediations", () => {
  const realSession: DesktopSession = {
    ...mockFinanceSession,
    isSimulated: false,
  };

  const simulatedSession: DesktopSession = {
    ...mockFinanceSession,
    isSimulated: true,
  };

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("strictly isolates mock data fallback to simulated sessions on NETWORK_ERROR", async () => {
    vi.spyOn(desktopHttp, "desktopFetch").mockRejectedValue(new Error("Connection refused"));

    // Real session must throw NETWORK_ERROR (never return mock data)
    await expect(
      desktopPaymentsService.fetchPaymentOrders(realSession)
    ).rejects.toThrow("Failed to connect to Edclipse server");

    // Simulated session returns mock fallback
    const mockRes = await desktopPaymentsService.fetchPaymentOrders(simulatedSession);
    expect(mockRes.success).toBe(true);
    expect(mockRes.orders.length).toBeGreaterThan(0);
  });

  it("does not clear session when retried request fails with 403 INSUFFICIENT_CAPABILITY", async () => {
    const clearSpy = vi.spyOn(desktopAuth, "clearSecureSession").mockResolvedValue();
    vi.spyOn(desktopAuth, "refreshDesktopSession").mockResolvedValue({
      ...realSession,
      accessToken: "refreshed_access_token",
    });

    vi.spyOn(desktopHttp, "desktopFetch")
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        data: { error: "UNAUTHORIZED", message: "Token expired." },
      } as any)
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        data: {
          error: "INSUFFICIENT_CAPABILITY:commerce.payments.edit_details",
          requiredCapability: "commerce.payments.edit_details",
          message: "Lacks permission.",
        },
      } as any);

    await expect(
      desktopPaymentsService.fetchPaymentOrders(realSession)
    ).rejects.toThrow(PaymentPermissionDeniedError);

    expect(clearSpy).not.toHaveBeenCalled();
  });

  it("clears session when refreshDesktopSession itself fails", async () => {
    const clearSpy = vi.spyOn(desktopAuth, "clearSecureSession").mockResolvedValue();
    vi.spyOn(desktopAuth, "refreshDesktopSession").mockRejectedValue(new Error("REFRESH_FAILED"));

    vi.spyOn(desktopHttp, "desktopFetch").mockResolvedValueOnce({
      ok: false,
      status: 401,
      data: { error: "UNAUTHORIZED", message: "Token expired." },
    } as any);

    await expect(
      desktopPaymentsService.fetchPaymentOrders(realSession)
    ).rejects.toThrow(PaymentSessionExpiredError);

    expect(clearSpy).toHaveBeenCalled();
  });
});
