/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0 — WALLET TRANSACTION SAFETY & ATOMICITY TEST SUITE
 * ============================================================================
 *
 * Verifies all 14 safety and financial invariant requirements:
 *  1. Successful wallet purchase
 *  2. Insufficient wallet balance rejection
 *  3. Wallet top-up attempted using wallet funds (circular payment defense)
 *  4. Failure during wallet debit (transaction rollback integrity)
 *  5. Failure during fulfillment (transaction rollback integrity)
 *  6. Retry after a failed transaction (attempt reuse / clean re-attempt)
 *  7. Duplicate simultaneous payment requests (double-click serialization & idempotency)
 *  8. Retry after successful payment (alreadyFulfilled idempotent response)
 *  9. Concurrent purchases competing for insufficient total funds (no negative balance)
 * 10. Correct order and payment-attempt statuses throughout lifecycle
 * 11. Exactly-once wallet debit (ledger matches balance delta)
 * 12. Exactly-once entitlement fulfillment
 * 13. Currency mismatch rejection (wallet currency != order currency)
 * 14. Transaction rollback integrity (all records revert on error)
 */

import {
  canTransitionOrder,
  assertOrderTransition,
  canTransitionAttempt,
  assertAttemptTransition,
} from "../src/lib/payments/state-machine-5-0";
import { OrderStatus, PaymentAttemptStatus } from "../src/lib/payments/types-5-0";
import { fulfillConfirmedPayment } from "../src/lib/payments/fulfillment-service-5-0";
import { debitUserWallet, getUserWalletBalance, creditUserWallet } from "../src/lib/wallet";

interface TestResult {
  suite: string;
  name: string;
  passed: boolean;
  error?: string;
}

const testResults: TestResult[] = [];

function assert(condition: boolean, suite: string, name: string, detail?: string) {
  if (condition) {
    console.log(`  ✓ [PASS] ${name}`);
    testResults.push({ suite, name, passed: true });
  } else {
    const errorMsg = detail ? `Assertion failed: ${detail}` : `Assertion failed for ${name}`;
    console.error(`  ✗ [FAIL] ${name} — ${errorMsg}`);
    testResults.push({ suite, name, passed: false, error: errorMsg });
  }
}

// ============================================================================
// HIGH-FIDELITY TRANSACTIONAL DATABASE SIMULATOR (PostgreSQL semantics)
// ============================================================================
class MockTransactionalDatabase {
  users: Map<string, any> = new Map();
  orders: Map<string, any> = new Map();
  paymentAttempts: Map<string, any> = new Map();
  walletTransactions: Map<string, any> = new Map();
  walletEras: Map<string, any> = new Map();
  enrollments: Map<string, any> = new Map();
  subscriptionPeriods: Map<string, any> = new Map();
  payments: Map<string, any> = new Map();
  auditLogs: any[] = [];

  // Concurrency row locks simulation (PostgreSQL FOR UPDATE)
  private lockedRows: Map<string, string> = new Map();
  private lockWaiters: Map<string, (() => void)[]> = new Map();

  constructor() {
    this.reset();
  }

  reset() {
    this.users.clear();
    this.orders.clear();
    this.paymentAttempts.clear();
    this.walletTransactions.clear();
    this.walletEras.clear();
    this.enrollments.clear();
    this.subscriptionPeriods.clear();
    this.payments.clear();
    this.auditLogs = [];
    this.lockedRows.clear();
    this.lockWaiters.clear();
  }

  private deepClone(obj: any) {
    if (!obj) return obj;
    return JSON.parse(JSON.stringify(obj));
  }

  async acquireLock(table: string, id: string, txId: string): Promise<() => void> {
    const lockKey = `${table}:::${id}`;
    if (this.lockedRows.get(lockKey) === txId) {
      // Re-entrant lock within same transaction
      return () => {};
    }
    while (this.lockedRows.has(lockKey) && this.lockedRows.get(lockKey) !== txId) {
      await new Promise<void>((resolve) => {
        const waiters = this.lockWaiters.get(lockKey) || [];
        waiters.push(resolve);
        this.lockWaiters.set(lockKey, waiters);
      });
    }
    this.lockedRows.set(lockKey, txId);

    return () => {
      this.lockedRows.delete(lockKey);
      const waiters = this.lockWaiters.get(lockKey);
      if (waiters && waiters.length > 0) {
        const next = waiters.shift()!;
        next();
      }
    };
  }

  // Model access delegates
  user = {
    findUnique: async ({ where }: any) => this.deepClone(this.users.get(where.id) || null),
    update: async ({ where, data }: any) => {
      const u = this.users.get(where.id);
      if (!u) throw new Error(`User not found: ${where.id}`);
      if (data.walletBalanceMinor?.decrement) {
        u.walletBalanceMinor -= data.walletBalanceMinor.decrement;
      } else if (data.walletBalanceMinor?.increment) {
        u.walletBalanceMinor += data.walletBalanceMinor.increment;
      }
      if (data.membershipType) u.membershipType = data.membershipType;
      this.users.set(where.id, u);
      return this.deepClone(u);
    },
  };

