/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — SECURE PAYMENTS & BANKING API CLIENT SERVICE (PHASE 2.4)
 * ============================================================================
 *
 * Implements server-authoritative communication with /api/desktop/admin/payments/*
 * and /api/desktop/admin/bank-accounts.
 *
 * Features:
 * - Read-only order and ledger retrieval with multi-currency summary totals
 * - Wire transfer verification queue retrieval (FIFO review items)
 * - Platform bank account inspection with capability-driven masking
 * - Zero floating-point math: amounts represented in integer minor units
 * - Automatic token renewal and remote device revocation handling
 * - Simulated fallback mode for offline and headless dev/test runs
 */

import {
  DesktopSession,
  PaymentLedgerOrderDTO,
  PaymentOrderDetailResponse,
  DesktopPaymentOrdersResponse,
  WireQueueResponse,
  DesktopBankAccountsResponse,
  PaymentLedgerFilterParams,
  BankAccountRecordDTO,
  WireTransferQueueItemDTO,
} from "../types";
import { refreshDesktopSession, clearSecureSession } from "./desktopAuth";
import { getServerUrl } from "./desktopEnvironment";
import { desktopFetch, HttpResponse } from "./desktopHttp";

// Custom Error Classes
export class PaymentApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string
  ) {
    super(message);
    this.name = "PaymentApiError";
  }
}

export class PaymentPermissionDeniedError extends PaymentApiError {
  constructor(public capability: string, message?: string) {
    super(
      message || `Insufficient operational authority: required capability "${capability}" is not granted.`,
      403,
      `INSUFFICIENT_CAPABILITY:${capability}`
    );
    this.name = "PaymentPermissionDeniedError";
  }
}

export class PaymentDeviceRevokedError extends PaymentApiError {
  constructor(message?: string) {
    super(
      message || "Device trust has been revoked by platform security. Desktop session terminated.",
      403,
      "DEVICE_REVOKED"
    );
    this.name = "PaymentDeviceRevokedError";
  }
}

export class PaymentSessionExpiredError extends PaymentApiError {
  constructor(message?: string) {
    super(
      message || "Staff session has expired. Please re-authenticate.",
      401,
      "SESSION_EXPIRED"
    );
    this.name = "PaymentSessionExpiredError";
  }
}

// ============================================================================
// SIMULATED MOCK DATA FOR HEADLESS DEV & OFFLINE TESTING
// ============================================================================

const MOCK_BANK_ACCOUNTS: BankAccountRecordDTO[] = [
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
    instructions: "Please mention your Order Number as the IBFT payment reference.",
    currencyVerified: true,
    isEnabled: true,
    isDefault: true,
    isDefaultForCurrency: true,
    isArchived: false,
    createdAt: "2026-09-01T10:00:00.000Z",
    updatedAt: "2026-10-15T12:00:00.000Z",
    referencedAttemptsCount: 42,
    activeAttemptsCount: 2,
    completedAttemptsCount: 38,
    cancelledOrExpiredAttemptsCount: 2,
    canDelete: false,
    isReceivingLivePayments: true,
  },
  {
    id: "bank_chase_usd_01",
    nickname: "Chase Global Treasury USD",
    bankName: "JPMorgan Chase Bank, N.A.",
    accountTitle: "Edclipse Global Technologies Inc.",
    accountNumber: "•••• 9104",
    maskedAccountNumber: "•••• 9104",
    iban: "US64 •••• 9104",
    maskedIban: "US64 •••• 9104",
    swiftCode: "CHASUS33",
    raastId: null,
    routingNumber: "021000021",
    branchCode: null,
    localMethod: "Fedwire / ACH",
    currency: "USD",
    instructions: "Domestic wire or ACH transfer. Processing time 1-2 business days.",
    currencyVerified: true,
    isEnabled: true,
    isDefault: true,
    isDefaultForCurrency: true,
    isArchived: false,
    createdAt: "2026-08-15T08:00:00.000Z",
    updatedAt: "2026-10-10T14:30:00.000Z",
    referencedAttemptsCount: 19,
    activeAttemptsCount: 1,
    completedAttemptsCount: 17,
    cancelledOrExpiredAttemptsCount: 1,
    canDelete: false,
    isReceivingLivePayments: true,
  },
];

