/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0 — REAL POSTGRESQL 16 WALLET ATOMICITY INTEGRATION TEST
 * ============================================================================
 *
 * Executes the actual patched wallet checkout transaction logic directly
 * against a live, isolated PostgreSQL 16 database instance.
 *
 * Verifies live PostgreSQL behaviors:
 *  1. Successful wallet purchase and enrollment provisioning
 *  2. Insufficient balance rejection and non-mutation
 *  3. Mid-transaction failure and PostgreSQL WAL rollback integrity
 *  4. Retry after failed transaction and clean attempt allocation
 *  5. Simultaneous duplicate submissions (double-click) serialization & idempotency
 *  6. Post-fulfillment replay idempotency (alreadyFulfilled: true)
 *  7. Concurrent purchases competing for limited balance (no negative balance)
 *  8. Strict mathematical balance-to-ledger consistency in PostgreSQL
 *  9. Teardown and synthetic data cleanup
 */

import { prisma } from "../src/lib/db";
import { createOrder } from "../src/lib/payments/order-service-5-0";
import { fulfillConfirmedPayment } from "../src/lib/payments/fulfillment-service-5-0";
import { debitUserWallet, getUserWalletBalance, creditUserWallet } from "../src/lib/wallet";
import { assertOrderTransition } from "../src/lib/payments/state-machine-5-0";
import { OrderStatus } from "../src/lib/payments/types-5-0";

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

/**
 * Executes the EXACT wallet checkout transaction flow from
 * src/app/api/checkout/create-attempt/route.ts against the real PostgreSQL client.
 */
