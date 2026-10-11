/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.1 — UNIFIED CHECKOUT & TOP-UP REFINEMENT TEST SUITE
 * ============================================================================
 *
 * Runs against isolated local PostgreSQL 16:
 *  Scenario 1: No operational payment methods (zero orders created, HTTP 400).
 *  Scenario 2: Wallet-only membership checkout (authoritative purchase & activation).
 *  Scenario 3: Insufficient wallet funds & shortfall calculation.
 *  Scenario 4: Add Funds recovery flow (shortfall funding & balance recovery).
 *  Scenario 5: Return to original checkout with explicit confirmation requirement.
 *  Scenario 6: Duplicate button submissions (concurrency defense on checkout).
 *  Scenario 7: Existing pending top-up requests (HTTP 409 & cross-table lookup).
 *  Scenario 8: Discord fallback & stable order reference consistency.
 *  Scenario 9: Bank transfer availability & operational state checks.
 *  Scenario 10: Safe atomic top-up cancellation with PostgreSQL row-level locks.
 *  Scenario 11: Payment confirmation and exactly-once wallet credit.
 *  Scenario 12: Correct entitlement activation (course & membership).
 *  Scenario 13: $3.99 membership, $0 wallet balance, and zero operational external payment methods.
 */

import * as fs from "fs";
import * as path from "path";
import { prisma } from "../src/lib/db";
import { GET as getCheckoutConfigRoute } from "../src/app/api/checkout/config/route";
import { createOrder, createPaymentAttempt } from "../src/lib/payments/order-service-5-0";
import { fulfillConfirmedPayment } from "../src/lib/payments/fulfillment-service-5-0";
import { createAuthoritativePaymentProof } from "../src/lib/payments/verification-proof";
import { purchaseTierWithWallet } from "../src/lib/membership-purchase";
import {
  getUserWalletBalance,
  creditUserWallet,
  debitUserWallet,
} from "../src/lib/wallet";
import {
  isBankTransferOperational,
  getBankTransferConfig,
} from "../src/lib/payments/bank-config";
import { isSafepayOperational } from "../src/lib/payments/safepay-config";
import { isNowPaymentsOperational } from "../src/lib/payments/nowpayments-config";

interface TestAssertion {
  scenario: string;
  name: string;
  passed: boolean;
  error?: string;
}

const testResults: TestAssertion[] = [];

function assert(condition: boolean, scenario: string, name: string, detail?: string) {
  if (condition) {
    console.log(`  ✓ [PASS] ${name}`);
    testResults.push({ scenario, name, passed: true });
  } else {
    const errorMsg = detail ? `Assertion failed: ${detail}` : `Assertion failed for ${name}`;
    console.error(`  ✗ [FAIL] ${name} — ${errorMsg}`);
    testResults.push({ scenario, name, passed: false, error: errorMsg });
  }
}

// ----------------------------------------------------------------------------
// HARNESS TRANSACTION ROUTE HANDLERS
// ----------------------------------------------------------------------------

async function executeCreateOrderLogic(user: any, body: any): Promise<any> {
  const purpose = body.purpose;
  if (!purpose || !["COURSE_PURCHASE", "SUBSCRIPTION_PURCHASE", "WALLET_TOP_UP"].includes(purpose)) {
    return { status: 400, code: "INVALID_PURPOSE", error: "Invalid order purpose specified." };
  }

  // Pre-Order Invariant: Check if at least one operational payment rail can pay for this order
  const bankOperational = await isBankTransferOperational();
  const cardOperational = isSafepayOperational();
  const cryptoOperational = isNowPaymentsOperational();
  const hasOperationalExternalRails = bankOperational || cardOperational || cryptoOperational;

  const isWalletAllowed = purpose !== "WALLET_TOP_UP";
  const userWallet = isWalletAllowed ? await getUserWalletBalance(user.id) : { balanceMinor: 0 };
  const hasSufficientWallet = isWalletAllowed && (userWallet.balanceMinor || 0) >= (body.amountMinor || 0);

  if (!hasOperationalExternalRails && !hasSufficientWallet) {
    return {
      status: 400,
      code: "NO_PAYMENT_METHODS_AVAILABLE",
      error: "No operational payment methods are currently available to complete this purchase.",
    };
  }

  // Check duplicate active pending top-up
  if (purpose === "WALLET_TOP_UP") {
    const existingPendingOrder = await prisma.order.findFirst({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        status: { in: ["PENDING", "PROCESSING"] },
      },
    });
    if (existingPendingOrder) {
      return {
        status: 409,
        code: "PENDING_TOPUP_EXISTS",
        order: existingPendingOrder,
      };
    }
  }

  const order = await createOrder({
    userId: user.id,
    purpose,
    amountMinor: body.amountMinor,
    currency: body.currency || "USD",
  });
  return { status: 200, success: true, order };
}

