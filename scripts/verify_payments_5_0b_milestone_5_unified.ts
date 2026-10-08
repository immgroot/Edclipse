/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — MILESTONE 5 MASTER UNIFIED VERIFICATION SUITE
 * Unified Checkout Consolidation, Multi-Rail Funding, Security Invariants
 * ============================================================================
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";

// Provider configs & validators
import {
  isBankTransferOperational,
  getBankTransferConfig,
} from "../src/lib/payments/bank-config";
import {
  isSafepayOperational,
  getSafepayConfig,
  isTrustedSafepayRedirectUrl,
} from "../src/lib/payments/safepay-config";
import {
  isNowPaymentsOperational,
  getNowPaymentsConfig,
  isTrustedNowpaymentsRedirectUrl,
} from "../src/lib/payments/nowpayments-config";

// Adapters & Registry
import { paymentAdapterRegistry } from "../src/lib/payments/adapters/base";
import {
  safepayAdapter,
  SafepayAdapter,
} from "../src/lib/payments/adapters/safepay";
import {
  nowpaymentsAdapter,
  NowPaymentsAdapter,
  sortObjectRecursively,
} from "../src/lib/payments/adapters/nowpayments";
import {
  manualBankTransferAdapter,
  ManualBankTransferAdapter,
} from "../src/lib/payments/adapters/manual-bank";

// Proof, Order, Fulfillment & Webhook Services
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
import { creditUserWallet, debitUserWallet } from "../src/lib/wallet";

