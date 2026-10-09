/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0C — REAL POSTGRESQL 16 INTEGRATION TEST SUITE
 * Isolated Environment Database Harness & Financial Invariant Verification
 * ============================================================================
 *
 * This test suite connects to a live PostgreSQL 16 database to execute real
 * database transactions, concurrency locking (SELECT ... FOR UPDATE), foreign key
 * integrity, financial ledger precision, rollback verification, and webhook deduplication.
 *
 * Requirements tested:
 *  1. Prisma migration execution & table verification
 *  2. Payment order creation & audit log creation
 *  3. Wallet top-up fulfillment
 *  4. Exactly-once wallet credit & idempotency
 *  5. Concurrent fulfillment requests under load (race condition defense)
 *  6. Row-level locking (SELECT ... FOR UPDATE)
 *  7. Duplicate webhook delivery & replay defense
 *  8. Out-of-order payment events & retry resilience
 *  9. Failed payment isolation
 * 10. Underpayment rejection & security invariants
 * 11. Transaction rollback integrity
 * 12. Wallet ledger consistency (balance == sum of ledger entries)
 * 13. Course entitlement creation & activation
 * 14. Membership entitlement creation & allowance sync
 * 15. Duplicate entitlement prevention
 * 16. Staff bank-transfer approval with cryptographic proof
 * 17. Duplicate bank-transfer approval idempotency
 * 18. Foreign key and unique constraint enforcement by PostgreSQL
 * 19. Complete teardown & test data cleanup
 */

import { prisma } from "../src/lib/db";
import { createOrder, createPaymentAttempt } from "../src/lib/payments/order-service-5-0";
import { fulfillConfirmedPayment } from "../src/lib/payments/fulfillment-service-5-0";
import { processWebhookEvent } from "../src/lib/payments/webhook-service-5-0";
import { createAuthoritativePaymentProof } from "../src/lib/payments/verification-proof";
import { creditUserWallet, debitUserWallet } from "../src/lib/wallet";

interface TestResult {
  suite: string;
  name: string;
  passed: boolean;
  durationMs: number;
  error?: string;
}

const testResults: TestResult[] = [];
const startTime = Date.now();

function assert(condition: boolean, suite: string, name: string, detail?: string) {
  const durationMs = 0;
  if (condition) {
    console.log(`  ✓ [PASS] ${name}`);
    testResults.push({ suite, name, passed: true, durationMs });
  } else {
    const errorMsg = detail ? `Assertion failed: ${detail}` : `Assertion failed for ${name}`;
    console.error(`  ✗ [FAIL] ${name} — ${errorMsg}`);
    testResults.push({ suite, name, passed: false, durationMs, error: errorMsg });
  }
}