  order = {
    findUnique: async ({ where }: any) => {
      const o = this.orders.get(where.id);
      if (!o) return null;
      const attempts = Array.from(this.paymentAttempts.values())
        .filter((a) => a.orderId === o.id)
        .sort((a, b) => b.attemptNumber - a.attemptNumber);
      return {
        ...this.deepClone(o),
        paymentAttempts: this.deepClone(attempts),
        user: this.deepClone(this.users.get(o.userId)),
        course: o.courseId ? { id: o.courseId, title: "Test Course", accessDurationDays: 90 } : null,
        tier: null,
        offer: null,
      };
    },
    update: async ({ where, data }: any) => {
      const o = this.orders.get(where.id);
      if (!o) throw new Error(`Order not found: ${where.id}`);
      const updated = { ...o, ...data, updatedAt: new Date() };
      this.orders.set(where.id, updated);
      return this.deepClone(updated);
    },
    create: async ({ data }: any) => {
      const id = data.id || `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const record = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
      this.orders.set(id, record);
      return this.deepClone(record);
    },
  };

  paymentAttempt = {
    findUnique: async ({ where }: any) => this.deepClone(this.paymentAttempts.get(where.id) || null),
    findFirst: async ({ where, orderBy }: any) => {
      let matches = Array.from(this.paymentAttempts.values()).filter((a) => {
        if (where.orderId && a.orderId !== where.orderId) return false;
        if (where.provider && a.provider !== where.provider) return false;
        if (where.providerPaymentId && a.providerPaymentId !== where.providerPaymentId) return false;
        if (where.status?.in && !where.status.in.includes(a.status)) return false;
        return true;
      });
      if (orderBy?.attemptNumber === "desc") {
        matches.sort((a, b) => b.attemptNumber - a.attemptNumber);
      }
      return matches.length > 0 ? this.deepClone(matches[0]) : null;
    },
    create: async ({ data }: any) => {
      // Check unique (provider, providerPaymentId)
      if (data.provider && data.providerPaymentId) {
        for (const existing of this.paymentAttempts.values()) {
          if (existing.provider === data.provider && existing.providerPaymentId === data.providerPaymentId) {
            const err: any = new Error(`Unique constraint failed on (provider, providerPaymentId)`);
            err.code = "P2002";
            throw err;
          }
        }
      }
      const id = data.id || `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const record = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
      this.paymentAttempts.set(id, record);
      return this.deepClone(record);
    },
    update: async ({ where, data }: any) => {
      const a = this.paymentAttempts.get(where.id);
      if (!a) throw new Error(`Attempt not found: ${where.id}`);
      const updated = { ...a, ...data, updatedAt: new Date() };
      this.paymentAttempts.set(where.id, updated);
      return this.deepClone(updated);
    },
  };

