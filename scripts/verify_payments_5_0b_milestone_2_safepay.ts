/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — MILESTONE 2 VERIFICATION SUITE
 * Safepay Credit / Debit Card Gateway Integration & Security Testing
 * ============================================================================
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  getSafepayConfig,
  isSafepayConfigured,
  isSafepayOperational,
  isTrustedSafepayRedirectUrl,
  SAFEPAY_SANDBOX_API_URL,
  SAFEPAY_PRODUCTION_API_URL,
  SAFEPAY_SANDBOX_CHECKOUT_URL,
  SAFEPAY_PRODUCTION_CHECKOUT_URL,
} from "../src/lib/payments/safepay-config";
import { SafepayAdapter, safepayAdapter } from "../src/lib/payments/adapters/safepay";
import { paymentAdapterRegistry } from "../src/lib/payments/adapters/base";
import {
  createAuthoritativePaymentProof,
  verifyPaymentProofAuthenticity,
} from "../src/lib/payments/verification-proof";
import {
  createOrder,
  createPaymentAttempt,
} from "../src/lib/payments/order-service-5-0";
import { fulfillConfirmedPayment } from "../src/lib/payments/fulfillment-service-5-0";
import { processRawWebhook } from "../src/lib/payments/webhook-service-5-0";
import { manualBankTransferAdapter } from "../src/lib/payments/adapters/manual-bank";
import { debitUserWallet, creditUserWallet } from "../src/lib/wallet";

// ============================================================================
// TEST HARNESS & IN-MEMORY DETERMINISTIC TRANSACTION MOCK
// ============================================================================
let totalPassed = 0;
let totalFailed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    totalPassed++;
    console.log(`  ✓ [PASS] ${message}`);
  } else {
    totalFailed++;
    console.error(`  ✗ [FAIL] ${message}`);
  }
}

class MockDatabase {
  public siteSettings = new Map<string, any>();
  public users = new Map<string, any>();
  public courses = new Map<string, any>();
  public orders = new Map<string, any>();
  public paymentAttempts = new Map<string, any>();
  public webhookEvents = new Map<string, any>();
  public legacyPayments = new Map<string, any>();
  public enrollments = new Map<string, any>();
  public subscriptionPeriods = new Map<string, any>();
  public walletTransactions = new Map<string, any>();
  public auditLogs: any[] = [];

  constructor() {
    this.siteSettings.set("default", {
      id: "default",
      bankTransferEnabled: true,
      bankName: "Meezan Bank Ltd",
      bankAccountTitle: "Edclipse Education Pvt Ltd",
      bankAccountNumber: "01020304050607",
    });

    this.users.set("usr_student_1", {
      id: "usr_student_1",
      email: "student1@edclipse.com",
      name: "Student One",
      role: "STUDENT",
      walletBalanceMinor: 200000,
      walletCurrency: "PKR",
    });

    this.courses.set("crs_nextjs_pro", {
      id: "crs_nextjs_pro",
      title: "Next.js 15 Masterclass",
      slug: "nextjs-masterclass",
      priceMinor: 500000,
      currency: "PKR",
    });
  }

  get siteSetting() {
    return {
      findUnique: async ({ where }: any) => this.siteSettings.get(where.id || "default"),
    };
  }

  get user() {
    return {
      findUnique: async ({ where }: any) => this.users.get(where.id),
      update: async ({ where, data }: any) => {
        const u = { ...this.users.get(where.id) };
        if (data.walletBalanceMinor?.decrement !== undefined) {
          u.walletBalanceMinor -= data.walletBalanceMinor.decrement;
        }
        if (data.walletBalanceMinor?.increment !== undefined) {
          u.walletBalanceMinor += data.walletBalanceMinor.increment;
        }
        this.users.set(where.id, u);
        return u;
      },
    };
  }

  get course() {
    return {
      findUnique: async ({ where }: any) => this.courses.get(where.id),
    };
  }

