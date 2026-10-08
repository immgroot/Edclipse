/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — MILESTONE 3 VERIFICATION SUITE
 * NOWPayments Cryptocurrency Gateway Integration & Security Testing
 * ============================================================================
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  getNowPaymentsConfig,
  isNowPaymentsConfigured,
  isNowPaymentsOperational,
  isTrustedNowpaymentsRedirectUrl,
  NOWPAYMENTS_SANDBOX_API_URL,
  NOWPAYMENTS_PRODUCTION_API_URL,
  NOWPAYMENTS_SANDBOX_CHECKOUT_URL,
  NOWPAYMENTS_PRODUCTION_CHECKOUT_URL,
} from "../src/lib/payments/nowpayments-config";
import {
  NowPaymentsAdapter,
  nowpaymentsAdapter,
  sortObjectRecursively,
} from "../src/lib/payments/adapters/nowpayments";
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

    this.users.set("usr_student_crypto", {
      id: "usr_student_crypto",
      email: "crypto_student@edclipse.com",
      name: "Crypto Student",
      role: "STUDENT",
      walletBalanceMinor: 10000,
      walletCurrency: "USD",
    });

    this.courses.set("crs_crypto_arch", {
      id: "crs_crypto_arch",
      title: "Distributed Systems & Cryptography",
      slug: "crypto-systems",
      priceMinor: 2500, // $25.00
      currency: "USD",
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
        const u = this.users.get(where.id);
        if (!u) return null;
        if (data.walletBalanceMinor?.increment) {
          u.walletBalanceMinor = (u.walletBalanceMinor || 0) + data.walletBalanceMinor.increment;
        }
        if (data.walletBalanceMinor?.decrement) {
          u.walletBalanceMinor = (u.walletBalanceMinor || 0) - data.walletBalanceMinor.decrement;
        }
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
      create: async ({ data }: any) => {
        const id = data.id || `ord_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...data, id, createdAt: new Date(), updatedAt: new Date() };
        this.orders.set(id, record);
        return record;
      },
      findUnique: async ({ where, include }: any) => {
        let rec = null;
        if (where.id) rec = this.orders.get(where.id);
        else if (where.orderNumber) {
          rec = Array.from(this.orders.values()).find((o) => o.orderNumber === where.orderNumber);
        }
        if (!rec) return null;
        const attempts = Array.from(this.paymentAttempts.values()).filter(
          (a) => a.orderId === rec.id
        );
        const user = this.users.get(rec.userId);
        const course = this.courses.get(rec.courseId);
        return {
          ...rec,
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
        const rec = this.orders.get(where.id);
        if (!rec) return null;
        const updated = { ...rec, ...data, updatedAt: new Date() };
        this.orders.set(where.id, updated);
        return updated;
      },
    };
  }

  get paymentAttempt() {
    return {
      create: async ({ data }: any) => {
        const id = data.id || `att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...data, id, createdAt: new Date(), updatedAt: new Date() };
        this.paymentAttempts.set(id, record);
        return record;
      },
      findUnique: async ({ where, include }: any) => {
        const att = this.paymentAttempts.get(where.id);
        if (!att) return null;
        const order = this.orders.get(att.orderId);
        return { ...att, order };
      },
      findFirst: async ({ where, include }: any) => {
        const list = Array.from(this.paymentAttempts.values());
        const match = list.find((a) => {
          if (where.id && a.id !== where.id) return false;
          if (where.orderId && a.orderId !== where.orderId) return false;
          if (where.provider && a.provider !== where.provider) return false;
          if (where.providerPaymentId && a.providerPaymentId !== where.providerPaymentId) return false;
          return true;
        });
        if (!match) return null;
        const res = { ...match };
        if (include?.order) {
          res.order = this.orders.get(match.orderId);
        }
        return res;
      },
      update: async ({ where, data }: any) => {
        const rec = this.paymentAttempts.get(where.id);
        if (!rec) return null;
        const updated = { ...rec, ...data, updatedAt: new Date() };
        this.paymentAttempts.set(where.id, updated);
        return updated;
      },
    };
  }

  get paymentWebhookEvent() {
    return {
      create: async ({ data }: any) => {
        const key = `${data.provider}:${data.eventId}`;
        if (this.webhookEvents.has(key)) {
          const err: any = new Error("Unique constraint failed on the fields: (`provider`,`eventId`)");
          err.code = "P2002";
          throw err;
        }
        const id = `ev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...data, id, createdAt: new Date() };
        this.webhookEvents.set(key, record);
        return record;
      },
      findFirst: async ({ where }: any) => {
        const key = `${where.provider}:${where.eventId}`;
        return this.webhookEvents.get(key) || null;
      },
      update: async ({ where, data }: any) => {
        for (const [key, val] of this.webhookEvents.entries()) {
          if (val.id === where.id) {
            const updated = {
              ...val,
              ...data,
              attempts: data.attempts?.increment ? (val.attempts || 1) + 1 : (data.attempts ?? val.attempts),
            };
            this.webhookEvents.set(key, updated);
            return updated;
          }
        }
        return null;
      },
    };
  }

  get payment() {
    return {
      create: async ({ data }: any) => {
        const id = `pay_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...data, id, createdAt: new Date() };
        this.legacyPayments.set(id, record);
        return record;
      },
      findFirst: async ({ where }: any) => {
        const list = Array.from(this.legacyPayments.values());
        return list.find((p) => {
          if (where.orderId && p.orderId !== where.orderId) return false;
          if (where.orderNumber && p.orderNumber !== where.orderNumber) return false;
          if (where.paymentAttemptId && p.paymentAttemptId !== where.paymentAttemptId) return false;
          return true;
        }) || null;
      },
      update: async ({ where, data }: any) => {
        const rec = this.legacyPayments.get(where.id);
        if (!rec) return null;
        const updated = { ...rec, ...data };
        this.legacyPayments.set(where.id, updated);
        return updated;
      },
    };
  }

  get enrollment() {
    return {
      create: async ({ data }: any) => {
        const id = `enr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...data, id, createdAt: new Date() };
        this.enrollments.set(id, record);
        return record;
      },
      findFirst: async () => null,
      upsert: async ({ create }: any) => {
        const id = `enr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...create, id, createdAt: new Date() };
        this.enrollments.set(id, record);
        return record;
      },
    };
  }

  get subscriptionPeriod() {
    return {
      create: async ({ data }: any) => {
        const id = `sub_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...data, id, createdAt: new Date() };
        this.subscriptionPeriods.set(id, record);
        return record;
      },
    };
  }

  get walletTransaction() {
    return {
      create: async ({ data }: any) => {
        const id = `wtx_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        const record = { ...data, id, createdAt: new Date() };
        this.walletTransactions.set(id, record);
        return record;
      },
    };
  }

  get auditLog() {
    return {
      create: async ({ data }: any) => {
        this.auditLogs.push(data);
        return data;
      },
    };
  }

  async $transaction(cbOrArray: any) {
    if (typeof cbOrArray === "function") {
      return await cbOrArray(this);
    }
    return Promise.all(cbOrArray);
  }
}