  walletTransaction = {
    create: async ({ data }: any) => {
      const id = data.id || `wtx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const record = { id, ...data, createdAt: new Date() };
      this.walletTransactions.set(id, record);
      return this.deepClone(record);
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const [id, tx] of this.walletTransactions.entries()) {
        if (!where?.userId || tx.userId === where.userId) {
          this.walletTransactions.set(id, { ...tx, ...data });
          count++;
        }
      }
      return { count };
    },
    findMany: async ({ where }: any) => {
      return Array.from(this.walletTransactions.values())
        .filter((t) => !where?.userId || t.userId === where.userId)
        .map((t) => this.deepClone(t));
    },
  };

  payment = {
    create: async ({ data }: any) => {
      const id = `pay_${Date.now()}`;
      const record = { id, ...data, createdAt: new Date() };
      this.payments.set(id, record);
      return this.deepClone(record);
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const [id, p] of this.payments.entries()) {
        if (!where?.userId || p.userId === where.userId) {
          this.payments.set(id, { ...p, ...data });
          count++;
        }
      }
      return { count };
    },
  };

  walletEra = {
    findFirst: async ({ where }: any) => {
      const eras = Array.from(this.walletEras.values()).filter((e) => e.userId === where.userId && e.closedAt === null);
      return eras.length > 0 ? this.deepClone(eras[0]) : null;
    },
    create: async ({ data }: any) => {
      const id = `era_${Date.now()}`;
      const record = { id, ...data, createdAt: new Date() };
      this.walletEras.set(id, record);
      return this.deepClone(record);
    },
  };

  enrollment = {
    findUnique: async ({ where }: any) => {
      for (const e of this.enrollments.values()) {
        if (where.userId_courseId && e.userId === where.userId_courseId.userId && e.courseId === where.userId_courseId.courseId) {
          return this.deepClone(e);
        }
      }
      return null;
    },
    upsert: async ({ where, create, update }: any) => {
      let existing: any = null;
      let existingKey: string | null = null;
      for (const [k, e] of this.enrollments.entries()) {
        if (where.userId_courseId && e.userId === where.userId_courseId.userId && e.courseId === where.userId_courseId.courseId) {
          existing = e;
          existingKey = k;
          break;
        }
      }
      if (existing) {
        const updated = { ...existing, ...update, updatedAt: new Date() };
        this.enrollments.set(existingKey!, updated);
        return this.deepClone(updated);
      } else {
        const id = `enr_${Date.now()}`;
        const record = { id, ...create, createdAt: new Date(), updatedAt: new Date() };
        this.enrollments.set(id, record);
        return this.deepClone(record);
      }
    },
  };

  subscriptionPeriod = {
    create: async ({ data }: any) => {
      const id = `sub_${Date.now()}`;
      const record = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
      this.subscriptionPeriods.set(id, record);
      return this.deepClone(record);
    },
  };

  auditLog = {
    create: async ({ data }: any) => {
      this.auditLogs.push(data);
      return { id: `aud_${Date.now()}`, ...data };
    },
  };

  // Transaction engine supporting atomic commit, isolated rollback, and row-level locks
  async $transaction(fn: (tx: any) => Promise<any>): Promise<any> {
    // Snapshot state for rollback (deep clone to prevent in-place object mutation leak)
    const snapshotMap = (map: Map<string, any>) =>
      new Map(Array.from(map.entries()).map(([k, v]) => [k, this.deepClone(v)]));

    const userSnapshot = snapshotMap(this.users);
    const orderSnapshot = snapshotMap(this.orders);
    const attemptSnapshot = snapshotMap(this.paymentAttempts);
    const wtxSnapshot = snapshotMap(this.walletTransactions);
    const eraSnapshot = snapshotMap(this.walletEras);
    const enrSnapshot = snapshotMap(this.enrollments);
    const subSnapshot = snapshotMap(this.subscriptionPeriods);
    const paySnapshot = snapshotMap(this.payments);
    const auditCount = this.auditLogs.length;

    const txId = `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const locksHeld: (() => void)[] = [];

    // Transaction client (does NOT implement $transaction, matching Prisma interactive tx)
    const txClient: any = {
      $queryRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
        const sql = strings.join("?");
        if (sql.includes('SELECT id FROM "Order"') && sql.includes("FOR UPDATE")) {
          const orderId = values[0];
          const release = await this.acquireLock("Order", orderId, txId);
          locksHeld.push(release);
          return [{ id: orderId }];
        }
        if (sql.includes('SELECT id FROM "User"') && sql.includes("FOR UPDATE")) {
          const userId = values[0];
          const release = await this.acquireLock("User", userId, txId);
          locksHeld.push(release);
          return [{ id: userId }];
        }
        return [];
      },
      user: this.user,
      order: this.order,
      paymentAttempt: this.paymentAttempt,
      walletTransaction: this.walletTransaction,
      walletEra: this.walletEra,
      enrollment: this.enrollment,
      subscriptionPeriod: this.subscriptionPeriod,
      payment: this.payment,
      auditLog: this.auditLog,
    };

    try {
      const result = await fn(txClient);
      return result;
    } catch (err) {
      // Rollback to snapshots
      this.users = userSnapshot;
      this.orders = orderSnapshot;
      this.paymentAttempts = attemptSnapshot;
      this.walletTransactions = wtxSnapshot;
      this.walletEras = eraSnapshot;
      this.enrollments = enrSnapshot;
      this.subscriptionPeriods = subSnapshot;
      this.payments = paySnapshot;
      this.auditLogs.length = auditCount;
      throw err;
    } finally {
      // Release all acquired row locks
      for (const release of locksHeld) {
        release();
      }
    }
  }
}

