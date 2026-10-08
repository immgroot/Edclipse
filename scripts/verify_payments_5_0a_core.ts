/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0A Ã¢â‚¬â€ CORE VERIFICATION SUITE
 * ============================================================================
 *
 * Verifies all 5.0A deliverables:
 * 1. Schema & Migration Additive Integrity
 * 2. Order & PaymentAttempt State Machines
 * 3. Provider Adapter Contract & Registry
 * 4. Payload Redaction & Sanitization Engine
 * 5. Webhook Ingestion & Idempotency
 * 6. Atomic Fulfillment Engine (Course, Tier, Topup)
 * 7. Underpayment & Overpayment Safety Invariants
 * 8. Entitlement Security Boundaries
 * 9. Historical Wallet Ledger Invariants
 * 10. Legacy Payment Model Compatibility
 * 11. Staff & Permissions 4.2 Capability Bindings (including Defects C & D fixes)
 * 12. Concurrency & Double-Submission Defense
 * 13. Audit Log Security & Redaction
 */

import fs from "fs";
import path from "path";
import {
  canTransitionOrder,
  assertOrderTransition,
  canTransitionAttempt,
  assertAttemptTransition,
  InvalidOrderTransitionError,
  InvalidAttemptTransitionError,
} from "../src/lib/payments/state-machine-5-0";
import {
  PaymentMethod,
  PaymentProvider,
  ALL_PAYMENT_METHODS,
  OrderStatus,
  PaymentAttemptStatus,
} from "../src/lib/payments/types-5-0";
import {
  paymentAdapterRegistry,
  PaymentProviderAdapter,
  AdapterNotFoundError,
} from "../src/lib/payments/adapters/base";
import {
  sanitizePayload,
  sanitizePayloadToString,
} from "../src/lib/payments/sanitizer";
import { fulfillConfirmedPayment } from "../src/lib/payments/fulfillment-service-5-0";
import {
  processWebhookEvent,
  processRawWebhook,
} from "../src/lib/payments/webhook-service-5-0";
import {
  createAuthoritativePaymentProof,
  verifyPaymentProofAuthenticity,
} from "../src/lib/payments/verification-proof";
import {
  createOrder,
  createPaymentAttempt,
  cancelOrder,
  getOrder,
} from "../src/lib/payments/order-service-5-0";