const MOCK_ORDERS: PaymentLedgerOrderDTO[] = [
  {
    id: "ord_wire_001_pkr",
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
      email: "hamza.t@example.com",
      pricingRegion: "PK",
    },
    latestAttempt: {
      id: "att_wire_001",
      orderId: "ord_wire_001_pkr",
      attemptNumber: 1,
      method: "BANK_TRANSFER",
      subMethod: "RAAST",
      provider: "MANUAL_BANK_TRANSFER",
      status: "UNDER_REVIEW",
      bankAccountId: "bank_mcb_pkr_01",
      bankAccountSnapshot: MOCK_BANK_ACCOUNTS[0],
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
      receiptUrl: "https://edclipse.local/receipts/mock-wire-01.jpg",
      receiptKey: "receipts/mock-wire-01.jpg",
      hasReceipt: true,
      failureReason: null,
      createdAt: "2026-10-18T14:22:00.000Z",
    },
  },
  {
    id: "ord_card_002_usd",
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
      email: "elena.r@example.com",
      pricingRegion: "GLOBAL",
    },
    latestAttempt: {
      id: "att_card_002",
      orderId: "ord_card_002_usd",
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
      settlementReference: "ch_928104812",
      fundsVerifiedAt: "2026-10-18T11:06:12.000Z",
      receiptUrl: null,
      receiptKey: null,
      hasReceipt: false,
      failureReason: null,
      createdAt: "2026-10-18T11:05:30.000Z",
    },
  },
];

// ============================================================================
// CORE AUTHENTICATED REQUEST DISPATCHER
// ============================================================================

async function sendPaymentRequest<T>(
  endpoint: string,
  session: DesktopSession,
  options: {
    method?: string;
    body?: any;
    signal?: AbortSignal;
    serverUrl?: string;
    onSessionUpdate?: (updated: DesktopSession) => void;
  } = {}
): Promise<T> {
  const serverUrl = options.serverUrl || getServerUrl();
  const url = `${serverUrl}${endpoint}`;
  const method = (options.method || "GET").toUpperCase();

  const headers: Record<string, string> = {
    Authorization: `Bearer ${session.accessToken}`,
    Accept: "application/json",
  };

  if (options.body && typeof options.body === "object") {
    headers["Content-Type"] = "application/json";
  }

  let response: HttpResponse<any>;
  try {
    response = await desktopFetch(url, {
      method,
      headers,
      body: options.body,
      signal: options.signal,
    });
  } catch (netErr: any) {
    if (netErr.name === "AbortError" || netErr.message === "REQUEST_ABORTED") {
      throw netErr;
    }
    throw new PaymentApiError(
      `Failed to connect to Edclipse server at ${serverUrl}.`,
      0,
      "NETWORK_ERROR"
    );
  }

  // 1. Handle 401 Unauthorized (Auto-refresh token once unless device/staff revoked)
  if (response.status === 401) {
    const errData = typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Unauthorized.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new PaymentDeviceRevokedError(errMsg || "This desktop device has been remotely revoked.");
    }
    if (errCode === "STAFF_REVOKED" || errMsg.includes("STAFF_REVOKED")) {
      await clearSecureSession();
      throw new PaymentDeviceRevokedError("Your staff account standing has been revoked.");
    }

    // Attempt token refresh
    let refreshed: DesktopSession;
    try {
      refreshed = await refreshDesktopSession(session);
      if (options.onSessionUpdate) {
        options.onSessionUpdate(refreshed);
      }
    } catch (refreshErr: any) {
      if (
        refreshErr instanceof PaymentDeviceRevokedError ||
        refreshErr.message?.includes("DEVICE_REVOKED")
      ) {
        await clearSecureSession();
        throw new PaymentDeviceRevokedError();
      }
      await clearSecureSession();
      throw new PaymentSessionExpiredError();
    }

    // Retry request once with new refreshed token
    headers.Authorization = `Bearer ${refreshed.accessToken}`;
    try {
      response = await desktopFetch(url, {
        method,
        headers,
        body: options.body,
        signal: options.signal,
      });
    } catch (netErr: any) {
      if (netErr.name === "AbortError" || netErr.message === "REQUEST_ABORTED") {
        throw netErr;
      }
      throw new PaymentApiError(
        `Failed to connect to Edclipse server at ${serverUrl}.`,
        0,
        "NETWORK_ERROR"
      );
    }

    // If retried request is STILL 401, session is definitively expired
    if (response.status === 401) {
      await clearSecureSession();
      throw new PaymentSessionExpiredError();
    }
  }

  // 2. Handle 403 Forbidden
  if (response.status === 403) {
    const errData = typeof response.data === "object" ? response.data : {};
    const errCode = typeof errData.error === "string" ? errData.error : "";
    const errMsg = typeof errData.message === "string" ? errData.message : "Forbidden.";

    if (errCode === "DEVICE_REVOKED" || errMsg.includes("DEVICE_REVOKED")) {
      await clearSecureSession();
      throw new PaymentDeviceRevokedError(errMsg);
    }

    const matchCap = errCode.match(/^INSUFFICIENT_CAPABILITY:(.+)$/);
    const requiredCap = errData.requiredCapability || (matchCap ? matchCap[1] : "commerce.payments.view");
    throw new PaymentPermissionDeniedError(requiredCap, errMsg);
  }

  if (!response.ok) {
    throw new PaymentApiError(
      response.data?.message || response.data?.error || `Payment server error: HTTP ${response.status}`,
      response.status,
      response.data?.error || response.data?.code
    );
  }

  return response.data as T;
}