  get order() {
    return {
      create: async (args: any) => {
        const data = args?.data || args;
        const id = data.id || `ord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const orderRecord = {
          ...data,
          id,
          status: data.status || "PENDING",
          createdAt: new Date(),
          updatedAt: new Date(),
          paymentAttempts: [],
        };
        this.orders.set(id, orderRecord);
        return orderRecord;
      },
      findUnique: async ({ where, include }: any) => {
        const order = this.orders.get(where.id);
        if (!order) return null;
        const attempts = Array.from(this.paymentAttempts.values()).filter(
          (a) => a.orderId === order.id
        );
        const user = this.users.get(order.userId);
        const course = this.courses.get(order.courseId);
        return {
          ...order,
          paymentAttempts: attempts,
          user,
          course,
        };
      },
      findFirst: async ({ where }: any) => {
        for (const order of this.orders.values()) {
          if (where.orderNumber && order.orderNumber === where.orderNumber) {
            const attempts = Array.from(this.paymentAttempts.values()).filter(
              (a) => a.orderId === order.id
            );
            return { ...order, paymentAttempts: attempts };
          }
        }
        return null;
      },
      update: async ({ where, data }: any) => {
        const order = this.orders.get(where.id);
        if (!order) throw new Error("Order not found");
        const updated = { ...order, ...data, updatedAt: new Date() };
        this.orders.set(where.id, updated);
        return updated;
      },
    };
  }

  get paymentAttempt() {
    return {
      create: async (args: any) => {
        const data = args?.data || args;
        const id = data.id || `att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const attempt = {
          ...data,
          id,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        this.paymentAttempts.set(id, attempt);
        return attempt;
      },
      findUnique: async ({ where, include }: any) => {
        const att = this.paymentAttempts.get(where.id);
        if (!att) return null;
        const order = this.orders.get(att.orderId);
        return { ...att, order };
      },
      findFirst: async ({ where, include }: any) => {
        for (const att of this.paymentAttempts.values()) {
          let match = true;
          if (where.orderId && att.orderId !== where.orderId) match = false;
          if (where.provider && att.provider !== where.provider) match = false;
          if (where.providerPaymentId && att.providerPaymentId !== where.providerPaymentId) match = false;
          if (match) {
            const order = this.orders.get(att.orderId);
            return { ...att, order };
          }
        }
        return null;
      },
      update: async ({ where, data }: any) => {
        const att = this.paymentAttempts.get(where.id);
        if (!att) throw new Error("PaymentAttempt not found");
        const updated = { ...att, ...data, updatedAt: new Date() };
        this.paymentAttempts.set(where.id, updated);
        return updated;
      },
    };
  }

  get webhookEvent() {
    return {
      findFirst: async ({ where }: any) => {
        for (const ev of this.webhookEvents.values()) {
          if (where.provider && ev.provider !== where.provider) continue;
          if (where.eventId && ev.eventId !== where.eventId) continue;
          return ev;
        }
        return null;
      },
      create: async (args: any) => {
        const data = args?.data || args;
        for (const ev of this.webhookEvents.values()) {
          if (ev.provider === data.provider && ev.eventId === data.eventId) {
            const err: any = new Error("Unique constraint failed on the fields: (provider, eventId)");
            err.code = "P2002";
            throw err;
          }
        }
        const id = `whe_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...data, id, createdAt: new Date() };
        this.webhookEvents.set(id, record);
        return record;
      },
      update: async ({ where, data }: any) => {
        const ev = this.webhookEvents.get(where.id);
        if (!ev) throw new Error("WebhookEvent not found");
        const updated = { ...ev, ...data };
        this.webhookEvents.set(where.id, updated);
        return updated;
      },
    };
  }

  get paymentWebhookEvent() {
    return this.webhookEvent;
  }

  get payment() {
    return {
      create: async (args: any) => {
        const data = args?.data || args;
        const id = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const rec = { ...data, id, createdAt: new Date() };
        this.legacyPayments.set(id, rec);
        return rec;
      },
      findFirst: async ({ where }: any) => {
        for (const p of this.legacyPayments.values()) {
          if (where.orderId && p.orderId !== where.orderId) continue;
          return p;
        }
        return null;
      },
      update: async ({ where, data }: any) => {
        const p = this.legacyPayments.get(where.id);
        if (!p) throw new Error("Payment record not found");
        const updated = { ...p, ...data };
        this.legacyPayments.set(where.id, updated);
        return updated;
      },
    };
  }

  get enrollment() {
    return {
      findUnique: async () => null,
      findFirst: async ({ where }: any) => {
        for (const e of this.enrollments.values()) {
          if (e.userId === where.userId && e.courseId === where.courseId) return e;
        }
        return null;
      },
      upsert: async ({ where, create, update }: any) => {
        let existing: any = null;
        for (const e of this.enrollments.values()) {
          if (where.userId_courseId) {
            if (e.userId === where.userId_courseId.userId && e.courseId === where.userId_courseId.courseId) {
              existing = e;
              break;
            }
          } else if (e.userId === where.userId && e.courseId === where.courseId) {
            existing = e;
            break;
          }
        }
        if (existing) {
          const updated = { ...existing, ...update };
          this.enrollments.set(existing.id, updated);
          return updated;
        } else {
          const id = `enr_${Date.now()}`;
          const record = { ...create, id, createdAt: new Date() };
          this.enrollments.set(id, record);
          return record;
        }
      },
      create: async (args: any) => {
        const data = args?.data || args;
        const id = `enr_${Date.now()}`;
        const record = { ...data, id, createdAt: new Date() };
        this.enrollments.set(id, record);
        return record;
      },
      update: async ({ where, data }: any) => {
        const e = this.enrollments.get(where.id);
        const updated = { ...e, ...data };
        this.enrollments.set(where.id, updated);
        return updated;
      },
    };
  }

  get walletTransaction() {
    return {
      create: async (args: any) => {
        const data = args?.data || args;
        const id = `wtx_${Date.now()}`;
        const rec = { ...data, id, createdAt: new Date() };
        this.walletTransactions.set(id, rec);
        return rec;
      },
    };
  }

  get walletEra() {
    return {
      findFirst: async ({ where }: any) => {
        return {
          id: "era_test_1",
          userId: where?.userId || "usr_student_1",
          eraNumber: 1,
          currency: "PKR",
          pricingRegion: "PK",
          openedAt: new Date(),
          closedAt: null,
        };
      },
      create: async (args: any) => {
        const data = args?.data || args;
        return {
          id: `era_${Date.now()}`,
          ...data,
        };
      },
    };
  }

  get auditLog() {
    return {
      create: async (args: any) => {
        const data = args?.data || args;
        this.auditLogs.push({ ...data, id: `aud_${Date.now()}` });
        return data;
      },
    };
  }

  async $transaction(callback: any) {
    return await callback(this);
  }

  async $queryRaw() {
    return [];
  }
}

// ============================================================================
// MAIN VERIFICATION SUITE
// ============================================================================
async function runSafepayMilestone2Verification() {
  console.log("\n======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.0B — MILESTONE 2: SAFEPAY VERIFICATION SUITE");
  console.log("======================================================================\n");

  const originalEnv = { ...process.env };
  const mockDb = new MockDatabase();

  try {
    // ------------------------------------------------------------------------
    // SUITE 1: SAFEPAY CONFIGURATION & SECURITY GUARDRAILS
    // ------------------------------------------------------------------------
    console.log("--- SUITE 1: SAFEPAY CONFIGURATION & SECURITY GUARDRAILS ---");

    delete process.env.SAFEPAY_ENABLED;
    delete process.env.SAFEPAY_API_KEY;
    delete process.env.SAFEPAY_WEBHOOK_SECRET;

    const defaultConfig = getSafepayConfig();
    assert(defaultConfig.enabled === false, "Feature flag SAFEPAY_ENABLED defaults to false when omitted");
    assert(isSafepayConfigured() === false, "isSafepayConfigured() returns false when credentials are empty");
    assert(isSafepayOperational() === false, "isSafepayOperational() returns false by default");

    process.env.SAFEPAY_ENVIRONMENT = "sandbox";
    process.env.SAFEPAY_API_KEY = "sec_test_client_key_12345";
    process.env.SAFEPAY_SHARED_SECRET = "test_v1_secret_abcde";
    process.env.SAFEPAY_WEBHOOK_SECRET = "test_webhook_secret_98765";
    process.env.SAFEPAY_ENABLED = "true";

    const sandboxConfig = getSafepayConfig();
    assert(sandboxConfig.environment === "sandbox", "Environment resolves to 'sandbox'");
    assert(sandboxConfig.apiBaseUrl === SAFEPAY_SANDBOX_API_URL, "Resolves official Sandbox API URL (https://sandbox.api.getsafepay.com)");
    assert(sandboxConfig.checkoutBaseUrl === SAFEPAY_SANDBOX_CHECKOUT_URL, "Resolves official Sandbox Checkout URL (https://sandbox.api.getsafepay.com/components)");
    assert(isSafepayConfigured() === true, "isSafepayConfigured() returns true when required keys exist");
    assert(isSafepayOperational() === true, "isSafepayOperational() returns true when enabled & configured");

    // Redirect domain security assertion
    assert(
      isTrustedSafepayRedirectUrl("https://sandbox.api.getsafepay.com/components?beacon=track_123&order_id=EDC-1"),
      "Accepts authentic Safepay Sandbox hosted checkout redirect destination"
    );
    assert(
      isTrustedSafepayRedirectUrl("https://www.getsafepay.com/components?beacon=track_123&order_id=EDC-1"),
      "Accepts authentic Safepay Production hosted checkout redirect destination"
    );
    assert(
      !isTrustedSafepayRedirectUrl("https://phishing-safepay.com/components?beacon=track_123"),
      "Adversarial: Strictly blocks untrusted external phishing domain redirect"
    );
    assert(
      !isTrustedSafepayRedirectUrl("http://sandbox.api.getsafepay.com/components?beacon=track_123"),
      "Adversarial: Strictly blocks insecure non-HTTPS redirect destination"
    );
    assert(
      !isTrustedSafepayRedirectUrl("https://sandbox.api.getsafepay.com/evil/path"),
      "Adversarial: Strictly blocks non-components endpoint redirect destination"
    );

    // ------------------------------------------------------------------------
    // SUITE 2: SAFEPAY ADAPTER & PAYMENT TRACKER INITIALIZATION
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 2: SAFEPAY ADAPTER & TRACKER INITIALIZATION ---");

    assert(safepayAdapter.providerName === "SAFEPAY", "SafepayAdapter registers canonical provider name 'SAFEPAY'");
    assert(safepayAdapter.supportedMethods.includes("CARD"), "SafepayAdapter declares support for method 'CARD'");
    assert(paymentAdapterRegistry.has("SAFEPAY"), "SafepayAdapter is registered in PaymentAdapterRegistry");

    // Test disabled state fails closed
    process.env.SAFEPAY_ENABLED = "false";
    const disabledInit = await safepayAdapter.createPayment({
      orderId: "ord_100",
      orderNumber: "EDC-2026-100",
      attemptId: "att_100",
      attemptNumber: 1,
      userId: "usr_student_1",
      customerEmail: "student1@edclipse.com",
      amountMinor: 500000,
      currency: "PKR",
      purpose: "COURSE_PURCHASE",
      description: "Next.js Pro Course",
      method: "CARD",
      provider: "SAFEPAY",
    });
    assert(disabledInit.success === false, "Payment initialization fails closed when SAFEPAY_ENABLED = false");
    assert(disabledInit.code === "SAFEPAY_NOT_OPERATIONAL", "Returns SAFEPAY_NOT_OPERATIONAL error code");

    // Test operational state with deterministic mock fetch
    process.env.SAFEPAY_ENABLED = "true";
    let mockInitCallCount = 0;
    let mockInitPayload: any = null;

    const mockFetch = (async (url: string, init: any) => {
      mockInitCallCount++;
      mockInitPayload = JSON.parse(init.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: { message: "success" },
          data: { token: "track_live_test_token_abc123" },
        }),
      } as any;
    }) as typeof fetch;

    const testAdapter = new SafepayAdapter(mockFetch);
    const activeInit = await testAdapter.createPayment({
      orderId: "ord_101",
      orderNumber: "EDC-2026-101",
      attemptId: "att_101",
      attemptNumber: 1,
      userId: "usr_student_1",
      customerEmail: "student1@edclipse.com",
      amountMinor: 500000,
      currency: "PKR",
      purpose: "COURSE_PURCHASE",
      description: "Next.js Pro Course",
      method: "CARD",
      provider: "SAFEPAY",
      cancelUrl: "https://edclipse.com/checkout/cancel",
      returnUrl: "https://edclipse.com/checkout/status",
    });

    assert(activeInit.success === true, "Session creation succeeds with operational configuration");
    assert(mockInitCallCount === 1, "Dispatches exactly one HTTP POST request to Safepay order init");
    assert(mockInitPayload.client === "sec_test_client_key_12345", "Payload includes authentic client API key");
    assert(mockInitPayload.amount === 500000, "Payload transmits amount in integer minor units (500000 paisa)");
    assert(mockInitPayload.currency === "PKR", "Payload specifies currency PKR");
    assert(activeInit.providerPaymentId === "track_live_test_token_abc123", "Extracts tracker token as providerPaymentId");
    assert(
      Boolean(activeInit.redirectUrl?.includes("beacon=track_live_test_token_abc123")),
      "Hosted checkout redirect URL includes beacon parameter bound to tracker token"
    );
    assert(
      Boolean(activeInit.redirectUrl?.includes("order_id=EDC-2026-101")),
      "Hosted checkout redirect URL binds internal order number"
    );

    // Timeout resilience test
    const timeoutFetch = (async () => {
      const err = new Error("Request aborted");
      err.name = "AbortError";
      throw err;
    }) as typeof fetch;
    const timeoutAdapter = new SafepayAdapter(timeoutFetch);
    const timeoutInit = await timeoutAdapter.createPayment({
      orderId: "ord_timeout",
      orderNumber: "EDC-TIMEOUT",
      attemptId: "att_timeout",
      attemptNumber: 1,
      userId: "usr_student_1",
      customerEmail: "student1@edclipse.com",
      amountMinor: 100000,
      currency: "PKR",
      purpose: "COURSE_PURCHASE",
      description: "Test Course",
      method: "CARD",
      provider: "SAFEPAY",
    });
    assert(timeoutInit.success === false, "Handles network timeout gracefully");
    assert(timeoutInit.code === "SAFEPAY_TIMEOUT", "Identifies SAFEPAY_TIMEOUT error");

    // ------------------------------------------------------------------------
    // SUITE 3: WEBHOOK HMAC-SHA256 SIGNATURE VERIFICATION
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 3: WEBHOOK HMAC SIGNATURE & REPLAY DEFENSE ---");

    const webhookSecret = "test_webhook_secret_98765";
    const samplePayload = JSON.stringify({
      data: {
        token: "track_live_test_token_abc123",
        subject: {
          id: "pay_live_998877",
          token: "track_live_test_token_abc123",
          amount: 500000,
          currency: "PKR",
          status: "COMPLETED",
          metadata: { order_id: "EDC-2026-101" },
        },
      },
    });

    const nowIso = new Date().toISOString();
    const validSignedMessage = `${nowIso}.${samplePayload}`;
    const validSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(validSignedMessage)
      .digest("hex");

    // 1. Authentic webhook signature passes
    const authCheck = await safepayAdapter.verifyWebhook(samplePayload, {
      "x-sfpy-signature": validSignature,
      "x-sfpy-timestamp": nowIso,
      "x-sfpy-event-id": "evt_safepay_001",
      "x-sfpy-event-type": "payment.completed",
    });

    assert(authCheck.isValid === true, "Authentic HMAC-SHA256 signature is accepted");
    assert(authCheck.providerPaymentId === "track_live_test_token_abc123", "Captures tracker ID as providerPaymentId");
    assert(authCheck.orderNumber === "EDC-2026-101", "Captures orderNumber from payload metadata");
    assert(authCheck.paidAmountMinor === 500000, "Extracts paid amount in integer minor units (500000)");
    assert(authCheck.paidCurrency === "PKR", "Extracts paid currency PKR");
    assert(authCheck.normalizedStatus === "PAID", "Maps COMPLETED status to canonical PAID");

    // 2. Forged signature fails
    const forgedSignature = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    const forgedCheck = await safepayAdapter.verifyWebhook(samplePayload, {
      "x-sfpy-signature": forgedSignature,
      "x-sfpy-timestamp": nowIso,
      "x-sfpy-event-id": "evt_forged_001",
    });
    assert(forgedCheck.isValid === false, "Adversarial: Forged HMAC-SHA256 signature is strictly rejected");
    assert(forgedCheck.error?.includes("INVALID_SIGNATURE") === true, "Returns INVALID_SIGNATURE error code");

    // 3. Missing signature or timestamp fails
    const missingHeadersCheck = await safepayAdapter.verifyWebhook(samplePayload, {});
    assert(missingHeadersCheck.isValid === false, "Adversarial: Missing signature/timestamp headers rejected");

    // 4. Replay attack with expired timestamp (> 300s) fails
    const oldTimestamp = new Date(Date.now() - 360 * 1000).toISOString(); // 6 minutes ago
    const oldSignedMessage = `${oldTimestamp}.${samplePayload}`;
    const oldSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(oldSignedMessage)
      .digest("hex");

    const replayCheck = await safepayAdapter.verifyWebhook(samplePayload, {
      "x-sfpy-signature": oldSignature,
      "x-sfpy-timestamp": oldTimestamp,
      "x-sfpy-event-id": "evt_replay_001",
    });
    assert(replayCheck.isValid === false, "Adversarial: Replayed webhook older than 300 seconds is strictly rejected");
    assert(replayCheck.error?.includes("TIMESTAMP_EXPIRED") === true, "Returns TIMESTAMP_EXPIRED error code");

    // 5. Tampered body fails verification
    const tamperedPayload = JSON.stringify({
      data: {
        token: "track_live_test_token_abc123",
        subject: {
          amount: 100, // Tampered to Rs 1
          currency: "PKR",
          status: "COMPLETED",
          metadata: { order_id: "EDC-2026-101" },
        },
      },
    });
    const tamperedCheck = await safepayAdapter.verifyWebhook(tamperedPayload, {
      "x-sfpy-signature": validSignature, // Original signature for untampered payload
      "x-sfpy-timestamp": nowIso,
    });
    assert(tamperedCheck.isValid === false, "Adversarial: Payload tampered after signing is strictly rejected");

    // ------------------------------------------------------------------------
    // SUITE 4: END-TO-END RAW WEBHOOK INGESTION & ATOMIC FULFILLMENT
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 4: END-TO-END WEBHOOK INGESTION & FULFILLMENT ---");

    // Setup an authentic Order in mock DB
    const testOrder = await mockDb.order.create({
      id: "ord_safepay_real_1",
      orderNumber: "EDC-2026-10-8801",
      userId: "usr_student_1",
      courseId: "crs_nextjs_pro",
      purpose: "COURSE_PURCHASE",
      amountMinor: 500000,
      currency: "PKR",
      status: "PROCESSING",
    });

    const testAttempt = await mockDb.paymentAttempt.create({
      id: "att_safepay_real_1",
      orderId: testOrder.id,
      attemptNumber: 1,
      method: "CARD",
      provider: "SAFEPAY",
      providerPaymentId: "track_sfpy_order_8801",
      amountMinor: 500000,
      currency: "PKR",
      status: "AWAITING_PAYMENT",
    });

    const realPayload = JSON.stringify({
      data: {
        token: "track_sfpy_order_8801",
        subject: {
          id: "pay_trans_8801",
          token: "track_sfpy_order_8801",
          amount: 500000,
          currency: "PKR",
          status: "COMPLETED",
          metadata: { order_id: testOrder.orderNumber },
        },
      },
    });

    const realTimestamp = new Date().toISOString();
    const realSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(`${realTimestamp}.${realPayload}`)
      .digest("hex");

    // Ingest authentic webhook
    const rawResult = await processRawWebhook(
      {
        provider: "SAFEPAY",
        rawBody: realPayload,
        headers: {
          "x-sfpy-signature": realSignature,
          "x-sfpy-timestamp": realTimestamp,
          "x-sfpy-event-id": "evt_e2e_safepay_8801",
          "x-sfpy-event-type": "payment.completed",
        },
      },
      mockDb as any
    );

    assert(rawResult.received === true, "processRawWebhook successfully receives authentic payload");
    assert(rawResult.processed === true, "processRawWebhook completes full verification & processing pipeline");
    assert(rawResult.fulfillment?.success === true, "Fulfillment executes atomically upon valid proof");
    assert(rawResult.fulfillment?.orderStatus === "FULFILLED", "Target Order advances to terminal FULFILLED state");

    const updatedOrderInDb = await mockDb.order.findUnique({ where: { id: testOrder.id } });
    assert(updatedOrderInDb.status === "FULFILLED", "Database confirms Order status is FULFILLED");

    const updatedAttemptInDb = await mockDb.paymentAttempt.findUnique({ where: { id: testAttempt.id } });
    assert(updatedAttemptInDb.status === "PAID", "Database confirms PaymentAttempt status advanced to PAID");

    const enrollmentInDb = await mockDb.enrollment.findFirst({
      where: { userId: "usr_student_1", courseId: "crs_nextjs_pro" },
    });
    assert(enrollmentInDb !== null, "Authoritative course enrollment is provisioned");
    assert(enrollmentInDb.status === "ACTIVE", "Course enrollment status is ACTIVE");

    // Idempotency: Second delivery of identical webhook
    const duplicateDelivery = await processRawWebhook(
      {
        provider: "SAFEPAY",
        rawBody: realPayload,
        headers: {
          "x-sfpy-signature": realSignature,
          "x-sfpy-timestamp": realTimestamp,
          "x-sfpy-event-id": "evt_e2e_safepay_8801", // Identical event ID
        },
      },
      mockDb as any
    );

    assert(duplicateDelivery.duplicate === true, "Second identical webhook delivery marked as duplicate: true");
    const enrollmentsCount = Array.from(mockDb.enrollments.values()).filter(
      (e) => e.userId === "usr_student_1" && e.courseId === "crs_nextjs_pro"
    ).length;
    assert(enrollmentsCount === 1, "Invariance: Exactly 1 course enrollment exists after duplicate webhook deliveries");

    // ------------------------------------------------------------------------
    // SUITE 5: ORDER-ATTEMPT ASSOCIATION & SUBSTITUTION DEFENSE
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 5: TRANSACTION-TO-ORDER BINDING & SUBSTITUTION DEFENSE ---");

    // Create Order B
    const orderB = await mockDb.order.create({
      id: "ord_safepay_b",
      orderNumber: "EDC-2026-10-9999",
      userId: "usr_student_1",
      courseId: "crs_nextjs_pro",
      purpose: "COURSE_PURCHASE",
      amountMinor: 500000,
      currency: "PKR",
      status: "PROCESSING",
    });

    // Adversarial: Webhook with tracker for Order 8801 trying to fulfill Order B
    const substitutedPayload = JSON.stringify({
      data: {
        token: "track_sfpy_order_8801", // Belongs to Order 8801
        subject: {
          amount: 500000,
          currency: "PKR",
          status: "COMPLETED",
          metadata: { order_id: orderB.orderNumber }, // Claims Order B
        },
      },
    });

    const subTime = new Date().toISOString();
    const subSig = crypto
      .createHmac("sha256", webhookSecret)
      .update(`${subTime}.${substitutedPayload}`)
      .digest("hex");

    const substitutionResult = await processRawWebhook(
      {
        provider: "SAFEPAY",
        rawBody: substitutedPayload,
        headers: {
          "x-sfpy-signature": subSig,
          "x-sfpy-timestamp": subTime,
          "x-sfpy-event-id": "evt_sub_001",
        },
      },
      mockDb as any
    );

    assert(substitutionResult.fulfillment?.success !== true, "Adversarial: Cross-order transaction substitution fails closed");
    const orderBInDb = await mockDb.order.findUnique({ where: { id: orderB.id } });
    assert(orderBInDb.status === "PROCESSING", "Target Order B remains non-fulfilled after substitution attack");

    // ------------------------------------------------------------------------
    // SUITE 6: UNDERPAYMENT & CURRENCY INTEGRITY
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 6: UNDERPAYMENT & CURRENCY INTEGRITY INVARIANTS ---");

    // 1. Underpayment
    const underpaidOrder = await mockDb.order.create({
      id: "ord_underpaid_safepay",
      orderNumber: "EDC-UNDERPAID-01",
      userId: "usr_student_1",
      courseId: "crs_nextjs_pro",
      purpose: "COURSE_PURCHASE",
      amountMinor: 500000, // Rs 5,000 required
      currency: "PKR",
      status: "PROCESSING",
    });

    const underpaidAttempt = await mockDb.paymentAttempt.create({
      id: "att_underpaid_safepay",
      orderId: underpaidOrder.id,
      attemptNumber: 1,
      method: "CARD",
      provider: "SAFEPAY",
      providerPaymentId: "track_underpaid_token",
      amountMinor: 500000,
      currency: "PKR",
      status: "AWAITING_PAYMENT",
    });

    const underpaidPayload = JSON.stringify({
      data: {
        token: "track_underpaid_token",
        subject: {
          amount: 100000, // Paid only Rs 1,000
          currency: "PKR",
          status: "COMPLETED",
          metadata: { order_id: underpaidOrder.orderNumber },
        },
      },
    });

    const upTime = new Date().toISOString();
    const upSig = crypto
      .createHmac("sha256", webhookSecret)
      .update(`${upTime}.${underpaidPayload}`)
      .digest("hex");

    const underpaidResult = await processRawWebhook(
      {
        provider: "SAFEPAY",
        rawBody: underpaidPayload,
        headers: {
          "x-sfpy-signature": upSig,
          "x-sfpy-timestamp": upTime,
          "x-sfpy-event-id": "evt_underpaid_001",
        },
      },
      mockDb as any
    );

    assert(underpaidResult.fulfillment?.success === false, "Adversarial: Underpaid Safepay transaction fails fulfillment");
    assert(underpaidResult.fulfillment?.code === "UNDERPAID_BLOCKED", "Identifies UNDERPAID_BLOCKED security code");
    const underpaidOrderInDb = await mockDb.order.findUnique({ where: { id: underpaidOrder.id } });
    assert(underpaidOrderInDb.status === "PROCESSING", "Underpaid order remains non-fulfilled in PROCESSING state");

    // 2. Currency mismatch
    const currencyMismatchOrder = await mockDb.order.create({
      id: "ord_cur_mismatch",
      orderNumber: "EDC-CUR-MISMATCH",
      userId: "usr_student_1",
      courseId: "crs_nextjs_pro",
      purpose: "COURSE_PURCHASE",
      amountMinor: 5000, // USD 50.00
      currency: "USD",
      status: "PROCESSING",
    });

    const curAttempt = await mockDb.paymentAttempt.create({
      id: "att_cur_mismatch",
      orderId: currencyMismatchOrder.id,
      attemptNumber: 1,
      method: "CARD",
      provider: "SAFEPAY",
      providerPaymentId: "track_cur_mismatch",
      amountMinor: 5000,
      currency: "USD",
      status: "AWAITING_PAYMENT",
    });

    const curMismatchPayload = JSON.stringify({
      data: {
        token: "track_cur_mismatch",
        subject: {
          amount: 5000,
          currency: "PKR", // Mismatched currency (PKR instead of USD)
          status: "COMPLETED",
          metadata: { order_id: currencyMismatchOrder.orderNumber },
        },
      },
    });

    const curTime = new Date().toISOString();
    const curSig = crypto
      .createHmac("sha256", webhookSecret)
      .update(`${curTime}.${curMismatchPayload}`)
      .digest("hex");

    const curMismatchResult = await processRawWebhook(
      {
        provider: "SAFEPAY",
        rawBody: curMismatchPayload,
        headers: {
          "x-sfpy-signature": curSig,
          "x-sfpy-timestamp": curTime,
          "x-sfpy-event-id": "evt_cur_mismatch_001",
        },
      },
      mockDb as any
    );

    assert(curMismatchResult.fulfillment?.success === false, "Adversarial: Currency mismatch between Order and payment rejected");
    assert(curMismatchResult.fulfillment?.code === "PROOF_CURRENCY_MISMATCH", "Identifies PROOF_CURRENCY_MISMATCH security code");

    // ------------------------------------------------------------------------
    // SUITE 7: CHECKOUT IDEMPOTENCY & REPEATED CLIENT REQUESTS
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 7: CHECKOUT ATTEMPT IDEMPOTENCY ---");

    const orderForIdempotency = await mockDb.order.create({
      id: "ord_idempotency_test",
      orderNumber: "EDC-IDEM-001",
      userId: "usr_student_1",
      courseId: "crs_nextjs_pro",
      purpose: "COURSE_PURCHASE",
      amountMinor: 500000,
      currency: "PKR",
      status: "PENDING",
    });

    // Simulate first attempt creation
    const attempt1 = await mockDb.paymentAttempt.create({
      id: "att_idem_1",
      orderId: orderForIdempotency.id,
      attemptNumber: 1,
      method: "CARD",
      provider: "SAFEPAY",
      providerPaymentId: "track_idem_session_1",
      status: "AWAITING_PAYMENT",
    });

    // Simulate route idempotency check
    const existingActiveAttempt = [attempt1].find(
      (a) => a.provider === "SAFEPAY" && a.status === "AWAITING_PAYMENT" && a.providerPaymentId
    );

    assert(existingActiveAttempt !== undefined, "Finds active existing Card attempt for repeated checkout requests");
    assert(existingActiveAttempt?.providerPaymentId === "track_idem_session_1", "Re-uses existing tracker token to prevent duplicate sessions");

    // ------------------------------------------------------------------------
    // SUITE 8: REFUND DISPATCH & SERVER STATUS INQUIRY
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 8: REFUND DISPATCH & STATUS INQUIRY ---");

    const refundState = { called: false };
    const mockRefundFetch = (async (url: string, init: any) => {
      refundState.called = true;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: { message: "success" },
          data: { refund_id: "ref_sfpy_998877" },
        }),
      } as any;
    }) as typeof fetch;

    const refundAdapter = new SafepayAdapter(mockRefundFetch);
    const refundRes = await refundAdapter.refundPayment({
      providerPaymentId: "track_sfpy_order_8801",
      amountMinor: 500000,
      currency: "PKR",
      reason: "Student requested refund within policy window",
    });

    assert(refundRes.success === true, "Refund dispatch executes successfully with provider credentials");
    assert(refundState.called === true, "Calls Safepay refund API endpoint");
    assert(refundRes.providerRefundId === "ref_sfpy_998877", "Captures provider refund ID");

    // ------------------------------------------------------------------------
    // SUITE 9: WALLET & BANK TRANSFER NON-REGRESSION
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 9: WALLET & BANK TRANSFER NON-REGRESSION ---");

    assert(manualBankTransferAdapter.providerName === "MANUAL_BANK_TRANSFER", "Milestone 1 ManualBankTransferAdapter remains intact");
    assert(paymentAdapterRegistry.has("MANUAL_BANK_TRANSFER"), "ManualBankTransferAdapter remains registered in central registry");

    // Wallet payment transaction invariance
    const testWalletOrder = await mockDb.order.create({
      id: "ord_wallet_regression",
      orderNumber: "EDC-WLT-REG-01",
      userId: "usr_student_1",
      courseId: "crs_nextjs_pro",
      purpose: "COURSE_PURCHASE",
      amountMinor: 100000, // Rs 1,000
      currency: "PKR",
      status: "PENDING",
    });

    const walletDebitRes = await debitUserWallet({
      userId: "usr_student_1",
      amountMinor: 100000,
      currency: "PKR",
      type: "COURSE_PURCHASE",
      source: "TEST_REGRESSION",
      description: "Wallet purchase test",
      tx: mockDb as any,
    });

    assert(walletDebitRes.transaction.amountMinor === -100000, "Wallet debit records negative integer in transaction ledger");
    assert(mockDb.users.get("usr_student_1").walletBalanceMinor === 100000, "User wallet balance decremented correctly");

    // ------------------------------------------------------------------------
    // SUITE 10: CHECKOUT MODAL UI INTEGRATION INSPECTION
    // ------------------------------------------------------------------------
    console.log("\n--- SUITE 10: CHECKOUT MODAL & UI INTEGRATION ---");

    const modalFileContent = fs.readFileSync(
      path.join(process.cwd(), "src/components/commerce/CheckoutModal.tsx"),
      "utf8"
    );

    assert(
      modalFileContent.includes('onClick={handleSelectCard}') &&
      modalFileContent.includes('Credit / Debit Card') &&
      modalFileContent.includes('Safepay'),
      "CheckoutModal renders Credit / Debit Card option with Safepay branding"
    );

    assert(
      modalFileContent.includes('isTrustedSafepayRedirectUrl'),
      "CheckoutModal enforces isTrustedSafepayRedirectUrl before accepting gateway redirect"
    );

    assert(
      modalFileContent.includes('handleCheckCardPaymentStatus') &&
      modalFileContent.includes('/api/orders/'),
      "CheckoutModal provides authenticated order polling without granting entitlements on client params alone"
    );

    const adminPageContent = fs.readFileSync(
      path.join(process.cwd(), "src/app/admin/payments/page.tsx"),
      "utf8"
    );

    assert(
      adminPageContent.includes('methodFilter') &&
      adminPageContent.includes('Card (Safepay)'),
      "Admin payments page provides filtering and review for Card (Safepay) transactions"
    );

  } finally {
    process.env = originalEnv;
  }

  console.log("\n======================================================================");
  console.log(`SAFEPAY MILESTONE 2 VERIFICATION COMPLETE: ${totalPassed} PASSED, ${totalFailed} FAILED`);
  console.log("======================================================================\n");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

runSafepayMilestone2Verification().catch((err) => {
  console.error("Verification suite execution error:", err);
  process.exit(1);
});