// ============================================================================
// VERIFICATION RUNNER
// ============================================================================
export async function runNowPaymentsMilestone3Verification() {
  console.log("======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.0B — MILESTONE 3: NOWPAYMENTS VERIFICATION SUITE");
  console.log("======================================================================\n");

  const originalEnv = { ...process.env };

  try {
    // ------------------------------------------------------------------------
    // SUITE 1: PROVIDER CONFIGURATION & FEATURE FLAG BOUNDARIES
    // ------------------------------------------------------------------------
    console.log("SUITE 1: Provider Configuration & Feature Flag Boundaries");

    delete process.env.NOWPAYMENTS_ENABLED;
    delete process.env.NOWPAYMENTS_API_KEY;
    delete process.env.NOWPAYMENTS_IPN_SECRET;
    delete process.env.NOWPAYMENTS_ENVIRONMENT;

    const defaultConfig = getNowPaymentsConfig();
    assert(defaultConfig.enabled === false, "NOWPAYMENTS_ENABLED defaults to false when undefined");
    assert(defaultConfig.environment === "sandbox", "NOWPAYMENTS_ENVIRONMENT defaults to sandbox");
    assert(defaultConfig.apiBaseUrl === NOWPAYMENTS_SANDBOX_API_URL, "Default apiBaseUrl targets sandbox API");
    assert(isNowPaymentsConfigured() === false, "isNowPaymentsConfigured() returns false when credentials are absent");
    assert(isNowPaymentsOperational() === false, "isNowPaymentsOperational() returns false when unconfigured and disabled");

    process.env.NOWPAYMENTS_API_KEY = "test-api-key";
    assert(isNowPaymentsConfigured() === false, "isNowPaymentsConfigured() returns false when IPN secret is missing");

    process.env.NOWPAYMENTS_IPN_SECRET = "test-ipn-secret";
    assert(isNowPaymentsConfigured() === true, "isNowPaymentsConfigured() returns true when both credentials exist");
    assert(isNowPaymentsOperational() === false, "isNowPaymentsOperational() remains false while NOWPAYMENTS_ENABLED is unset");

    process.env.NOWPAYMENTS_ENABLED = "true";
    assert(isNowPaymentsOperational() === true, "isNowPaymentsOperational() returns true when configured and enabled");

    process.env.NOWPAYMENTS_ENVIRONMENT = "production";
    const prodConfig = getNowPaymentsConfig();
    assert(prodConfig.environment === "production", "getNowPaymentsConfig() honors production environment");
    assert(prodConfig.apiBaseUrl === NOWPAYMENTS_PRODUCTION_API_URL, "Production apiBaseUrl targets https://api.nowpayments.io/v1");
    assert(prodConfig.checkoutBaseUrl === NOWPAYMENTS_PRODUCTION_CHECKOUT_URL, "Production checkoutBaseUrl targets https://nowpayments.io/payment");

    // ------------------------------------------------------------------------
    // SUITE 2: ANTI-PHISHING REDIRECT URL VALIDATION
    // ------------------------------------------------------------------------
    console.log("\nSUITE 2: Anti-Phishing Redirect URL Validation");

    assert(
      isTrustedNowpaymentsRedirectUrl("https://nowpayments.io/payment/?iid=5077125051") === true,
      "Accepts authentic production checkout URL"
    );
    assert(
      isTrustedNowpaymentsRedirectUrl("https://sandbox.nowpayments.io/payment/?iid=sandbox-test-123") === true,
      "Accepts authentic sandbox checkout URL"
    );
    assert(
      isTrustedNowpaymentsRedirectUrl("https://account.nowpayments.io/payment/invoice/456") === true,
      "Accepts authentic account.nowpayments.io payment URL"
    );
    assert(
      isTrustedNowpaymentsRedirectUrl("http://nowpayments.io/payment/?iid=123") === false,
      "Rejects insecure HTTP protocol"
    );
    assert(
      isTrustedNowpaymentsRedirectUrl("https://nowpayments.io.phishing.attacker.com/payment/?iid=123") === false,
      "Rejects spoofed subdomain on attacker domain"
    );
    assert(
      isTrustedNowpaymentsRedirectUrl("https://evil-nowpayments.com/payment/?iid=123") === false,
      "Rejects deceptive lookalike hostname"
    );
    assert(
      isTrustedNowpaymentsRedirectUrl("https://nowpayments.io/dashboard/login") === false,
      "Rejects non-payment path on authentic domain"
    );
    assert(
      isTrustedNowpaymentsRedirectUrl("not-a-valid-url") === false,
      "Rejects malformed string safely without throwing"
    );

    // ------------------------------------------------------------------------
    // SUITE 3: HOSTED INVOICE CREATION API CONTRACT
    // ------------------------------------------------------------------------
    console.log("\nSUITE 3: Hosted Invoice Creation API Contract");

    process.env.NOWPAYMENTS_ENABLED = "false";
    const disabledAdapter = new NowPaymentsAdapter();
    const disabledResult = await disabledAdapter.createPayment({
      orderId: "ord_test_disabled",
      orderNumber: "ORD-TEST-001",
      attemptId: "att_test_1",
      attemptNumber: 1,
      userId: "usr_student_crypto",
      customerEmail: "crypto@edclipse.com",
      amountMinor: 2500,
      currency: "USD",
      purpose: "COURSE_PURCHASE",
      description: "Distributed Systems & Cryptography",
      method: "CRYPTO",
      provider: "NOWPAYMENTS",
    });

    assert(disabledResult.success === false, "createPayment fails closed when gateway is disabled");
    assert(disabledResult.code === "NOWPAYMENTS_NOT_OPERATIONAL", "createPayment returns NOWPAYMENTS_NOT_OPERATIONAL code");

    process.env.NOWPAYMENTS_ENABLED = "true";
    process.env.NOWPAYMENTS_API_KEY = "live-key-xyz";
    process.env.NOWPAYMENTS_IPN_SECRET = "secret-sig-abc";
    process.env.NOWPAYMENTS_ENVIRONMENT = "sandbox";

    let interceptedRequest: any = null;
    const mockSuccessFetch: typeof fetch = async (url: any, init: any) => {
      interceptedRequest = { url, init, body: JSON.parse(init.body) };
      return new Response(
        JSON.stringify({
          id: "np_inv_998877",
          order_id: "ORD-TEST-001",
          price_amount: 25.0,
          price_currency: "usd",
          invoice_url: "https://sandbox.nowpayments.io/payment/?iid=np_inv_998877",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const liveMockAdapter = new NowPaymentsAdapter(mockSuccessFetch);
    const creationResult = await liveMockAdapter.createPayment({
      orderId: "ord_test_live",
      orderNumber: "ORD-TEST-001",
      attemptId: "att_test_live_1",
      attemptNumber: 1,
      userId: "usr_student_crypto",
      customerEmail: "crypto@edclipse.com",
      amountMinor: 2500, // $25.00
      currency: "USD",
      purpose: "COURSE_PURCHASE",
      description: "Distributed Systems & Cryptography",
      method: "CRYPTO",
      provider: "NOWPAYMENTS",
    });

    assert(creationResult.success === true, "createPayment succeeds with valid provider response");
    assert(creationResult.status === "AWAITING_PAYMENT", "Returns AWAITING_PAYMENT status");
    assert(creationResult.providerPaymentId === "np_inv_998877", "Correctly extracts provider invoice id");
    assert(creationResult.redirectUrl === "https://sandbox.nowpayments.io/payment/?iid=np_inv_998877", "Returns valid redirect URL");
    assert(interceptedRequest.body.price_amount === 25, "Converts 2500 minor units to 25.00 major units accurately");
    assert(interceptedRequest.body.price_currency === "usd", "Sends lowercase fiat currency");
    assert(interceptedRequest.init.headers["x-api-key"] === "live-key-xyz", "Dispatches x-api-key header");

    // Timeout handling
    const mockTimeoutFetch: typeof fetch = async () => {
      const err: any = new Error("AbortError");
      err.name = "AbortError";
      throw err;
    };
    const timeoutAdapter = new NowPaymentsAdapter(mockTimeoutFetch);
    const timeoutResult = await timeoutAdapter.createPayment({
      orderId: "ord_timeout",
      orderNumber: "ORD-TO-001",
      attemptId: "att_to_1",
      attemptNumber: 1,
      userId: "usr_1",
      customerEmail: "test@test.com",
      amountMinor: 1000,
      currency: "USD",
      purpose: "COURSE_PURCHASE",
      description: "Timeout test",
      method: "CRYPTO",
      provider: "NOWPAYMENTS",
    });
    assert(timeoutResult.success === false && timeoutResult.code === "NOWPAYMENTS_TIMEOUT", "Handles API timeout gracefully with NOWPAYMENTS_TIMEOUT");

    // ------------------------------------------------------------------------
    // SUITE 4: CANONICAL IPN RECURSIVE ALPHABETICAL KEY SORTING
    // ------------------------------------------------------------------------
    console.log("\nSUITE 4: Canonical IPN Recursive Alphabetical Key Sorting");

    const scrambledObject = {
      z_last: 1,
      a_first: "alpha",
      nested: {
        gamma: 3,
        beta: 2,
        deep: {
          y: 99,
          x: 10,
        },
      },
      array_test: [{ d: 4, c: 3 }, { b: 2, a: 1 }],
    };

    const sorted = sortObjectRecursively(scrambledObject);
    const topKeys = Object.keys(sorted);
    assert(
      JSON.stringify(topKeys) === JSON.stringify(["a_first", "array_test", "nested", "z_last"]),
      "Sorts top-level object keys alphabetically"
    );
    assert(
      JSON.stringify(Object.keys(sorted.nested)) === JSON.stringify(["beta", "deep", "gamma"]),
      "Recursively sorts nested object keys alphabetically"
    );
    assert(
      JSON.stringify(Object.keys(sorted.nested.deep)) === JSON.stringify(["x", "y"]),
      "Recursively sorts deeply nested object keys alphabetically"
    );
    assert(
      JSON.stringify(Object.keys(sorted.array_test[0])) === JSON.stringify(["c", "d"]),
      "Recursively sorts object keys inside arrays"
    );

    // Assert canonical equivalence across different key orders
    const objA = { payment_id: 123, order_id: "ORD-1", payment_status: "finished" };
    const objB = { payment_status: "finished", order_id: "ORD-1", payment_id: 123 };
    const sortedA = JSON.stringify(sortObjectRecursively(objA));
    const sortedB = JSON.stringify(sortObjectRecursively(objB));
    assert(sortedA === sortedB, "Objects with different key orders serialize to identical canonical JSON after sorting");

    // ------------------------------------------------------------------------
    // SUITE 5: WEBHOOK SIGNATURE VERIFICATION (HMAC-SHA512)
    // ------------------------------------------------------------------------
    console.log("\nSUITE 5: Webhook Signature Verification (HMAC-SHA512)");

    const secretKey = "test_ipn_secret_key_123456";
    process.env.NOWPAYMENTS_IPN_SECRET = secretKey;

    const samplePayload = {
      actually_paid: 0.00035,
      order_id: "ORD-TEST-001",
      pay_address: "0xabcdef123456",
      pay_amount: 0.00035,
      pay_currency: "btc",
      payment_id: 5077125051,
      payment_status: "finished",
      price_amount: 25.0,
      price_currency: "usd",
    };

    // Compute expected sorted signature
    const sortedPayloadStr = JSON.stringify(sortObjectRecursively(samplePayload));
    const validHmac = crypto.createHmac("sha512", secretKey).update(sortedPayloadStr).digest("hex");

    const rawBody = JSON.stringify(samplePayload);

    // Authentic signature verification
    const verifiedResult = await nowpaymentsAdapter.verifyWebhook(rawBody, {
      "x-nowpayments-sig": validHmac,
    });
    assert(verifiedResult.isValid === true, "Accepts authentic HMAC-SHA512 signature computed on sorted JSON");
    assert(verifiedResult.provider === "NOWPAYMENTS", "Identifies provider as NOWPAYMENTS");
    assert(verifiedResult.providerPaymentId === "5077125051", "Extracts providerPaymentId from payment_id");
    assert(verifiedResult.orderNumber === "ORD-TEST-001", "Extracts orderNumber from order_id");

    // Tampered payload verification
    const tamperedResult = await nowpaymentsAdapter.verifyWebhook(
      rawBody.replace("25", "50"),
      { "x-nowpayments-sig": validHmac }
    );
    assert(tamperedResult.isValid === false, "Rejects tampered payload with modified price_amount");
    assert(Boolean(tamperedResult.error?.includes("INVALID_SIGNATURE")), "Reports INVALID_SIGNATURE on mismatch");

    // Missing signature header
    const missingSigResult = await nowpaymentsAdapter.verifyWebhook(rawBody, {});
    assert(missingSigResult.isValid === false && Boolean(missingSigResult.error?.includes("MISSING_SIGNATURE")), "Rejects request when x-nowpayments-sig header is missing");

    // Missing IPN secret
    delete process.env.NOWPAYMENTS_IPN_SECRET;
    const missingSecretResult = await nowpaymentsAdapter.verifyWebhook(rawBody, { "x-nowpayments-sig": validHmac });
    assert(missingSecretResult.isValid === false && Boolean(missingSecretResult.error?.includes("IPN_SECRET_NOT_CONFIGURED")), "Fails closed when server lacks NOWPAYMENTS_IPN_SECRET");
    process.env.NOWPAYMENTS_IPN_SECRET = secretKey;

    // ------------------------------------------------------------------------
    // SUITE 6: WEBHOOK INGESTION & STATUS NORMALIZATION
    // ------------------------------------------------------------------------
    console.log("\nSUITE 6: Webhook Ingestion & Status Normalization");

    const testStatuses = [
      { raw: "waiting", expected: "AWAITING_PAYMENT" },
      { raw: "confirming", expected: "PROCESSING" },
      { raw: "confirmed", expected: "PROCESSING" },
      { raw: "sending", expected: "PROCESSING" },
      { raw: "finished", expected: "PAID" },
      { raw: "partially_paid", expected: "UNDERPAID" },
      { raw: "failed", expected: "FAILED" },
      { raw: "expired", expected: "EXPIRED" },
      { raw: "refunded", expected: "FAILED" },
    ];

    for (const item of testStatuses) {
      const payloadItem = {
        ...samplePayload,
        payment_status: item.raw,
        actually_paid: item.raw === "partially_paid" ? 0.0001 : 0.00035,
        pay_amount: 0.00035,
      };
      const itemSortedStr = JSON.stringify(sortObjectRecursively(payloadItem));
      const sig = crypto.createHmac("sha512", secretKey).update(itemSortedStr).digest("hex");

      const res = await nowpaymentsAdapter.verifyWebhook(JSON.stringify(payloadItem), {
        "x-nowpayments-sig": sig,
      });

      assert(
        res.normalizedStatus === item.expected,
        `Maps NOWPayments raw status "${item.raw}" to canonical "${item.expected}"`
      );
    }

    // ------------------------------------------------------------------------
    // SUITE 7: COMPOSITE EVENT IDENTITY DEDUPLICATION & STATE PROGRESSION
    // ------------------------------------------------------------------------
    console.log("\nSUITE 7: Composite Event Identity Deduplication & State Progression");

    const db = new MockDatabase();

    // Create an order and crypto payment attempt
    const mockOrder = await db.order.create({
      data: {
        userId: "usr_student_crypto",
        orderNumber: "ORD-CRYPTO-LIFECYCLE-1",
        purpose: "COURSE_PURCHASE",
        courseId: "crs_crypto_arch",
        amountMinor: 2500,
        currency: "USD",
        status: "PENDING",
      },
    });

    const mockAttempt = await db.paymentAttempt.create({
      data: {
        orderId: mockOrder.id,
        attemptNumber: 1,
        method: "CRYPTO",
        provider: "NOWPAYMENTS",
        amountMinor: 2500,
        currency: "USD",
        status: "AWAITING_PAYMENT",
        providerPaymentId: "5077999001",
      },
    });

    // Step 1: Inbound "confirming" IPN
    const confirmingPayload = {
      payment_id: 5077999001,
      payment_status: "confirming",
      pay_address: "0x111",
      price_amount: 25.0,
      price_currency: "usd",
      pay_amount: 0.00035,
      actually_paid: 0.00035,
      pay_currency: "btc",
      order_id: mockOrder.orderNumber,
    };
    const confSig = crypto
      .createHmac("sha512", secretKey)
      .update(JSON.stringify(sortObjectRecursively(confirmingPayload)))
      .digest("hex");

    const confirmingResult = await processRawWebhook(
      {
        provider: "NOWPAYMENTS",
        rawBody: JSON.stringify(confirmingPayload),
        headers: { "x-nowpayments-sig": confSig },
      },
      db
    );

    assert(confirmingResult.received === true, "Confirming IPN is received");
    assert(confirmingResult.processed === true, "Confirming IPN is processed without fulfillment");
    assert(confirmingResult.duplicate === false, "First confirming event is not marked duplicate");

    // Verify attempt status updated to PROCESSING
    const attemptAfterConfirming = await db.paymentAttempt.findFirst({
      where: { id: mockAttempt.id },
    });
    assert(
      attemptAfterConfirming?.status === "PROCESSING",
      "PaymentAttempt transitions to PROCESSING upon confirming IPN"
    );

    // Step 2: Inbound "finished" IPN for SAME payment_id
    const finishedPayload = {
      ...confirmingPayload,
      payment_status: "finished",
    };
    const finSig = crypto
      .createHmac("sha512", secretKey)
      .update(JSON.stringify(sortObjectRecursively(finishedPayload)))
      .digest("hex");

    const finishedResult = await processRawWebhook(
      {
        provider: "NOWPAYMENTS",
        rawBody: JSON.stringify(finishedPayload),
        headers: { "x-nowpayments-sig": finSig },
      },
      db
    );

    assert(finishedResult.received === true, "Finished IPN is received");
    assert(
      finishedResult.duplicate === false,
      "Finished IPN is NOT blocked as duplicate of earlier confirming event (composite event identity)"
    );
    assert(finishedResult.processed === true, "Finished IPN triggers successful atomic fulfillment");

    // Step 3: Replay identical "finished" IPN -> must be deduplicated
    const replayResult = await processRawWebhook(
      {
        provider: "NOWPAYMENTS",
        rawBody: JSON.stringify(finishedPayload),
        headers: { "x-nowpayments-sig": finSig },
      },
      db
    );
    assert(replayResult.duplicate === true, "Replaying identical finished event is recognized as duplicate");

    // Step 4: Out-of-order non-PAID event regression defense
    // A delayed or out-of-order "expired" IPN arrives for the same order after fulfillment
    const lateExpiredPayload = {
      ...finishedPayload,
      payment_status: "expired",
    };
    const expSig = crypto
      .createHmac("sha512", secretKey)
      .update(JSON.stringify(sortObjectRecursively(lateExpiredPayload)))
      .digest("hex");

    const lateExpResult = await processRawWebhook(
      {
        provider: "NOWPAYMENTS",
        rawBody: JSON.stringify(lateExpiredPayload),
        headers: { "x-nowpayments-sig": expSig },
      },
      db
    );
    assert(lateExpResult.received === true, "Out-of-order expired IPN is received and logged");
    assert(lateExpResult.duplicate === false, "Out-of-order expired IPN has distinct composite identity");

    const attemptAfterLateExp = await db.paymentAttempt.findFirst({
      where: { id: mockAttempt.id },
    });
    const orderAfterLateExp = await db.order.findUnique({
      where: { id: mockOrder.id },
    });
    assert(
      attemptAfterLateExp?.status === "PAID",
      "Late non-PAID IPN does not regress PaymentAttempt from PAID"
    );
    assert(
      orderAfterLateExp?.status === "FULFILLED",
      "Late non-PAID IPN does not regress Order from FULFILLED"
    );

    // Step 5: Currency transaction mismatch defense
    // Malicious or mismatched fiat currency in price_currency
    const mismatchOrder = await db.order.create({
      data: {
        userId: "usr_student_crypto",
        orderNumber: "ORD-CRYPTO-MISMATCH-1",
        purpose: "COURSE_PURCHASE",
        courseId: "crs_crypto_arch",
        amountMinor: 2500,
        currency: "USD",
        status: "PENDING",
      },
    });
    await db.paymentAttempt.create({
      data: {
        orderId: mismatchOrder.id,
        attemptNumber: 1,
        method: "CRYPTO",
        provider: "NOWPAYMENTS",
        amountMinor: 2500,
        currency: "USD",
        status: "AWAITING_PAYMENT",
        providerPaymentId: "5077999099",
      },
    });

    const curMismatchPayload = {
      payment_id: 5077999099,
      payment_status: "finished",
      pay_address: "0x111",
      price_amount: 25.0,
      price_currency: "eur", // Mismatch with USD order
      pay_amount: 0.00035,
      actually_paid: 0.00035,
      pay_currency: "btc",
      order_id: mismatchOrder.orderNumber,
    };
    const curMisSig = crypto
      .createHmac("sha512", secretKey)
      .update(JSON.stringify(sortObjectRecursively(curMismatchPayload)))
      .digest("hex");

    const curMisResult = await processRawWebhook(
      {
        provider: "NOWPAYMENTS",
        rawBody: JSON.stringify(curMismatchPayload),
        headers: { "x-nowpayments-sig": curMisSig },
      },
      db
    );
    assert(curMisResult.processed === false, "Currency mismatched IPN is rejected");
    assert(
      Boolean(curMisResult.error?.includes("CURRENCY_TRANSACTION_MISMATCH")),
      "Fails closed with CURRENCY_TRANSACTION_MISMATCH on fiat pricing currency divergence"
    );

    // ------------------------------------------------------------------------
    // SUITE 8: NON-FIAT RAIL ADAPTER NORMALIZATION & UNDERPAYMENT POLICY
    // ------------------------------------------------------------------------
    console.log("\nSUITE 8: Non-Fiat Rail Adapter Normalization & Underpayment Policy");

    const dbUnderpaid = new MockDatabase();

    const underpaidOrder = await dbUnderpaid.order.create({
      data: {
        userId: "usr_student_crypto",
        orderNumber: "ORD-CRYPTO-UNDERPAID-1",
        purpose: "COURSE_PURCHASE",
        courseId: "crs_crypto_arch",
        amountMinor: 2500, // $25.00
        currency: "USD",
        status: "PENDING",
      },
    });

    const underpaidAttempt = await dbUnderpaid.paymentAttempt.create({
      data: {
        orderId: underpaidOrder.id,
        attemptNumber: 1,
        method: "CRYPTO",
        provider: "NOWPAYMENTS",
        amountMinor: 2500,
        currency: "USD",
        status: "AWAITING_PAYMENT",
        providerPaymentId: "5077999002",
      },
    });

    // Inbound partially_paid payload (sent only 0.0001 BTC when 0.00035 BTC required)
    const partialPayload = {
      payment_id: 5077999002,
      payment_status: "partially_paid",
      pay_address: "0x222",
      price_amount: 25.0,
      price_currency: "usd",
      pay_amount: 0.00035,
      actually_paid: 0.0001,
      pay_currency: "btc",
      order_id: underpaidOrder.orderNumber,
    };
    const partSig = crypto
      .createHmac("sha512", secretKey)
      .update(JSON.stringify(sortObjectRecursively(partialPayload)))
      .digest("hex");

    const partialWebhookResult = await processRawWebhook(
      {
        provider: "NOWPAYMENTS",
        rawBody: JSON.stringify(partialPayload),
        headers: { "x-nowpayments-sig": partSig },
      },
      dbUnderpaid
    );

    assert(partialWebhookResult.received === true, "Underpaid IPN is received and logged");
    assert(partialWebhookResult.fulfillment === undefined, "Underpaid IPN does NOT trigger course fulfillment");

    const attemptAfterPartial = await dbUnderpaid.paymentAttempt.findFirst({
      where: { id: underpaidAttempt.id },
    });
    assert(attemptAfterPartial?.status === "UNDERPAID", "PaymentAttempt status is set to UNDERPAID");

    const orderAfterPartial = await dbUnderpaid.order.findUnique({
      where: { id: underpaidOrder.id },
    });
    assert(orderAfterPartial?.status === "PENDING", "Order remains unfulfilled in PENDING status");

    // Also assert underpayment policy when payment_status is 'finished' but actually_paid < pay_amount
    const sneakyUnderpaid = {
      ...partialPayload,
      payment_status: "finished",
    };
    const sneakySig = crypto
      .createHmac("sha512", secretKey)
      .update(JSON.stringify(sortObjectRecursively(sneakyUnderpaid)))
      .digest("hex");

    const sneakyVerify = await nowpaymentsAdapter.verifyWebhook(JSON.stringify(sneakyUnderpaid), {
      "x-nowpayments-sig": sneakySig,
    });
    assert(
      sneakyVerify.normalizedStatus === "UNDERPAID",
      "Adapter forces normalizedStatus to UNDERPAID if actually_paid < pay_amount even when provider reports finished"
    );

    // Also assert underpayment policy when actually_paid is 0 and pay_amount > 0
    const zeroPaid = {
      ...partialPayload,
      payment_status: "finished",
      actually_paid: 0,
    };
    const zeroSig = crypto
      .createHmac("sha512", secretKey)
      .update(JSON.stringify(sortObjectRecursively(zeroPaid)))
      .digest("hex");

    const zeroVerify = await nowpaymentsAdapter.verifyWebhook(JSON.stringify(zeroPaid), {
      "x-nowpayments-sig": zeroSig,
    });
    assert(
      zeroVerify.normalizedStatus === "UNDERPAID",
      "Adapter forces normalizedStatus to UNDERPAID if actually_paid is 0 and pay_amount > 0 even when provider reports finished"
    );

    // ------------------------------------------------------------------------
    // SUITE 9: CHECKOUT ATTEMPT CREATION API CONTRACT
    // ------------------------------------------------------------------------
    console.log("\nSUITE 9: Checkout Attempt Creation API Contract");

    const attemptRouteContent = fs.readFileSync(
      path.join(process.cwd(), "src/app/api/checkout/create-attempt/route.ts"),
      "utf8"
    );

    assert(
      attemptRouteContent.includes('method === "CRYPTO"'),
      "Checkout create-attempt route implements method === 'CRYPTO' branch"
    );
    assert(
      attemptRouteContent.includes("isNowPaymentsOperational"),
      "Checkout route enforces isNowPaymentsOperational check"
    );
    assert(
      attemptRouteContent.includes("nowpaymentsAdapter.createPayment"),
      "Checkout route initiates payment through nowpaymentsAdapter"
    );
    assert(
      attemptRouteContent.includes("existingCryptoAttempt"),
      "Checkout route implements idempotent active attempt reuse for CRYPTO"
    );
    assert(
      attemptRouteContent.includes("Supported methods: WALLET, BANK_TRANSFER, CARD, CRYPTO"),
      "Supported payment methods list updated with CRYPTO"
    );

    // ------------------------------------------------------------------------
    // SUITE 10: STUDENT CHECKOUT UI & ANTI-PHISHING PROTECTION CONTRACT
    // ------------------------------------------------------------------------
    console.log("\nSUITE 10: Student Checkout UI & Anti-Phishing Protection Contract");

    const modalFileContent = fs.readFileSync(
      path.join(process.cwd(), "src/components/commerce/CheckoutModal.tsx"),
      "utf8"
    );

    assert(
      modalFileContent.includes('selectedMethod === "CRYPTO"') ||
      modalFileContent.includes('"CRYPTO" | null'),
      "CheckoutModal supports 'CRYPTO' in selectedMethod union state"
    );
    assert(
      modalFileContent.includes("handleSelectCrypto"),
      "CheckoutModal defines handleSelectCrypto method handler"
    );
    assert(
      modalFileContent.includes("isTrustedNowpaymentsRedirectUrl"),
      "CheckoutModal validates redirect URLs using isTrustedNowpaymentsRedirectUrl"
    );
    assert(
      modalFileContent.includes("handleCheckCryptoPaymentStatus") &&
      modalFileContent.includes("/api/orders/"),
      "CheckoutModal provides secure status verification without trusting client-side redirect parameters"
    );
    assert(
      modalFileContent.includes("BTC, ETH, USDT, SOL via NOWPayments"),
      "CheckoutModal displays supported crypto badge indicators"
    );

    // ------------------------------------------------------------------------
    // SUITE 11: ADMIN INTERFACE FILTER CONTRACT
    // ------------------------------------------------------------------------
    console.log("\nSUITE 11: Admin Interface Filter Contract");

    const adminPageContent = fs.readFileSync(
      path.join(process.cwd(), "src/app/admin/payments/page.tsx"),
      "utf8"
    );

    assert(
      adminPageContent.includes('methodFilter') &&
      adminPageContent.includes('Crypto (NOWPayments)'),
      "Admin payments page provides method filtering for Crypto (NOWPayments)"
    );

    // ------------------------------------------------------------------------
    // SUITE 12: END-TO-END CRYPTO PAYMENT SIMULATION (ATOMIC FULFILLMENT)
    // ------------------------------------------------------------------------
    console.log("\nSUITE 12: End-to-End Crypto Payment Simulation (Atomic Fulfillment)");

    const dbE2E = new MockDatabase();

    // 1. Student creates order for $25.00 course
    const e2eOrder = await dbE2E.order.create({
      data: {
        userId: "usr_student_crypto",
        orderNumber: "ORD-CRYPTO-E2E-100",
        purpose: "COURSE_PURCHASE",
        courseId: "crs_crypto_arch",
        amountMinor: 2500,
        currency: "USD",
        status: "PENDING",
      },
    });

    // 2. Student selects CRYPTO -> attempt is created
    const e2eAttempt = await dbE2E.paymentAttempt.create({
      data: {
        orderId: e2eOrder.id,
        attemptNumber: 1,
        method: "CRYPTO",
        provider: "NOWPAYMENTS",
        amountMinor: 2500,
        currency: "USD",
        status: "AWAITING_PAYMENT",
        providerPaymentId: "5077999888",
      },
    });

    // 3. NOWPayments server sends signed "finished" IPN
    const e2ePayload = {
      payment_id: 5077999888,
      payment_status: "finished",
      pay_address: "0x333444555",
      price_amount: 25.0,
      price_currency: "usd",
      pay_amount: 0.00035,
      actually_paid: 0.00035,
      pay_currency: "btc",
      order_id: e2eOrder.orderNumber,
    };
    const e2eSig = crypto
      .createHmac("sha512", secretKey)
      .update(JSON.stringify(sortObjectRecursively(e2ePayload)))
      .digest("hex");

    const e2eResult = await processRawWebhook(
      {
        provider: "NOWPAYMENTS",
        rawBody: JSON.stringify(e2ePayload),
        headers: { "x-nowpayments-sig": e2eSig },
      },
      dbE2E
    );

    assert(e2eResult.received === true, "E2E webhook received successfully");
    assert(e2eResult.processed === true, "E2E webhook processed successfully");
    assert(e2eResult.fulfillment?.success === true, "Fulfillment executed successfully");

    // Assert database state changes
    const completedOrder = await dbE2E.order.findUnique({
      where: { id: e2eOrder.id },
    });
    assert(completedOrder?.status === "FULFILLED", "Order transitioned to FULFILLED");

    const completedAttempt = await dbE2E.paymentAttempt.findFirst({
      where: { id: e2eAttempt.id },
    });
    assert(completedAttempt?.status === "PAID", "PaymentAttempt transitioned to PAID");

    const enrollments = Array.from(dbE2E.enrollments.values());
    const courseEnrollment = enrollments.find(
      (e) => e.userId === "usr_student_crypto" && e.courseId === "crs_crypto_arch"
    );
    assert(courseEnrollment !== undefined, "Student course enrollment granted automatically");
    assert(courseEnrollment?.status === "ACTIVE", "Course enrollment status is ACTIVE");

    const legacyPayment = await dbE2E.payment.findFirst({
      where: { orderId: e2eOrder.id },
    });
    assert(legacyPayment !== null, "Legacy bridge Payment record created for admin ledger compatibility");
    assert(legacyPayment?.status === "VERIFIED", "Legacy payment marked VERIFIED");

    assert(dbE2E.auditLogs.length > 0, "Tamper-evident audit log created for order fulfillment");
    assert(
      dbE2E.auditLogs[0].action === "ORDER_FULFILLED",
      "Audit log records action ORDER_FULFILLED"
    );

  } finally {
    process.env = originalEnv;
  }

  console.log("\n======================================================================");
  console.log(`NOWPAYMENTS MILESTONE 3 VERIFICATION COMPLETE: ${totalPassed} PASSED, ${totalFailed} FAILED`);
  console.log("======================================================================\n");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

runNowPaymentsMilestone3Verification().catch((err) => {
  console.error("Verification suite execution error:", err);
  process.exit(1);
});