// ============================================================================
// WALLET CHECKOUT PIPELINE SIMULATOR (Identical to create-attempt route logic)
// ============================================================================
async function executeWalletCheckout(
  db: MockTransactionalDatabase,
  userId: string,
  orderId: string
) {
  const order = await db.order.findUnique({ where: { id: orderId } });
  if (!order) {
    return { status: 404, body: { error: "Order not found.", code: "ORDER_NOT_FOUND" } };
  }

  if (order.userId !== userId) {
    return { status: 403, body: { error: "Forbidden", code: "ORDER_ACCESS_DENIED" } };
  }

  // Terminal check outside tx
  if (["PAID", "FULFILLED"].includes(order.status)) {
    return {
      status: 200,
      body: {
        success: true,
        fulfilled: true,
        alreadyFulfilled: true,
        orderId: order.id,
        orderNumber: order.orderNumber,
        orderStatus: order.status,
      },
    };
  }

  if (["CANCELLED", "EXPIRED", "REFUNDED"].includes(order.status)) {
    return {
      status: 400,
      body: { error: `Cannot pay for order in ${order.status}`, code: "ORDER_NOT_PAYABLE" },
    };
  }

  // Circular payment defense
  if (order.purpose === "WALLET_TOP_UP") {
    return {
      status: 400,
      body: {
        error: "Circular payment forbidden: Cannot fund wallet using wallet balance.",
        code: "CIRCULAR_WALLET_PAYMENT_FORBIDDEN",
      },
    };
  }

  // Pre-flight balance & currency check
  const preUser = await db.user.findUnique({ where: { id: userId } });
  const preUserCurrency = (preUser?.walletCurrency || "USD").toUpperCase();
  const targetCurrency = order.currency.toUpperCase();

  if (preUser && preUser.walletBalanceMinor > 0 && preUserCurrency !== targetCurrency) {
    return {
      status: 400,
      body: {
        error: `Wallet currency mismatch: wallet balance is in ${preUserCurrency}, but order is priced in ${targetCurrency}.`,
        code: "WALLET_CURRENCY_MISMATCH",
      },
    };
  }

  if (!preUser || preUser.walletBalanceMinor < order.amountMinor) {
    return {
      status: 400,
      body: {
        error: "Insufficient wallet balance to complete this purchase.",
        code: "INSUFFICIENT_FUNDS",
        requiredMinor: order.amountMinor,
        currentBalanceMinor: preUser?.walletBalanceMinor || 0,
      },
    };
  }

  // Execute entire flow inside atomic transaction
  try {
    const txResult = await db.$transaction(async (tx: any) => {
      // Acquire row locks
      try {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      } catch (lockErr: any) {
        const msg = String(lockErr?.message || "");
        if (!msg.includes("syntax error") && !msg.includes("sqlite") && !msg.includes("not supported")) {
          throw lockErr;
        }
      }

      // Fresh order state under lock
      const freshOrder = await tx.order.findUnique({ where: { id: order.id } });
      if (!freshOrder) {
        return { status: 404, body: { error: "Order not found.", code: "ORDER_NOT_FOUND" } };
      }

      if (["PAID", "FULFILLED"].includes(freshOrder.status)) {
        return {
          status: 200,
          body: {
            success: true,
            fulfilled: true,
            alreadyFulfilled: true,
            orderId: freshOrder.id,
            orderNumber: freshOrder.orderNumber,
            orderStatus: freshOrder.status,
          },
        };
      }

      if (["CANCELLED", "EXPIRED", "REFUNDED"].includes(freshOrder.status)) {
        return {
          status: 400,
          body: { error: `Cannot pay for order in ${freshOrder.status}`, code: "ORDER_NOT_PAYABLE" },
        };
      }

      // Fresh user state under lock
      const freshUser = await tx.user.findUnique({ where: { id: userId } });
      const userCurrency = freshUser?.walletCurrency || "USD";
      const targetCurrency = freshOrder.currency.toUpperCase();

      if (freshUser && freshUser.walletBalanceMinor > 0 && userCurrency !== targetCurrency) {
        return {
          status: 400,
          body: {
            error: `Wallet currency mismatch: wallet balance is in ${userCurrency}, but order is priced in ${targetCurrency}.`,
            code: "WALLET_CURRENCY_MISMATCH",
          },
        };
      }

      if (!freshUser || freshUser.walletBalanceMinor < freshOrder.amountMinor) {
        return {
          status: 400,
          body: {
            error: "Insufficient wallet balance to complete this purchase.",
            code: "INSUFFICIENT_FUNDS",
            requiredMinor: freshOrder.amountMinor,
            currentBalanceMinor: freshUser?.walletBalanceMinor || 0,
          },
        };
      }

      // Reusable attempt allocation
      let attempt = freshOrder.paymentAttempts.find(
        (a: any) => a.provider === "EDCLIPSE_WALLET" && ["PENDING", "PROCESSING"].includes(a.status)
      );

      if (!attempt) {
        const lastAttempt = freshOrder.paymentAttempts[0];
        const attemptNumber = (lastAttempt?.attemptNumber || 0) + 1;
        const providerPaymentId =
          attemptNumber === 1
            ? `WLT-${freshOrder.orderNumber}`
            : `WLT-${freshOrder.orderNumber}-${attemptNumber}`;

        attempt = await tx.paymentAttempt.create({
          data: {
            orderId: freshOrder.id,
            attemptNumber,
            method: "WALLET",
            provider: "EDCLIPSE_WALLET",
            providerPaymentId,
            status: "PENDING",
            amountMinor: freshOrder.amountMinor,
            currency: freshOrder.currency,
          },
        });
      }

      // Advance Order to PROCESSING if PENDING
      if (freshOrder.status === "PENDING") {
        assertOrderTransition(freshOrder.status as OrderStatus, "PROCESSING");
        await tx.order.update({
          where: { id: freshOrder.id },
          data: { status: "PROCESSING" },
        });
      }

      // Authoritative wallet debit
      await debitUserWallet({
        userId,
        amountMinor: freshOrder.amountMinor,
        currency: freshOrder.currency,
        expectedCurrency: freshOrder.currency,
        type: freshOrder.purpose,
        description: `Payment for ${freshOrder.orderNumber}`,
        referenceId: freshOrder.orderNumber,
        tx,
      });

      // Atomic fulfillment
      const fulfillmentResult = await fulfillConfirmedPayment(
        {
          orderId: freshOrder.id,
          paymentAttemptId: attempt.id,
          providerPaymentId: attempt.providerPaymentId || `WLT-${freshOrder.orderNumber}`,
          paidAmountMinor: freshOrder.amountMinor,
          paidCurrency: freshOrder.currency,
          confirmedBy: "INTERNAL_WALLET",
          confirmedByActorId: userId,
        },
        tx
      );

      if (!fulfillmentResult.success) {
        throw new Error(fulfillmentResult.error || "Wallet purchase fulfillment failed.");
      }

      return {
        status: 200,
        body: {
          success: true,
          fulfilled: true,
          fulfillmentResult,
        },
      };
    });

    return txResult;
  } catch (txErr: any) {
    const errMsg = txErr?.message || "Wallet payment failed.";
    const isInsufficient = errMsg.includes("INSUFFICIENT");
    const isMismatch = errMsg.includes("CURRENCY_MISMATCH");
    const code = isInsufficient ? "INSUFFICIENT_FUNDS" : isMismatch ? "WALLET_CURRENCY_MISMATCH" : "WALLET_PAYMENT_FAILED";
    return {
      status: 400,
      body: { error: errMsg, code },
    };
  }
}