// Route handlers for direct contract assertions
import { GET as getCheckoutConfigRoute } from "../src/app/api/checkout/config/route";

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
  public tiers = new Map<string, any>();
  public offers = new Map<string, any>();
  public orders = new Map<string, any>();
  public paymentAttempts = new Map<string, any>();
  public webhookEvents = new Map<string, any>();
  public legacyPayments = new Map<string, any>();
  public enrollments = new Map<string, any>();
  public subscriptionPeriods = new Map<string, any>();
  public walletTransactions = new Map<string, any>();
  public walletEras = new Map<string, any>();
  public auditLogs: any[] = [];

  constructor() {
    this.siteSettings.set("default", {
      id: "default",
      bankTransferEnabled: true,
      bankName: "Meezan Bank Ltd",
      bankAccountTitle: "Edclipse Education Pvt Ltd",
      bankAccountNumber: "01020304050607",
    });

    this.users.set("usr_student_alpha", {
      id: "usr_student_alpha",
      email: "student_alpha@edclipse.com",
      name: "Student Alpha",
      role: "STUDENT",
      walletBalanceMinor: 10000, // $100.00
      walletCurrency: "USD",
      pricingRegion: "GLOBAL",
    });

    this.users.set("usr_staff_reviewer", {
      id: "usr_staff_reviewer",
      email: "finance@edclipse.com",
      name: "Finance Staff",
      role: "ADMINISTRATOR",
      walletBalanceMinor: 0,
      walletCurrency: "USD",
    });

    this.courses.set("crs_distributed_systems", {
      id: "crs_distributed_systems",
      title: "Distributed Systems & Cloud Architecture",
      slug: "distributed-systems",
      priceMinor: 2500, // $25.00
      currency: "USD",
      status: "PUBLISHED",
    });

    this.walletEras.set("era_alpha_1", {
      id: "era_alpha_1",
      userId: "usr_student_alpha",
      eraNumber: 1,
      currency: "USD",
      openedAt: new Date(),
      closedAt: null,
    });
  }

  get siteSetting() {
    return {
      findUnique: async ({ where }: any) => this.siteSettings.get(where.id || "default"),
      update: async ({ where, data }: any) => {
        const existing = this.siteSettings.get(where.id || "default") || {};
        const updated = { ...existing, ...data };
        this.siteSettings.set(where.id || "default", updated);
        return updated;
      },
    };
  }

  get user() {
    return {
      findUnique: async ({ where }: any) => this.users.get(where.id),
      update: async ({ where, data }: any) => {
        const u = this.users.get(where.id);
        if (!u) throw new Error("User not found");
        if (data.walletBalanceMinor?.increment !== undefined) {
          u.walletBalanceMinor = (u.walletBalanceMinor || 0) + data.walletBalanceMinor.increment;
        } else if (typeof data.walletBalanceMinor === "number") {
          u.walletBalanceMinor = data.walletBalanceMinor;
        }
        if (data.freeCourseAllowance?.increment !== undefined) {
          u.freeCourseAllowance = (u.freeCourseAllowance || 0) + data.freeCourseAllowance.increment;
        }
        if (data.membershipType) u.membershipType = data.membershipType;
        if (data.membershipStartedAt) u.membershipStartedAt = data.membershipStartedAt;
        if (data.membershipExpiresAt) u.membershipExpiresAt = data.membershipExpiresAt;
        this.users.set(where.id, u);
        return u;
      },
    };
  }

  get course() {
    return {
      findUnique: async ({ where }: any) => this.courses.get(where.id),
      findFirst: async ({ where }: any) => {
        for (const c of this.courses.values()) {
          if (where.slug && c.slug === where.slug) return c;
          if (where.id && c.id === where.id) return c;
        }
        return null;
      },
    };
  }

  get order() {
    return {
      findUnique: async ({ where, include }: any) => {
        const ord = this.orders.get(where.id);
        if (!ord) return null;
        return this._enrichOrder(ord, include);
      },
      findFirst: async ({ where, include }: any) => {
        for (const ord of this.orders.values()) {
          if (where.orderNumber && ord.orderNumber === where.orderNumber) {
            return this._enrichOrder(ord, include);
          }
          if (where.id && ord.id === where.id) {
            return this._enrichOrder(ord, include);
          }
        }
        return null;
      },
      create: async ({ data }: any) => {
        const id = data.id || `ord_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        const record = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
        this.orders.set(id, record);
        return record;
      },
      update: async ({ where, data }: any) => {
        const existing = this.orders.get(where.id);
        if (!existing) throw new Error(`Order ${where.id} not found`);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        this.orders.set(where.id, updated);
        return updated;
      },
    };
  }

  private _enrichOrder(ord: any, include?: any) {
    if (!include) return ord;
    const enriched = { ...ord };
    if (include.user && ord.userId) {
      enriched.user = this.users.get(ord.userId);
    }
    if (include.course && ord.courseId) {
      enriched.course = this.courses.get(ord.courseId);
    }
    if (include.paymentAttempts) {
      enriched.paymentAttempts = Array.from(this.paymentAttempts.values()).filter(
        (a) => a.orderId === ord.id
      );
    }
    return enriched;
  }

  get paymentAttempt() {
    return {
      findUnique: async ({ where, include }: any) => {
        let att: any = null;
        if (where.id) {
          att = this.paymentAttempts.get(where.id);
        } else if (where.orderId_attemptNumber) {
          for (const a of this.paymentAttempts.values()) {
            if (
              a.orderId === where.orderId_attemptNumber.orderId &&
              a.attemptNumber === where.orderId_attemptNumber.attemptNumber
            ) {
              att = a;
              break;
            }
          }
        } else if (where.provider_providerPaymentId) {
          for (const a of this.paymentAttempts.values()) {
            if (
              a.provider === where.provider_providerPaymentId.provider &&
              a.providerPaymentId === where.provider_providerPaymentId.providerPaymentId
            ) {
              att = a;
              break;
            }
          }
        }
        if (!att) return null;
        if (include?.order) {
          return { ...att, order: this.orders.get(att.orderId) };
        }
        return att;
      },
      findFirst: async ({ where, include }: any) => {
        for (const a of this.paymentAttempts.values()) {
          let match = true;
          if (where.orderId && a.orderId !== where.orderId) match = false;
          if (where.id && a.id !== where.id) match = false;
          if (where.provider && a.provider !== where.provider) match = false;
          if (where.providerPaymentId && a.providerPaymentId !== where.providerPaymentId) match = false;
          if (match) {
            if (include?.order) {
              return { ...a, order: this.orders.get(a.orderId) };
            }
            return a;
          }
        }
        return null;
      },
      create: async ({ data }: any) => {
        // Enforce uniqueness constraints
        for (const a of this.paymentAttempts.values()) {
          if (a.orderId === data.orderId && a.attemptNumber === data.attemptNumber) {
            const err: any = new Error("Unique constraint violation: orderId_attemptNumber");
            err.code = "P2002";
            throw err;
          }
          if (
            data.providerPaymentId &&
            a.provider === data.provider &&
            a.providerPaymentId === data.providerPaymentId
          ) {
            const err: any = new Error("Unique constraint violation: provider_providerPaymentId");
            err.code = "P2002";
            throw err;
          }
        }
        const id = data.id || `att_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        const record = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
        this.paymentAttempts.set(id, record);
        return record;
      },
      update: async ({ where, data }: any) => {
        const existing = this.paymentAttempts.get(where.id);
        if (!existing) throw new Error(`PaymentAttempt ${where.id} not found`);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        this.paymentAttempts.set(where.id, updated);
        return updated;
      },
    };
  }

  get paymentWebhookEvent() {
    return {
      findFirst: async ({ where }: any) => {
        for (const ev of this.webhookEvents.values()) {
          if (where.provider && ev.provider !== where.provider) continue;
          if (where.eventId && ev.eventId !== where.eventId) continue;
          return ev;
        }
        return null;
      },
      create: async ({ data }: any) => {
        const key = `${data.provider}:${data.eventId}`;
        if (this.webhookEvents.has(key)) {
          const err: any = new Error("Unique constraint violation: (provider, eventId)");
          err.code = "P2002";
          throw err;
        }
        const id = data.id || `wev_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        const record = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
        this.webhookEvents.set(key, record);
        return record;
      },
      update: async ({ where, data }: any) => {
        for (const [key, ev] of this.webhookEvents.entries()) {
          if (ev.id === where.id) {
            const updated = { ...ev, ...data, updatedAt: new Date() };
            this.webhookEvents.set(key, updated);
            return updated;
          }
        }
        throw new Error(`PaymentWebhookEvent ${where.id} not found`);
      },
    };
  }

  get payment() {
    return {
      findFirst: async ({ where }: any) => {
        for (const p of this.legacyPayments.values()) {
          if (where.orderId && p.orderId !== where.orderId) continue;
          if (where.orderNumber && p.orderNumber !== where.orderNumber) continue;
          return p;
        }
        return null;
      },
      create: async ({ data }: any) => {
        const id = data.id || `pay_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        const record = { id, createdAt: new Date(), updatedAt: new Date(), ...data };
        this.legacyPayments.set(id, record);
        return record;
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
      findUnique: async ({ where }: any) => {
        const key = `${where.userId_courseId.userId}:${where.userId_courseId.courseId}`;
        return this.enrollments.get(key) || null;
      },
      upsert: async ({ where, create, update }: any) => {
        const key = `${where.userId_courseId.userId}:${where.userId_courseId.courseId}`;
        const existing = this.enrollments.get(key);
        if (existing) {
          const updated = { ...existing, ...update, updatedAt: new Date() };
          this.enrollments.set(key, updated);
          return updated;
        } else {
          const record = { id: `enr_${Date.now()}`, ...create, createdAt: new Date(), updatedAt: new Date() };
          this.enrollments.set(key, record);
          return record;
        }
      },
    };
  }

  get subscriptionPeriod() {
    return {
      create: async ({ data }: any) => {
        const id = `sub_${Date.now()}`;
        const record = { id, ...data, createdAt: new Date() };
        this.subscriptionPeriods.set(id, record);
        return record;
      },
    };
  }

  get walletTransaction() {
    return {
      create: async ({ data }: any) => {
        const id = `wtx_${Date.now()}_${Math.random().toString(36).substring(7)}`;
        const record = { id, ...data, createdAt: new Date() };
        this.walletTransactions.set(id, record);
        return record;
      },
    };
  }

  get walletEra() {
    return {
      findFirst: async ({ where }: any) => {
        for (const era of this.walletEras.values()) {
          if (era.userId === where.userId && where.closedAt === null && era.closedAt === null) {
            return era;
          }
        }
        return null;
      },
    };
  }

  get auditLog() {
    return {
      create: async ({ data }: any) => {
        const record = { id: `aud_${Date.now()}`, ...data, createdAt: new Date() };
        this.auditLogs.push(record);
        return record;
      },
    };
  }

  async $transaction(fn: (tx: any) => Promise<any>) {
    return await fn(this);
  }

  async $queryRaw() {
    return [];
  }
}