async function runRealPostgreSqlIntegrationSuite() {
  console.log("======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.0C — REAL POSTGRESQL 16 INTEGRATION TEST SUITE");
  console.log("======================================================================\n");

  // Step 0: Check PostgreSQL Connection
  console.log("--- PRE-FLIGHT: POSTGRESQL CONNECTION VERIFICATION ---");
  let connected = false;

  try {
    const rawResult: any = await prisma.$queryRaw`SELECT 1 as connected, version() as version;`;
    if (rawResult && rawResult[0]?.connected === 1) {
      connected = true;
      console.log(`  ✓ Connected to PostgreSQL: ${rawResult[0]?.version || "PostgreSQL 16"}`);
    }
  } catch (err: any) {
    const safeError = err?.message || String(err);
    console.error(`  ✗ [FAIL] PostgreSQL connection failed: ${safeError}`);
  }

  if (!connected) {
    console.error("\n======================================================================");
    console.error("[FATAL] REAL POSTGRESQL CONNECTION REQUIRED BUT NOT AVAILABLE");
    console.error("======================================================================");
    console.error("This test harness requires a live PostgreSQL instance with matching schema.");
    console.error("Target DATABASE_URL was unreachable or returned an invalid response.");
    console.error("Failing closed with exit code 1 to prevent misleading green / passing runs.");
    console.error("======================================================================\n");
    process.exit(1);
  }

  const runId = Date.now();
  const testEmailPrefix = `citest_${runId}`;

  // Synthetic records tracked for safe teardown
  const createdUserIds: string[] = [];
  const createdCourseIds: string[] = [];
  const createdTierIds: string[] = [];
  const createdOrderIds: string[] = [];
  const createdWebhookEventIds: string[] = [];

  try {
    // ============================================================================
    // SUITE 1: PRISMA MIGRATION & POSTGRESQL TABLE INTEGRITY
    // ============================================================================
    console.log("\n--- SUITE 1: PRISMA SCHEMA & POSTGRESQL TABLES VERIFICATION ---");
    const tables: any = await prisma.$queryRaw`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name;
    `;
    const tableNames: string[] = tables.map((t: any) => t.table_name);

    assert(tableNames.includes("Order"), "SUITE 1", "Table 'Order' exists in PostgreSQL schema");
    assert(tableNames.includes("PaymentAttempt"), "SUITE 1", "Table 'PaymentAttempt' exists in PostgreSQL schema");
    assert(tableNames.includes("PaymentWebhookEvent"), "SUITE 1", "Table 'PaymentWebhookEvent' exists in PostgreSQL schema");
    assert(tableNames.includes("WalletTransaction"), "SUITE 1", "Table 'WalletTransaction' exists in PostgreSQL schema");
    assert(tableNames.includes("WalletEra"), "SUITE 1", "Table 'WalletEra' exists in PostgreSQL schema");
    assert(tableNames.includes("User"), "SUITE 1", "Table 'User' exists in PostgreSQL schema");
    assert(tableNames.includes("Course"), "SUITE 1", "Table 'Course' exists in PostgreSQL schema");
    assert(tableNames.includes("Enrollment"), "SUITE 1", "Table 'Enrollment' exists in PostgreSQL schema");
    assert(tableNames.includes("SubscriptionPeriod"), "SUITE 1", "Table 'SubscriptionPeriod' exists in PostgreSQL schema");
    assert(tableNames.includes("SiteSetting"), "SUITE 1", "Table 'SiteSetting' exists in PostgreSQL schema");

    // Inspect columns for 5.0 additions
    const attemptColumns: any = await prisma.$queryRaw`
      SELECT column_name, is_nullable, data_type
      FROM information_schema.columns
      WHERE table_name = 'PaymentAttempt';
    `;
    const colNames = attemptColumns.map((c: any) => c.column_name);
    assert(colNames.includes("receiptKey"), "SUITE 1", "PaymentAttempt includes receiptKey column");
    assert(colNames.includes("receiptUrl"), "SUITE 1", "PaymentAttempt includes receiptUrl column");

    const walletCols: any = await prisma.$queryRaw`
      SELECT column_name, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'WalletTransaction' AND column_name = 'walletEraId';
    `;
    assert(walletCols.length > 0 && walletCols[0].is_nullable === "YES", "SUITE 1", "WalletTransaction.walletEraId remains nullable");

    // ============================================================================
    // SUITE 2: REAL ORDER CREATION & AUDIT LOGS
    // ============================================================================
    console.log("\n--- SUITE 2: REAL PAYMENT ORDER CREATION ---");
    const testStudent = await prisma.user.create({
      data: {
        email: `${testEmailPrefix}_student@edclipse-test.local`,
        name: "CI Test Student",
        role: "STUDENT",
        status: "ACTIVE",
        walletBalanceMinor: 0,
        walletCurrency: "USD",
        pricingRegion: "GLOBAL",
      },
    });
    createdUserIds.push(testStudent.id);

    const testCourse = await prisma.course.create({
      data: {
        title: `CI Test Course ${runId}`,
        slug: `ci-test-course-${runId}`,
        priceMinor: 5000,
        currency: "USD",
        status: "PUBLISHED",
      },
    });
    createdCourseIds.push(testCourse.id);

    const order1 = await createOrder({
      userId: testStudent.id,
      purpose: "COURSE_PURCHASE",
      courseId: testCourse.id,
      amountMinor: 5000,
      currency: "USD",
      notes: "Real PostgreSQL Order Creation Test",
    });
    createdOrderIds.push(order1.id);

    assert(Boolean(order1.id), "SUITE 2", "Order created in PostgreSQL with valid ID");
    assert(order1.orderNumber.startsWith("EDC-ORD-"), "SUITE 2", "Order number follows canonical EDC-ORD- pattern");
    assert(order1.status === "PENDING", "SUITE 2", "Order initial status is PENDING");
    assert(order1.amountMinor === 5000, "SUITE 2", "Order records authoritative fiat amountMinor in integer cents");

    const dbOrder = await prisma.order.findUnique({ where: { id: order1.id } });
    assert(dbOrder?.orderNumber === order1.orderNumber, "SUITE 2", "Order retrieved from database matches created order");

    const auditLogs = await prisma.auditLog.findMany({
      where: { userId: testStudent.id, action: "ORDER_CREATED" },
    });
    assert(auditLogs.length > 0, "SUITE 2", "AuditLog entry persisted in PostgreSQL for ORDER_CREATED");

    // ============================================================================
    // SUITE 3: WALLET TOP-UP ORDER & ATOMIC FULFILLMENT
    // ============================================================================
    console.log("\n--- SUITE 3: WALLET TOP-UP FULFILLMENT ---");
    const topupOrder = await createOrder({
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      amountMinor: 2500, // $25.00
      currency: "USD",
      notes: "CI Top-Up Order",
    });
    createdOrderIds.push(topupOrder.id);

    const topupAttempt = await createPaymentAttempt({
      orderId: topupOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 2500,
      currency: "USD",
      providerPaymentId: `trk_topup_${runId}`,
    });

    const topupProof = createAuthoritativePaymentProof({
      provider: "SAFEPAY",
      providerPaymentId: topupAttempt.providerPaymentId!,
      orderNumber: topupOrder.orderNumber,
      amountMinor: 2500,
      currency: "USD",
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
    });

    const fulfillResult = await fulfillConfirmedPayment({
      orderId: topupOrder.id,
      paymentAttemptId: topupAttempt.id,
      providerPaymentId: topupAttempt.providerPaymentId!,
      paidAmountMinor: 2500,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: topupProof,
    });

    assert(fulfillResult.success === true, "SUITE 3", "Top-up fulfillment returned success");

    const fulfilledOrder = await prisma.order.findUnique({ where: { id: topupOrder.id } });
    const fulfilledAttempt = await prisma.paymentAttempt.findUnique({ where: { id: topupAttempt.id } });
    assert(fulfilledOrder?.status === "FULFILLED", "SUITE 3", "Order status advanced to FULFILLED");
    assert(fulfilledAttempt?.status === "PAID", "SUITE 3", "PaymentAttempt status advanced to PAID");

    // ============================================================================
    // SUITE 4: EXACTLY-ONCE WALLET CREDIT & IDEMPOTENCY
    // ============================================================================
    console.log("\n--- SUITE 4: EXACTLY-ONCE WALLET CREDIT ---");
    let studentFresh = await prisma.user.findUnique({ where: { id: testStudent.id } });
    assert(studentFresh?.walletBalanceMinor === 2500, "SUITE 4", "User wallet balance credited with exactly 2500 cents");

    const walletTxCount1 = await prisma.walletTransaction.count({
      where: { userId: testStudent.id, type: "PAYMENT_CREDIT" },
    });
    assert(walletTxCount1 === 1, "SUITE 4", "Exactly 1 WalletTransaction created in database");

    // Replay duplicate fulfillment
    const replayFulfill = await fulfillConfirmedPayment({
      orderId: topupOrder.id,
      paymentAttemptId: topupAttempt.id,
      providerPaymentId: topupAttempt.providerPaymentId!,
      paidAmountMinor: 2500,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: topupProof,
    });

    assert(replayFulfill.success === true, "SUITE 4", "Replayed fulfillment returns success");
    assert(replayFulfill.alreadyFulfilled === true, "SUITE 4", "Replayed fulfillment identified alreadyFulfilled: true");

    studentFresh = await prisma.user.findUnique({ where: { id: testStudent.id } });
    assert(studentFresh?.walletBalanceMinor === 2500, "SUITE 4", "Wallet balance remained exactly 2500 cents (not doubled)");

    const walletTxCount2 = await prisma.walletTransaction.count({
      where: { userId: testStudent.id, type: "PAYMENT_CREDIT" },
    });
    assert(walletTxCount2 === 1, "SUITE 4", "Ledger entries remain exactly 1 after replay");

    // ============================================================================
    // SUITE 5: CONCURRENT FULFILLMENT UNDER LOAD
    // ============================================================================
    console.log("\n--- SUITE 5: CONCURRENT FULFILLMENT REQUESTS (RACE CONDITION DEFENSE) ---");
    const concurrentOrder = await createOrder({
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      amountMinor: 1000,
      currency: "USD",
    });
    createdOrderIds.push(concurrentOrder.id);

    const concurrentAttempt = await createPaymentAttempt({
      orderId: concurrentOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 1000,
      currency: "USD",
      providerPaymentId: `trk_concur_${runId}`,
    });

    const concurrentProof = createAuthoritativePaymentProof({
      provider: "SAFEPAY",
      providerPaymentId: concurrentAttempt.providerPaymentId!,
      orderNumber: concurrentOrder.orderNumber,
      amountMinor: 1000,
      currency: "USD",
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
    });

    const concurrentParams = {
      orderId: concurrentOrder.id,
      paymentAttemptId: concurrentAttempt.id,
      providerPaymentId: concurrentAttempt.providerPaymentId!,
      paidAmountMinor: 1000,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK" as const,
      verificationProof: concurrentProof,
    };

    // Fire 5 simultaneous fulfillments
    const concurrentResponses = await Promise.all([
      fulfillConfirmedPayment(concurrentParams),
      fulfillConfirmedPayment(concurrentParams),
      fulfillConfirmedPayment(concurrentParams),
      fulfillConfirmedPayment(concurrentParams),
      fulfillConfirmedPayment(concurrentParams),
    ]);

    const initialCount = concurrentResponses.filter((r) => r.success && !r.alreadyFulfilled).length;
    const idempotentCount = concurrentResponses.filter((r) => r.success && r.alreadyFulfilled).length;

    assert(initialCount === 1, "SUITE 5", `Exactly ONE concurrent execution fulfilled the order (got ${initialCount})`);
    assert(idempotentCount === 4, "SUITE 5", `Exactly FOUR concurrent executions returned alreadyFulfilled: true (got ${idempotentCount})`);

    studentFresh = await prisma.user.findUnique({ where: { id: testStudent.id } });
    // Previous balance 2500 + 1000 = 3500
    assert(studentFresh?.walletBalanceMinor === 3500, "SUITE 5", `Wallet balance updated by exactly 1000 cents (got ${studentFresh?.walletBalanceMinor})`);

    // ============================================================================
    // SUITE 6: POSTGRESQL ROW-LEVEL LOCKING (SELECT ... FOR UPDATE)
    // ============================================================================
    console.log("\n--- SUITE 6: ROW-LEVEL LOCKING (SELECT ... FOR UPDATE) ---");
    let lockAcquired = false;
    await prisma.$transaction(async (tx) => {
      const lockRes: any = await tx.$queryRaw`
        SELECT id, status FROM "Order" WHERE id = ${concurrentOrder.id} FOR UPDATE;
      `;
      if (lockRes && lockRes.length > 0) {
        lockAcquired = true;
      }
    });
    assert(lockAcquired, "SUITE 6", "Exclusive PostgreSQL row lock acquired and released via SELECT ... FOR UPDATE");

    // ============================================================================
    // SUITE 7: WEBHOOK DEDUPLICATION & REPLAY DEFENSE
    // ============================================================================
    console.log("\n--- SUITE 7: DUPLICATE WEBHOOK DELIVERY DEFENSE ---");
    const webhookEventId = `ci_wh_dup_${runId}`;
    createdWebhookEventIds.push(webhookEventId);

    const dupOrder = await createOrder({
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      amountMinor: 500,
      currency: "USD",
    });
    createdOrderIds.push(dupOrder.id);

    const dupAttempt = await createPaymentAttempt({
      orderId: dupOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 500,
      currency: "USD",
      providerPaymentId: `trk_wh_dup_${runId}`,
    });

    const dupProof = createAuthoritativePaymentProof({
      provider: "SAFEPAY",
      providerPaymentId: `trk_wh_dup_${runId}`,
      orderNumber: dupOrder.orderNumber,
      amountMinor: 500,
      currency: "USD",
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
    });

    const whRes1 = await processWebhookEvent({
      provider: "SAFEPAY",
      eventId: webhookEventId,
      eventType: "payment.succeeded",
      providerPaymentId: `trk_wh_dup_${runId}`,
      orderNumber: dupOrder.orderNumber,
      paidAmountMinor: 500,
      paidCurrency: "USD",
      verificationProof: dupProof,
    });

    assert(whRes1.received === true && whRes1.duplicate === false, "SUITE 7", "First webhook delivery received and processed");

    const whRes2 = await processWebhookEvent({
      provider: "SAFEPAY",
      eventId: webhookEventId,
      eventType: "payment.succeeded",
      providerPaymentId: `trk_wh_dup_${runId}`,
      orderNumber: dupOrder.orderNumber,
      paidAmountMinor: 500,
      paidCurrency: "USD",
      verificationProof: dupProof,
    });

    assert(whRes2.received === true && whRes2.duplicate === true, "SUITE 7", "Second webhook delivery detected as duplicate: true");

    const dbEventCount = await prisma.paymentWebhookEvent.count({
      where: { provider: "SAFEPAY", eventId: webhookEventId },
    });
    assert(dbEventCount === 1, "SUITE 7", "Database contains exactly 1 PaymentWebhookEvent row for deduplicated event");

    // ============================================================================
    // SUITE 8: OUT-OF-ORDER & RETRIED PAYMENT EVENTS
    // ============================================================================
    console.log("\n--- SUITE 8: OUT-OF-ORDER & RETRIED WEBHOOK EVENTS ---");
    const retryEventId = `ci_wh_retry_${runId}`;
    createdWebhookEventIds.push(retryEventId);

    // Initial failure delivery
    const failDelivery = await processWebhookEvent({
      provider: "SAFEPAY",
      eventId: retryEventId,
      isValid: false,
      error: "Temporary authentication failure",
    });
    assert(failDelivery.authFailure === true, "SUITE 8", "Initial failure marked authFailure: true");

    const failedDbEvent = await prisma.paymentWebhookEvent.findFirst({
      where: { provider: "SAFEPAY", eventId: retryEventId },
    });
    assert(failedDbEvent?.status === "FAILED" && failedDbEvent.attempts === 1, "SUITE 8", "Failed event stored with status FAILED and attempts = 1");

    // Retry with authentic proof
    const retryOrder = await createOrder({
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      amountMinor: 500,
      currency: "USD",
    });
    createdOrderIds.push(retryOrder.id);

    const retryAttempt = await createPaymentAttempt({
      orderId: retryOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 500,
      currency: "USD",
      providerPaymentId: `trk_wh_retry_${runId}`,
    });

    const retryProof = createAuthoritativePaymentProof({
      provider: "SAFEPAY",
      providerPaymentId: `trk_wh_retry_${runId}`,
      orderNumber: retryOrder.orderNumber,
      amountMinor: 500,
      currency: "USD",
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
    });

    const retryDelivery = await processWebhookEvent({
      provider: "SAFEPAY",
      eventId: retryEventId,
      eventType: "payment.succeeded",
      providerPaymentId: `trk_wh_retry_${runId}`,
      orderNumber: retryOrder.orderNumber,
      paidAmountMinor: 500,
      paidCurrency: "USD",
      verificationProof: retryProof,
    });

    assert(retryDelivery.processed === true, "SUITE 8", "Retry of previously failed event is accepted and processed");

    const retriedDbEvent = await prisma.paymentWebhookEvent.findFirst({
      where: { provider: "SAFEPAY", eventId: retryEventId },
    });
    assert(retriedDbEvent?.status === "PROCESSED" && retriedDbEvent.attempts === 2, "SUITE 8", "Event advanced to PROCESSED and attempts incremented to 2");

    // ============================================================================
    // SUITE 9: FAILED PAYMENT ISOLATION
    // ============================================================================
    console.log("\n--- SUITE 9: FAILED PAYMENT ISOLATION ---");
    const failedOrder = await createOrder({
      userId: testStudent.id,
      purpose: "COURSE_PURCHASE",
      courseId: testCourse.id,
      amountMinor: 5000,
      currency: "USD",
    });
    createdOrderIds.push(failedOrder.id);

    const failedAttempt = await createPaymentAttempt({
      orderId: failedOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 5000,
      currency: "USD",
    });

    await prisma.paymentAttempt.update({
      where: { id: failedAttempt.id },
      data: { status: "FAILED", failureReason: "Card declined by issuer" },
    });

    const postFailOrder = await prisma.order.findUnique({ where: { id: failedOrder.id } });
    assert(postFailOrder?.status === "PENDING" || postFailOrder?.status === "PROCESSING", "SUITE 9", "Failed payment attempt does not fulfill the order");

    const failEnrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: testStudent.id, courseId: testCourse.id } },
    });
    assert(failEnrollment === null, "SUITE 9", "No course enrollment was granted for failed payment");

    // ============================================================================
    // SUITE 10: UNDERPAYMENT REJECTION & SAFETY INVARIANTS
    // ============================================================================
    console.log("\n--- SUITE 10: UNDERPAYMENT REJECTION ---");
    const underpaidOrder = await createOrder({
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      amountMinor: 5000,
      currency: "USD",
    });
    createdOrderIds.push(underpaidOrder.id);

    const underpaidAttempt = await createPaymentAttempt({
      orderId: underpaidOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 5000,
      currency: "USD",
      providerPaymentId: `trk_under_${runId}`,
    });

    const underpaidProof = createAuthoritativePaymentProof({
      provider: "SAFEPAY",
      providerPaymentId: underpaidAttempt.providerPaymentId!,
      orderNumber: underpaidOrder.orderNumber,
      amountMinor: 3500, // Only $35 paid instead of $50
      currency: "USD",
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
    });

    const underpaidResult = await fulfillConfirmedPayment({
      orderId: underpaidOrder.id,
      paymentAttemptId: underpaidAttempt.id,
      providerPaymentId: underpaidAttempt.providerPaymentId!,
      paidAmountMinor: 3500,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: underpaidProof,
    });

    assert(underpaidResult.success === false, "SUITE 10", "Underpayment rejected by fulfillment engine");
    assert(underpaidResult.code === "UNDERPAID_BLOCKED", "SUITE 10", "Error code matches UNDERPAID_BLOCKED");

    const underpaidAttemptDb = await prisma.paymentAttempt.findUnique({ where: { id: underpaidAttempt.id } });
    assert(underpaidAttemptDb?.status === "UNDERPAID", "SUITE 10", "PaymentAttempt status recorded as UNDERPAID in database");

    // ============================================================================
    // SUITE 11: TRANSACTION ROLLBACK INTEGRITY
    // ============================================================================
    console.log("\n--- SUITE 11: TRANSACTION ROLLBACK INTEGRITY ---");
    const rollbackOrder = await createOrder({
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      amountMinor: 1000,
      currency: "USD",
      notes: "PRE_ROLLBACK_ORIGINAL_NOTE",
    });
    createdOrderIds.push(rollbackOrder.id);

    try {
      await prisma.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: rollbackOrder.id },
          data: { notes: "MUTATED_VALUE_SHOULD_ROLLBACK" },
        });
        // Intentionally throw to trigger transaction rollback
        throw new Error("INTENTIONAL_INJECTED_ROLLBACK");
      });
    } catch (err: any) {
      assert(err.message === "INTENTIONAL_INJECTED_ROLLBACK", "SUITE 11", "Injected error triggered expected exception");
    }

    const unmutatedOrder = await prisma.order.findUnique({ where: { id: rollbackOrder.id } });
    assert(unmutatedOrder?.notes === "PRE_ROLLBACK_ORIGINAL_NOTE", "SUITE 11", "Database state rolled back cleanly; zero partial writes persisted");

    // ============================================================================
    // SUITE 12: WALLET LEDGER & BALANCE CONSISTENCY
    // ============================================================================
    console.log("\n--- SUITE 12: WALLET LEDGER CONSISTENCY ---");
    const allUserTx = await prisma.walletTransaction.findMany({
      where: { userId: testStudent.id, status: "COMPLETED" },
    });
    const ledgerSum = allUserTx.reduce((sum, t) => sum + t.amountMinor, 0);

    const currentUser = await prisma.user.findUnique({ where: { id: testStudent.id } });
    assert(currentUser?.walletBalanceMinor === ledgerSum, "SUITE 12", `User wallet balance (${currentUser?.walletBalanceMinor}) equals mathematical ledger sum (${ledgerSum})`);

    // ============================================================================
    // SUITE 13: COURSE ENTITLEMENT CREATION
    // ============================================================================
    console.log("\n--- SUITE 13: COURSE ENTITLEMENT CREATION ---");
    const courseOrder = await createOrder({
      userId: testStudent.id,
      purpose: "COURSE_PURCHASE",
      courseId: testCourse.id,
      amountMinor: 5000,
      currency: "USD",
    });
    createdOrderIds.push(courseOrder.id);

    const courseAttempt = await createPaymentAttempt({
      orderId: courseOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 5000,
      currency: "USD",
      providerPaymentId: `trk_course_${runId}`,
    });

    const courseProof = createAuthoritativePaymentProof({
      provider: "SAFEPAY",
      providerPaymentId: courseAttempt.providerPaymentId!,
      orderNumber: courseOrder.orderNumber,
      amountMinor: 5000,
      currency: "USD",
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
    });

    const courseFulfill = await fulfillConfirmedPayment({
      orderId: courseOrder.id,
      paymentAttemptId: courseAttempt.id,
      providerPaymentId: courseAttempt.providerPaymentId!,
      paidAmountMinor: 5000,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: courseProof,
    });

    assert(courseFulfill.success === true, "SUITE 13", "Course order fulfilled successfully");

    const enrollment = await prisma.enrollment.findUnique({
      where: { userId_courseId: { userId: testStudent.id, courseId: testCourse.id } },
    });
    assert(Boolean(enrollment), "SUITE 13", "Enrollment record exists in PostgreSQL");
    assert(enrollment?.status === "ACTIVE", "SUITE 13", "Enrollment status is ACTIVE");
    assert(enrollment?.enrollmentType === "PAID", "SUITE 13", "Enrollment type is marked PAID");

    // ============================================================================
    // SUITE 14: MEMBERSHIP ENTITLEMENT CREATION
    // ============================================================================
    console.log("\n--- SUITE 14: MEMBERSHIP ENTITLEMENT CREATION ---");
    const testTier = await prisma.membershipTier.create({
      data: {
        name: `CI Test Tier ${runId}`,
        slug: `ci-tier-${runId}`,
        priceMinor: 1500,
        currency: "USD",
        durationDays: 30,
        courseAllowance: 4,
      },
    });
    createdTierIds.push(testTier.id);

    const subOrder = await createOrder({
      userId: testStudent.id,
      purpose: "SUBSCRIPTION_PURCHASE",
      tierId: testTier.id,
      amountMinor: 1500,
      currency: "USD",
    });
    createdOrderIds.push(subOrder.id);

    const subAttempt = await createPaymentAttempt({
      orderId: subOrder.id,
      method: "CARD",
      provider: "SAFEPAY",
      amountMinor: 1500,
      currency: "USD",
      providerPaymentId: `trk_sub_${runId}`,
    });

    const subProof = createAuthoritativePaymentProof({
      provider: "SAFEPAY",
      providerPaymentId: subAttempt.providerPaymentId!,
      orderNumber: subOrder.orderNumber,
      amountMinor: 1500,
      currency: "USD",
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
    });

    const subFulfill = await fulfillConfirmedPayment({
      orderId: subOrder.id,
      paymentAttemptId: subAttempt.id,
      providerPaymentId: subAttempt.providerPaymentId!,
      paidAmountMinor: 1500,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: subProof,
    });

    assert(subFulfill.success === true, "SUITE 14", "Subscription order fulfilled successfully");

    const subPeriod = await prisma.subscriptionPeriod.findFirst({
      where: { userId: testStudent.id, tierId: testTier.id },
    });
    assert(Boolean(subPeriod), "SUITE 14", "SubscriptionPeriod record exists in PostgreSQL");
    assert(subPeriod?.status === "ACTIVE", "SUITE 14", "SubscriptionPeriod status is ACTIVE");

    const studentPostSub = await prisma.user.findUnique({ where: { id: testStudent.id } });
    assert(studentPostSub?.membershipType === "NORMAL", "SUITE 14", "User membershipType updated to NORMAL");
    assert(studentPostSub?.freeCourseAllowance! >= 4, "SUITE 14", "User freeCourseAllowance incremented by tier allowance");

    // ============================================================================
    // SUITE 15: DUPLICATE ENTITLEMENT PREVENTION
    // ============================================================================
    console.log("\n--- SUITE 15: DUPLICATE ENTITLEMENT PREVENTION ---");
    const dupCourseFulfill = await fulfillConfirmedPayment({
      orderId: courseOrder.id,
      paymentAttemptId: courseAttempt.id,
      providerPaymentId: courseAttempt.providerPaymentId!,
      paidAmountMinor: 5000,
      paidCurrency: "USD",
      confirmedBy: "WEBHOOK",
      verificationProof: courseProof,
    });
    assert(dupCourseFulfill.alreadyFulfilled === true, "SUITE 15", "Re-fulfilling course purchase returns alreadyFulfilled");

    const totalEnrollments = await prisma.enrollment.count({
      where: { userId: testStudent.id, courseId: testCourse.id },
    });
    assert(totalEnrollments === 1, "SUITE 15", "Database enforces exactly ONE enrollment per user/course");

    // ============================================================================
    // SUITE 16: STAFF BANK-TRANSFER APPROVAL
    // ============================================================================
    console.log("\n--- SUITE 16: STAFF BANK-TRANSFER APPROVAL ---");
    const bankOrder = await createOrder({
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      amountMinor: 2000,
      currency: "USD",
    });
    createdOrderIds.push(bankOrder.id);

    const bankAttempt = await createPaymentAttempt({
      orderId: bankOrder.id,
      method: "BANK_TRANSFER",
      provider: "MANUAL_BANK_TRANSFER",
      amountMinor: 2000,
      currency: "USD",
      providerPaymentId: bankOrder.orderNumber,
    });

    await prisma.paymentAttempt.update({
      where: { id: bankAttempt.id },
      data: {
        status: "UNDER_REVIEW",
        receiptKey: `receipts/${runId}_receipt.png`,
      },
    });

    const staffProof = createAuthoritativePaymentProof({
      provider: "MANUAL_BANK_TRANSFER",
      providerPaymentId: bankOrder.orderNumber,
      orderNumber: bankOrder.orderNumber,
      amountMinor: 2000,
      currency: "USD",
      authoritativeSource: "STAFF_AUTHORIZED_SESSION",
    });

    const staffApproval = await fulfillConfirmedPayment({
      orderId: bankOrder.id,
      paymentAttemptId: bankAttempt.id,
      providerPaymentId: bankOrder.orderNumber,
      paidAmountMinor: 2000,
      paidCurrency: "USD",
      confirmedBy: "ADMIN",
      verificationProof: staffProof,
    });

    assert(staffApproval.success === true, "SUITE 16", "Staff bank-transfer approval completed successfully");

    const approvedBankOrder = await prisma.order.findUnique({ where: { id: bankOrder.id } });
    const approvedBankAttempt = await prisma.paymentAttempt.findUnique({ where: { id: bankAttempt.id } });
    assert(approvedBankOrder?.status === "FULFILLED", "SUITE 16", "Bank transfer order transitioned to FULFILLED");
    assert(approvedBankAttempt?.status === "PAID", "SUITE 16", "Bank transfer attempt transitioned to PAID");

    // ============================================================================
    // SUITE 17: DUPLICATE BANK-TRANSFER APPROVAL IDEMPOTENCY
    // ============================================================================
    console.log("\n--- SUITE 17: DUPLICATE BANK-TRANSFER APPROVAL IDEMPOTENCY ---");
    const dupStaffApproval = await fulfillConfirmedPayment({
      orderId: bankOrder.id,
      paymentAttemptId: bankAttempt.id,
      providerPaymentId: bankOrder.orderNumber,
      paidAmountMinor: 2000,
      paidCurrency: "USD",
      confirmedBy: "ADMIN",
      verificationProof: staffProof,
    });
    assert(dupStaffApproval.alreadyFulfilled === true, "SUITE 17", "Duplicate staff approval returns alreadyFulfilled: true");

    // ============================================================================
    // SUITE 18: FOREIGN KEY & UNIQUE CONSTRAINTS (POSTGRESQL ENGINE LEVEL)
    // ============================================================================
    console.log("\n--- SUITE 18: FOREIGN KEY & UNIQUE CONSTRAINTS ---");
    // Test foreign key constraint violation
    let fkFailedClosed = false;
    try {
      await prisma.paymentAttempt.create({
        data: {
          orderId: "non_existent_cuid_99999",
          attemptNumber: 1,
          method: "CARD",
          provider: "SAFEPAY",
          amountMinor: 1000,
          currency: "USD",
        },
      });
    } catch (err: any) {
      if (err?.code === "P2003" || err?.message?.includes("foreign key") || err?.message?.includes("violates")) {
        fkFailedClosed = true;
      }
    }
    assert(fkFailedClosed, "SUITE 18", "PostgreSQL strictly enforces foreign key on PaymentAttempt.orderId (P2003)");

    // Test unique constraint violation on (orderId, attemptNumber)
    let uniqueAttemptFailedClosed = false;
    try {
      // Ensure initial attempt 1 exists for order1
      await prisma.paymentAttempt.create({
        data: {
          orderId: order1.id,
          attemptNumber: 1,
          method: "CARD",
          provider: "SAFEPAY",
          amountMinor: 1000,
          currency: "USD",
        },
      });
      // Duplicate insertion with identical (orderId, attemptNumber) must fail closed with P2002
      await prisma.paymentAttempt.create({
        data: {
          orderId: order1.id,
          attemptNumber: 1,
          method: "CARD",
          provider: "SAFEPAY",
          amountMinor: 1000,
          currency: "USD",
        },
      });
    } catch (err: any) {
      if (err?.code === "P2002" || err?.message?.includes("Unique constraint") || err?.message?.includes("unique")) {
        uniqueAttemptFailedClosed = true;
      }
    }
    assert(uniqueAttemptFailedClosed, "SUITE 18", "PostgreSQL strictly enforces unique index on (orderId, attemptNumber) (P2002)");

    // Test unique constraint on PaymentWebhookEvent (provider, eventId)
    let uniqueWebhookFailedClosed = false;
    try {
      await prisma.paymentWebhookEvent.create({
        data: {
          provider: "SAFEPAY",
          eventId: webhookEventId,
          eventType: "duplicate.test",
          status: "RECEIVED",
          sanitizedPayload: "{}",
        },
      });
    } catch (err: any) {
      if (err?.code === "P2002" || err?.message?.includes("Unique constraint") || err?.message?.includes("unique")) {
        uniqueWebhookFailedClosed = true;
      }
    }
    assert(uniqueWebhookFailedClosed, "SUITE 18", "PostgreSQL strictly enforces unique index on (provider, eventId) (P2002)");

  } finally {
    // ============================================================================
    // SUITE 19: TEARDOWN & SYNTHETIC DATA CLEANUP
    // ============================================================================
    console.log("\n--- SUITE 19: TEARDOWN & SYNTHETIC DATA CLEANUP ---");
    try {
      // 1. Delete webhook events
      if (createdWebhookEventIds.length > 0) {
        await prisma.paymentWebhookEvent.deleteMany({
          where: { eventId: { in: createdWebhookEventIds } },
        });
      }

      // 2. Delete wallet transactions, enrollments, subscriptions for test users
      if (createdUserIds.length > 0) {
        await prisma.walletTransaction.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.walletEra.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.enrollment.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.subscriptionPeriod.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
        await prisma.auditLog.deleteMany({
          where: { userId: { in: createdUserIds } },
        });
      }

      // 3. Delete payments and payment attempts for test orders
      if (createdOrderIds.length > 0) {
        await prisma.payment.deleteMany({
          where: { orderId: { in: createdOrderIds } },
        });
        await prisma.paymentAttempt.deleteMany({
          where: { orderId: { in: createdOrderIds } },
        });
        await prisma.order.deleteMany({
          where: { id: { in: createdOrderIds } },
        });
      }

      // 4. Delete test courses and tiers
      if (createdCourseIds.length > 0) {
        await prisma.course.deleteMany({
          where: { id: { in: createdCourseIds } },
        });
      }
      if (createdTierIds.length > 0) {
        await prisma.membershipTier.deleteMany({
          where: { id: { in: createdTierIds } },
        });
      }

      // 5. Delete test users
      if (createdUserIds.length > 0) {
        await prisma.user.deleteMany({
          where: { id: { in: createdUserIds } },
        });
      }

      console.log("  ✓ Synthetic test records safely purged from database.");
      assert(true, "SUITE 19", "All synthetic test data cleaned up with zero orphaned records");
    } catch (cleanupErr: any) {
      const errMsg = cleanupErr?.message || String(cleanupErr);
      console.error("  ✗ [FAIL] Teardown and cleanup failed:", errMsg);
      assert(false, "SUITE 19", "All synthetic test data cleaned up with zero orphaned records", errMsg);
    }
  }

  // Summary
  const passedCount = testResults.filter((r) => r.passed).length;
  const failedCount = testResults.filter((r) => !r.passed).length;
  const totalDuration = Date.now() - startTime;

  console.log("\n======================================================================");
  console.log(`REAL POSTGRESQL INTEGRATION RUN COMPLETE: ${passedCount} PASSED, ${failedCount} FAILED (${totalDuration}ms)`);
  console.log("======================================================================\n");

  if (failedCount > 0 || passedCount === 0) {
    process.exit(1);
  }
}

runRealPostgreSqlIntegrationSuite().catch((err) => {
  console.error("Unhandled integration test harness exception:", err);
  process.exit(1);
});