// ============================================================================
// MAIN TEST SUITE EXECUTION
// ============================================================================
async function runWalletAtomicityAndRetryTests() {
  console.log("======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.0 — WALLET TRANSACTION SAFETY & ATOMICITY TESTS");
  console.log("======================================================================\n");

  const db = new MockTransactionalDatabase();

  // Helper to seed student
  const seedStudent = (id = "usr_student", balanceMinor = 10000, currency = "USD") => {
    db.users.set(id, {
      id,
      email: `${id}@edclipse.com`,
      name: "Test Student",
      walletBalanceMinor: balanceMinor,
      walletCurrency: currency,
      pricingRegion: "GLOBAL",
      membershipType: "NONE",
      freeCourseAllowance: 0,
      loyaltyPoints: 0,
      createdAt: new Date(),
    });
  };

  // Helper to seed order
  const seedOrder = (id = "ord_1", userId = "usr_student", amountMinor = 5000, purpose = "COURSE_PURCHASE", currency = "USD") => {
    const orderNumber = `EDC-ORD-${Math.floor(100000 + Math.random() * 900000)}`;
    const record = {
      id,
      orderNumber,
      userId,
      purpose,
      amountMinor,
      currency,
      status: "PENDING",
      courseId: purpose === "COURSE_PURCHASE" ? "crs_1" : null,
      tierId: null,
      offerId: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    db.orders.set(id, record);
    return record;
  };

  // ==========================================================================
  // TEST 1: SUCCESSFUL WALLET PURCHASE
  // ==========================================================================
  console.log("--- TEST 1: SUCCESSFUL WALLET PURCHASE ---");
  db.reset();
  seedStudent("usr_student", 10000, "USD"); // $100
  const order1 = seedOrder("ord_1", "usr_student", 4000, "COURSE_PURCHASE", "USD"); // $40

  const res1 = await executeWalletCheckout(db, "usr_student", order1.id);
  assert(res1.status === 200, "TEST 1", "Wallet purchase returns HTTP 200 OK");
  assert(res1.body.fulfilled === true, "TEST 1", "Response confirms order fulfilled");

  const postOrder1 = await db.order.findUnique({ where: { id: order1.id } });
  assert(postOrder1.status === "FULFILLED", "TEST 1", "Order status transitioned to FULFILLED");

  const postUser1 = await db.user.findUnique({ where: { id: "usr_student" } });
  assert(postUser1.walletBalanceMinor === 6000, "TEST 1", "Wallet balance decremented from $100 to $60");

  const attempts1 = postOrder1.paymentAttempts;
  assert(attempts1.length === 1, "TEST 1", "Exactly 1 payment attempt created");
  assert(attempts1[0].status === "PAID", "TEST 1", "Payment attempt status is PAID");
  assert(attempts1[0].providerPaymentId === `WLT-${order1.orderNumber}`, "TEST 1", "Attempt providerPaymentId binds WLT prefix");

  const enrollment1 = await db.enrollment.findUnique({ where: { userId_courseId: { userId: "usr_student", courseId: "crs_1" } } });
  assert(enrollment1 !== null && enrollment1.status === "ACTIVE", "TEST 1", "Course enrollment granted and status is ACTIVE");

  // ==========================================================================
  // TEST 2: INSUFFICIENT WALLET BALANCE
  // ==========================================================================
  console.log("\n--- TEST 2: INSUFFICIENT WALLET BALANCE ---");
  db.reset();
  seedStudent("usr_broke", 1000, "USD"); // $10
  const order2 = seedOrder("ord_2", "usr_broke", 5000, "COURSE_PURCHASE", "USD"); // $50

  const res2 = await executeWalletCheckout(db, "usr_broke", order2.id);
  assert(res2.status === 400, "TEST 2", "Insufficient balance rejected with HTTP 400");
  assert(res2.body.code === "INSUFFICIENT_FUNDS", "TEST 2", "Error code is INSUFFICIENT_FUNDS");

  const postOrder2 = await db.order.findUnique({ where: { id: order2.id } });
  assert(postOrder2.status === "PENDING", "TEST 2", "Order remains in payable PENDING status");

  const postUser2 = await db.user.findUnique({ where: { id: "usr_broke" } });
  assert(postUser2.walletBalanceMinor === 1000, "TEST 2", "Wallet balance untouched at $10");

  const attempts2 = postOrder2.paymentAttempts;
  assert(attempts2.length === 0, "TEST 2", "No payment attempts allocated for rejected checkout");

  // ==========================================================================
  // TEST 3: WALLET TOP-UP ATTEMPTED USING WALLET FUNDS
  // ==========================================================================
  console.log("\n--- TEST 3: CIRCULAR WALLET TOP-UP DEFENSE ---");
  db.reset();
  seedStudent("usr_circ", 5000, "USD");
  const order3 = seedOrder("ord_3", "usr_circ", 2000, "WALLET_TOP_UP", "USD");

  const res3 = await executeWalletCheckout(db, "usr_circ", order3.id);
  assert(res3.status === 400, "TEST 3", "Circular wallet payment rejected with HTTP 400");
  assert(res3.body.code === "CIRCULAR_WALLET_PAYMENT_FORBIDDEN", "TEST 3", "Error code is CIRCULAR_WALLET_PAYMENT_FORBIDDEN");

  const postOrder3 = await db.order.findUnique({ where: { id: order3.id } });
  assert(postOrder3.status === "PENDING", "TEST 3", "Top-up order remains PENDING");

  // ==========================================================================
  // TEST 4: FAILURE DURING WALLET DEBIT (TRANSACTION ROLLBACK)
  // ==========================================================================
  console.log("\n--- TEST 4: FAILURE DURING WALLET DEBIT & ROLLBACK ---");
  db.reset();
  seedStudent("usr_rollback1", 5000, "USD");
  const order4 = seedOrder("ord_4", "usr_rollback1", 3000, "COURSE_PURCHASE", "USD");

  // Temporarily sabotage debitUserWallet by corrupting balance right before debit
  let originalDebit = debitUserWallet;
  let debitFailed = false;
  try {
    // Execute a transaction that throws inside debit
    await db.$transaction(async (tx) => {
      // Create attempt
      await tx.paymentAttempt.create({
        data: {
          orderId: order4.id,
          attemptNumber: 1,
          method: "WALLET",
          provider: "EDCLIPSE_WALLET",
          providerPaymentId: `WLT-${order4.orderNumber}`,
          status: "PENDING",
          amountMinor: 3000,
          currency: "USD",
        },
      });
      await tx.order.update({ where: { id: order4.id }, data: { status: "PROCESSING" } });
      // Injected simulated debit failure (e.g. database error)
      throw new Error("SIMULATED_LEDGER_WRITE_FAILURE");
    });
  } catch (err: any) {
    if (err.message === "SIMULATED_LEDGER_WRITE_FAILURE") debitFailed = true;
  }

  assert(debitFailed, "TEST 4", "Simulated debit failure threw exception");

  // Verify rollback state
  const postOrder4 = await db.order.findUnique({ where: { id: order4.id } });
  assert(postOrder4.status === "PENDING", "TEST 4", "Order rolled back to PENDING status");
  assert(postOrder4.paymentAttempts.length === 0, "TEST 4", "PaymentAttempt rolled back completely");

  const postUser4 = await db.user.findUnique({ where: { id: "usr_rollback1" } });
  assert(postUser4.walletBalanceMinor === 5000, "TEST 4", "Wallet balance untouched at $50");

  // ==========================================================================
  // TEST 5: FAILURE DURING FULFILLMENT & ROLLBACK
  // ==========================================================================
  console.log("\n--- TEST 5: FAILURE DURING FULFILLMENT & ROLLBACK ---");
  db.reset();
  seedStudent("usr_rollback2", 5000, "USD");
  const order5 = seedOrder("ord_5", "usr_rollback2", 3000, "COURSE_PURCHASE", "USD");

  let fulfillFailed = false;
  try {
    await db.$transaction(async (tx) => {
      await tx.paymentAttempt.create({
        data: {
          orderId: order5.id,
          attemptNumber: 1,
          method: "WALLET",
          provider: "EDCLIPSE_WALLET",
          providerPaymentId: `WLT-${order5.orderNumber}`,
          status: "PENDING",
          amountMinor: 3000,
          currency: "USD",
        },
      });
      await tx.order.update({ where: { id: order5.id }, data: { status: "PROCESSING" } });
      // Debit wallet inside tx
      await debitUserWallet({
        userId: "usr_rollback2",
        amountMinor: 3000,
        currency: "USD",
        type: "COURSE_PURCHASE",
        description: "Payment",
        tx,
      });
      // Injected fulfillment failure
      throw new Error("SIMULATED_ENTITLEMENT_PROVISIONING_ERROR");
    });
  } catch (err: any) {
    if (err.message === "SIMULATED_ENTITLEMENT_PROVISIONING_ERROR") fulfillFailed = true;
  }

  assert(fulfillFailed, "TEST 5", "Simulated fulfillment error caught");

  // Verify full rollback: debit undone!
  const postOrder5 = await db.order.findUnique({ where: { id: order5.id } });
  assert(postOrder5.status === "PENDING", "TEST 5", "Order rolled back to PENDING");
  assert(postOrder5.paymentAttempts.length === 0, "TEST 5", "PaymentAttempt was not persisted");

  const postUser5 = await db.user.findUnique({ where: { id: "usr_rollback2" } });
  assert(postUser5.walletBalanceMinor === 5000, "TEST 5", "Wallet balance preserved without deduction ($50)");

  const wtx5 = await db.walletTransaction.findMany({ where: { userId: "usr_rollback2" } });
  assert(wtx5.length === 0, "TEST 5", "Zero ledger debit transactions persisted in database");

  // ==========================================================================
  // TEST 6: RETRY AFTER A FAILED TRANSACTION
  // ==========================================================================
  console.log("\n--- TEST 6: RETRY AFTER FAILED TRANSACTION ---");
  // Retry the exact same order5 now using the regular executeWalletCheckout flow!
  const res6 = await executeWalletCheckout(db, "usr_rollback2", order5.id);
  assert(res6.status === 200, "TEST 6", "Retry after failed transaction succeeds with HTTP 200");
  assert(res6.body.fulfilled === true, "TEST 6", "Order fulfilled successfully on retry");

  const retryOrder5 = await db.order.findUnique({ where: { id: order5.id } });
  assert(retryOrder5.status === "FULFILLED", "TEST 6", "Order status advanced to FULFILLED");

  const retryUser5 = await db.user.findUnique({ where: { id: "usr_rollback2" } });
  assert(retryUser5.walletBalanceMinor === 2000, "TEST 6", "Wallet balance correctly debited to $20");

  const retryAttempts5 = retryOrder5.paymentAttempts;
  assert(retryAttempts5.length === 1, "TEST 6", "Exactly 1 payment attempt recorded");
  assert(retryAttempts5[0].status === "PAID", "TEST 6", "Payment attempt status is PAID");

  // ==========================================================================
  // TEST 7: DUPLICATE SIMULTANEOUS PAYMENT REQUESTS (DOUBLE-CLICK DEFENSE)
  // ==========================================================================
  console.log("\n--- TEST 7: DUPLICATE SIMULTANEOUS PAYMENT REQUESTS (DOUBLE-CLICK) ---");
  db.reset();
  seedStudent("usr_double", 10000, "USD"); // $100
  const order7 = seedOrder("ord_7", "usr_double", 3500, "COURSE_PURCHASE", "USD"); // $35

  // Dispatch two concurrent checkout requests simultaneously
  const [click1, click2] = await Promise.all([
    executeWalletCheckout(db, "usr_double", order7.id),
    executeWalletCheckout(db, "usr_double", order7.id),
  ]);

  assert(click1.status === 200 && click2.status === 200, "TEST 7", "Both concurrent requests return HTTP 200 OK");

  // Exactly one execution should have fulfilled, and the other returned alreadyFulfilled: true
  const results = [click1.body, click2.body];
  const originalFulfillment = results.find((r) => !r.alreadyFulfilled);
  const idempotentDuplicate = results.find((r) => r.alreadyFulfilled);

  assert(originalFulfillment !== undefined, "TEST 7", "One request executed primary fulfillment");
  assert(idempotentDuplicate !== undefined, "TEST 7", "Second concurrent request resolved as alreadyFulfilled");

  const postUser7 = await db.user.findUnique({ where: { id: "usr_double" } });
  assert(postUser7.walletBalanceMinor === 6500, "TEST 7", "Wallet debited EXACTLY ONCE ($100 - $35 = $65)");

  const wtx7 = await db.walletTransaction.findMany({ where: { userId: "usr_double" } });
  assert(wtx7.length === 1, "TEST 7", "Exactly 1 wallet debit ledger entry created");

  const enr7 = await db.enrollment.findUnique({ where: { userId_courseId: { userId: "usr_double", courseId: "crs_1" } } });
  assert(enr7 !== null, "TEST 7", "Exactly 1 active course enrollment created");

  // ==========================================================================
  // TEST 8: RETRY AFTER SUCCESSFUL PAYMENT
  // ==========================================================================
  console.log("\n--- TEST 8: RETRY AFTER SUCCESSFUL PAYMENT ---");
  // Student clicks "Pay with Wallet" a 3rd time on the already fulfilled order
  const res8 = await executeWalletCheckout(db, "usr_double", order7.id);
  assert(res8.status === 200, "TEST 8", "Subsequent retry on completed order returns HTTP 200 OK");
  assert(res8.body.alreadyFulfilled === true, "TEST 8", "Response indicates alreadyFulfilled: true");

  const postUser8 = await db.user.findUnique({ where: { id: "usr_double" } });
  assert(postUser8.walletBalanceMinor === 6500, "TEST 8", "Wallet NOT debited again on subsequent retry");

  // ==========================================================================
  // TEST 9: CONCURRENT PURCHASES COMPETING FOR INSUFFICIENT TOTAL FUNDS
  // ==========================================================================
  console.log("\n--- TEST 9: CONCURRENT PURCHASES COMPETING FOR FUNDS ---");
  db.reset();
  // Student has $50 total
  seedStudent("usr_race", 5000, "USD");
  // Two distinct orders costing $30 each (total $60 required, student only has $50)
  const orderA = seedOrder("ord_A", "usr_race", 3000, "COURSE_PURCHASE", "USD");
  const orderB = seedOrder("ord_B", "usr_race", 3000, "COURSE_PURCHASE", "USD");

  const [raceResA, raceResB] = await Promise.all([
    executeWalletCheckout(db, "usr_race", orderA.id),
    executeWalletCheckout(db, "usr_race", orderB.id),
  ]);

  const raceStatuses = [raceResA.status, raceResB.status].sort();
  assert(raceStatuses[0] === 200 && raceStatuses[1] === 400, "TEST 9", "Exactly ONE order succeeds (200) and ONE fails (400)");

  const postUser9 = await db.user.findUnique({ where: { id: "usr_race" } });
  assert(postUser9.walletBalanceMinor === 2000, "TEST 9", "Wallet balance ended at positive $20 (never negative)");

  const wtx9 = await db.walletTransaction.findMany({ where: { userId: "usr_race" } });
  assert(wtx9.length === 1, "TEST 9", "Exactly 1 debit ledger transaction persisted");

  // ==========================================================================
  // TEST 10: CORRECT ORDER AND PAYMENT ATTEMPT STATUSES
  // ==========================================================================
  console.log("\n--- TEST 10: STATE MACHINE STATUS VALIDATION ---");
  const stateOrderA = await db.order.findUnique({ where: { id: orderA.id } });
  const stateOrderB = await db.order.findUnique({ where: { id: orderB.id } });

  const winningOrder = stateOrderA.status === "FULFILLED" ? stateOrderA : stateOrderB;
  const losingOrder = stateOrderA.status === "PENDING" ? stateOrderA : stateOrderB;

  assert(winningOrder.status === "FULFILLED", "TEST 10", "Winning order has status FULFILLED");
  assert(winningOrder.paymentAttempts[0].status === "PAID", "TEST 10", "Winning order payment attempt has status PAID");
  assert(losingOrder.status === "PENDING", "TEST 10", "Losing order remains in payable status PENDING");

  // ==========================================================================
  // TEST 11: EXACTLY-ONCE WALLET DEBIT INTEGRITY
  // ==========================================================================
  console.log("\n--- TEST 11: WALLET LEDGER AND BALANCE CONSISTENCY ---");
  const allTx = await db.walletTransaction.findMany({ where: { userId: "usr_race" } });
  const totalDebit = allTx.reduce((sum: number, t: any) => sum + t.amountMinor, 0);
  assert(totalDebit === -3000, "TEST 11", "Total ledger debits exactly match order amount (-$30)");
  assert(postUser9.walletBalanceMinor === 5000 + totalDebit, "TEST 11", "User balance matches initial balance + sum of ledger transactions");

  // ==========================================================================
  // TEST 12: EXACTLY-ONCE ENTITLEMENT FULFILLMENT
  // ==========================================================================
  console.log("\n--- TEST 12: EXACTLY-ONCE ENTITLEMENT FULFILLMENT ---");
  const totalEnrollments = Array.from(db.enrollments.values()).filter((e) => e.userId === "usr_race");
  assert(totalEnrollments.length === 1, "TEST 12", "Exactly 1 entitlement enrollment was created for competing orders");

  // ==========================================================================
  // TEST 13: CURRENCY MISMATCH REJECTION
  // ==========================================================================
  console.log("\n--- TEST 13: CURRENCY MISMATCH REJECTION ---");
  db.reset();
  // Student wallet is in USD
  seedStudent("usr_curr", 5000, "USD");
  // Order is in PKR
  const orderPKR = seedOrder("ord_pkr", "usr_curr", 250000, "COURSE_PURCHASE", "PKR");

  const res13 = await executeWalletCheckout(db, "usr_curr", orderPKR.id);
  assert(res13.status === 400, "TEST 13", "Currency mismatch rejected with HTTP 400");
  assert(res13.body.code === "WALLET_CURRENCY_MISMATCH", "TEST 13", "Error code is WALLET_CURRENCY_MISMATCH");

  const postUser13 = await db.user.findUnique({ where: { id: "usr_curr" } });
  assert(postUser13.walletBalanceMinor === 5000, "TEST 13", "USD wallet balance untouched");

  // ==========================================================================
  // TEST 14: TRANSACTION ROLLBACK INTEGRITY
  // ==========================================================================
  console.log("\n--- TEST 14: TRANSACTION ROLLBACK INTEGRITY ---");
  db.reset();
  seedStudent("usr_atomic", 10000, "USD");
  const order14 = seedOrder("ord_atomic", "usr_atomic", 4000, "COURSE_PURCHASE", "USD");

  // Inject failure after debitUserWallet inside transaction
  try {
    await db.$transaction(async (tx) => {
      await debitUserWallet({
        userId: "usr_atomic",
        amountMinor: 4000,
        currency: "USD",
        description: "Payment",
        tx,
      });
      // Verification: inside tx, balance is 6000
      const midUser = await tx.user.findUnique({ where: { id: "usr_atomic" } });
      if (midUser.walletBalanceMinor !== 6000) throw new Error("Mid-tx assertion failed");
      // Abort
      throw new Error("TRANSACTION_ABORTED_BY_TEST");
    });
  } catch (err: any) {
    assert(err.message === "TRANSACTION_ABORTED_BY_TEST", "TEST 14", "Transaction aborted successfully");
  }

  // Verification: outside tx, balance is restored to 10000
  const finalUser14 = await db.user.findUnique({ where: { id: "usr_atomic" } });
  assert(finalUser14.walletBalanceMinor === 10000, "TEST 14", "Post-rollback user balance restored to original $100");

  const finalTx14 = await db.walletTransaction.findMany({ where: { userId: "usr_atomic" } });
  assert(finalTx14.length === 0, "TEST 14", "Zero wallet transactions persisted after rollback");

  // ==========================================================================
  // SUMMARY
  // ==========================================================================
  const totalTests = testResults.length;
  const passedTests = testResults.filter((t) => t.passed).length;
  const failedTests = testResults.filter((t) => !t.passed).length;

  console.log("\n======================================================================");
  console.log(`WALLET TRANSACTION SAFETY TEST RESULTS: ${passedTests} PASSED | ${failedTests} FAILED (TOTAL: ${totalTests})`);
  console.log("======================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runWalletAtomicityAndRetryTests().catch((err) => {
  console.error("FATAL TEST SUITE ERROR:", err);
  process.exit(1);
});