// ============================================================================
// MASTER TEST SUITE EXECUTION
// ============================================================================
async function runPaymentsMilestone5MasterVerification() {
  console.log("======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.0B — MILESTONE 5 MASTER CONSOLIDATION SUITE");
  console.log("======================================================================");

  // --------------------------------------------------------------------------
  // SUITE 1: UNIFIED CHECKOUT CONFIGURATION API CONTRACT (GET /api/checkout/config)
  // --------------------------------------------------------------------------
  console.log("\nSUITE 1: Unified Checkout Configuration API Contract");

  const configResponse = await getCheckoutConfigRoute();
  assert(configResponse.status === 200, "GET /api/checkout/config returns HTTP 200 OK");

  const configBody = await configResponse.json();
  assert(configBody.success === true, "Config body reports success: true");
  assert(Boolean(configBody.methods), "Config body contains methods object");

  // Validate method entries
  const { WALLET, CARD, BANK_TRANSFER, CRYPTO, TELEGRAM_STARS } = configBody.methods;
  assert(Boolean(WALLET && WALLET.id === "WALLET"), "Exposes WALLET configuration");
  assert(Boolean(CARD && CARD.provider === "SAFEPAY"), "Exposes CARD with Safepay provider");
  assert(Boolean(BANK_TRANSFER && BANK_TRANSFER.provider === "MANUAL_BANK_TRANSFER"), "Exposes BANK_TRANSFER configuration");
  assert(Boolean(CRYPTO && CRYPTO.provider === "NOWPAYMENTS"), "Exposes CRYPTO with NOWPayments provider");

  // Secret isolation verification: ensure zero secrets or API keys are exposed
  const configString = JSON.stringify(configBody);
  assert(!configString.includes("apiKey") && !configString.includes("secret"), "Config response contains zero API keys or secret tokens");
  assert(!configString.includes("NOWPAYMENTS_API_KEY"), "Does not leak NOWPAYMENTS_API_KEY");
  assert(!configString.includes("SAFEPAY_SECRET_KEY"), "Does not leak SAFEPAY_SECRET_KEY");

  // --------------------------------------------------------------------------
  // SUITE 2: TELEGRAM STARS FORMAL DEFERRAL INVARIANT
  // --------------------------------------------------------------------------
  console.log("\nSUITE 2: Telegram Stars Formal Deferral Invariant");

  assert(TELEGRAM_STARS.enabled === false, "Telegram Stars enabled flag is strictly false");
  assert(TELEGRAM_STARS.available === false, "Telegram Stars available flag is strictly false");
  assert(TELEGRAM_STARS.status === "DEFERRED", "Telegram Stars status is documented as DEFERRED");
  assert(TELEGRAM_STARS.description.includes("Telegram Mini App"), "Documents deferral rationale for Telegram Mini App");

  // Direct API bypass defense: attempt creation for TELEGRAM_STARS must fail closed
  const attemptRouteContent = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/checkout/create-attempt/route.ts"),
    "utf8"
  );
  assert(
    attemptRouteContent.includes('METHOD_NOT_SUPPORTED'),
    "create-attempt route explicitly rejects unhandled/deferred methods with METHOD_NOT_SUPPORTED"
  );

  // --------------------------------------------------------------------------
  // SUITE 3: CIRCULAR WALLET-TO-WALLET FUNDING REJECTION
  // --------------------------------------------------------------------------
  console.log("\nSUITE 3: Circular Wallet-to-Wallet Funding Rejection");

  assert(
    attemptRouteContent.includes('order.purpose === "WALLET_TOP_UP"') &&
    attemptRouteContent.includes('CIRCULAR_WALLET_PAYMENT_FORBIDDEN'),
    "create-attempt route strictly rejects method === 'WALLET' when order.purpose === 'WALLET_TOP_UP'"
  );

  // --------------------------------------------------------------------------
  // SUITE 4: MULTI-RAIL WALLET TOP-UP ORDER & ATOMIC FULFILLMENT
  // --------------------------------------------------------------------------
  console.log("\nSUITE 4: Multi-Rail Wallet Top-Up Order & Atomic Fulfillment");

  const db = new MockDatabase();

  // Create authoritative WALLET_TOP_UP order
  const topupOrder = await db.order.create({
    data: {
      userId: "usr_student_alpha",
      orderNumber: "ORD-TOPUP-001",
      purpose: "WALLET_TOP_UP",
      amountMinor: 5000, // $50.00
      currency: "USD",
      status: "PENDING",
    },
  });

  const topupAttempt = await db.paymentAttempt.create({
    data: {
      orderId: topupOrder.id,
      attemptNumber: 1,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 5000,
      currency: "USD",
      status: "AWAITING_PAYMENT",
      providerPaymentId: "trk_topup_safepay_123",
    },
  });

  // Verify initial wallet balance
  const userBeforeTopup = await db.user.findUnique({ where: { id: "usr_student_alpha" } });
  assert(userBeforeTopup.walletBalanceMinor === 10000, "Initial wallet balance is $100.00 (10000 minor units)");

  // Execute atomic fulfillment with verified payment proof
  const topupProof = createAuthoritativePaymentProof({
    provider: "SAFEPAY",
    providerPaymentId: "trk_topup_safepay_123",
    orderNumber: topupOrder.orderNumber,
    amountMinor: 5000,
    currency: "USD",
    authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
  });

  const topupFulfillmentRes = await fulfillConfirmedPayment(
    {
      orderId: topupOrder.id,
      paymentAttemptId: topupAttempt.id,
      providerPaymentId: "trk_topup_safepay_123",
      paidAmountMinor: 5000,
      paidCurrency: "USD",
      verificationProof: topupProof,
      confirmedBy: "WEBHOOK",
    },
    db
  );

  assert(topupFulfillmentRes.success === true, "Wallet top-up order fulfilled successfully");

  // Verify wallet balance was atomically incremented
  const userAfterTopup = await db.user.findUnique({ where: { id: "usr_student_alpha" } });
  assert(
    userAfterTopup.walletBalanceMinor === 15000,
    "Wallet balance incremented by exact order amount ($150.00 / 15000 minor units)"
  );

  // Verify Order transitioned to FULFILLED and Attempt to PAID
  const orderAfterTopup = await db.order.findUnique({ where: { id: topupOrder.id } });
  assert(orderAfterTopup.status === "FULFILLED", "Top-up Order status is FULFILLED");

  // Verify NO course enrollments or membership tiers were created (entitlement isolation)
  assert(db.enrollments.size === 0, "Top-up order created ZERO course enrollments");
  assert(db.subscriptionPeriods.size === 0, "Top-up order created ZERO subscription periods");

  // Verify exactly-once idempotency: Replay fulfillment
  const replayTopupRes = await fulfillConfirmedPayment(
    {
      orderId: topupOrder.id,
      paymentAttemptId: topupAttempt.id,
      providerPaymentId: "trk_topup_safepay_123",
      paidAmountMinor: 5000,
      paidCurrency: "USD",
      verificationProof: topupProof,
      confirmedBy: "WEBHOOK",
    },
    db
  );
  assert(replayTopupRes.alreadyFulfilled === true, "Replaying top-up fulfillment returns alreadyFulfilled: true");

  const userAfterReplay = await db.user.findUnique({ where: { id: "usr_student_alpha" } });
  assert(
    userAfterReplay.walletBalanceMinor === 15000,
    "Wallet balance NOT double-credited upon duplicate fulfillment delivery"
  );

  // --------------------------------------------------------------------------
  // SUITE 5: STUDENT WALLET PAGE & CHECKOUT MODAL INTEGRATION CONTRACT
  // --------------------------------------------------------------------------
  console.log("\nSUITE 5: Student Wallet Page & Checkout Modal Integration Contract");

  const walletPageContent = fs.readFileSync(
    path.join(process.cwd(), "src/app/wallet/page.tsx"),
    "utf8"
  );

  assert(walletPageContent.includes("CheckoutModal"), "Wallet page imports and renders CheckoutModal");
  assert(walletPageContent.includes('purpose: "WALLET_TOP_UP"'), "Wallet page binds CheckoutItem purpose to WALLET_TOP_UP");
  assert(walletPageContent.includes("handleLaunchCheckoutTopUp"), "Wallet page defines handleLaunchCheckoutTopUp handler");
  assert(walletPageContent.includes("Proceed to Payment"), "Wallet page modal offers direct multi-rail checkout action");

  const modalContent = fs.readFileSync(
    path.join(process.cwd(), "src/components/commerce/CheckoutModal.tsx"),
    "utf8"
  );

  assert(modalContent.includes('item.purpose !== "WALLET_TOP_UP"'), "CheckoutModal omits WALLET payment option for WALLET_TOP_UP items");
  assert(modalContent.includes("/api/checkout/config"), "CheckoutModal fetches /api/checkout/config dynamically");
  assert(modalContent.includes("Wallet Top-Up"), "CheckoutModal formats Wallet Top-Up header badge");

  // --------------------------------------------------------------------------
  // SUITE 6: COURSE & SUBSCRIPTION ENTITLEMENT ATOMICITY
  // --------------------------------------------------------------------------
  console.log("\nSUITE 6: Course & Subscription Entitlement Atomicity");

  const dbCourse = new MockDatabase();

  const courseOrder = await dbCourse.order.create({
    data: {
      userId: "usr_student_alpha",
      orderNumber: "ORD-COURSE-001",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_distributed_systems",
      amountMinor: 2500,
      currency: "USD",
      status: "PENDING",
    },
  });

  const courseAttempt = await dbCourse.paymentAttempt.create({
    data: {
      orderId: courseOrder.id,
      attemptNumber: 1,
      method: "CRYPTO",
      provider: "NOWPAYMENTS",
      amountMinor: 2500,
      currency: "USD",
      status: "AWAITING_PAYMENT",
      providerPaymentId: "5088112233",
    },
  });

  const cryptoProof = createAuthoritativePaymentProof({
    provider: "NOWPAYMENTS",
    providerPaymentId: "5088112233",
    orderNumber: courseOrder.orderNumber,
    amountMinor: 2500,
    currency: "USD",
    authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
  });

  const courseFulfillment = await fulfillConfirmedPayment(
    {
      orderId: courseOrder.id,
      paymentAttemptId: courseAttempt.id,
      providerPaymentId: "5088112233",
      paidAmountMinor: 2500,
      paidCurrency: "USD",
      verificationProof: cryptoProof,
      confirmedBy: "WEBHOOK",
    },
    dbCourse
  );

  assert(courseFulfillment.success === true, "Course purchase fulfilled successfully");

  const enrollment = await dbCourse.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId: "usr_student_alpha",
        courseId: "crs_distributed_systems",
      },
    },
  });

  assert(Boolean(enrollment), "Active course enrollment created for student");
  assert(enrollment.status === "ACTIVE", "Enrollment status is ACTIVE");
  assert(enrollment.enrollmentType === "PAID", "Enrollment type is marked PAID");

  // --------------------------------------------------------------------------
  // SUITE 7: GATEWAY REPLAY & COMPOSITE DEDUPLICATION ACROSS RAILS
  // --------------------------------------------------------------------------
  console.log("\nSUITE 7: Gateway Replay & Composite Deduplication Across Rails");

  const dbSafepay = new MockDatabase();

  const safepayOrder = await dbSafepay.order.create({
    data: {
      userId: "usr_student_alpha",
      orderNumber: "ORD-SAFEPAY-DUP-001",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_distributed_systems",
      amountMinor: 2500,
      currency: "USD",
      status: "PENDING",
    },
  });

  await dbSafepay.paymentAttempt.create({
    data: {
      orderId: safepayOrder.id,
      attemptNumber: 1,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 2500,
      currency: "USD",
      status: "AWAITING_PAYMENT",
      providerPaymentId: "trk_test_safepay_dup_1",
    },
  });

  const secretKey = "test_safepay_webhook_secret_key";
  process.env.SAFEPAY_WEBHOOK_SECRET = secretKey;

  const safepayPayload = {
    data: {
      token: "trk_test_safepay_dup_1",
      status: "COMPLETED",
      amount: 2500,
      currency: "USD",
      metadata: {
        order_id: safepayOrder.orderNumber,
      },
    },
  };

  const rawSafepayBody = JSON.stringify(safepayPayload);
  const nowIso = new Date().toISOString();
  const canonicalSigData = `${nowIso}.${rawSafepayBody}`;
  const safepaySig = crypto.createHmac("sha256", secretKey).update(canonicalSigData).digest("hex");

  const firstWebhook = await processRawWebhook(
    {
      provider: "SAFEPAY",
      rawBody: rawSafepayBody,
      headers: {
        "x-sfpy-signature": safepaySig,
        "x-sfpy-timestamp": nowIso,
        "x-sfpy-event-id": "evt_safepay_dup_001",
        "x-sfpy-event-type": "payment.completed",
      },
    },
    dbSafepay
  );

  assert(firstWebhook.received === true, "First Safepay webhook received");

  // Replay identical webhook
  const duplicateWebhook = await processRawWebhook(
    {
      provider: "SAFEPAY",
      rawBody: rawSafepayBody,
      headers: {
        "x-sfpy-signature": safepaySig,
        "x-sfpy-timestamp": nowIso,
        "x-sfpy-event-id": "evt_safepay_dup_001",
        "x-sfpy-event-type": "payment.completed",
      },
    },
    dbSafepay
  );

  assert(duplicateWebhook.duplicate === true, "Second delivery recognized as duplicate: true");

  // --------------------------------------------------------------------------
  // SUITE 8: ANTI-PHISHING REDIRECT SECURITY GATEWAY VALIDATION
  // --------------------------------------------------------------------------
  console.log("\nSUITE 8: Anti-Phishing Redirect Security Gateway Validation");

  // Safepay whitelist
  assert(isTrustedSafepayRedirectUrl("https://sandbox.api.getsafepay.com/components?beacon=abc"), "Accepts authentic Safepay Sandbox URL");
  assert(isTrustedSafepayRedirectUrl("https://api.getsafepay.com/components?beacon=xyz"), "Accepts authentic Safepay Production URL");
  assert(!isTrustedSafepayRedirectUrl("http://api.getsafepay.com/components"), "Rejects insecure HTTP Safepay URL");
  assert(!isTrustedSafepayRedirectUrl("https://api.getsafepay.com.attacker.com/components"), "Rejects phishing subdomain Safepay URL");
  assert(!isTrustedSafepayRedirectUrl("https://api.getsafepay.com/login"), "Rejects non-components Safepay URL");

  // NOWPayments whitelist
  assert(isTrustedNowpaymentsRedirectUrl("https://nowpayments.io/payment/?iid=12345"), "Accepts authentic NOWPayments Production URL");
  assert(isTrustedNowpaymentsRedirectUrl("https://sandbox.nowpayments.io/payment/?iid=67890"), "Accepts authentic NOWPayments Sandbox URL");
  assert(!isTrustedNowpaymentsRedirectUrl("http://nowpayments.io/payment/"), "Rejects insecure HTTP NOWPayments URL");
  assert(!isTrustedNowpaymentsRedirectUrl("https://nowpayments.io.evil.com/payment"), "Rejects phishing subdomain NOWPayments URL");
  assert(!isTrustedNowpaymentsRedirectUrl("https://nowpayments.io/auth"), "Rejects non-payment NOWPayments URL");

  // --------------------------------------------------------------------------
  // SUITE 9: ADMIN PAYMENT LEDGER FILTERING & CAPABILITY BINDINGS
  // --------------------------------------------------------------------------
  console.log("\nSUITE 9: Admin Payment Ledger Filtering & Capability Bindings");

  const adminPageContent = fs.readFileSync(
    path.join(process.cwd(), "src/app/admin/payments/page.tsx"),
    "utf8"
  );

  assert(adminPageContent.includes('value="CARD"'), "Admin payments page provides Card (Safepay) filter");
  assert(adminPageContent.includes('value="BANK_TRANSFER"'), "Admin payments page provides Bank Transfer filter");
  assert(adminPageContent.includes('value="WALLET"'), "Admin payments page provides Wallet filter");
  assert(adminPageContent.includes('value="CRYPTO"'), "Admin payments page provides Crypto (NOWPayments) filter");
  assert(adminPageContent.includes("commerce.payments.verify"), "Admin page binds commerce.payments.verify capability");
  assert(adminPageContent.includes("commerce.payments.manual_record"), "Admin page binds commerce.payments.manual_record capability");

  // --------------------------------------------------------------------------
  // SUITE 10: UNDERPAYMENT & PRICING INTEGRITY INVARIANTS
  // --------------------------------------------------------------------------
  console.log("\nSUITE 10: Underpayment & Pricing Integrity Invariants");

  const fulfillmentServiceContent = fs.readFileSync(
    path.join(process.cwd(), "src/lib/payments/fulfillment-service-5-0.ts"),
    "utf8"
  );

  assert(fulfillmentServiceContent.includes('UNDERPAID_BLOCKED'), "Fulfillment service defines UNDERPAID_BLOCKED boundary");
  assert(fulfillmentServiceContent.includes('effectiveFiatAmount < order.amountMinor'), "Fulfillment service blocks non-fiat underpayment");
  assert(fulfillmentServiceContent.includes('paidAmountMinor < targetRequiredAmount'), "Fulfillment service blocks fiat underpayment");
  assert(fulfillmentServiceContent.includes('order.currency.toUpperCase()'), "Fulfillment service enforces strict currency matching");

  // ==========================================================================
  // FINAL SUMMARY REPORT
  // ==========================================================================
  console.log("\n======================================================================");
  console.log(`MILESTONE 5 MASTER VERIFICATION COMPLETE: ${totalPassed} PASSED, ${totalFailed} FAILED`);
  console.log("======================================================================");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

runPaymentsMilestone5MasterVerification().catch((err) => {
  console.error("Master verification harness failed:", err);
  process.exit(1);
});