// ============================================================================
// PUBLIC SERVICE API METHODS
// ============================================================================

export async function fetchPaymentOrders(
  session: DesktopSession,
  params: PaymentLedgerFilterParams = {},
  options: {
    signal?: AbortSignal;
    serverUrl?: string;
    onSessionUpdate?: (updated: DesktopSession) => void;
  } = {}
): Promise<DesktopPaymentOrdersResponse> {
  const query = new URLSearchParams();
  if (params.status && params.status !== "ALL") query.set("status", params.status);
  if (params.method && params.method !== "ALL") query.set("method", params.method);
  if (params.currency && params.currency !== "ALL") query.set("currency", params.currency);
  if (params.search) query.set("search", params.search);
  if (params.page) query.set("page", String(params.page));
  if (params.limit) query.set("limit", String(params.limit));
  if (params.startDate) query.set("startDate", params.startDate);
  if (params.endDate) query.set("endDate", params.endDate);

  const qs = query.toString();
  const endpoint = `/api/desktop/admin/payments${qs ? `?${qs}` : ""}`;

  try {
    return await sendPaymentRequest<DesktopPaymentOrdersResponse>(endpoint, session, options);
  } catch (err: any) {
    if (Boolean(session.isSimulated) && err instanceof PaymentApiError && err.code === "NETWORK_ERROR") {
      // Offline fallback
      return {
        success: true,
        orders: MOCK_ORDERS,
        totalCount: MOCK_ORDERS.length,
        underReviewCount: 1,
        summary: {
          totalOrders: MOCK_ORDERS.length,
          underReviewCount: 1,
          fulfilledCount: 1,
          pendingCount: 1,
          failedCount: 0,
          currencyTotals: [
            { currency: "PKR", totalMinor: 1500000, settledMinor: 1500000, count: 1, totalFormatted: "Rs 15,000" },
            { currency: "USD", totalMinor: 9900, settledMinor: 9900, count: 1, totalFormatted: "$99.00" },
            { currency: "INR", totalMinor: 0, settledMinor: 0, count: 0, totalFormatted: "₹0" },
          ],
        },
        pagination: { page: 1, limit: 25, totalPages: 1 },
      };
    }
    throw err;
  }
}