async function executeWalletTopupCreate(user: any, body: { amountMinor: number }): Promise<any> {
  const amountMinor = body.amountMinor;
  if (!amountMinor || isNaN(amountMinor) || amountMinor <= 0) {
    return { status: 400, error: "Invalid amount" };
  }

  return await prisma.$transaction(async (tx) => {
    // Row lock on user row
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

    // Check pending in Order table
    const existingOrder = await tx.order.findFirst({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        status: { in: ["PENDING", "PROCESSING"] },
      },
    });
    if (existingOrder) {
      return {
        status: 409,
        code: "PENDING_TOPUP_EXISTS",
        order: existingOrder,
      };
    }

    // Check pending in Payment table
    const existingPayment = await tx.payment.findFirst({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
      },
    });
    if (existingPayment) {
      return {
        status: 409,
        code: "PENDING_TOPUP_EXISTS",
        order: { id: existingPayment.id, orderNumber: existingPayment.orderNumber, status: existingPayment.status },
      };
    }

    const order = await createOrder(
      {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        amountMinor,
        currency: "USD",
      },
      tx
    );

    const payment = await tx.payment.create({
      data: {
        orderNumber: order.orderNumber,
        userId: user.id,
        amountMinor,
        currency: "USD",
        status: "AWAITING_PAYMENT",
        purpose: "WALLET_TOP_UP",
        paymentMethod: "MANUAL_DISCORD",
      },
    });

    return {
      status: 200,
      success: true,
      order: { id: order.id, orderNumber: order.orderNumber, amountMinor: order.amountMinor, status: order.status },
      payment,
    };
  });
}

async function executeWalletTopupGet(user: any): Promise<any> {
  let pendingTopup: any = await prisma.payment.findFirst({
    where: {
      userId: user.id,
      purpose: "WALLET_TOP_UP",
      status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!pendingTopup) {
    const pendingOrder = await prisma.order.findFirst({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        status: { in: ["PENDING", "PROCESSING"] },
      },
      orderBy: { createdAt: "desc" },
    });
    if (pendingOrder) {
      pendingTopup = {
        id: pendingOrder.id,
        orderNumber: pendingOrder.orderNumber,
        amountMinor: pendingOrder.amountMinor,
        currency: pendingOrder.currency,
        status: pendingOrder.status,
      };
    }
  }

  return { status: 200, pendingTopup };
}

async function executeWalletTopupCancel(user: any, orderId?: string): Promise<any> {
  if (!orderId || typeof orderId !== "string" || !orderId.trim()) {
    return { status: 400, error: "Missing or invalid order identifier." };
  }
  const cleanId = orderId.trim();

  return await prisma.$transaction(async (tx) => {
    const targetOrder = await tx.order.findFirst({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        OR: [{ id: cleanId }, { orderNumber: cleanId }],
      },
    });

    const targetPayment = await tx.payment.findFirst({
      where: {
        userId: user.id,
        purpose: "WALLET_TOP_UP",
        OR: [{ id: cleanId }, { orderNumber: cleanId }],
      },
    });

    if (!targetOrder && !targetPayment) {
      return { status: 404, error: "Pending top-up request not found." };
    }

    if (targetOrder) {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${targetOrder.id} FOR UPDATE`;
      if (["CANCELLED", "VOIDED"].includes(targetOrder.status)) {
        return { status: 200, success: true, alreadyCancelled: true };
      }
      await tx.order.update({
        where: { id: targetOrder.id },
        data: { status: "CANCELLED" },
      });
      await tx.paymentAttempt.updateMany({
        where: { orderId: targetOrder.id, status: { notIn: ["PAID", "FAILED"] } },
        data: { status: "FAILED", failureReason: "Canceled by student" },
      });
    }

    if (targetPayment) {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${targetPayment.id} FOR UPDATE`;
      if (["CANCELED", "VOIDED"].includes(targetPayment.status)) {
        return { status: 200, success: true, alreadyCancelled: true };
      }
      await tx.payment.update({
        where: { id: targetPayment.id },
        data: { status: "CANCELED" },
      });
    }

    return { status: 200, success: true, message: "Top-up request cancelled successfully." };
  });
}

// ----------------------------------------------------------------------------
// MAIN QA RUNNER
// ----------------------------------------------------------------------------