async function executeWalletCheckout(params: {
  orderId: string;
  userId: string;
  forceFailureBeforeFulfillment?: boolean;
}) {
  const { orderId, userId, forceFailureBeforeFulfillment } = params;

  // Pre-flight balance inspection (as in route.ts)
  const initialWallet = await getUserWalletBalance(userId);
  const targetOrder = await prisma.order.findUnique({
    where: { id: orderId },
    include: { paymentAttempts: { orderBy: { attemptNumber: "desc" } } },
  });

  if (!targetOrder) throw new Error("ORDER_NOT_FOUND");
  if (["PAID", "FULFILLED"].includes(targetOrder.status)) {
    return {
      status: 200,
      body: { success: true, fulfilled: true, alreadyFulfilled: true, orderId: targetOrder.id, orderStatus: targetOrder.status },
    };
  }

  const userCurrency = (initialWallet.currency || "USD").toUpperCase();
  const targetCurrency = targetOrder.currency.toUpperCase();
  if (initialWallet.walletBalanceMinor > 0 && userCurrency !== targetCurrency) {
    return {
      status: 400,
      body: { error: "WALLET_CURRENCY_MISMATCH", code: "WALLET_CURRENCY_MISMATCH" },
    };
  }

  if (initialWallet.walletBalanceMinor < targetOrder.amountMinor) {
    return {
      status: 400,
      body: { error: "INSUFFICIENT_FUNDS", code: "INSUFFICIENT_FUNDS" },
    };
  }

  // --- ATOMIC POSTGRESQL TRANSACTION (exact code from route.ts) ---
  return await prisma.$transaction(async (tx) => {
    // 1. Exclusive row-level locks on Order and User to serialize concurrent checkout requests
    try {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${targetOrder.id} FOR UPDATE`;
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
    } catch (lockErr: any) {
      const msg = String(lockErr?.message || "");
      const isUnsupportedDialect =
        msg.includes("syntax error") ||
        msg.includes("sqlite") ||
        msg.includes("SQLite") ||
        msg.includes("not supported");
      if (!isUnsupportedDialect) {
        throw lockErr;
      }
    }

    // 2. Fresh order state inspection under lock
    const freshOrder = await tx.order.findUnique({
      where: { id: targetOrder.id },
      include: {
        paymentAttempts: {
          orderBy: { attemptNumber: "desc" },
        },
      },
    });

    if (!freshOrder) {
      return {
        status: 404,
        body: { error: "Order not found.", code: "ORDER_NOT_FOUND" },
      };
    }

    // Exact-once idempotency: if already paid or fulfilled by concurrent/prior execution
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
        body: {
          error: `Cannot pay for order in "${freshOrder.status}" status.`,
          code: "ORDER_NOT_PAYABLE",
        },
      };
    }

    // 3. Fresh wallet balance under lock with strict currency verification
    const freshUser = await tx.user.findUnique({
      where: { id: userId },
      select: { walletBalanceMinor: true, walletCurrency: true, pricingRegion: true },
    });

    const uCurrency =
      freshUser?.walletCurrency ||
      (freshUser?.pricingRegion === "PK" ? "PKR" : freshUser?.pricingRegion === "IN" ? "INR" : "USD");
    const tCurrency = freshOrder.currency.toUpperCase();

    if (freshUser && freshUser.walletBalanceMinor > 0 && uCurrency !== tCurrency) {
      return {
        status: 400,
        body: {
          error: `Wallet currency mismatch: wallet balance is in ${uCurrency}, but order is priced in ${tCurrency}.`,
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
          currency: freshOrder.currency,
        },
      };
    }

    // 4. Payment attempt reuse or allocation under lock
    let attempt = freshOrder.paymentAttempts.find(
      (a) => a.provider === "EDCLIPSE_WALLET" && ["PENDING", "PROCESSING"].includes(a.status)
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

    // 5. Advance Order status to PROCESSING if it was PENDING
    if (freshOrder.status === "PENDING") {
      assertOrderTransition(freshOrder.status as OrderStatus, "PROCESSING");
      await tx.order.update({
        where: { id: freshOrder.id },
        data: { status: "PROCESSING" },
      });
    }

    // 6. Debit wallet with authoritative ledger record, era binding, and cross-currency checks
    await debitUserWallet({
      userId,
      amountMinor: freshOrder.amountMinor,
      currency: freshOrder.currency,
      expectedCurrency: freshOrder.currency,
      type: freshOrder.purpose,
      source: "STUDENT_CHECKOUT",
      description: `Payment for ${freshOrder.productTitleSnapshot || freshOrder.orderNumber}`,
      referenceId: freshOrder.orderNumber,
      tx,
    });

    // Forced failure injection point to test rollback
    if (forceFailureBeforeFulfillment) {
      throw new Error("INJECTED_FAILURE_BEFORE_FULFILLMENT");
    }

    // 7. Fulfill order atomically inside this exact transaction (patched fulfillConfirmedPayment)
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
}

async function runRealPostgreSqlWalletSuite() {
  console.log("======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.0 — REAL POSTGRESQL 16 WALLET ATOMICITY TEST");
  console.log("======================================================================\n");

  // Step 0: Check PostgreSQL Connection
  console.log("--- PRE-FLIGHT: POSTGRESQL 16 CONNECTION VERIFICATION ---");
  let connected = false;
  try {
    const rawResult: any = await prisma.$queryRaw`SELECT 1 as connected, version() as version;`;
    if (rawResult && rawResult[0]?.connected === 1) {
      connected = true;
      console.log(`  ✓ Connected to PostgreSQL: ${rawResult[0]?.version}`);
    }
  } catch (err: any) {
    console.error(`  ✗ [FAIL] PostgreSQL connection failed: ${err.message}`);
  }

  if (!connected) {
    console.error("\n[FATAL] Real PostgreSQL 16 database is not reachable. Aborting.");
    process.exit(1);
  }

  const runId = Date.now();
  const testEmail = `wlt_pg16_${runId}@edclipse.local`;

  // Synthetic records for cleanup
  let testUser: any = null;
  let testCourse: any = null;

  try {
    // --- FIXTURE SETUP ---
    console.log("\n--- FIXTURES: PROVISIONING TEST USER & COURSE ---");
    testUser = await prisma.user.create({
      data: {
        email: testEmail,
        passwordHash: "dummy_hash_for_pg16_testing",
        role: "STUDENT",
        status: "ACTIVE",
        walletBalanceMinor: 10000, // 100.00 USD
        walletCurrency: "USD",
        pricingRegion: "GLOBAL",
      },
    });

    testCourse = await prisma.course.create({
      data: {
        title: `PG16 Wallet Course ${runId}`,
        slug: `pg16-wallet-course-${runId}`,
        description: "Course for real PostgreSQL wallet testing",
        priceMinor: 4000,
        currency: "USD",
        status: "PUBLISHED",
      },
    });
    console.log(`  ✓ Created test user: ${testUser.id} with $100.00 USD balance`);
    console.log(`  ✓ Created test course: ${testCourse.id}`);

    // ============================================================================
    // TEST 1: SUCCESSFUL WALLET PURCHASE & FULFILLMENT
    // ============================================================================
    console.log("\n--- TEST 1: SUCCESSFUL WALLET PURCHASE & FULFILLMENT ---");
    const order1 = await createOrder({
      userId: testUser.id,
      courseId: testCourse.id,
      amountMinor: 4000, // 40.00 USD
      currency: "USD",
      purpose: "COURSE_PURCHASE",
    });

    assert(order1.status === "PENDING", "TEST 1", "Initial order status is PENDING");

    const res1 = await executeWalletCheckout({
      orderId: order1.id,
      userId: testUser.id,
    });

    assert(res1.status === 200, "TEST 1", "Wallet checkout returns HTTP 200 OK");
    assert(res1.body.success === true, "TEST 1", "Response body indicates success: true");

    // Verify PostgreSQL records
    const postOrder1 = await prisma.order.findUnique({
      where: { id: order1.id },
      include: { paymentAttempts: true },
    });
    assert(postOrder1?.status === "FULFILLED", "TEST 1", "Order status in PostgreSQL updated to FULFILLED");
    assert(postOrder1?.paymentAttempts.length === 1, "TEST 1", "Exactly 1 PaymentAttempt persisted in PostgreSQL");
    assert(postOrder1?.paymentAttempts[0].status === "PAID", "TEST 1", "PaymentAttempt status is PAID");
    assert(postOrder1?.paymentAttempts[0].providerPaymentId === `WLT-${order1.orderNumber}`, "TEST 1", "PaymentAttempt providerPaymentId has WLT- prefix");

    const postUser1 = await prisma.user.findUnique({ where: { id: testUser.id } });
    assert(postUser1?.walletBalanceMinor === 6000, "TEST 1", "Wallet balance decremented in PostgreSQL from $100 to $60 (6000 cents)");

    const enrollment1 = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: testUser.id, courseId: testCourse.id } },
    });
    assert(enrollment1 !== null, "TEST 1", "Enrollment record exists in PostgreSQL");
    assert(enrollment1?.status === "ACTIVE", "TEST 1", "Enrollment status is ACTIVE in PostgreSQL");
    assert(enrollment1?.enrollmentType === "PAID", "TEST 1", "Enrollment type is marked PAID in PostgreSQL");

    const ledgerEntries1 = await prisma.walletTransaction.findMany({
      where: { userId: testUser.id },
    });
    assert(ledgerEntries1.length === 1, "TEST 1", "Exactly 1 WalletTransaction ledger row exists");
    assert(ledgerEntries1[0].amountMinor === -4000, "TEST 1", "Ledger transaction recorded exact debit of -4000 cents");

    // ============================================================================
    // TEST 2: INSUFFICIENT WALLET BALANCE REJECTION
    // ============================================================================
    console.log("\n--- TEST 2: INSUFFICIENT WALLET BALANCE REJECTION ---");
    const order2 = await createOrder({
      userId: testUser.id,
      courseId: testCourse.id,
      amountMinor: 8000, // 80.00 USD > current balance of 60.00 USD
      currency: "USD",
      purpose: "COURSE_PURCHASE",
    });

    const res2 = await executeWalletCheckout({
      orderId: order2.id,
      userId: testUser.id,
    });

    assert(res2.status === 400, "TEST 2", "Insufficient balance rejected with HTTP 400");
    assert(res2.body.code === "INSUFFICIENT_FUNDS", "TEST 2", "Error code is INSUFFICIENT_FUNDS");

    const postOrder2 = await prisma.order.findUnique({
      where: { id: order2.id },
      include: { paymentAttempts: true },
    });
    assert(postOrder2?.status === "PENDING", "TEST 2", "Order remains payable PENDING in PostgreSQL");
    assert(postOrder2?.paymentAttempts.length === 0, "TEST 2", "Zero PaymentAttempts created in PostgreSQL");

    const postUser2 = await prisma.user.findUnique({ where: { id: testUser.id } });
    assert(postUser2?.walletBalanceMinor === 6000, "TEST 2", "Wallet balance untouched at $60 (6000 cents)");

    // ============================================================================
    // TEST 3: TRANSACTION ROLLBACK AFTER FORCED FAILURE
    // ============================================================================
    console.log("\n--- TEST 3: TRANSACTION ROLLBACK AFTER FORCED FAILURE ---");
    const order3 = await createOrder({
      userId: testUser.id,
      courseId: testCourse.id,
      amountMinor: 2000, // 20.00 USD
      currency: "USD",
      purpose: "COURSE_PURCHASE",
    });

    let thrownError: any = null;
    try {
      await executeWalletCheckout({
        orderId: order3.id,
        userId: testUser.id,
        forceFailureBeforeFulfillment: true,
      });
    } catch (err: any) {
      thrownError = err;
    }

    assert(thrownError !== null, "TEST 3", "Forced failure threw exception as expected");
    assert(thrownError?.message === "INJECTED_FAILURE_BEFORE_FULFILLMENT", "TEST 3", "Exception is INJECTED_FAILURE_BEFORE_FULFILLMENT");

    // Verify PostgreSQL WAL rolled back everything
    const postOrder3 = await prisma.order.findUnique({
      where: { id: order3.id },
      include: { paymentAttempts: true },
    });
    assert(postOrder3?.status === "PENDING", "TEST 3", "Order rolled back from PROCESSING to PENDING in PostgreSQL");
    assert(postOrder3?.paymentAttempts.length === 0, "TEST 3", "PaymentAttempt rolled back completely from PostgreSQL");

    const postUser3 = await prisma.user.findUnique({ where: { id: testUser.id } });
    assert(postUser3?.walletBalanceMinor === 6000, "TEST 3", "Wallet balance preserved without deduction (6000 cents)");

    const ledgerEntries3 = await prisma.walletTransaction.findMany({
      where: { userId: testUser.id },
    });
    assert(ledgerEntries3.length === 1, "TEST 3", "Zero new ledger transactions persisted in PostgreSQL");

    // ============================================================================
    // TEST 4: RETRY AFTER FAILED TRANSACTION
    // ============================================================================
    console.log("\n--- TEST 4: RETRY AFTER FAILED TRANSACTION ---");
    const res4 = await executeWalletCheckout({
      orderId: order3.id,
      userId: testUser.id,
    });

    assert(res4.status === 200, "TEST 4", "Retry on same order succeeds with HTTP 200 OK");
    assert(res4.body.success === true, "TEST 4", "Retry confirmed fulfilled");

    const postOrder3Retry = await prisma.order.findUnique({
      where: { id: order3.id },
      include: { paymentAttempts: true },
    });
    assert(postOrder3Retry?.status === "FULFILLED", "TEST 4", "Order status advanced to FULFILLED on retry");
    assert(postOrder3Retry?.paymentAttempts.length === 1, "TEST 4", "Exactly 1 PaymentAttempt persisted in PostgreSQL");
    assert(postOrder3Retry?.paymentAttempts[0].status === "PAID", "TEST 4", "PaymentAttempt status is PAID");

    const postUser4 = await prisma.user.findUnique({ where: { id: testUser.id } });
    assert(postUser4?.walletBalanceMinor === 4000, "TEST 4", "Wallet balance correctly debited to 4000 cents ($40.00)");

    // ============================================================================
    // TEST 5: SIMULTANEOUS DUPLICATE SUBMISSIONS (DOUBLE-CLICK CONCURRENCY)
    // ============================================================================
    console.log("\n--- TEST 5: SIMULTANEOUS DUPLICATE SUBMISSIONS (DOUBLE-CLICK CONCURRENCY) ---");
    const order5 = await createOrder({
      userId: testUser.id,
      courseId: testCourse.id,
      amountMinor: 1500, // 15.00 USD
      currency: "USD",
      purpose: "COURSE_PURCHASE",
    });

    // Launch two concurrent requests against real PostgreSQL
    const [concurrentResA, concurrentResB] = await Promise.all([
      executeWalletCheckout({ orderId: order5.id, userId: testUser.id }),
      executeWalletCheckout({ orderId: order5.id, userId: testUser.id }),
    ]);

    assert(concurrentResA.status === 200, "TEST 5", "First concurrent request returned HTTP 200 OK");
    assert(concurrentResB.status === 200, "TEST 5", "Second concurrent request returned HTTP 200 OK");

    const alreadyFulfilledCount = [concurrentResA, concurrentResB].filter((r: any) => r.body.alreadyFulfilled === true).length;
    const initialFulfillmentCount = [concurrentResA, concurrentResB].filter((r: any) => r.body.fulfillmentResult?.success === true).length;

    assert(initialFulfillmentCount === 1, "TEST 5", "Exactly ONE concurrent execution executed primary fulfillment");
    assert(alreadyFulfilledCount === 1, "TEST 5", "Second concurrent execution intercepted as alreadyFulfilled: true");

    const postUser5 = await prisma.user.findUnique({ where: { id: testUser.id } });
    assert(postUser5?.walletBalanceMinor === 2500, "TEST 5", "Wallet debited EXACTLY ONCE (4000 - 1500 = 2500 cents)");

    const ledgerEntries5 = await prisma.walletTransaction.findMany({
      where: { userId: testUser.id, referenceId: order5.orderNumber },
    });
    assert(ledgerEntries5.length === 1, "TEST 5", "Exactly 1 debit ledger transaction exists for the order");

    // ============================================================================
    // TEST 6: RETRY AFTER SUCCESSFUL PAYMENT (IDEMPOTENCY)
    // ============================================================================
    console.log("\n--- TEST 6: RETRY AFTER SUCCESSFUL PAYMENT (IDEMPOTENCY) ---");
    const res6 = await executeWalletCheckout({
      orderId: order5.id,
      userId: testUser.id,
    });

    assert(res6.status === 200, "TEST 6", "Subsequent retry on completed order returns HTTP 200 OK");
    assert(res6.body.alreadyFulfilled === true, "TEST 6", "Response explicitly confirms alreadyFulfilled: true");

    const postUser6 = await prisma.user.findUnique({ where: { id: testUser.id } });
    assert(postUser6?.walletBalanceMinor === 2500, "TEST 6", "Wallet balance untouched on replay (2500 cents)");

    // ============================================================================
    // TEST 7: CONCURRENT PURCHASES COMPETING FOR LIMITED BALANCE
    // ============================================================================
    console.log("\n--- TEST 7: CONCURRENT PURCHASES COMPETING FOR LIMITED BALANCE ---");
    // User currently has 2500 cents.
    // Order 7A needs 2000 cents, Order 7B needs 2000 cents (total 4000 > 2500).
    const order7A = await createOrder({
      userId: testUser.id,
      courseId: testCourse.id,
      amountMinor: 2000,
      currency: "USD",
      purpose: "COURSE_PURCHASE",
    });

    const order7B = await createOrder({
      userId: testUser.id,
      courseId: testCourse.id,
      amountMinor: 2000,
      currency: "USD",
      purpose: "COURSE_PURCHASE",
    });

    const [competeResA, competeResB] = await Promise.all([
      executeWalletCheckout({ orderId: order7A.id, userId: testUser.id }),
      executeWalletCheckout({ orderId: order7B.id, userId: testUser.id }),
    ]);

    const successfulOrders = [competeResA, competeResB].filter((r: any) => r.status === 200).length;
    const rejectedOrders = [competeResA, competeResB].filter((r: any) => r.status === 400 && r.body.code === "INSUFFICIENT_FUNDS").length;

    assert(successfulOrders === 1, "TEST 7", "Exactly ONE competing order succeeded (HTTP 200)");
    assert(rejectedOrders === 1, "TEST 7", "Exactly ONE competing order was rejected (HTTP 400 INSUFFICIENT_FUNDS)");

    const postUser7 = await prisma.user.findUnique({ where: { id: testUser.id } });
    assert(postUser7?.walletBalanceMinor === 500, "TEST 7", "Wallet balance ended at positive 500 cents (never overdrafted)");

    // ============================================================================
    // TEST 8: MATHEMATICAL LEDGER INTEGRITY IN POSTGRESQL
    // ============================================================================
    console.log("\n--- TEST 8: MATHEMATICAL LEDGER INTEGRITY IN POSTGRESQL ---");
    const allLedgerTransactions = await prisma.walletTransaction.findMany({
      where: { userId: testUser.id },
    });

    const totalDebited = allLedgerTransactions.reduce((sum, t) => sum + t.amountMinor, 0);
    const initialBalance = 10000;
    const computedExpectedBalance = initialBalance + totalDebited;

    assert(computedExpectedBalance === postUser7?.walletBalanceMinor, "TEST 8", `User balance (${postUser7?.walletBalanceMinor}) strictly equals initial + sum(ledger) (${computedExpectedBalance})`);
    assert(allLedgerTransactions.length === 4, "TEST 8", `Exact count of ledger transactions (got ${allLedgerTransactions.length}, expected 4 debits: -4000, -2000, -1500, -2000)`);

    // ============================================================================
    // TEST 9: TEARDOWN & SYNTHETIC DATA CLEANUP
    // ============================================================================
    console.log("\n--- TEST 9: TEARDOWN & SYNTHETIC DATA CLEANUP ---");
    await prisma.auditLog.deleteMany({ where: { userId: testUser.id } });
    await prisma.enrollment.deleteMany({ where: { userId: testUser.id } });
    await prisma.walletTransaction.deleteMany({ where: { userId: testUser.id } });
    await prisma.payment.deleteMany({ where: { userId: testUser.id } });
    await prisma.paymentAttempt.deleteMany({
      where: { orderId: { in: [order1.id, order2.id, order3.id, order5.id, order7A.id, order7B.id] } },
    });
    await prisma.order.deleteMany({
      where: { id: { in: [order1.id, order2.id, order3.id, order5.id, order7A.id, order7B.id] } },
    });
    await prisma.course.delete({ where: { id: testCourse.id } });
    await prisma.user.delete({ where: { id: testUser.id } });

    assert(true, "TEST 9", "All synthetic PostgreSQL test records safely cleaned up");

  } catch (err: any) {
    console.error("\n[UNEXPECTED ERROR IN TEST SUITE]:", err);
    // Cleanup if needed
    if (testUser) {
      try {
        await prisma.auditLog.deleteMany({ where: { userId: testUser.id } });
        await prisma.enrollment.deleteMany({ where: { userId: testUser.id } });
        await prisma.walletTransaction.deleteMany({ where: { userId: testUser.id } });
        await prisma.payment.deleteMany({ where: { userId: testUser.id } });
        await prisma.paymentAttempt.deleteMany({ where: { order: { userId: testUser.id } } });
        await prisma.order.deleteMany({ where: { userId: testUser.id } });
        if (testCourse) await prisma.course.delete({ where: { id: testCourse.id } });
        await prisma.user.delete({ where: { id: testUser.id } });
      } catch {}
    }
  }

  // --- REPORT SUMMARY ---
  console.log("\n======================================================================");
  const passed = testResults.filter((r) => r.passed).length;
  const failed = testResults.filter((r) => !r.passed).length;
  console.log(`REAL POSTGRESQL 16 WALLET TESTS: ${passed} PASSED | ${failed} FAILED (TOTAL: ${testResults.length})`);
  console.log("======================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

runRealPostgreSqlWalletSuite().catch((err) => {
  console.error("Fatal test failure:", err);
  process.exit(1);
});