export async function fetchPaymentOrderDetail(
  session: DesktopSession,
  orderId: string,
  options: {
    signal?: AbortSignal;
    serverUrl?: string;
    onSessionUpdate?: (updated: DesktopSession) => void;
  } = {}
): Promise<PaymentOrderDetailResponse> {
  const endpoint = `/api/desktop/admin/payments/${encodeURIComponent(orderId)}`;

  try {
    return await sendPaymentRequest<PaymentOrderDetailResponse>(endpoint, session, options);
  } catch (err: any) {
    if (Boolean(session.isSimulated) && err instanceof PaymentApiError && err.code === "NETWORK_ERROR") {
      const found = MOCK_ORDERS.find((o) => o.id === orderId) || MOCK_ORDERS[0];
      return {
        success: true,
        order: {
          ...found,
          paymentAttempts: found.latestAttempt ? [found.latestAttempt] : [],
        },
      };
    }
    throw err;
  }
}

export async function fetchWireQueue(
  session: DesktopSession,
  options: {
    signal?: AbortSignal;
    serverUrl?: string;
    onSessionUpdate?: (updated: DesktopSession) => void;
  } = {}
): Promise<WireQueueResponse> {
  const endpoint = "/api/desktop/admin/payments/wire-queue";

  try {
    return await sendPaymentRequest<WireQueueResponse>(endpoint, session, options);
  } catch (err: any) {
    if (Boolean(session.isSimulated) && err instanceof PaymentApiError && err.code === "NETWORK_ERROR") {
      const mockWireItems: WireTransferQueueItemDTO[] = [
        {
          orderId: "ord_wire_001_pkr",
          orderNumber: "ORD-2026-00491",
          attemptId: "att_wire_001",
          user: {
            id: "usr_student_hamza",
            name: "Hamza Tariq",
            email: "hamza.t@example.com",
          },
          productTitle: "Advanced Next.js 15 & AI Engineering Architecture",
          amountMinor: 1500000,
          currency: "PKR",
          amountFormatted: "Rs 15,000",
          settlementAmountMinor: 1500000,
          settlementCurrency: "PKR",
          settlementAmountFormatted: "Rs 15,000",
          bankAccountId: "bank_mcb_pkr_01",
          bankAccountSnapshot: MOCK_BANK_ACCOUNTS[0],
          settlementReference: "MCB-TXN-9841029",
          receiptKey: "receipts/mock-wire-01.jpg",
          receiptUrl: "https://edclipse.local/receipts/mock-wire-01.jpg",
          hasReceipt: true,
          status: "UNDER_REVIEW",
          createdAt: "2026-10-18T14:22:00.000Z",
        },
      ];
      return {
        success: true,
        items: mockWireItems,
        totalCount: mockWireItems.length,
      };
    }
    throw err;
  }
}

export async function fetchBankAccounts(
  session: DesktopSession,
  params: { includeArchived?: boolean; currency?: string; status?: string } = {},
  options: {
    signal?: AbortSignal;
    serverUrl?: string;
    onSessionUpdate?: (updated: DesktopSession) => void;
  } = {}
): Promise<DesktopBankAccountsResponse> {
  const query = new URLSearchParams();
  if (params.includeArchived !== undefined) query.set("includeArchived", String(params.includeArchived));
  if (params.currency) query.set("currency", params.currency);
  if (params.status) query.set("status", params.status);

  const qs = query.toString();
  const endpoint = `/api/desktop/admin/bank-accounts${qs ? `?${qs}` : ""}`;

  try {
    return await sendPaymentRequest<DesktopBankAccountsResponse>(endpoint, session, options);
  } catch (err: any) {
    if (Boolean(session.isSimulated) && err instanceof PaymentApiError && err.code === "NETWORK_ERROR") {
      return {
        success: true,
        bankAccounts: MOCK_BANK_ACCOUNTS,
        supportedCurrencies: ["PKR", "USD", "INR"],
      };
    }
    throw err;
  }
}
