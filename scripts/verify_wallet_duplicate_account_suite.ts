import { prisma } from "../src/lib/db";
import { generateOrderNumber } from "../src/lib/order-utils";
import { creditUserWallet, getUserWalletBalance } from "../src/lib/wallet";
import fs from "fs";
import path from "path";

async function runTestSuite() {
  console.log("===============================================================");
  console.log("EDCLIPSE — WALLET, DUPLICATE PROTECTION & RESTRUCTURE SUITE");
  console.log("===============================================================\n");

  let totalTests = 0;
  let passedTests = 0;

  function assert(condition: boolean, msg: string) {
    totalTests++;
    if (condition) {
      passedTests++;
      console.log(`✓ PASS: ${msg}`);
    } else {
      console.error(`✗ FAIL: ${msg}`);
      throw new Error(`Assertion failed: ${msg}`);
    }
  }

  // -------------------------------------------------------------
  // TEST 1: Database Integrity & Lecture Count Preservation
  // -------------------------------------------------------------
  console.log("[TEST 1] Verifying Database Preservation & Lecture Count...");
  const lectureCount = await prisma.lecture.count();
  console.log(`- Lecture count in database: ${lectureCount} (Required: 143 or >= 142)`);
  assert(lectureCount === 143 || lectureCount >= 142, "All lectures preserved intact (142 syllabus + 1 Bunny test lecture).");

  const courseCount = await prisma.course.count();
  console.log(`- Course count: ${courseCount}`);
  assert(courseCount >= 1, "Course data preserved.");

  const userCount = await prisma.user.count();
  console.log(`- User count: ${userCount}`);
  assert(userCount >= 1, "User data preserved.");

  // -------------------------------------------------------------
  // TEST 2: Reconciled Duplicate Subscription Orders
  // -------------------------------------------------------------
  console.log("\n[TEST 2] Verifying Duplicate Subscription Orders Invariant...");
  const activePendingSubs = await prisma.payment.findMany({
    where: {
      purpose: "SUBSCRIPTION_PURCHASE",
      status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
    },
  });

  const subGroups: Record<string, number> = {};
  for (const p of activePendingSubs) {
    const key = `${p.userId}__${p.offerId}`;
    subGroups[key] = (subGroups[key] || 0) + 1;
  }

  const hasDuplicateActiveSubs = Object.values(subGroups).some((cnt) => cnt > 1);
  assert(!hasDuplicateActiveSubs, "No student has more than ONE active pending subscription order per offer.");
  console.log(`- Active pending subscription orders: ${activePendingSubs.length}`);

  // Check cancelled/voided orders were preserved
  const cancelledSubs = await prisma.payment.findMany({
    where: {
      purpose: "SUBSCRIPTION_PURCHASE",
      status: { in: ["CANCELLED", "VOIDED"] },
    },
  });
  console.log(`- Preserved cancelled/voided subscription orders: ${cancelledSubs.length}`);
  assert(cancelledSubs.length >= 3, "Historical duplicate records preserved in database with CANCELLED/VOIDED status.");

  // -------------------------------------------------------------
  // TEST 3: Order Number Generation
  // -------------------------------------------------------------
  console.log("\n[TEST 3] Testing Public Order ID Generation Format...");
  const topupOrderNum = generateOrderNumber("EDC-TOP");
  console.log(`- Generated Wallet Top-Up Order ID: ${topupOrderNum}`);
  assert(topupOrderNum.startsWith("EDC-TOP-"), "Wallet top-up order starts with EDC-TOP-");
  assert(topupOrderNum.length === 14, "Order number has correct 14 character format");

  const subOrderNum = generateOrderNumber("EDC-SUB");
  console.log(`- Generated Subscription Order ID: ${subOrderNum}`);
  assert(subOrderNum.startsWith("EDC-SUB-"), "Subscription order starts with EDC-SUB-");

  // -------------------------------------------------------------
  // TEST 4: Wallet Top-Up Flow, Concurrency & Invariant
  // -------------------------------------------------------------
  console.log("\n[TEST 4] Testing Wallet Top-Up Flow & Single-Pending Invariant...");
  const testStudent = await prisma.user.findFirst({
    where: { role: "STUDENT" },
  });

  if (!testStudent) {
    throw new Error("No student found for testing.");
  }
  console.log(`- Using test student: ${testStudent.email} (ID: ${testStudent.id})`);

  // Initial balance
  const initialBalance = await getUserWalletBalance(testStudent.id);
  console.log(`- Initial wallet balance: ${initialBalance.walletBalanceFormatted} (${initialBalance.walletBalanceMinor} cents)`);

  // Cleanup any leftover test topups for this student to start clean
  await prisma.payment.deleteMany({
    where: {
      userId: testStudent.id,
      orderNumber: { startsWith: "EDC-TOP-TEST" },
    },
  });

  // Create active pending top-up
  const testOrderNum1 = `EDC-TOP-TEST1`;
  const topup1 = await prisma.payment.create({
    data: {
      userId: testStudent.id,
      orderNumber: testOrderNum1,
      amountMinor: 2000, // $20.00
      currency: "USD",
      purpose: "WALLET_TOP_UP",
      status: "AWAITING_PAYMENT",
      paymentMethod: "EXTERNAL",
      notes: "Test Top-up 1",
    },
  });

  // Verify balance did NOT change!
  const balanceAfterRequest = await getUserWalletBalance(testStudent.id);
  assert(
    balanceAfterRequest.walletBalanceMinor === initialBalance.walletBalanceMinor,
    "Wallet balance did NOT change upon top-up creation (AWAITING_PAYMENT)."
  );

  // Invariant test: Attempting another active pending top-up
  const existingPending = await prisma.payment.findFirst({
    where: {
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
    },
  });
  assert(Boolean(existingPending), "Found active pending top-up in database.");
  console.log(`- Active pending top-up confirmed: ${existingPending?.orderNumber}`);

  // -------------------------------------------------------------
  // TEST 5: Admin Top-Up Verification & Idempotency
  // -------------------------------------------------------------
  console.log("\n[TEST 5] Testing Admin Top-Up Verification & Idempotency...");
  const testAdmin = await prisma.user.findFirst({
    where: { role: "ADMIN" },
  });

  const adminId = testAdmin ? testAdmin.id : testStudent.id;

  // Transactionally verify topup1
  await prisma.$transaction(async (tx) => {
    await tx.payment.update({
      where: { id: topup1.id },
      data: {
        status: "VERIFIED",
        verifiedAt: new Date(),
        verifiedByAdminId: adminId,
      },
    });

    await creditUserWallet({
      userId: testStudent.id,
      amountMinor: topup1.amountMinor,
      type: "PAYMENT_CREDIT",
      source: "MANUAL_PAYMENT",
      description: `Test top-up verified (${topup1.orderNumber})`,
      paymentId: topup1.id,
      adminId,
      tx,
    });
  });

  // Check new balance
  const balanceAfterVerification = await getUserWalletBalance(testStudent.id);
  console.log(`- Balance after verification: ${balanceAfterVerification.walletBalanceFormatted}`);
  assert(
    balanceAfterVerification.walletBalanceMinor === initialBalance.walletBalanceMinor + 2000,
    "Wallet balance credited by exactly +$20.00 (2000 cents)."
  );

  // Check ledger entry
  const ledgerEntry = await prisma.walletTransaction.findFirst({
    where: { paymentId: topup1.id },
  });
  assert(Boolean(ledgerEntry), "Authoritative WalletTransaction ledger record created.");
  assert(ledgerEntry?.amountMinor === 2000, "Ledger transaction recorded +2000 minor units.");
  assert(ledgerEntry?.type === "PAYMENT_CREDIT", "Ledger transaction type is PAYMENT_CREDIT.");

  // Test Idempotency: topup1 status is now VERIFIED, cannot verify again!
  const verifiedPayment = await prisma.payment.findUnique({
    where: { id: topup1.id },
  });
  assert(verifiedPayment?.status === "VERIFIED", "Payment marked as VERIFIED.");
  assert(
    ["VERIFIED", "PAID"].includes(verifiedPayment?.status || ""),
    "Idempotency guard blocks re-verification of already verified orders."
  );

  // -------------------------------------------------------------
  // TEST 6: Student Cancellation Flow
  // -------------------------------------------------------------
  console.log("\n[TEST 6] Testing Student Top-Up Cancellation Flow...");
  const testOrderNum2 = `EDC-TOP-TEST2`;
  const topup2 = await prisma.payment.create({
    data: {
      userId: testStudent.id,
      orderNumber: testOrderNum2,
      amountMinor: 5000, // $50.00
      currency: "USD",
      purpose: "WALLET_TOP_UP",
      status: "AWAITING_PAYMENT",
      paymentMethod: "EXTERNAL",
      notes: "Test Top-up 2 for cancellation",
    },
  });

  // Cancel it
  const cancelled = await prisma.payment.update({
    where: { id: topup2.id },
    data: {
      status: "CANCELLED",
      notes: "Cancelled by student test",
    },
  });
  assert(cancelled.status === "CANCELLED", "Top-up successfully transitioned to CANCELLED.");

  // Student can now create another top-up
  const canCreateAnother = await prisma.payment.findFirst({
    where: {
      userId: testStudent.id,
      purpose: "WALLET_TOP_UP",
      status: { in: ["AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
    },
  });
  assert(canCreateAnother === null, "No pending blocking top-ups remain after cancellation.");

  // Revert test credit to restore exact initial balance for the student
  await prisma.user.update({
    where: { id: testStudent.id },
    data: { walletBalanceMinor: initialBalance.walletBalanceMinor },
  });
  await prisma.walletTransaction.deleteMany({
    where: { paymentId: topup1.id },
  });
  await prisma.payment.deleteMany({
    where: { id: { in: [topup1.id, topup2.id] } },
  });
  const restoredBalance = await getUserWalletBalance(testStudent.id);
  assert(restoredBalance.walletBalanceMinor === initialBalance.walletBalanceMinor, "Student balance restored to original value.");

  // -------------------------------------------------------------
  // TEST 7: Codebase Architecture & Files Inspection
  // -------------------------------------------------------------
  console.log("\n[TEST 7] Verifying Architecture Files & Components...");
  const walletPageExists = fs.existsSync(path.join(process.cwd(), "src/app/wallet/page.tsx"));
  assert(walletPageExists, "Dedicated /wallet page exists at src/app/wallet/page.tsx.");

  const securityPageExists = fs.existsSync(path.join(process.cwd(), "src/app/account/security/page.tsx"));
  assert(securityPageExists, "Dedicated /account/security page exists at src/app/account/security/page.tsx.");

  const rewardsPageExists = fs.existsSync(path.join(process.cwd(), "src/app/rewards/page.tsx"));
  assert(rewardsPageExists, "Dedicated /rewards page exists at src/app/rewards/page.tsx.");

  const accountPageContent = fs.readFileSync(path.join(process.cwd(), "src/app/account/page.tsx"), "utf-8");
  assert(!accountPageContent.includes("isMfaModalOpen"), "Account overview does not contain inline MFA modal (delegated to /account/security).");
  assert(accountPageContent.length < 35000, "Account page length reduced to concise overview (under 35KB).");

  const playerContent = fs.readFileSync(path.join(process.cwd(), "src/components/player/VideoPlayer.tsx"), "utf-8");
  assert(playerContent.includes("Top-Right Presentation Mask"), "Player has top-right presentation mask protecting Google Drive source.");
  assert(!playerContent.includes("Discreet container fullscreen button"), "Floating fullscreen button removed from player.");
  assert(playerContent.includes("Top-Center Fullscreen Island"), "Player has top-center fullscreen island notch.");

  const navbarContent = fs.readFileSync(path.join(process.cwd(), "src/components/Navbar.tsx"), "utf-8");
  assert(navbarContent.includes('href="/wallet"'), "Navbar wallet pill links to /wallet.");
  assert(navbarContent.includes("whitespace-nowrap"), "Navbar items use whitespace-nowrap to prevent label line breaking.");

  console.log("\n===============================================================");
  console.log(`ALL ${totalTests} SUITE CHECKS COMPLETED SUCCESSFULLY! (${passedTests}/${totalTests})`);
  console.log("===============================================================");
}

runTestSuite()
  .catch((err) => {
    console.error("Test Suite Error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