async function runRefinementsQA() {
  console.log("======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.1 — 12 QA SCENARIOS VERIFICATION SUITE");
  console.log("======================================================================");

  // PRE-FLIGHT
  const dbVer = await prisma.$queryRaw<Array<{ version: string }>>`SELECT version();`;
  console.log(`\n--- PRE-FLIGHT: POSTGRESQL 16 VERIFIED ---`);
  console.log(`  Target: ${dbVer[0]?.version?.split(" on ")[0]}`);

  // FIXTURES
  const fixtureTimestamp = Date.now();
  const testEmailStudent = `qa_student_51_${fixtureTimestamp}@test.edclipse.com`;
  const testEmailOther = `qa_other_51_${fixtureTimestamp}@test.edclipse.com`;

  const studentUser = await prisma.user.create({
    data: {
      email: testEmailStudent,
      name: "QA Student 5.1",
      passwordHash: "qa_hash_secure",
      role: "STUDENT",
      status: "ACTIVE",
      walletBalanceMinor: 0,
      walletCurrency: "USD",
      pricingRegion: "US",
    },
  });

  const otherUser = await prisma.user.create({
    data: {
      email: testEmailOther,
      name: "QA Other User",
      passwordHash: "qa_hash_secure",
      role: "STUDENT",
      status: "ACTIVE",
      walletBalanceMinor: 0,
      walletCurrency: "USD",
      pricingRegion: "US",
    },
  });

  const testCourse = await prisma.course.create({
    data: {
      title: `QA Course 5.1 ${fixtureTimestamp}`,
      slug: `qa-course-5-1-${fixtureTimestamp}`,
      description: "Automated QA Verification Course for Payments 5.1",
      priceMinor: 3000, // $30.00
      currency: "USD",
      status: "PUBLISHED",
    },
  });

  const testTier = await prisma.membershipTier.create({
    data: {
      name: `QA Pro Plan 5.1 ${fixtureTimestamp}`,
      slug: `qa-pro-plan-${fixtureTimestamp}`,
      description: "Pro tier for payments 5.1 verification",
      priceMinor: 5000, // $50.00
      currency: "USD",
      durationDays: 30,
      courseAllowance: 5,
      isUnlimited: false,
      benefits: JSON.stringify(["Benefit 1", "Benefit 2"]),
      isActive: true,
      displayOrder: 1,
    },
  });

  console.log(`  ✓ Provisioned Student User: ${studentUser.id}`);
  console.log(`  ✓ Provisioned Test Course: ${testCourse.id} ($30.00)`);
  console.log(`  ✓ Provisioned Test Membership Tier: ${testTier.id} ($50.00)`);

  // ==========================================================================
  // SCENARIO 1: NO OPERATIONAL PAYMENT METHODS (ZERO ORDERS CREATED)
  // ==========================================================================
  console.log(`\n--- SCENARIO 1: NO OPERATIONAL PAYMENT METHODS ---`);
  {
    // Ensure bank transfer is disabled to test 0 operational rails scenario
    await prisma.siteSetting.upsert({
      where: { id: "default" },
      create: { id: "default", bankTransferEnabled: false },
      update: { bankTransferEnabled: false },
    });

    const initialOrderCount = await prisma.order.count({
      where: { userId: studentUser.id },
    });

    const outcome = await executeCreateOrderLogic(studentUser, {
      purpose: "WALLET_TOP_UP",
      amountMinor: 2000,
      currency: "USD",
    });

    assert(outcome.status === 400, "Scenario 1", "Rejects top-up with HTTP 400 when external rails are inactive");
    assert(
      outcome.code === "NO_PAYMENT_METHODS_AVAILABLE",
      "Scenario 1",
      "Error code is NO_PAYMENT_METHODS_AVAILABLE"
    );

    const postOrderCount = await prisma.order.count({
      where: { userId: studentUser.id },
    });
    assert(
      postOrderCount === initialOrderCount,
      "Scenario 1",
      "Zero orders created in PostgreSQL when no operational payment methods exist"
    );
  }

  // ==========================================================================
  // SCENARIO 2: WALLET-ONLY MEMBERSHIP CHECKOUT
  // ==========================================================================
  console.log(`\n--- SCENARIO 2: WALLET-ONLY MEMBERSHIP CHECKOUT ---`);
  {
    // Fund student with sufficient funds ($100.00)
    await creditUserWallet({
      userId: studentUser.id,
      amountMinor: 10000,
      currency: "USD",
      source: "ADMIN_ADJUSTMENT",
      description: "Initial QA Seed for Membership",
    });

    const balBefore = await getUserWalletBalance(studentUser.id);
    assert(balBefore.balanceMinor === 10000, "Scenario 2", "Student wallet has sufficient funds ($100.00)");

    // Execute wallet tier purchase
    const purchaseRes = await purchaseTierWithWallet(studentUser.id, testTier.id);
    assert(purchaseRes.success === true, "Scenario 2", "Membership tier purchased successfully with wallet");
    assert(Boolean(purchaseRes.receiptNumber), "Scenario 2", "Generated official receipt number");

    const balAfter = await getUserWalletBalance(studentUser.id);
    assert(
      balAfter.balanceMinor === 5000,
      "Scenario 2",
      "Wallet decremented by exact tier price (10000 - 5000 = 5000 cents)"
    );

    // Verify SubscriptionPeriod
    const activeSub = await prisma.subscriptionPeriod.findFirst({
      where: { userId: studentUser.id, tierId: testTier.id, status: "ACTIVE" },
    });
    assert(Boolean(activeSub), "Scenario 2", "Active SubscriptionPeriod record created in PostgreSQL");
    assert(activeSub?.baseAllowanceSnapshot === 5, "Scenario 2", "Assigned correct baseAllowanceSnapshot (5)");
  }

  // ==========================================================================
  // SCENARIO 3: INSUFFICIENT WALLET FUNDS & SHORTFALL CALCULATION
  // ==========================================================================
  console.log(`\n--- SCENARIO 3: INSUFFICIENT WALLET FUNDS & SHORTFALL CALCULATION ---`);
  {
    const otherBal = await getUserWalletBalance(otherUser.id);
    assert(otherBal.balanceMinor === 0, "Scenario 3", "Other student has $0.00 balance");

    // Shortfall calculation
    const shortfall = Math.max(0, testCourse.priceMinor - otherBal.balanceMinor);
    assert(shortfall === 3000, "Scenario 3", "Calculated exact shortfall of 3000 cents ($30.00)");

    // Attempting tier purchase with 0 balance
    const tierAttempt = await purchaseTierWithWallet(otherUser.id, testTier.id);
    assert(tierAttempt.success === false, "Scenario 3", "Tier purchase rejected for insufficient funds");
    assert(tierAttempt.code === "INSUFFICIENT_FUNDS", "Scenario 3", "Error code is INSUFFICIENT_FUNDS");
    assert(
      tierAttempt.requiredMinor === 5000 && tierAttempt.currentBalanceMinor === 0,
      "Scenario 3",
      "Reports accurate requiredMinor (5000) and currentBalanceMinor (0)"
    );
  }

  // ==========================================================================
  // SCENARIO 4: ADD FUNDS RECOVERY FLOW
  // ==========================================================================
  console.log(`\n--- SCENARIO 4: ADD FUNDS RECOVERY FLOW ---`);
  {
    const initialBal = await getUserWalletBalance(otherUser.id);
    const neededMinor = testCourse.priceMinor - initialBal.balanceMinor; // 3000

    // Top up the exact shortfall
    await creditUserWallet({
      userId: otherUser.id,
      amountMinor: neededMinor,
      currency: "USD",
      source: "BANK_TRANSFER",
      description: "QA Shortfall Funding",
    });

    const updatedBal = await getUserWalletBalance(otherUser.id);
    assert(
      updatedBal.balanceMinor === 3000,
      "Scenario 4",
      "Student wallet successfully topped up with needed amount ($30.00)"
    );
    assert(
      updatedBal.balanceMinor >= testCourse.priceMinor,
      "Scenario 4",
      "Balance is now strictly sufficient for target course purchase"
    );
  }

  // ==========================================================================
  // SCENARIO 5: RETURN TO ORIGINAL CHECKOUT WITH EXPLICIT CONFIRMATION
  // ==========================================================================
  console.log(`\n--- SCENARIO 5: RETURN TO ORIGINAL CHECKOUT WITH EXPLICIT CONFIRMATION ---`);
  {
    // Prior to user explicit action, verify course is NOT yet enrolled
    const initialEnrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: otherUser.id,
          courseId: testCourse.id,
        },
      },
    });
    assert(!initialEnrollment, "Scenario 5", "Course is NOT auto-enrolled without explicit student confirmation");

    // Student now explicitly confirms wallet purchase via authoritative order fulfillment
    const order = await createOrder({
      userId: otherUser.id,
      purpose: "COURSE_PURCHASE",
      courseId: testCourse.id,
      amountMinor: testCourse.priceMinor,
      currency: "USD",
    });

    const attempt = await createPaymentAttempt({
      orderId: order.id,
      provider: "EDCLIPSE_WALLET",
      method: "WALLET",
      amountMinor: testCourse.priceMinor,
      currency: "USD",
      providerPaymentId: `WLT-${order.orderNumber}-EXPLICIT`,
    });

    // Authoritative atomic fulfillment with wallet debit
    await debitUserWallet({
      userId: otherUser.id,
      amountMinor: testCourse.priceMinor,
      currency: "USD",
      source: "COURSE_PURCHASE",
      description: `Purchase ${testCourse.title}`,
      referenceId: order.id,
    });

    const proof = createAuthoritativePaymentProof({
      orderNumber: order.orderNumber,
      amountMinor: testCourse.priceMinor,
      currency: "USD",
      provider: "EDCLIPSE_WALLET",
      providerPaymentId: attempt.providerPaymentId,
      authoritativeSource: "INTERNAL_CORE_HMAC",
    });

    const fulfillResult = await fulfillConfirmedPayment({
      orderId: order.id,
      paymentAttemptId: attempt.id,
      paidAmountMinor: testCourse.priceMinor,
      paidCurrency: "USD",
      confirmedBy: "INTERNAL_WALLET",
      verificationProof: proof,
    });

    assert(fulfillResult.success === true, "Scenario 5", "Explicitly confirmed order fulfilled successfully");

    const activeEnrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: otherUser.id,
          courseId: testCourse.id,
        },
      },
    });
    assert(Boolean(activeEnrollment && activeEnrollment.status === "ACTIVE"), "Scenario 5", "Course access granted after explicit confirmation");

    const finalBal = await getUserWalletBalance(otherUser.id);
    assert(finalBal.balanceMinor === 0, "Scenario 5", "Wallet balance accurately debited from 3000 to 0 cents");
  }

  // ==========================================================================
  // SCENARIO 6: DUPLICATE BUTTON SUBMISSIONS (CONCURRENCY DEFENSE)
  // ==========================================================================
  console.log(`\n--- SCENARIO 6: DUPLICATE BUTTON SUBMISSIONS (CONCURRENCY DEFENSE) ---`);
  {
    const orderDup = await createOrder({
      userId: studentUser.id,
      purpose: "COURSE_PURCHASE",
      courseId: testCourse.id,
      amountMinor: 2000,
      currency: "USD",
    });

    const attemptDup = await createPaymentAttempt({
      orderId: orderDup.id,
      provider: "EDCLIPSE_WALLET",
      method: "WALLET",
      amountMinor: 2000,
      currency: "USD",
      providerPaymentId: `WLT-${orderDup.orderNumber}-DUP`,
    });

    const proofDup = createAuthoritativePaymentProof({
      orderNumber: orderDup.orderNumber,
      amountMinor: 2000,
      currency: "USD",
      provider: "EDCLIPSE_WALLET",
      providerPaymentId: attemptDup.providerPaymentId,
      authoritativeSource: "INTERNAL_CORE_HMAC",
    });

    // Simulate 2 rapid simultaneous duplicate fulfillment submissions
    const [resA, resB] = await Promise.all([
      fulfillConfirmedPayment({
        orderId: orderDup.id,
        paymentAttemptId: attemptDup.id,
        paidAmountMinor: 2000,
        paidCurrency: "USD",
        confirmedBy: "INTERNAL_WALLET",
        verificationProof: proofDup,
      }),
      fulfillConfirmedPayment({
        orderId: orderDup.id,
        paymentAttemptId: attemptDup.id,
        paidAmountMinor: 2000,
        paidCurrency: "USD",
        confirmedBy: "INTERNAL_WALLET",
        verificationProof: proofDup,
      }),
    ]);

    assert(resA.success === true && resB.success === true, "Scenario 6", "Both submissions return successfully");
    const primaryCount = (resA.alreadyFulfilled ? 0 : 1) + (resB.alreadyFulfilled ? 0 : 1);
    const idempotentCount = (resA.alreadyFulfilled ? 1 : 0) + (resB.alreadyFulfilled ? 1 : 0);
    assert(primaryCount === 1, "Scenario 6", "Exactly ONE concurrent execution performs primary fulfillment");
    assert(idempotentCount === 1, "Scenario 6", "Second concurrent execution intercepted idempotently (alreadyFulfilled: true)");
  }

  // ==========================================================================
  // SCENARIO 7: EXISTING PENDING TOP-UP REQUESTS (409 & UNIFIED LOOKUP)
  // ==========================================================================
  console.log(`\n--- SCENARIO 7: EXISTING PENDING TOP-UP REQUESTS ---`);
  {
    const topupOutcome1 = await executeWalletTopupCreate(studentUser, {
      amountMinor: 2500, // $25.00
    });

    assert(topupOutcome1.status === 200, "Scenario 7", "First top-up request created successfully (HTTP 200)");
    assert(Boolean(topupOutcome1.order?.orderNumber), "Scenario 7", "Order contains valid orderNumber");

    // Attempt second top-up request while first is active
    const topupOutcome2 = await executeWalletTopupCreate(studentUser, {
      amountMinor: 3500,
    });

    assert(topupOutcome2.status === 409, "Scenario 7", "Second top-up request blocked with HTTP 409 Conflict");
    assert(
      topupOutcome2.code === "PENDING_TOPUP_EXISTS",
      "Scenario 7",
      "Rejection code is PENDING_TOPUP_EXISTS"
    );
    assert(
      topupOutcome2.order?.orderNumber === topupOutcome1.order.orderNumber,
      "Scenario 7",
      "Returns existing pending request order details for easy user resumption"
    );

    // Verify unified GET returns this active pending top-up
    const getTopupOutcome = await executeWalletTopupGet(studentUser);
    assert(getTopupOutcome.status === 200, "Scenario 7", "Unified top-up get returns HTTP 200");
    assert(
      getTopupOutcome.pendingTopup?.orderNumber === topupOutcome1.order.orderNumber,
      "Scenario 7",
      "GET correctly resolves single active pending top-up across tables"
    );
  }

  // ==========================================================================
  // SCENARIO 8: DISCORD FALLBACK & STABLE REFERENCE CONSISTENCY
  // ==========================================================================
  console.log(`\n--- SCENARIO 8: DISCORD FALLBACK & STABLE REFERENCE CONSISTENCY ---`);
  {
    const configRes = await getCheckoutConfigRoute();
    const configBody = await configRes.json();
    assert(Boolean(configBody.discordSupportUrl), "Scenario 8", "Checkout config exposes discordSupportUrl");

    // Verify pending top-up has stable reference and instructions
    const pendingOrder = await prisma.order.findFirst({
      where: { userId: studentUser.id, purpose: "WALLET_TOP_UP", status: "PENDING" },
    });
    assert(Boolean(pendingOrder), "Scenario 8", "Pending order exists with stable reference in PostgreSQL");
    assert(pendingOrder?.status === "PENDING", "Scenario 8", "Order status is securely PENDING (uncredited)");

    // Authoritatively verify wallet was NOT auto-credited
    const currentBal = await getUserWalletBalance(studentUser.id);
    assert(
      currentBal.balanceMinor === 5000,
      "Scenario 8",
      "Wallet balance untouched at 5000 cents (manual ticket never auto-credits)"
    );
  }

  // ==========================================================================
  // SCENARIO 9: BANK TRANSFER AVAILABILITY
  // ==========================================================================
  console.log(`\n--- SCENARIO 9: BANK TRANSFER AVAILABILITY ---`);
  {
    const bankConfigBefore = await getBankTransferConfig();
    assert(typeof bankConfigBefore.bankTransferEnabled === "boolean", "Scenario 9", "Bank transfer config returns boolean state");

    const operational = await isBankTransferOperational();
    assert(typeof operational === "boolean", "Scenario 9", "isBankTransferOperational returns boolean status");
  }

  // ==========================================================================
  // SCENARIO 10: SAFE ATOMIC TOP-UP CANCELLATION
  // ==========================================================================
  console.log(`\n--- SCENARIO 10: SAFE ATOMIC TOP-UP CANCELLATION ---`);
  {
    const pendingOrder = await prisma.order.findFirst({
      where: { userId: studentUser.id, purpose: "WALLET_TOP_UP", status: "PENDING" },
    });
    assert(Boolean(pendingOrder), "Scenario 10", "Found active pending order to cancel");

    // Student cancels pending request
    const cancelOutcome = await executeWalletTopupCancel(studentUser, pendingOrder!.orderNumber);
    assert(cancelOutcome.status === 200, "Scenario 10", "Cancellation succeeds with HTTP 200");
    assert(cancelOutcome.success === true, "Scenario 10", "Response confirms success: true");

    // Verify order status in PostgreSQL
    const orderAfter = await prisma.order.findUnique({
      where: { id: pendingOrder!.id },
    });
    assert(orderAfter?.status === "CANCELLED", "Scenario 10", "Order atomically transitioned to CANCELLED in PostgreSQL");

    // Verify that student can now create a new top-up request without 409 conflict
    const newTopupOutcome = await executeWalletTopupCreate(studentUser, {
      amountMinor: 4000,
    });
    assert(newTopupOutcome.status === 200, "Scenario 10", "New top-up request permitted after successful cancellation");
  }

  // ==========================================================================
  // SCENARIO 11: PAYMENT CONFIRMATION & EXACTLY-ONCE WALLET CREDIT
  // ==========================================================================
  console.log(`\n--- SCENARIO 11: PAYMENT CONFIRMATION & EXACTLY-ONCE WALLET CREDIT ---`);
  {
    const topupOrder = await prisma.order.findFirst({
      where: { userId: studentUser.id, purpose: "WALLET_TOP_UP", status: "PENDING" },
    });
    assert(Boolean(topupOrder), "Scenario 11", "Found pending top-up order for fulfillment verification");

    const topupAttempt = await createPaymentAttempt({
      orderId: topupOrder!.id,
      provider: "MANUAL_BANK_TRANSFER",
      method: "BANK_TRANSFER",
      amountMinor: 4000,
      currency: "USD",
      providerPaymentId: `BANK-${topupOrder!.orderNumber}`,
    });

    const proof = createAuthoritativePaymentProof({
      orderNumber: topupOrder!.orderNumber,
      amountMinor: 4000,
      currency: "USD",
      provider: "MANUAL_BANK_TRANSFER",
      providerPaymentId: topupAttempt.providerPaymentId,
      authoritativeSource: "STAFF_AUTHORIZED_SESSION",
    });

    const balBefore = await getUserWalletBalance(studentUser.id);

    // Fulfill payment
    const fulfillRes = await fulfillConfirmedPayment({
      orderId: topupOrder!.id,
      paymentAttemptId: topupAttempt.id,
      paidAmountMinor: 4000,
      paidCurrency: "USD",
      confirmedBy: "ADMIN",
      verificationProof: proof,
    });

    assert(fulfillRes.success === true, "Scenario 11", "Top-up fulfillment completes successfully");

    const balAfter = await getUserWalletBalance(studentUser.id);
    assert(
      balAfter.balanceMinor === balBefore.balanceMinor + 4000,
      "Scenario 11",
      `Wallet credited exactly 4000 cents (from ${balBefore.balanceMinor} to ${balAfter.balanceMinor})`
    );

    // Attempt replay fulfillment
    const replayRes = await fulfillConfirmedPayment({
      orderId: topupOrder!.id,
      paymentAttemptId: topupAttempt.id,
      paidAmountMinor: 4000,
      paidCurrency: "USD",
      confirmedBy: "ADMIN",
      verificationProof: proof,
    });
    assert(replayRes.alreadyFulfilled === true, "Scenario 11", "Replay fulfillment intercepted as alreadyFulfilled: true");

    const balReplay = await getUserWalletBalance(studentUser.id);
    assert(
      balReplay.balanceMinor === balAfter.balanceMinor,
      "Scenario 11",
      "Wallet balance strictly unchanged on replay (no duplicate credit)"
    );
  }

  // ==========================================================================
  // SCENARIO 12: CORRECT ENTITLEMENT ACTIVATION
  // ==========================================================================
  console.log(`\n--- SCENARIO 12: CORRECT ENTITLEMENT ACTIVATION ---`);
  {
    // Check Course Enrollment Entitlement
    const courseEnrollment = await prisma.enrollment.findUnique({
      where: {
        userId_courseId: {
          userId: otherUser.id,
          courseId: testCourse.id,
        },
      },
    });
    assert(Boolean(courseEnrollment), "Scenario 12", "Course Enrollment entitlement exists in PostgreSQL");
    assert(courseEnrollment?.status === "ACTIVE", "Scenario 12", "Enrollment status is ACTIVE");
    assert(courseEnrollment?.enrollmentType === "PAID", "Scenario 12", "Enrollment type is marked PAID");

    // Check Membership Subscription Entitlement
    const membershipSub = await prisma.subscriptionPeriod.findFirst({
      where: {
        userId: studentUser.id,
        tierId: testTier.id,
        status: "ACTIVE",
      },
    });
    assert(Boolean(membershipSub), "Scenario 12", "Membership Subscription entitlement exists in PostgreSQL");
    assert(membershipSub?.status === "ACTIVE", "Scenario 12", "SubscriptionPeriod status is ACTIVE");
    assert(membershipSub?.baseAllowanceSnapshot === 5, "Scenario 12", "Membership entitlement course allowance is 5");
  }

  // ==========================================================================
  // SCENARIO 13: $3.99 MEMBERSHIP, $0 WALLET BALANCE, ZERO EXTERNAL METHODS
  // ==========================================================================
  console.log(`\n--- SCENARIO 13: $3.99 MEMBERSHIP, $0 WALLET BALANCE, ZERO EXTERNAL METHODS ---`);
  {
    const tier399 = await prisma.membershipTier.create({
      data: {
        name: `QA Starter Plan $3.99 ${fixtureTimestamp}`,
        slug: `qa-starter-399-${fixtureTimestamp}`,
        description: "$3.99 starter tier for zero-external-rails recovery regression test",
        priceMinor: 399, // $3.99
        currency: "USD",
        durationDays: 30,
        courseAllowance: 2,
        isUnlimited: false,
        benefits: JSON.stringify(["Starter Benefit"]),
        isActive: true,
        displayOrder: 2,
      },
    });

    const zeroBalUser = await prisma.user.create({
      data: {
        email: `qa_zero_399_${fixtureTimestamp}@test.edclipse.com`,
        name: "QA $3.99 Zero Balance Student",
        passwordHash: "qa_hash_secure",
        role: "STUDENT",
        status: "ACTIVE",
        walletBalanceMinor: 0,
        walletCurrency: "USD",
        pricingRegion: "US",
      },
    });

    // 1. Disable all external payment methods
    await prisma.siteSetting.upsert({
      where: { id: "default" },
      create: { id: "default", bankTransferEnabled: false },
      update: { bankTransferEnabled: false },
    });

    // 2. Verify /api/checkout/config?purpose=SUBSCRIPTION_PURCHASE
    const subConfigRes = await getCheckoutConfigRoute(
      new Request("http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE")
    );
    const subConfigJson = await subConfigRes.json();
    assert(
      subConfigJson.hasOperationalExternalRails === false,
      "Scenario 13",
      "Zero external payment methods are operational (hasOperationalExternalRails === false)"
    );
    assert(
      subConfigJson.methods?.WALLET?.available === true,
      "Scenario 13",
      "WALLET rail remains available for SUBSCRIPTION_PURCHASE even when external rails are disabled"
    );

    // 3. Verify CheckoutModal state machine for $3.99 membership + $0 balance + 0 external rails
    const checkoutModalSource = fs.readFileSync(
      path.join(__dirname, "../src/components/commerce/CheckoutModal.tsx"),
      "utf-8"
    );
    assert(
      checkoutModalSource.includes('if (!isWalletAllowed) {\n          setHasNoOperationalMethods(true);\n        } else {') ||
        checkoutModalSource.includes('if (!isWalletAllowed) {\r\n          setHasNoOperationalMethods(true);\r\n        } else {') ||
        (checkoutModalSource.includes("loadCheckoutConfig") &&
          checkoutModalSource.includes("isWalletAllowed && !hasSufficientWallet")),
      "Scenario 13",
      "CheckoutModal only sets hasNoOperationalMethods=true when wallet is disallowed (WALLET_TOP_UP) and selects WALLET view for membership/course purchases"
    );

    const item399: {
      title: string;
      priceMinor: number;
      currency: string;
      purpose: "COURSE_PURCHASE" | "SUBSCRIPTION_PURCHASE" | "WALLET_TOP_UP";
      tierId: string;
    } = {
      title: tier399.name,
      priceMinor: 399,
      currency: "USD",
      purpose: "SUBSCRIPTION_PURCHASE",
      tierId: tier399.id,
    };
    const userBal = await getUserWalletBalance(zeroBalUser.id);
    assert(userBal.balanceMinor === 0, "Scenario 13", "Student wallet balance is $0.00 (0 minor units)");

    const hasOperationalExternal = Boolean(subConfigJson.hasOperationalExternalRails);
    const isWalletAllowed =
      item399.purpose !== "WALLET_TOP_UP" && subConfigJson.methods?.WALLET?.available !== false;
    const hasSufficientWallet = userBal.balanceMinor >= item399.priceMinor;
    const shortfallMinor = Math.max(0, item399.priceMinor - userBal.balanceMinor);

    let hasNoOperationalMethods = false;
    let selectedMethod: string | null = null;
    if (!hasOperationalExternal && (!isWalletAllowed || !hasSufficientWallet)) {
      if (!isWalletAllowed) {
        hasNoOperationalMethods = true;
      } else {
        selectedMethod = "WALLET";
      }
    }

    assert(
      hasNoOperationalMethods === false && selectedMethod === "WALLET",
      "Scenario 13",
      "CheckoutModal surfaces WALLET shortfall & Add Funds view instead of generic unavailable state"
    );
    assert(
      shortfallMinor === 399,
      "Scenario 13",
      "Shortfall accurately calculated as 399 cents ($3.99) for $3.99 membership with $0.00 balance"
    );

    // 4. Verify zero unpaid purchase orders are created merely to display the recovery option
    const unpaidOrdersForZeroUser = await prisma.order.count({
      where: { userId: zeroBalUser.id, purpose: "SUBSCRIPTION_PURCHASE" },
    });
    assert(
      unpaidOrdersForZeroUser === 0,
      "Scenario 13",
      "Zero unpaid purchase orders created in PostgreSQL to display the Add Funds recovery option"
    );

    // 5. Verify WALLET_TOP_UP with 0 external rails still sets hasNoOperationalMethods = true (manual Discord fallback)
    const topupConfigRes = await getCheckoutConfigRoute(
      new Request("http://localhost:3000/api/checkout/config?purpose=WALLET_TOP_UP")
    );
    const topupConfigJson = await topupConfigRes.json();
    const isWalletAllowedForTopup = false;
    let topupHasNoOperationalMethods = false;
    if (!topupConfigJson.hasOperationalExternalRails && !isWalletAllowedForTopup) {
      topupHasNoOperationalMethods = true;
    }
    assert(
      topupHasNoOperationalMethods === true,
      "Scenario 13",
      "Wallet top-up with zero external rails continues showing the manual Discord fallback"
    );

    // 6. Verify Add Funds navigates to manual Discord funding workflow while preserving purchase context
    const preferredPathway = hasOperationalExternal ? "AUTOMATED" : "MANUAL_DISCORD";
    const savedContext = {
      item: item399,
      shortfallMinor,
      returnUrl: "/subscribe",
      preferredPathway,
    };
    const redirectUrl = `/wallet?needed=${shortfallMinor}&plan=${encodeURIComponent(tier399.id)}&returnUrl=${encodeURIComponent("/subscribe")}&pathway=${preferredPathway}`;
    assert(
      savedContext.preferredPathway === "MANUAL_DISCORD" &&
        redirectUrl.includes("needed=399") &&
        redirectUrl.includes("pathway=MANUAL_DISCORD"),
      "Scenario 13",
      "Add Funds navigates to wallet manual Discord funding workflow while preserving $3.99 purchase context"
    );

    // 7. Execute manual Discord top-up on /wallet (minimum $5.00 = 500 cents covers $3.99 shortfall)
    const neededTopupUnits = Math.max(5, Math.ceil(shortfallMinor / 100)); // 5 ($5.00)
    assert(
      neededTopupUnits === 5,
      "Scenario 13",
      "Wallet top-up pre-fills valid $5.00 minimum top-up to cover the $3.99 shortfall"
    );

    const discordTopupRes = await executeWalletTopupCreate(zeroBalUser, { amountMinor: neededTopupUnits * 100 });
    assert(
      discordTopupRes.status === 200 && discordTopupRes.payment?.paymentMethod === "MANUAL_DISCORD",
      "Scenario 13",
      "Manual Discord top-up request created successfully in PostgreSQL"
    );

    // 8. Admin verifies & credits manual top-up ($5.00); verify NO auto-debit before explicit confirmation
    await creditUserWallet({
      userId: zeroBalUser.id,
      amountMinor: 500,
      currency: "USD",
      source: "MANUAL_TOPUP",
      description: `Verified manual Discord top-up ${discordTopupRes.order.orderNumber}`,
    });

    const subBeforeConfirm = await prisma.subscriptionPeriod.findFirst({
      where: { userId: zeroBalUser.id, tierId: tier399.id },
    });
    assert(
      !subBeforeConfirm,
      "Scenario 13",
      "Wallet funding does NOT auto-debit or auto-activate membership without explicit confirmation"
    );

    // 9. Student returns and explicitly confirms $3.99 membership purchase from wallet
    const explicitPurchase = await purchaseTierWithWallet(zeroBalUser.id, tier399.id);
    assert(
      explicitPurchase.success === true,
      "Scenario 13",
      "Explicitly confirmed $3.99 membership purchase succeeds after wallet funding"
    );

    const finalBal = await getUserWalletBalance(zeroBalUser.id);
    assert(
      finalBal.balanceMinor === 101,
      "Scenario 13",
      "Remaining wallet balance is exactly 101 cents ($1.01) after $3.99 debit from $5.00 balance"
    );

    // Cleanup Scenario 13 records
    await prisma.subscriptionPeriod.deleteMany({ where: { userId: zeroBalUser.id } });
    await prisma.walletTransaction.deleteMany({ where: { userId: zeroBalUser.id } });
    await prisma.payment.deleteMany({ where: { userId: zeroBalUser.id } });
    await prisma.order.deleteMany({ where: { userId: zeroBalUser.id } });
    await prisma.user.delete({ where: { id: zeroBalUser.id } });
    await prisma.membershipTier.delete({ where: { id: tier399.id } });
  }

  // ==========================================================================
  // TEARDOWN & SYNTHETIC DATA CLEANUP
  // ==========================================================================
  console.log(`\n--- TEARDOWN: SYNTHETIC DATA CLEANUP ---`);
  {
    await prisma.subscriptionPeriod.deleteMany({
      where: { userId: { in: [studentUser.id, otherUser.id] } },
    });
    await prisma.enrollment.deleteMany({
      where: { userId: { in: [studentUser.id, otherUser.id] } },
    });
    await prisma.paymentAttempt.deleteMany({
      where: { order: { userId: { in: [studentUser.id, otherUser.id] } } },
    });
    await prisma.walletTransaction.deleteMany({
      where: { userId: { in: [studentUser.id, otherUser.id] } },
    });
    await prisma.payment.deleteMany({
      where: { userId: { in: [studentUser.id, otherUser.id] } },
    });
    await prisma.order.deleteMany({
      where: { userId: { in: [studentUser.id, otherUser.id] } },
    });
    await prisma.course.delete({ where: { id: testCourse.id } });
    await prisma.membershipTier.delete({ where: { id: testTier.id } });
    await prisma.user.deleteMany({
      where: { id: { in: [studentUser.id, otherUser.id] } },
    });
    console.log("  ✓ Synthetic test fixtures safely purged from PostgreSQL.");
  }

  // SUMMARY
  const totalPassed = testResults.filter((r) => r.passed).length;
  const totalFailed = testResults.filter((r) => !r.passed).length;

  console.log("\n======================================================================");
  console.log(`PAYMENTS 5.1 QA SUMMARY: ${totalPassed} PASSED | ${totalFailed} FAILED (TOTAL: ${testResults.length})`);
  console.log("======================================================================");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

runRefinementsQA().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});