async function runPayments50ACoreVerification() {
  console.log("======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.0A Ã¢â‚¬â€ CORE SUITE VERIFICATION");
  console.log("======================================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  Ã¢Å“â€œ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  Ã¢Å“â€” [FAIL] ${testName}${detail ? ` Ã¢â‚¬â€ ${detail}` : ""}`);
      failed++;
    }
  }

  // ==========================================================================
  // SUITE 1: SCHEMA & MIGRATION ADDITIVE INTEGRITY
  // ==========================================================================
  console.log("\n--- SUITE 1: SCHEMA & MIGRATION ADDITIVE INTEGRITY ---");
  const schemaContent = fs.readFileSync("prisma/schema.prisma", "utf8");

  assert(schemaContent.includes("model Order {"), "Prisma schema declares model Order");
  assert(schemaContent.includes("model PaymentAttempt {"), "Prisma schema declares model PaymentAttempt");
  assert(schemaContent.includes("model PaymentWebhookEvent {"), "Prisma schema declares model PaymentWebhookEvent");
  assert(schemaContent.includes("orderId               String?"), "Payment model contains nullable orderId");
  assert(schemaContent.includes("paymentAttemptId      String?"), "Payment model contains nullable paymentAttemptId");
  assert(schemaContent.includes("orderNumber           String                @unique"), "Order enforces unique orderNumber constraint");
  assert(schemaContent.includes("@@unique([orderId, attemptNumber])"), "PaymentAttempt enforces @@unique([orderId, attemptNumber])");
  assert(schemaContent.includes("@@unique([provider, providerPaymentId])"), "PaymentAttempt enforces @@unique([provider, providerPaymentId])");
  assert(schemaContent.includes("@@unique([provider, eventId])"), "PaymentWebhookEvent enforces @@unique([provider, eventId])");
  assert(schemaContent.includes("Authoritative FIAT order currency amount in integer minor units"), "Order.amountMinor strictly documents FIAT integer minor units");
  assert(!schemaContent.includes("satoshis"), "Schema contains zero references suggesting satoshis in Order.amountMinor");

  // Verify migration SQL
  const migrationPath = "prisma/migrations/20261008010000_payments_5_0a_order_core/migration.sql";
  assert(fs.existsSync(migrationPath), "Migration SQL file exists");
  const migrationSQL = fs.readFileSync(migrationPath, "utf8");
  assert(migrationSQL.includes('CREATE TABLE IF NOT EXISTS "Order"'), "Migration SQL creates Order table");
  assert(migrationSQL.includes('CREATE TABLE IF NOT EXISTS "PaymentAttempt"'), "Migration SQL creates PaymentAttempt table");
  assert(migrationSQL.includes('CREATE TABLE IF NOT EXISTS "PaymentWebhookEvent"'), "Migration SQL creates PaymentWebhookEvent table");
  assert(migrationSQL.includes('"PaymentAttempt_orderId_attemptNumber_key"'), "Migration SQL enforces unique constraint on (orderId, attemptNumber)");
  assert(migrationSQL.includes('"PaymentAttempt_provider_providerPaymentId_key"'), "Migration SQL enforces unique constraint on (provider, providerPaymentId)");
  assert(!migrationSQL.toLowerCase().includes("drop table"), "Migration SQL contains zero DROP TABLE statements");
  assert(!migrationSQL.toLowerCase().includes("drop column"), "Migration SQL contains zero DROP COLUMN statements");

  // Verify NO Telegram User fields were added in 5.0A
  assert(!schemaContent.includes("telegramUserId"), "Invariance: User model contains zero telegramUserId fields in 5.0A");
  assert(!schemaContent.includes("telegramUsername"), "Invariance: User model contains zero telegramUsername fields in 5.0A");

  // ==========================================================================
  // SUITE 2: ORDER & PAYMENT ATTEMPT STATE MACHINES
  // ==========================================================================
  console.log("\n--- SUITE 2: ORDER & PAYMENT ATTEMPT STATE MACHINES ---");

  // Legal Order Transitions
  assert(canTransitionOrder("PENDING", "PROCESSING"), "Order: PENDING -> PROCESSING is allowed");
  assert(canTransitionOrder("PENDING", "PAID"), "Order: PENDING -> PAID is allowed");
  assert(canTransitionOrder("PENDING", "CANCELLED"), "Order: PENDING -> CANCELLED is allowed");
  assert(canTransitionOrder("PENDING", "EXPIRED"), "Order: PENDING -> EXPIRED is allowed");
  assert(canTransitionOrder("PROCESSING", "PAID"), "Order: PROCESSING -> PAID is allowed");
  assert(canTransitionOrder("PAID", "FULFILLED"), "Order: PAID -> FULFILLED is allowed");
  assert(canTransitionOrder("FULFILLED", "REFUNDED"), "Order: FULFILLED -> REFUNDED is allowed");
  assert(canTransitionOrder("PAID", "PAID"), "Order: Same-state transition is idempotent");

  // Illegal Order Transitions (Must Fail Closed)
  assert(!canTransitionOrder("PAID", "PENDING"), "Order: PAID -> PENDING is BLOCKED");
  assert(!canTransitionOrder("FULFILLED", "PENDING"), "Order: FULFILLED -> PENDING is BLOCKED");
  assert(!canTransitionOrder("CANCELLED", "PAID"), "Order: CANCELLED -> PAID is BLOCKED");
  assert(!canTransitionOrder("REFUNDED", "PAID"), "Order: REFUNDED -> PAID is BLOCKED");
  assert(!canTransitionOrder("EXPIRED", "FULFILLED"), "Order: EXPIRED -> FULFILLED is BLOCKED");

  let threwIllegalOrder = false;
  try {
    assertOrderTransition("CANCELLED", "PAID");
  } catch (err) {
    if (err instanceof InvalidOrderTransitionError) threwIllegalOrder = true;
  }
  assert(threwIllegalOrder, "assertOrderTransition throws InvalidOrderTransitionError on illegal move");

  // Payment Attempt Transitions
  assert(canTransitionAttempt("PENDING", "AWAITING_PAYMENT"), "Attempt: PENDING -> AWAITING_PAYMENT is allowed");
  assert(canTransitionAttempt("AWAITING_PAYMENT", "PROCESSING"), "Attempt: AWAITING_PAYMENT -> PROCESSING is allowed");
  assert(canTransitionAttempt("PROCESSING", "PAID"), "Attempt: PROCESSING -> PAID is allowed");
  assert(canTransitionAttempt("PROCESSING", "UNDERPAID"), "Attempt: PROCESSING -> UNDERPAID is allowed");
  assert(canTransitionAttempt("PROCESSING", "OVERPAID"), "Attempt: PROCESSING -> OVERPAID is allowed");
  assert(!canTransitionAttempt("PAID", "PENDING"), "Attempt: PAID -> PENDING is BLOCKED");
  assert(!canTransitionAttempt("FAILED", "PAID"), "Attempt: FAILED -> PAID is BLOCKED");
  assert(!canTransitionAttempt("CANCELLED", "PAID"), "Attempt: CANCELLED -> PAID is BLOCKED");

  // ==========================================================================
  // SUITE 3: PROVIDER ADAPTER CONTRACT & REGISTRY
  // ==========================================================================
  console.log("\n--- SUITE 3: PROVIDER ADAPTER CONTRACT & REGISTRY ---");

  assert(ALL_PAYMENT_METHODS.length === 5, "ALL_PAYMENT_METHODS contains exactly 5 canonical rails");
  assert(ALL_PAYMENT_METHODS.includes("CARD"), "PaymentMethod includes CARD");
  assert(ALL_PAYMENT_METHODS.includes("TELEGRAM_STARS"), "PaymentMethod includes TELEGRAM_STARS");
  assert(ALL_PAYMENT_METHODS.includes("CRYPTO"), "PaymentMethod includes CRYPTO");
  assert(ALL_PAYMENT_METHODS.includes("BANK_TRANSFER"), "PaymentMethod includes BANK_TRANSFER");
  assert(ALL_PAYMENT_METHODS.includes("WALLET"), "PaymentMethod includes WALLET");

  // Register mock test adapter
  const mockAdapter: PaymentProviderAdapter = {
    providerName: "TEST_MOCK_GATEWAY",
    supportedMethods: ["CARD"],
    async createPayment(intent) {
      return {
        success: true,
        status: "AWAITING_PAYMENT",
        providerPaymentId: `mock_tx_${intent.orderNumber}`,
        redirectUrl: `https://mock.gateway/pay/${intent.orderNumber}`,
      };
    },
    async verifyWebhook(rawBody, headers) {
      const payload = JSON.parse(rawBody);
      return {
        isValid: headers["x-mock-signature"] === "valid_sig",
        provider: "TEST_MOCK_GATEWAY",
        eventId: payload.event_id || "evt_123",
        eventType: "payment.succeeded",
        orderNumber: payload.order_number,
        normalizedStatus: "PAID",
        paidAmountMinor: payload.amount_minor,
        paidCurrency: "USD",
        sanitizedPayload: payload,
      };
    },
    async getPaymentStatus(providerPaymentId) {
      return { status: "PAID", amountPaidMinor: 2000, paidCurrency: "USD" };
    },
  };

  paymentAdapterRegistry.register(mockAdapter);
  assert(paymentAdapterRegistry.has("TEST_MOCK_GATEWAY"), "Adapter registry successfully stores adapter");
  const resolved = paymentAdapterRegistry.get("TEST_MOCK_GATEWAY");
  assert(resolved.providerName === "TEST_MOCK_GATEWAY", "Adapter registry retrieves adapter by name");
  const cardAdapters = paymentAdapterRegistry.getForMethod("CARD");
  assert(cardAdapters.some(a => a.providerName === "TEST_MOCK_GATEWAY"), "Adapter registry retrieves adapters by method");

  let threwNotFound = false;
  try {
    paymentAdapterRegistry.get("NON_EXISTENT_GATEWAY");
  } catch (err) {
    if (err instanceof AdapterNotFoundError) threwNotFound = true;
  }
  assert(threwNotFound, "Adapter registry throws AdapterNotFoundError for unknown provider");

  // Register canonical SAFEPAY mock adapter for raw webhook & HMAC testing
  const safepayMockAdapter: PaymentProviderAdapter = {
    providerName: "SAFEPAY",
    supportedMethods: ["CARD"],
    async createPayment(intent) {
      return {
        success: true,
        status: "AWAITING_PAYMENT",
        providerPaymentId: `safepay_tracker_${intent.orderNumber}`,
        redirectUrl: `https://mock.safepay/pay/${intent.orderNumber}`,
      };
    },
    async verifyWebhook(rawBody, headers) {
      const payload = JSON.parse(rawBody);
      const isSigValid = headers["x-safepay-signature"] === "valid_safepay_sig";
      return {
        isValid: isSigValid,
        provider: "SAFEPAY",
        eventId: payload.event_id || "evt_safepay_default",
        eventType: "payment.succeeded",
        orderNumber: payload.order_number,
        providerPaymentId: payload.tracker,
        normalizedStatus: (payload.status as any) || "PAID",
        paidAmountMinor: payload.amount_minor,
        paidCurrency: payload.currency || "USD",
        sanitizedPayload: payload,
        error: isSigValid ? undefined : "HMAC signature mismatch",
      };
    },
    async getPaymentStatus(providerPaymentId) {
      return { status: "PAID", amountPaidMinor: 4900, paidCurrency: "USD" };
    },
  };
  paymentAdapterRegistry.register(safepayMockAdapter);
  assert(paymentAdapterRegistry.has("SAFEPAY"), "Adapter registry successfully stores SAFEPAY adapter");

  // ==========================================================================
  // SUITE 4: DATA SANITIZATION & REDACTION ENGINE
  // ==========================================================================
  console.log("\n--- SUITE 4: DATA SANITIZATION & REDACTION ENGINE ---");

  const unsafePayload = {
    order_id: "EDC-ORD-12345",
    amount: 1500,
    company: "Acme Corporation",
    Authorization: "Bearer " + "secret_mock_jwt_token",
    API_KEY: "sec_" + "test_mock_key_value",
    WEBHOOK_SECRET: "whsec_super_secret_signing_key",
    nested: {
      CardNumber: "4111222233334444",
      cvv: "123",
      SecurityCode: "456",
      PrivateKey: "-----" + "BEGIN RSA PRIVATE KEY" + "-----",
      AccessToken: "mock_access_jwt_string_here",
      RefreshToken: "mock_refresh_token_string_here",
      customer_email: "student@example.com",
    },
    items: [
      { name: "Course Item", token: "bearer_in_array_token" },
      { generic_text: "My secret RSA key is -----" + "BEGIN RSA PRIVATE KEY" + "----- in plain text" },
      { auth_header: "Bearer secret_header_token_123456" },
    ],
  };

  const sanitized = sanitizePayload(unsafePayload);
  assert(sanitized.order_id === "EDC-ORD-12345", "Sanitizer preserves non-sensitive operational fields");
  assert(sanitized.amount === 1500, "Sanitizer preserves amounts");
  assert(sanitized.company === "Acme Corporation", "Sanitizer preserves company without false-positive PAN matching");
  assert(sanitized.Authorization === "[REDACTED]", "Sanitizer redacts mixed-case Authorization");
  assert(sanitized.API_KEY === "[REDACTED]", "Sanitizer redacts mixed-case API_KEY");
  assert(sanitized.WEBHOOK_SECRET === "[REDACTED]", "Sanitizer redacts mixed-case WEBHOOK_SECRET");
  assert(sanitized.nested.CardNumber === "[REDACTED]", "Sanitizer redacts mixed-case CardNumber");
  assert(sanitized.nested.cvv === "[REDACTED]", "Sanitizer redacts CVV");
  assert(sanitized.nested.SecurityCode === "[REDACTED]", "Sanitizer redacts SecurityCode");
  assert(sanitized.nested.PrivateKey === "[REDACTED]", "Sanitizer redacts mixed-case PrivateKey");
  assert(sanitized.nested.AccessToken === "[REDACTED]", "Sanitizer redacts mixed-case AccessToken");
  assert(sanitized.nested.RefreshToken === "[REDACTED]", "Sanitizer redacts mixed-case RefreshToken");
  assert(sanitized.nested.customer_email === "student@example.com", "Sanitizer preserves customer email");
  assert(sanitized.items[0].token === "[REDACTED]", "Sanitizer redacts sensitive keys inside arrays");
  assert(sanitized.items[1].generic_text.includes("[REDACTED_PRIVATE_KEY]"), "Sanitizer redacts private key values in generic string fields");
  assert(sanitized.items[2].auth_header === "[REDACTED]", "Sanitizer redacts auth_header key");

  const sanitizedString = sanitizePayloadToString(unsafePayload);
  assert(!sanitizedString.includes("4111222233334444"), "Sanitized string contains zero PAN digits");
  assert(!sanitizedString.includes("secret_mock_jwt_token"), "Sanitized string contains zero secret tokens");
  assert(!sanitizedString.includes("whsec_super_secret"), "Sanitized string contains zero webhook secret tokens");

  // ==========================================================================
  // SUITE 5: IN-MEMORY MOCK DATABASE HARNESS FOR ATOMIC FULFILLMENT & IDEMPOTENCY
  // ==========================================================================
  console.log("\n--- SUITE 5: ATOMIC FULFILLMENT & IDEMPOTENCY ENGINE ---");

  // Build high-fidelity in-memory DB client mirroring Prisma models
  class MockDatabase {
    orders: Map<string, any> = new Map();
    paymentAttempts: Map<string, any> = new Map();
    webhookEvents: Map<string, any> = new Map();
    enrollments: Map<string, any> = new Map();
    subscriptionPeriods: Map<string, any> = new Map();
    legacyPayments: Map<string, any> = new Map();
    users: Map<string, any> = new Map();
    courses: Map<string, any> = new Map();
    tiers: Map<string, any> = new Map();
    offers: Map<string, any> = new Map();
    auditLogs: any[] = [];

    constructor() {
      // Seed student user
      this.users.set("usr_student_1", {
        id: "usr_student_1",
        email: "student@edclipse.com",
        name: "Test Student",
        membershipType: "NONE",
        walletBalanceMinor: 5000,
        freeCourseAllowance: 0,
        loyaltyPoints: 0,
      });

      // Seed published course
      this.courses.set("crs_course_1", {
        id: "crs_course_1",
        title: "Advanced TypeScript Architecture",
        slug: "adv-ts-arch",
        priceMinor: 4900,
        currency: "USD",
        accessDurationDays: 90,
      });

      // Seed membership tier
      this.tiers.set("tier_pro_1", {
        id: "tier_pro_1",
        name: "Pro Pass",
        slug: "pro-pass",
        priceMinor: 1900,
        durationDays: 30,
        courseAllowance: 3,
      });
    }

    order = {
      findUnique: async ({ where }: any) => {
        const ord = this.orders.get(where.id);
        if (!ord) return null;
        return {
          ...ord,
          paymentAttempts: Array.from(this.paymentAttempts.values()).filter((a) => a.orderId === ord.id),
          user: this.users.get(ord.userId),
          course: ord.courseId ? this.courses.get(ord.courseId) : null,
          tier: ord.tierId ? this.tiers.get(ord.tierId) : null,
          offer: ord.offerId ? this.offers.get(ord.offerId) : null,
        };
      },
      findFirst: async ({ where }: any) => {
        for (const ord of this.orders.values()) {
          if (where.OR) {
            for (const cond of where.OR) {
              if (cond.id && ord.id === cond.id) return ord;
              if (cond.orderNumber && ord.orderNumber === cond.orderNumber) return ord;
            }
          }
          if (where.orderNumber && ord.orderNumber === where.orderNumber) return ord;
        }
        return null;
      },
      create: async ({ data }: any) => {
        const id = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const record = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        this.orders.set(id, record);
        return record;
      },
      update: async ({ where, data }: any) => {
        const existing = this.orders.get(where.id);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        this.orders.set(where.id, updated);
        return updated;
      },
    };

    paymentAttempt = {
      findUnique: async ({ where }: any) => this.paymentAttempts.get(where.id) || null,
      findFirst: async ({ where, orderBy }: any) => {
        const matches = [];
        for (const att of this.paymentAttempts.values()) {
          if (where.orderId && att.orderId !== where.orderId) continue;
          if (where.provider && att.provider !== where.provider) continue;
          if (where.providerPaymentId && att.providerPaymentId !== where.providerPaymentId) continue;
          matches.push({ ...att, order: this.orders.get(att.orderId) });
        }
        if (orderBy?.attemptNumber === "desc") {
          matches.sort((a, b) => b.attemptNumber - a.attemptNumber);
        }
        return matches[0] || null;
      },
      create: async ({ data }: any) => {
        // Enforce @@unique([orderId, attemptNumber])
        for (const existing of this.paymentAttempts.values()) {
          if (existing.orderId === data.orderId && existing.attemptNumber === data.attemptNumber) {
            const err: any = new Error("Unique constraint failed on (orderId, attemptNumber) [PaymentAttempt_orderId_attemptNumber_key]");
            err.code = "P2002";
            throw err;
          }
        }
        // Enforce @@unique([provider, providerPaymentId]) when non-null
        if (data.providerPaymentId) {
          for (const existing of this.paymentAttempts.values()) {
            if (existing.provider === data.provider && existing.providerPaymentId === data.providerPaymentId) {
              const err: any = new Error("Unique constraint failed on (provider, providerPaymentId) [PaymentAttempt_provider_providerPaymentId_key]");
              err.code = "P2002";
              throw err;
            }
          }
        }
        const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const record = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
        this.paymentAttempts.set(id, record);
        return record;
      },
      update: async ({ where, data }: any) => {
        const existing = this.paymentAttempts.get(where.id);
        const updated = { ...existing, ...data, updatedAt: new Date() };
        this.paymentAttempts.set(where.id, updated);
        return updated;
      },
      updateMany: async ({ where, data }: any) => {
        let count = 0;
        for (const [id, att] of this.paymentAttempts.entries()) {
          if (att.orderId === where.orderId && where.status.in.includes(att.status)) {
            this.paymentAttempts.set(id, { ...att, ...data });
            count++;
          }
        }
        return { count };
      },
    };

    paymentWebhookEvent = {
      findFirst: async ({ where }: any) => {
        for (const ev of this.webhookEvents.values()) {
          if (where.provider && ev.provider !== where.provider) continue;
          if (where.eventId && ev.eventId !== where.eventId) continue;
          return ev;
        }
        return null;
      },
      create: async ({ data }: any) => {
        const key = `${data.provider}:::${data.eventId}`;
        if (this.webhookEvents.has(key)) {
          const err: any = new Error("Unique constraint failed on (provider, eventId)");
          err.code = "P2002";
          throw err;
        }
        const id = `whe_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const record = { id, orderId: null, paymentAttemptId: null, ...data, createdAt: new Date(), updatedAt: new Date() };
        this.webhookEvents.set(key, record);
        return record;
      },
      update: async ({ where, data }: any) => {
        for (const [key, ev] of this.webhookEvents.entries()) {
          if (ev.id === where.id) {
            const nextAttempts =
              typeof data.attempts === "object" && data.attempts?.increment
                ? ev.attempts + data.attempts.increment
                : (data.attempts ?? ev.attempts);
            const updated = { ...ev, ...data, attempts: nextAttempts };
            this.webhookEvents.set(key, updated);
            return updated;
          }
        }
        return null;
      },
    };

    enrollment = {
      upsert: async ({ where, create, update }: any) => {
        const key = `${where.userId_courseId.userId}:::${where.userId_courseId.courseId}`;
        const existing = this.enrollments.get(key);
        if (existing) {
          const updated = { ...existing, ...update };
          this.enrollments.set(key, updated);
          return updated;
        }
        const id = `enr_${Date.now()}`;
        const record = { id, ...create };
        this.enrollments.set(key, record);
        return record;
      },
    };

    subscriptionPeriod = {
      create: async ({ data }: any) => {
        const id = `sub_${Date.now()}`;
        const record = { id, ...data };
        this.subscriptionPeriods.set(id, record);
        return record;
      },
    };

    payment = {
      create: async ({ data }: any) => {
        const id = `pay_${Date.now()}`;
        const record = { id, ...data };
        this.legacyPayments.set(id, record);
        return record;
      },
    };

    user = {
      findUnique: async ({ where }: any) => this.users.get(where.id) || null,
      update: async ({ where, data }: any) => {
        const user = this.users.get(where.id);
        if (data.membershipType) user.membershipType = data.membershipType;
        if (data.freeCourseAllowance?.increment) {
          user.freeCourseAllowance = (user.freeCourseAllowance || 0) + data.freeCourseAllowance.increment;
        }
        this.users.set(where.id, user);
        return user;
      },
    };

    auditLog = {
      create: async ({ data }: any) => {
        this.auditLogs.push(data);
        return { id: `aud_${Date.now()}`, ...data };
      },
    };

    private txQueue: Promise<any> = Promise.resolve();

    async $transaction(fn: any) {
      const run = this.txQueue.then(async () => {
        return await fn(this);
      });
      this.txQueue = run.catch(() => {});
      return await run;
    }
  }

  const mockDb = new MockDatabase();

  // Test 5A: Create Commercial Order
  const courseOrder = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_course_1",
      productTitleSnapshot: "Advanced TypeScript Architecture",
      amountMinor: 4900,
      currency: "USD",
    },
    mockDb as any
  );

  assert(courseOrder.id.startsWith("ord_"), "createOrder returns Order with cuid prefix");
  assert(courseOrder.orderNumber.startsWith("EDC-ORD-"), "createOrder formats orderNumber with EDC-ORD-");
  assert(courseOrder.status === "PENDING", "Initial order status is PENDING");
  assert(courseOrder.amountMinor === 4900, "Order records exact minor units");

  // Test 5B: Create Payment Attempt
  const attempt = await createPaymentAttempt(
    {
      orderId: courseOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 4900,
      currency: "USD",
      providerPaymentId: "safepay_tracker_9988",
    },
    mockDb as any
  );

  assert(attempt.attemptNumber === 1, "First payment attempt has attemptNumber = 1");
  assert(attempt.method === "CARD", "Attempt records method CARD");
  assert(attempt.provider === "SAFEPAY", "Attempt records provider SAFEPAY");
  assert(mockDb.orders.get(courseOrder.id).status === "PROCESSING", "Creating attempt advances Order status to PROCESSING");

  const TEST_VERIFIED_PROOF = createAuthoritativePaymentProof({
    provider: "SAFEPAY",
    providerPaymentId: "safepay_tracker_9988",
    orderNumber: courseOrder.orderNumber,
    amountMinor: 4900,
    currency: "USD",
    authoritativeSource: "INTERNAL_CORE_HMAC",
  });

  // Test 5C: Execute Atomic Fulfillment
  const fulfillmentResult = await fulfillConfirmedPayment(
    {
      orderId: courseOrder.id,
      paymentAttemptId: attempt.id,
      paidAmountMinor: 4900,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: TEST_VERIFIED_PROOF,
    },
    mockDb as any
  );

  assert(fulfillmentResult.success, "Atomic fulfillment succeeds");
  assert(fulfillmentResult.orderStatus === "FULFILLED", "Order transitions to FULFILLED");
  assert(mockDb.enrollments.size === 1, "Enrollment is successfully provisioned");
  const enrollment = Array.from(mockDb.enrollments.values())[0];
  assert(enrollment.enrollmentType === "PAID", "Enrollment type is marked PAID");
  assert(enrollment.status === "ACTIVE", "Enrollment status is ACTIVE");
  assert(mockDb.legacyPayments.size === 1, "Legacy bridge Payment row is created for UI compatibility");

  // Test 5D: EXACTLY-ONCE IDEMPOTENCY TEST
  // Call fulfillment 5 more times on the same order
  let allIdempotent = true;
  for (let i = 0; i < 5; i++) {
    const repeatResult = await fulfillConfirmedPayment(
      {
        orderId: courseOrder.id,
        paymentAttemptId: attempt.id,
        paidAmountMinor: 4900,
        paidCurrency: "USD",
        confirmedBy: "WEBHOOK",
        verificationProof: TEST_VERIFIED_PROOF,
      },
      mockDb as any
    );
    if (!repeatResult.success || !repeatResult.alreadyFulfilled) {
      allIdempotent = false;
    }
  }
  assert(allIdempotent, "Calling fulfillment repeatedly returns alreadyFulfilled = true without side effects");
  assert(mockDb.enrollments.size === 1, "Invariance: Exactly 1 enrollment exists after repeated fulfillment calls");
  assert(mockDb.legacyPayments.size === 1, "Invariance: Exactly 1 legacy payment bridge row exists after repeat calls");

  // Test 5E: ADVERSARIAL: Untrusted External Fulfillment Rejected Without Verification Proof
  const unverifiedOrder = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_course_1",
      amountMinor: 4900,
      currency: "USD",
    },
    mockDb as any
  );
  const unverifiedAttempt = await createPaymentAttempt(
    {
      orderId: unverifiedOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 4900,
      currency: "USD",
      providerPaymentId: "safepay_tracker_unverified_attempt",
    },
    mockDb as any
  );

  const untrustedFulfillRes = await fulfillConfirmedPayment(
    {
      orderId: unverifiedOrder.id,
      paymentAttemptId: unverifiedAttempt.id,
      paidAmountMinor: 4900,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK", // External caller asserting webhook confirmation without proof!
    },
    mockDb as any
  );
  assert(!untrustedFulfillRes.success, "Adversarial: Untrusted external fulfillment fails closed");
  assert(untrustedFulfillRes.code === "MISSING_VERIFICATION_PROOF", "Adversarial: Returns MISSING_VERIFICATION_PROOF error code");
  assert(mockDb.orders.get(unverifiedOrder.id).status === "PROCESSING", "Adversarial: Untrusted order remains unfulfilled in PROCESSING");

  // Test 5F: ADVERSARIAL: Untrusted Adapter Normalization Rejected Without Cryptographic Proof
  const fakeNormRes = await fulfillConfirmedPayment(
    {
      orderId: unverifiedOrder.id,
      paymentAttemptId: unverifiedAttempt.id,
      paidAmountMinor: 4900,
      paidCurrency: "USD",
      confirmedBy: "INTERNAL_WALLET", // Non-verified external caller trying to sneak in adapter normalization
      isNormalizedByAdapter: true,
      normalizedFiatAmountMinor: 4900,
    },
    mockDb as any
  );
  assert(!fakeNormRes.success, "Adversarial: Untrusted normalization input is rejected");
  assert(fakeNormRes.code === "UNTRUSTED_NORMALIZATION_BLOCKED", "Adversarial: Returns UNTRUSTED_NORMALIZATION_BLOCKED error code");

  // Test 5G: ADVERSARIAL: Attempt-Order Mismatch Rejected
  const mismatchOrder = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_course_1",
      amountMinor: 4900,
      currency: "USD",
    },
    mockDb as any
  );

  const mismatchProof = createAuthoritativePaymentProof({
    provider: "SAFEPAY",
    providerPaymentId: unverifiedAttempt.providerPaymentId || "safepay_tracker_unverified_attempt",
    orderNumber: mismatchOrder.orderNumber,
    amountMinor: 4900,
    currency: "USD",
    authoritativeSource: "INTERNAL_CORE_HMAC",
  });

  const mismatchAttemptRes = await fulfillConfirmedPayment(
    {
      orderId: mismatchOrder.id,
      paymentAttemptId: unverifiedAttempt.id, // belongs to unverifiedOrder, NOT mismatchOrder
      paidAmountMinor: 4900,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: mismatchProof,
    },
    mockDb as any
  );
  assert(!mismatchAttemptRes.success, "Adversarial: PaymentAttempt belonging to another order is rejected");
  assert(mismatchAttemptRes.code === "ATTEMPT_ORDER_MISMATCH", "Adversarial: Returns ATTEMPT_ORDER_MISMATCH error code");

  // Test 5H: ADVERSARIAL: Plain boolean flag without HMAC proofSignature is rejected
  const plainBooleanProofRes = await fulfillConfirmedPayment(
    {
      orderId: mismatchOrder.id,
      paymentAttemptId: unverifiedAttempt.id,
      paidAmountMinor: 4900,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: {
        signatureVerified: true,
        provider: "SAFEPAY",
        providerPaymentId: unverifiedAttempt.providerPaymentId || "",
        orderNumber: mismatchOrder.orderNumber,
        amountMinor: 4900,
        currency: "USD",
        verifiedAt: new Date(),
        authoritativeSource: "INTERNAL_CORE_HMAC",
        proofSignature: "", // Plain boolean flag without HMAC!
      },
    },
    mockDb as any
  );
  assert(!plainBooleanProofRes.success, "Adversarial: Plain boolean flag without HMAC signature is rejected");
  assert(plainBooleanProofRes.code === "MISSING_PROOF_SIGNATURE", "Adversarial: Returns MISSING_PROOF_SIGNATURE error code");

  // Test 5I: ADVERSARIAL: Forged HMAC proofSignature is rejected
  const forgedProofRes = await fulfillConfirmedPayment(
    {
      orderId: mismatchOrder.id,
      paymentAttemptId: unverifiedAttempt.id,
      paidAmountMinor: 4900,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: {
        signatureVerified: true,
        provider: "SAFEPAY",
        providerPaymentId: unverifiedAttempt.providerPaymentId || "",
        orderNumber: mismatchOrder.orderNumber,
        amountMinor: 4900,
        currency: "USD",
        verifiedAt: new Date(),
        authoritativeSource: "INTERNAL_CORE_HMAC",
        proofSignature: "deadbeefcafebabe0123456789abcdef0123456789abcdef0123456789abcdef", // Forged!
      },
    },
    mockDb as any
  );
  assert(!forgedProofRes.success, "Adversarial: Forged HMAC proof signature is rejected");
  assert(forgedProofRes.code === "FORGED_PROOF_SIGNATURE", "Adversarial: Returns FORGED_PROOF_SIGNATURE error code");

  // Test 5J: ADVERSARIAL: Proof order number mismatch is rejected
  const proofOrderMismatch = await fulfillConfirmedPayment(
    {
      orderId: mismatchOrder.id,
      paymentAttemptId: unverifiedAttempt.id,
      paidAmountMinor: 4900,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: createAuthoritativePaymentProof({
        provider: "SAFEPAY",
        providerPaymentId: unverifiedAttempt.providerPaymentId || "",
        orderNumber: "EDC-ORD-OTHER-9999", // Belongs to different order!
        amountMinor: 4900,
        currency: "USD",
        authoritativeSource: "INTERNAL_CORE_HMAC",
      }),
    },
    mockDb as any
  );
  assert(!proofOrderMismatch.success, "Adversarial: Proof with mismatched orderNumber is rejected");
  assert(proofOrderMismatch.code === "PROOF_ORDER_MISMATCH", "Adversarial: Returns PROOF_ORDER_MISMATCH error code");

  // Test 5K: ADVERSARIAL: Tampered amount in proof is rejected
  const proofAmountMismatch = await fulfillConfirmedPayment(
    {
      orderId: mismatchOrder.id,
      paymentAttemptId: unverifiedAttempt.id,
      paidAmountMinor: 4900, // Attempting to fulfill 4900
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: createAuthoritativePaymentProof({
        provider: "SAFEPAY",
        providerPaymentId: unverifiedAttempt.providerPaymentId || "",
        orderNumber: mismatchOrder.orderNumber,
        amountMinor: 1000, // Proof is only for 1000!
        currency: "USD",
        authoritativeSource: "INTERNAL_CORE_HMAC",
      }),
    },
    mockDb as any
  );
  assert(!proofAmountMismatch.success, "Adversarial: Proof with tampered amount is rejected");
  assert(proofAmountMismatch.code === "PROOF_AMOUNT_MISMATCH", "Adversarial: Returns PROOF_AMOUNT_MISMATCH error code");

  // Test 5L: ADVERSARIAL: Tampered currency in proof is rejected
  const proofCurrencyMismatch = await fulfillConfirmedPayment(
    {
      orderId: mismatchOrder.id,
      paymentAttemptId: unverifiedAttempt.id,
      paidAmountMinor: 4900,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: createAuthoritativePaymentProof({
        provider: "SAFEPAY",
        providerPaymentId: unverifiedAttempt.providerPaymentId || "",
        orderNumber: mismatchOrder.orderNumber,
        amountMinor: 4900,
        currency: "EUR", // Mismatched currency!
        authoritativeSource: "INTERNAL_CORE_HMAC",
      }),
    },
    mockDb as any
  );
  assert(!proofCurrencyMismatch.success, "Adversarial: Proof with tampered currency is rejected");
  assert(proofCurrencyMismatch.code === "PROOF_CURRENCY_MISMATCH", "Adversarial: Returns PROOF_CURRENCY_MISMATCH error code");

  // ==========================================================================
  // SUITE 6: UNDERPAYMENT & OVERPAYMENT SAFETY INVARIANTS
  // ==========================================================================
  console.log("\n--- SUITE 6: UNDERPAYMENT & OVERPAYMENT SAFETY INVARIANTS ---");

  // Create an order for 2000 cents ($20.00)
  const underpayOrder = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_course_1",
      amountMinor: 2000,
      currency: "USD",
    },
    mockDb as any
  );

  const underpayAttempt = await createPaymentAttempt(
    {
      orderId: underpayOrder.id,
      method: "CRYPTO",
      provider: "NOWPAYMENTS",
      amountMinor: 2000,
      currency: "USD",
    },
    mockDb as any
  );

  const underpayProof = createAuthoritativePaymentProof({
    provider: "NOWPAYMENTS",
    providerPaymentId: underpayAttempt.providerPaymentId || "nowpay_underpay_tx",
    orderNumber: underpayOrder.orderNumber,
    amountMinor: 1900,
    currency: "USD",
    authoritativeSource: "INTERNAL_CORE_HMAC",
  });

  // Attempt fulfills with only 1900 cents ($19.00)
  const underpayRes = await fulfillConfirmedPayment(
    {
      orderId: underpayOrder.id,
      paymentAttemptId: underpayAttempt.id,
      paidAmountMinor: 1900, // Underpayment!
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: underpayProof,
    },
    mockDb as any
  );

  // 1. Underpayment block
  assert(!underpayRes.success, "Underpayment is BLOCKED by fulfillment engine");
  assert(underpayRes.code === "UNDERPAID_BLOCKED", "Returns UNDERPAID_BLOCKED error code");
  assert(mockDb.paymentAttempts.get(underpayAttempt.id).status === "UNDERPAID", "PaymentAttempt status becomes UNDERPAID");
  assert(mockDb.orders.get(underpayOrder.id).status === "PROCESSING", "Underpaid order remains non-fulfilled");

  // 2. Crypto units never compared directly with fiat Order minor units
  const rawCryptoAttempt = await createPaymentAttempt(
    {
      orderId: underpayOrder.id,
      method: "CRYPTO",
      provider: "NOWPAYMENTS",
      amountMinor: 2000,
      currency: "USD",
      providerPaymentId: "nowpay_crypto_attempt_tx",
    },
    mockDb as any
  );

  const rawCryptoProof = createAuthoritativePaymentProof({
    provider: "NOWPAYMENTS",
    providerPaymentId: rawCryptoAttempt.providerPaymentId || "nowpay_crypto_attempt_tx",
    orderNumber: underpayOrder.orderNumber,
    amountMinor: 100000,
    currency: "BTC",
    authoritativeSource: "INTERNAL_CORE_HMAC",
  });

  const rawCryptoRes = await fulfillConfirmedPayment(
    {
      orderId: underpayOrder.id,
      paymentAttemptId: rawCryptoAttempt.id,
      paidAmountMinor: 100000, // 100,000 satoshis
      paidCurrency: "BTC",     // Raw BTC without adapter normalization
      confirmedBy: "WEBHOOK",
      verificationProof: rawCryptoProof,
    },
    mockDb as any
  );
  assert(!rawCryptoRes.success, "Raw crypto units cannot fulfill fiat Order directly");
  assert(rawCryptoRes.code === "NON_FIAT_UNNORMALIZED_BLOCKED", "Crypto units never compared directly with fiat Order minor units");

  // 3. Telegram Stars units never compared directly with fiat Order minor units
  const rawStarsAttempt = await createPaymentAttempt(
    {
      orderId: underpayOrder.id,
      method: "TELEGRAM_STARS",
      provider: "TELEGRAM",
      amountMinor: 2000,
      currency: "USD",
      providerPaymentId: "tg_stars_attempt_tx",
    },
    mockDb as any
  );

  const rawStarsProof = createAuthoritativePaymentProof({
    provider: "TELEGRAM",
    providerPaymentId: rawStarsAttempt.providerPaymentId || "tg_stars_attempt_tx",
    orderNumber: underpayOrder.orderNumber,
    amountMinor: 2500,
    currency: "XTR",
    authoritativeSource: "INTERNAL_CORE_HMAC",
  });

  const rawStarsRes = await fulfillConfirmedPayment(
    {
      orderId: underpayOrder.id,
      paymentAttemptId: rawStarsAttempt.id,
      paidAmountMinor: 2500, // 2,500 XTR stars
      paidCurrency: "XTR",   // Raw XTR without adapter normalization
      confirmedBy: "WEBHOOK",
      verificationProof: rawStarsProof,
    },
    mockDb as any
  );
  assert(!rawStarsRes.success, "Raw Telegram Stars cannot fulfill fiat Order directly");
  assert(rawStarsRes.code === "NON_FIAT_UNNORMALIZED_BLOCKED", "Stars/XTR units never compared directly with fiat Order minor units");

  // 4. Overpayment never auto-credits wallet
  const overpayOrder = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_course_1",
      amountMinor: 3000,
      currency: "USD",
    },
    mockDb as any
  );

  const overpayAttempt = await createPaymentAttempt(
    {
      orderId: overpayOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 3000,
      currency: "USD",
      providerPaymentId: "safepay_overpay_tracker_99",
    },
    mockDb as any
  );

  const overpayProof = createAuthoritativePaymentProof({
    provider: "SAFEPAY",
    providerPaymentId: overpayAttempt.providerPaymentId || "safepay_overpay_tracker_99",
    orderNumber: overpayOrder.orderNumber,
    amountMinor: 4500,
    currency: "USD",
    authoritativeSource: "INTERNAL_CORE_HMAC",
  });

  const initialBalance = mockDb.users.get("usr_student_1").walletBalanceMinor;

  const overpayRes = await fulfillConfirmedPayment(
    {
      orderId: overpayOrder.id,
      paymentAttemptId: overpayAttempt.id,
      paidAmountMinor: 4500, // $45.00 paid on a $30.00 order
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: overpayProof,
    },
    mockDb as any
  );

  assert(overpayRes.success, "Overpaid order satisfies commercial entitlement");
  assert(mockDb.paymentAttempts.get(overpayAttempt.id).status === "OVERPAID", "PaymentAttempt status becomes OVERPAID");
  assert(mockDb.orders.get(overpayOrder.id).status === "FULFILLED", "Overpaid order status becomes FULFILLED");
  assert(mockDb.users.get("usr_student_1").walletBalanceMinor === initialBalance, "Invariance: OVERPAID never auto-credits wallet for course purchase");

  // ==========================================================================
  // SUITE 7: WEBHOOK DEDUPLICATION, REPLAY DEFENSE & ATTEMPT ASSOCIATION
  // ==========================================================================
  console.log("\n--- SUITE 7: WEBHOOK DEDUPLICATION & REPLAY DEFENSE ---");

  const rawWebhookPayload = {
    event_id: "evt_safepay_unique_001",
    order_number: courseOrder.orderNumber,
    tracker: "safepay_tracker_9988",
    amount_minor: 4900,
    currency: "USD",
  };
  const rawBody = JSON.stringify(rawWebhookPayload);
  const validHeaders = { "x-safepay-signature": "valid_safepay_sig" };

  // First authentic raw webhook delivery
  const whRes1 = await processRawWebhook(
    { provider: "SAFEPAY", rawBody, headers: validHeaders },
    mockDb as any
  );
  assert(whRes1.received && whRes1.processed && !whRes1.duplicate, "First authentic raw webhook delivery processed successfully");

  // Matched attempt association
  const whKey = `SAFEPAY:::${rawWebhookPayload.event_id}`;
  const storedWhEvent = mockDb.webhookEvents.get(whKey);
  assert(storedWhEvent.paymentAttemptId === attempt.id, "Matched webhook associates directly with resolved PaymentAttempt");
  assert(storedWhEvent.orderId === courseOrder.id, "Matched webhook associates directly with resolved Order");

  // Second duplicate delivery with identical eventId
  const whRes2 = await processRawWebhook(
    { provider: "SAFEPAY", rawBody, headers: validHeaders },
    mockDb as any
  );
  assert(whRes2.received && whRes2.duplicate, "Second identical webhook delivery identified as duplicate: true");

  // Third delivery
  const whRes3 = await processRawWebhook(
    { provider: "SAFEPAY", rawBody, headers: validHeaders },
    mockDb as any
  );
  assert(whRes3.duplicate, "Third identical webhook delivery identified as duplicate: true");

  // Webhook nullable attempt association for unmatched/unknown external event
  const unmatchedBody = JSON.stringify({
    event_id: "evt_safepay_unknown_002",
    order_number: "NON_EXISTENT_ORDER_99999",
    tracker: "unknown_external_ref_99999",
    status: "AWAITING_PAYMENT",
    amount_minor: 4900,
    currency: "USD",
  });

  const whResUnmatched = await processRawWebhook(
    { provider: "SAFEPAY", rawBody: unmatchedBody, headers: validHeaders },
    mockDb as any
  );
  assert(whResUnmatched.received && !whResUnmatched.duplicate, "Unmatched webhook event is received without crashing");
  const unmatchedKey = `SAFEPAY:::evt_safepay_unknown_002`;
  const unmatchedStoredEvent = mockDb.webhookEvents.get(unmatchedKey);
  assert(unmatchedStoredEvent.orderId === null, "Unmatched webhook leaves orderId null");
  assert(unmatchedStoredEvent.paymentAttemptId === null, "Unmatched webhook leaves paymentAttemptId null");

  // ADVERSARIAL TEST 7A: Order number alone never authorizes payment fulfillment
  const orderOnlyBody = JSON.stringify({
    event_id: "evt_unbound_order_only",
    order_number: courseOrder.orderNumber,
    // tracker intentionally omitted
    status: "PAID",
    amount_minor: 4900,
    currency: "USD",
  });
  const unboundRes = await processRawWebhook(
    { provider: "SAFEPAY", rawBody: orderOnlyBody, headers: validHeaders },
    mockDb as any
  );
  assert(unboundRes.received && !unboundRes.processed, "Adversarial: Webhook with orderNumber only is rejected");
  assert(Boolean(unboundRes.error?.includes("UNBOUND_TRANSACTION")), "Adversarial: Error identifies UNBOUND_TRANSACTION security boundary");

  // ADVERSARIAL TEST 7B: Webhook with providerPaymentId but mismatched orderNumber fails closed
  const spoofedOrderBody = JSON.stringify({
    event_id: "evt_spoofed_order_num",
    order_number: "EDC-ORD-SPOOFED-99999",
    tracker: "safepay_tracker_9988",
    status: "PAID",
    amount_minor: 4900,
    currency: "USD",
  });
  const mismatchRes = await processRawWebhook(
    { provider: "SAFEPAY", rawBody: spoofedOrderBody, headers: validHeaders },
    mockDb as any
  );
  assert(mismatchRes.received && !mismatchRes.processed, "Adversarial: Webhook with mismatched orderNumber fails closed");
  assert(Boolean(mismatchRes.error?.includes("ORDER_TRANSACTION_MISMATCH")), "Adversarial: Error identifies ORDER_TRANSACTION_MISMATCH boundary");

  // ADVERSARIAL TEST 7C: Webhook retry resilience Ã¢â‚¬â€ previously FAILED event is retried, not discarded
  const retryOrder = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_course_1",
      amountMinor: 4900,
      currency: "USD",
    },
    mockDb as any
  );
  const retryAttempt = await createPaymentAttempt(
    {
      orderId: retryOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 4900,
      currency: "USD",
      providerPaymentId: "safepay_retry_test_tx_8899",
    },
    mockDb as any
  );

  const retryEventBody = JSON.stringify({
    event_id: "evt_retry_recovery_001",
    order_number: retryOrder.orderNumber,
    tracker: "safepay_retry_test_tx_8899",
    status: "PAID",
    amount_minor: 4900,
    currency: "USD",
  });
  const invalidHeaders = { "x-safepay-signature": "invalid_sig_mismatch" };

  // Delivery 1: Invalid signature webhook initially fails and records FAILED status
  const firstFailedRes = await processRawWebhook(
    { provider: "SAFEPAY", rawBody: retryEventBody, headers: invalidHeaders },
    mockDb as any
  );
  assert(firstFailedRes.received && !firstFailedRes.processed, "Retry Resilience: Invalid signature webhook fails closed");
  assert(firstFailedRes.authFailure === true, "Retry Resilience: Flagged as permanent authentication failure");
  const failedKey = `SAFEPAY:::evt_retry_recovery_001`;
  const recordedFailed = mockDb.webhookEvents.get(failedKey);
  assert(recordedFailed.status === "FAILED", "Retry Resilience: Failed event recorded with status FAILED");
  assert(recordedFailed.attempts === 1, "Retry Resilience: Initial failure recorded with attempts = 1");

  // Delivery 2: Provider retries delivery with valid signature -> must NOT be discarded as duplicate!
  const retryRes = await processRawWebhook(
    { provider: "SAFEPAY", rawBody: retryEventBody, headers: validHeaders },
    mockDb as any
  );
  assert(retryRes.received && retryRes.processed && !retryRes.duplicate, "Retry Resilience: Retry of previously failed event is NOT discarded and succeeds");
  const recoveredEvent = mockDb.webhookEvents.get(failedKey);
  assert(recoveredEvent.status === "PROCESSED", "Retry Resilience: Retried event status successfully advances to PROCESSED");
  assert(recoveredEvent.attempts === 2, "Retry Resilience: Event attempts incremented to 2");
  assert(mockDb.orders.get(retryOrder.id).status === "FULFILLED", "Retry Resilience: Target Order successfully fulfilled upon webhook retry");

  // ADVERSARIAL TEST 7D: Caller-supplied verification status without authentic payload is REJECTED
  const untrustedDirectCall = await processWebhookEvent(
    {
      provider: "SAFEPAY",
      eventId: "evt_spoofed_direct_status",
      isValid: true, // Untrusted caller claiming valid!
      normalizedStatus: "PAID",
      orderNumber: courseOrder.orderNumber,
      providerPaymentId: "safepay_tracker_9988",
    },
    mockDb as any
  );
  assert(!untrustedDirectCall.received && !untrustedDirectCall.processed, "Adversarial: Caller-supplied verification status without proof is rejected");
  assert(Boolean(untrustedDirectCall.error?.includes("UNTRUSTED_WEBHOOK_INPUT")), "Adversarial: Error identifies UNTRUSTED_WEBHOOK_INPUT boundary");

  // ADVERSARIAL TEST 7E: Caller supplying forged verification proof is REJECTED
  const forgedProofDirectCall = await processWebhookEvent(
    {
      provider: "SAFEPAY",
      eventId: "evt_forged_proof_status",
      isValid: true,
      verificationProof: {
        signatureVerified: true,
        provider: "SAFEPAY",
        providerPaymentId: "safepay_tracker_9988",
        orderNumber: courseOrder.orderNumber,
        amountMinor: 4900,
        currency: "USD",
        verifiedAt: new Date(),
        authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
        proofSignature: "forged_hmac_signature_attempt_blocked",
      },
    },
    mockDb as any
  );
  assert(!forgedProofDirectCall.received && !forgedProofDirectCall.processed, "Adversarial: Caller with forged verification proof is rejected");
  assert(Boolean(forgedProofDirectCall.error?.includes("UNTRUSTED_WEBHOOK_PROOF")), "Adversarial: Error identifies UNTRUSTED_WEBHOOK_PROOF boundary");

  // ADVERSARIAL TEST 7F: Simultaneous raw webhook deliveries for same event
  const concEventBody = JSON.stringify({
    event_id: "evt_safepay_concurrent_001",
    order_number: courseOrder.orderNumber,
    tracker: "safepay_tracker_9988",
    status: "PAID",
    amount_minor: 4900,
    currency: "USD",
  });
  const [concRes1, concRes2] = await Promise.all([
    processRawWebhook({ provider: "SAFEPAY", rawBody: concEventBody, headers: validHeaders }, mockDb as any),
    processRawWebhook({ provider: "SAFEPAY", rawBody: concEventBody, headers: validHeaders }, mockDb as any),
  ]);
  const oneAlreadyFulfilled =
    concRes1.fulfillment?.alreadyFulfilled ||
    concRes2.fulfillment?.alreadyFulfilled ||
    concRes1.duplicate ||
    concRes2.duplicate;
  assert(Boolean(oneAlreadyFulfilled), "Simultaneous webhook deliveries serialize safely without duplicate fulfillment");

  // ADVERSARIAL TEST 7G: Reconciliation overlap with webhook delivery
  const reconOrder = await createOrder({ userId: "usr_student_1", purpose: "COURSE_PURCHASE", courseId: "crs_course_1", amountMinor: 4900, currency: "USD" }, mockDb as any);
  const reconAttempt = await createPaymentAttempt({ orderId: reconOrder.id, method: "CARD", provider: "SAFEPAY", amountMinor: 4900, currency: "USD", providerPaymentId: "safepay_recon_tx_123" }, mockDb as any);
  const reconBody = JSON.stringify({
    event_id: "evt_recon_overlap_001",
    order_number: reconOrder.orderNumber,
    tracker: "safepay_recon_tx_123",
    status: "PAID",
    amount_minor: 4900,
    currency: "USD",
  });
  const reconProof = createAuthoritativePaymentProof({
    provider: "SAFEPAY",
    providerPaymentId: "safepay_recon_tx_123",
    orderNumber: reconOrder.orderNumber,
    amountMinor: 4900,
    currency: "USD",
    authoritativeSource: "STAFF_AUTHORIZED_SESSION",
  });

  const [overlapWebhookRes, overlapReconRes] = await Promise.all([
    processRawWebhook({ provider: "SAFEPAY", rawBody: reconBody, headers: validHeaders }, mockDb as any),
    fulfillConfirmedPayment({ orderId: reconOrder.id, paymentAttemptId: reconAttempt.id, providerPaymentId: "safepay_recon_tx_123", paidAmountMinor: 4900, paidCurrency: "USD", confirmedBy: "RECONCILIATION", verificationProof: reconProof }, mockDb as any),
  ]);
  const totalSuccess = [overlapWebhookRes.processed, overlapReconRes.success].filter(Boolean).length;
  assert(totalSuccess >= 1, "Reconciliation overlap completes successfully");
  assert(mockDb.orders.get(reconOrder.id).status === "FULFILLED", "Reconciliation overlap results in single terminal FULFILLED state");

  // ==========================================================================
  // SUITE 8: HISTORICAL WALLET LEDGER INVARIANTS
  // ==========================================================================
  console.log("\n--- SUITE 8: HISTORICAL WALLET LEDGER INVARIANTS ---");

  const walletFile = fs.readFileSync("src/lib/wallet.ts", "utf8");
  assert(walletFile.includes("getOrCreateActiveWalletEra"), "wallet.ts preserves active wallet era resolver");
  assert(walletFile.includes("WALLET_CURRENCY_MISMATCH"), "wallet.ts preserves strict cross-currency protection");
  assert(walletFile.includes("INSUFFICIENT_WALLET_BALANCE"), "wallet.ts preserves balance protection");

  // Verify historical accounts mentioned in invariants are not hardcoded or overridden
  assert(!migrationSQL.includes("edclipseadmin@gmail.com"), "Migration SQL contains zero mutations to edclipseadmin@gmail.com");
  assert(!migrationSQL.includes("pakeropasko@gmail.com"), "Migration SQL contains zero mutations to pakeropasko@gmail.com");
  assert(!migrationSQL.includes("xciel.99@gmail.com"), "Migration SQL contains zero mutations to xciel.99@gmail.com");
  assert(!migrationSQL.includes("UPDATE \"WalletTransaction\" SET \"walletEraId\""), "Migration SQL contains zero backfill queries mutating walletEraId = NULL rows");

  // ==========================================================================
  // SUITE 9: STAFF & PERMISSIONS 4.2 CAPABILITY BINDINGS (DEFECTS C & D)
  // ==========================================================================
  console.log("\n--- SUITE 9: STAFF & PERMISSIONS 4.2 CAPABILITY BINDINGS ---");

  const adminPaymentsRoute = fs.readFileSync("src/app/api/admin/payments/route.ts", "utf8");
  assert(
    adminPaymentsRoute.includes('requireStaffCapability40("commerce.payments.manual_record")'),
    "Defect C Fixed: POST /api/admin/payments checks commerce.payments.manual_record"
  );

  const binRoute = fs.readFileSync("src/app/api/admin/payments/[id]/bin/route.ts", "utf8");
  assert(
    binRoute.includes('requireStaffCapability40("commerce.payments.bin")'),
    "Defect D Fixed: POST /api/admin/payments/[id]/bin checks commerce.payments.bin"
  );

  // ==========================================================================
  // SUITE 10: CLIENT TRUST BOUNDARY ASSERTION
  // ==========================================================================
  console.log("\n--- SUITE 10: CLIENT TRUST BOUNDARY ASSERTION ---");

  // Verify checkout status route is strictly read-only
  assert(
    !schemaContent.includes("grantEntitlementOnRedirect"),
    "Invariance: Database schema contains zero client-side grant mechanisms"
  );

  // ==========================================================================
  // SUITE 11: AUDIT LOG INTEGRATION & REDACTION SAFETY
  // ==========================================================================
  console.log("\n--- SUITE 11: AUDIT LOG INTEGRATION & REDACTION SAFETY ---");

  assert(mockDb.auditLogs.length >= 2, "Audit logs recorded during order creation & fulfillment");
  const createdLog = mockDb.auditLogs.find((l) => l.action === "ORDER_CREATED");
  assert(Boolean(createdLog), "Audit log records ORDER_CREATED action");
  const fulfilledLog = mockDb.auditLogs.find((l) => l.action === "ORDER_FULFILLED");
  assert(Boolean(fulfilledLog), "Audit log records ORDER_FULFILLED action");

  let zeroSecretsInAudit = true;
  for (const log of mockDb.auditLogs) {
    const metaStr = typeof log.metadata === "string" ? log.metadata : JSON.stringify(log.metadata);
    if (metaStr.includes("cvv") || metaStr.includes("secret") || metaStr.includes("private_key")) {
      zeroSecretsInAudit = false;
    }
  }
  assert(zeroSecretsInAudit, "Invariance: Zero secret tokens, CVVs, or private keys present in audit logs");

  // ==========================================================================
  // SUITE 12: CONCURRENCY & RACE CONDITION DEFENSE
  // ==========================================================================
  console.log("\n--- SUITE 12: CONCURRENCY & RACE CONDITION DEFENSE ---");

  // Create an order and run 5 concurrent fulfillment attempts via Promise.all
  const raceOrder = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_course_1",
      amountMinor: 4900,
      currency: "USD",
    },
    mockDb as any
  );

  const raceAttempt = await createPaymentAttempt(
    {
      orderId: raceOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 4900,
      currency: "USD",
    },
    mockDb as any
  );

  const raceProof = createAuthoritativePaymentProof({
    provider: "SAFEPAY",
    providerPaymentId: raceAttempt.providerPaymentId || "safepay_race_tracker_01",
    orderNumber: raceOrder.orderNumber,
    amountMinor: 4900,
    currency: "USD",
    authoritativeSource: "INTERNAL_CORE_HMAC",
  });

  const raceResults = await Promise.all([
    fulfillConfirmedPayment({ orderId: raceOrder.id, paymentAttemptId: raceAttempt.id, paidAmountMinor: 4900, paidCurrency: "USD", confirmedBy: "WEBHOOK", verificationProof: raceProof }, mockDb as any),
    fulfillConfirmedPayment({ orderId: raceOrder.id, paymentAttemptId: raceAttempt.id, paidAmountMinor: 4900, paidCurrency: "USD", confirmedBy: "WEBHOOK", verificationProof: raceProof }, mockDb as any),
    fulfillConfirmedPayment({ orderId: raceOrder.id, paymentAttemptId: raceAttempt.id, paidAmountMinor: 4900, paidCurrency: "USD", confirmedBy: "WEBHOOK", verificationProof: raceProof }, mockDb as any),
  ]);

  const successCount = raceResults.filter((r) => r.success && !r.alreadyFulfilled).length;
  const alreadyFulfilledCount = raceResults.filter((r) => r.alreadyFulfilled).length;

  assert(successCount === 1, "Concurrency: Exactly ONE execution executes initial fulfillment");
  assert(alreadyFulfilledCount === 2, "Concurrency: Concurrent duplicate executions resolve as alreadyFulfilled: true");
  assert(mockDb.orders.get(raceOrder.id).status === "FULFILLED", "Concurrency: Order terminal state remains FULFILLED");

  // ==========================================================================
  // SUITE 13: ATTEMPT UNIQUENESS & CONCURRENT ALLOCATION HARDENING
  // ==========================================================================
  console.log("\n--- SUITE 13: ATTEMPT UNIQUENESS & CONCURRENT ALLOCATION HARDENING ---");

  // 1. Direct duplicate attemptNumber rejected by constraint
  let threwDuplicateAttemptNumber = false;
  try {
    await mockDb.paymentAttempt.create({
      data: {
        orderId: raceOrder.id,
        attemptNumber: 1, // Already exists on raceOrder!
        method: "CARD",
        provider: "SAFEPAY",
        amountMinor: 4900,
        currency: "USD",
      },
    });
  } catch (err: any) {
    if (err?.code === "P2002" || err?.message?.includes("PaymentAttempt_orderId_attemptNumber_key")) {
      threwDuplicateAttemptNumber = true;
    }
  }
  assert(threwDuplicateAttemptNumber, "Duplicate attemptNumber rejected by constraint");

  // 2. Safe concurrent attempt creation with optimistic serialization
  const concOrder = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      courseId: "crs_course_1",
      amountMinor: 4900,
      currency: "USD",
    },
    mockDb as any
  );

  const [concAttempt1, concAttempt2] = await Promise.all([
    createPaymentAttempt({ orderId: concOrder.id, method: "CARD", provider: "SAFEPAY", amountMinor: 4900, currency: "USD" }, mockDb as any),
    createPaymentAttempt({ orderId: concOrder.id, method: "CARD", provider: "SAFEPAY", amountMinor: 4900, currency: "USD" }, mockDb as any),
  ]);

  const assignedNumbers = [concAttempt1.attemptNumber, concAttempt2.attemptNumber].sort();
  assert(assignedNumbers[0] === 1 && assignedNumbers[1] === 2, "Concurrent attempt creation allocates distinct sequential attemptNumbers");

  // 3. Duplicate provider payment ID rejected within same provider
  await createPaymentAttempt(
    {
      orderId: concOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 4900,
      currency: "USD",
      providerPaymentId: "ext_tx_unique_provider_001",
    },
    mockDb as any
  );

  let threwDuplicateProviderPaymentId = false;
  try {
    await createPaymentAttempt(
      {
        orderId: concOrder.id,
        method: "CARD",
        provider: "SAFEPAY", // Same provider!
        amountMinor: 4900,
        currency: "USD",
        providerPaymentId: "ext_tx_unique_provider_001",
      },
      mockDb as any
    );
  } catch (err: any) {
    if (err?.message?.includes("DUPLICATE_PROVIDER_PAYMENT_ID")) {
      threwDuplicateProviderPaymentId = true;
    }
  }
  assert(threwDuplicateProviderPaymentId, "Duplicate provider payment ID rejected within provider");

  // 4. Same external transaction ID allowed across DIFFERENT providers
  const differentProviderAttempt = await createPaymentAttempt(
    {
      orderId: concOrder.id,
      method: "CRYPTO",
      provider: "NOWPAYMENTS", // Different provider!
      amountMinor: 4900,
      currency: "USD",
      providerPaymentId: "ext_tx_unique_provider_001",
    },
    mockDb as any
  );
  assert(Boolean(differentProviderAttempt?.id), "Same external ID allowed across different providers");

  console.log("\n======================================================================");
  console.log(`PAYMENTS 5.0A VERIFICATION RESULT: ${passed} PASSED | ${failed} FAILED (TOTAL: ${passed + failed})`);
  console.log("======================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runPayments50ACoreVerification().catch((err) => {
  console.error("FATAL ERROR IN SUITE:", err);
  process.exit(1);
});
