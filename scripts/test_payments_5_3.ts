/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.3 — REAL POSTGRESQL INTEGRATION & SECURITY TEST SUITE
 * ============================================================================
 *
 * Verifies all requirements of GitHub Issue #8 against the isolated local
 * PostgreSQL 16 instance:
 * 1. Root-Cause Checkout Fix & Unified Availability Engine across Membership,
 *    Course Purchase, and Wallet Top-Up (`WALLET_TOP_UP`, `SUBSCRIPTION_PURCHASE`,
 *    `COURSE_PURCHASE`).
 * 2. Five Admin-Controlled Presentation Statuses (`AVAILABLE`, `COMING_SOON`,
 *    `UNDER_MAINTENANCE`, `CURRENTLY_UNAVAILABLE`, `HIDDEN`) with custom messages.
 * 3. Hard Backend Readiness Enforcement (`METHOD_READINESS_FAILED` when trying
 *    to mark unconfigured INR/USD bank transfers, Safepay, NOWPayments, or
 *    Telegram Stars as `AVAILABLE`).
 * 4. Scheduled Maintenance Windows (`maintenanceStartsAt`, `maintenanceEndsAt`,
 *    `maintenanceTimezone`) + safe survival of in-flight pending payments.
 * 5. INR Bank Transfer / UPI (`BANK_TRANSFER_INR`) defaulting to `COMING_SOON`
 *    until a verified INR receiving account is configured & enabled.
 * 6. Local PKR Settlement Methods (`BANK_TRANSFER_PKR`, `JAZZCASH_PKR`,
 *    `EASYPAISA_PKR`, `SADAPAY_PKR`) + Server-Validated `USD -> PKR` FX Quote
 *    locked on `Order` and `PaymentAttempt` + Quote Expiry & Staff Settlement
 *    Verification (`PKR` settled funds verified -> `USD` order/wallet fulfilled).
 * 7. Telegram Stars (`TELEGRAM_STARS_XTR`) separated as XTR method, non-selectable
 *    `COMING_SOON` until Bot API & explicit XTR pricing are configured.
 * 8. RBAC & Immutable Audit Logging (`PAYMENT_METHOD_AVAILABILITY_UPDATED`).
 */

import Module from "module";
import { NextRequest } from "next/server";

let currentMockSessionToken = "";

const originalLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "next/headers") {
    return {
      cookies: async () => ({
        get: (name: string) => {
          if (name === "private_lms_session" && currentMockSessionToken) {
            return { name: "private_lms_session", value: currentMockSessionToken };
          }
          return undefined;
        },
        set: () => {},
        delete: () => {},
      }),
      headers: async () => new Headers(),
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

function setActiveSessionCookie(token: string | null) {
  currentMockSessionToken = token || "";
}

let passed = 0;
let failed = 0;

function assert(condition: boolean, label: string, detail?: string) {
  if (condition) {
    passed++;
    console.log(`  ✅ PASS: ${label}`);
  } else {
    failed++;
    console.error(`  ❌ FAIL: ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

async function runTests() {
  console.log("============================================================================");
  console.log("🚀 STARTING EDCLIPSE PAYMENTS 5.3 POSTGRESQL INTEGRATION TEST SUITE");
  console.log("============================================================================");

  const { prisma } = await import("../src/lib/db");
  const { signSessionToken } = await import("../src/lib/auth-server");
  const { updateBankTransferConfig } = await import("../src/lib/payments/bank-config");
  const { updateFxPricingConfig, parseFxRateToMicros } = await import("../src/lib/payments/regional");
  const { GET: getCheckoutConfig } = await import("../src/app/api/checkout/config/route");
  const {
    GET: getAdminAvailability,
    PUT: putAdminAvailability,
  } = await import("../src/app/api/admin/payments/availability/route");
  const {
    POST: postAdminBankAccount,
  } = await import("../src/app/api/admin/payments/bank-accounts/route");
  const {
    PATCH: patchAdminBankAccount,
  } = await import("../src/app/api/admin/payments/bank-accounts/[id]/route");
  const { POST: createOrderRoute } = await import("../src/app/api/checkout/create-order/route");
  const { POST: createAttemptRoute } = await import("../src/app/api/checkout/create-attempt/route");
  const { POST: uploadReceiptRoute } = await import("../src/app/api/orders/[id]/receipt/route");
  const { POST: approveTransferRoute } = await import("../src/app/api/admin/payments/orders/[id]/approve-transfer/route");

  const runId = Date.now().toString().slice(-6);
  const adminEmail = `admin_p53_${runId}@edclipse.test`;
  const unprivStaffEmail = `staff_noperm_p53_${runId}@edclipse.test`;
  const usdStudentEmail = `student_usd_p53_${runId}@edclipse.test`;

  let adminId = "";
  let unprivStaffId = "";
  let usdStudentId = "";
  let courseId = "";
  let tierId = "";
  const createdBankAccountIds: string[] = [];
  const createdOrderIds: string[] = [];

  try {
    // Reset test environment cleanly
    await prisma.paymentAttempt.updateMany({
      where: { bankAccountId: { not: null } },
      data: { bankAccountId: null },
    });
    await prisma.bankAccount.deleteMany({});
    await prisma.paymentMethodAvailability.deleteMany({});

    await updateBankTransferConfig({
      bankTransferEnabled: false,
      bankName: null,
      bankAccountTitle: null,
      bankAccountNumber: null,
      bankIban: null,
    });

    await updateFxPricingConfig({
      pricingMode: "MANUAL",
      fxRatePKR: 278.5,
      fxRateINR: 83.5,
      fxProvider: "ADMIN_CONFIGURED_RATE",
      fxRoundingMode: "WHOLE_MAJOR",
      fxMaxAgeMinutes: 10080,
      fxRatesUpdatedAt: new Date(),
    });

    // Create test actors
    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        name: "Payments 5.3 Admin",
        passwordHash: "hash",
        role: "SUPER_ADMIN",
        status: "ACTIVE",
        superAdminClaimedAt: new Date(),
        pricingRegion: "GLOBAL",
      },
    });
    adminId = adminUser.id;

    const unprivStaff = await prisma.user.create({
      data: {
        email: unprivStaffEmail,
        name: "Unprivileged Staff 5.3",
        passwordHash: "hash",
        role: "SUPPORT",
        status: "ACTIVE",
        pricingRegion: "GLOBAL",
      },
    });
    unprivStaffId = unprivStaff.id;

    const usdStudent = await prisma.user.create({
      data: {
        email: usdStudentEmail,
        name: "USD Student",
        passwordHash: "hash",
        role: "STUDENT",
        status: "ACTIVE",
        pricingRegion: "GLOBAL",
        walletCurrency: "USD",
        walletBalanceMinor: 0,
      },
    });
    usdStudentId = usdStudent.id;

    const course = await prisma.course.create({
      data: {
        title: `Payments 5.3 Course ${runId}`,
        slug: `payments-5-3-course-${runId}`,
        description: "Test course for Payments 5.3",
        status: "PUBLISHED",
        priceMinor: 2999,
        currency: "USD",
        pricePKRMinor: 450000,
        priceINRMinor: 150000,
      },
    });
    courseId = course.id;

    const tier = await prisma.membershipTier.upsert({
      where: { slug: `pro-p53-${runId}` },
      create: {
        name: `Pro Membership ${runId}`,
        slug: `pro-p53-${runId}`,
        priceMinor: 399,
        currency: "USD",
        pricePKRMinor: 111100,
        priceINRMinor: 35000,
        durationDays: 30,
        courseAllowance: 5,
      },
      update: {
        priceMinor: 399,
        pricePKRMinor: 111100,
      },
    });
    tierId = tier.id;

    const adminToken = await signSessionToken({
      userId: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      role: "SUPER_ADMIN",
      status: "ACTIVE",
    });
    const unprivToken = await signSessionToken({
      userId: unprivStaff.id,
      email: unprivStaff.email,
      name: unprivStaff.name,
      role: "SUPPORT",
      status: "ACTIVE",
    });
    const usdStudentToken = await signSessionToken({
      userId: usdStudent.id,
      email: usdStudent.email,
      name: usdStudent.name,
      role: "STUDENT",
      status: "ACTIVE",
    });

    // =========================================================================
    // SECTION 1: DEFAULT AVAILABILITY CATALOG & READINESS ENFORCEMENT
    // =========================================================================
    console.log("\n--- Section 1: Default Availability Catalog & Backend Readiness Enforcement ---");

    setActiveSessionCookie(adminToken);
    const initAvailRes = await getAdminAvailability();
    const initAvailJson = await initAvailRes.json();
    assert(initAvailRes.status === 200, "GET /api/admin/payments/availability returns 200 for ADMIN");

    const catalogMap = new Map<string, any>(
      (initAvailJson.methods || []).map((m: any) => [m.key, m])
    );
    assert(catalogMap.has("WALLET_USD"), "Catalog contains WALLET_USD");
    assert(catalogMap.has("BANK_TRANSFER_PKR"), "Catalog contains BANK_TRANSFER_PKR");
    assert(catalogMap.has("JAZZCASH_PKR"), "Catalog contains JAZZCASH_PKR");
    assert(catalogMap.has("EASYPAISA_PKR"), "Catalog contains EASYPAISA_PKR");
    assert(catalogMap.has("SADAPAY_PKR"), "Catalog contains SADAPAY_PKR");
    assert(catalogMap.has("BANK_TRANSFER_USD"), "Catalog contains BANK_TRANSFER_USD");
    assert(catalogMap.has("BANK_TRANSFER_INR"), "Catalog contains BANK_TRANSFER_INR");
    assert(catalogMap.has("CARD_SAFEPAY"), "Catalog contains CARD_SAFEPAY");
    assert(catalogMap.has("CRYPTO_NOWPAYMENTS"), "Catalog contains CRYPTO_NOWPAYMENTS");
    assert(catalogMap.has("TELEGRAM_STARS_XTR"), "Catalog contains TELEGRAM_STARS_XTR");

    // Verify INR defaults to COMING_SOON and is visible but not selectable
    const inrDefault = catalogMap.get("BANK_TRANSFER_INR");
    assert(
      inrDefault?.effectiveStatus === "COMING_SOON" &&
        inrDefault?.isVisibleToStudent === true &&
        inrDefault?.isSelectable === false,
      "BANK_TRANSFER_INR defaults to COMING_SOON (visible, non-selectable)"
    );

    // Verify Telegram Stars XTR defaults to COMING_SOON with currencyScope XTR
    const tgDefault = catalogMap.get("TELEGRAM_STARS_XTR");
    assert(
      tgDefault?.effectiveStatus === "COMING_SOON" &&
        tgDefault?.currencyScope === "XTR" &&
        tgDefault?.category === "TELEGRAM_STARS" &&
        tgDefault?.isSelectable === false,
      "TELEGRAM_STARS_XTR is separated as XTR method and defaults to COMING_SOON (non-selectable)"
    );

    // Hard Backend Readiness Check: Try to set BANK_TRANSFER_INR to AVAILABLE with no INR bank account
    const forceInrAvailRes = await putAdminAvailability(
      new NextRequest("http://localhost:3000/api/admin/payments/availability", {
        method: "PUT",
        body: JSON.stringify({
          methodKey: "BANK_TRANSFER_INR",
          status: "AVAILABLE",
        }),
      })
    );
    const forceInrAvailJson = await forceInrAvailRes.json();
    assert(
      forceInrAvailRes.status === 400 && forceInrAvailJson.code === "METHOD_READINESS_FAILED",
      "Backend blocks setting BANK_TRANSFER_INR to AVAILABLE when no verified INR account exists"
    );

    // Hard Backend Readiness Check: Try to set TELEGRAM_STARS_XTR to AVAILABLE without Bot API credentials
    const forceTgAvailRes = await putAdminAvailability(
      new NextRequest("http://localhost:3000/api/admin/payments/availability", {
        method: "PUT",
        body: JSON.stringify({
          methodKey: "TELEGRAM_STARS_XTR",
          status: "AVAILABLE",
        }),
      })
    );
    const forceTgAvailJson = await forceTgAvailRes.json();
    assert(
      forceTgAvailRes.status === 400 && forceTgAvailJson.code === "METHOD_READINESS_FAILED",
      "Backend blocks setting TELEGRAM_STARS_XTR to AVAILABLE when Bot API credentials are unconfigured"
    );

    // Verify RBAC: unprivileged staff cannot update availability
    setActiveSessionCookie(unprivToken);
    const unprivPutRes = await putAdminAvailability(
      new NextRequest("http://localhost:3000/api/admin/payments/availability", {
        method: "PUT",
        body: JSON.stringify({
          methodKey: "BANK_TRANSFER_INR",
          status: "COMING_SOON",
          customMessage: "Unauthorized update",
        }),
      })
    );
    assert(unprivPutRes.status === 403, "Unprivileged staff gets 403 Forbidden on PUT /api/admin/payments/availability");

    // =========================================================================
    // SECTION 2: ROOT-CAUSE FIX — USD CHECKOUT & WALLET TOP-UP WITH PKR BANK ACCOUNT
    // =========================================================================
    console.log("\n--- Section 2: Root-Cause Fix — USD Checkout & Wallet Top-Up with PKR Bank Account ---");

    setActiveSessionCookie(adminToken);

    // Create & enable a verified Meezan Bank PKR account (Raast / IBAN) and a JazzCash PKR account
    const createMeezanRes = await postAdminBankAccount(
      new NextRequest("http://localhost:3000/api/admin/payments/bank-accounts", {
        method: "POST",
        body: JSON.stringify({
          nickname: "Meezan PKR Primary",
          bankName: "Meezan Bank",
          accountTitle: "Edclipse Pvt Ltd",
          accountNumber: "01012345678901",
          iban: "PK36MEZN0001012345678901",
          raastId: "03001234567",
          localMethod: "Raast / IBAN",
          currency: "PKR",
          currencyVerified: true,
        }),
      })
    );
    const createMeezanJson = await createMeezanRes.json();
    const meezanId = createMeezanJson.bankAccount.id;
    createdBankAccountIds.push(meezanId);

    await patchAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${meezanId}`, {
        method: "PATCH",
        body: JSON.stringify({ isEnabled: true, isDefault: true, currencyVerified: true }),
      }),
      { params: Promise.resolve({ id: meezanId }) }
    );

    const createJazzRes = await postAdminBankAccount(
      new NextRequest("http://localhost:3000/api/admin/payments/bank-accounts", {
        method: "POST",
        body: JSON.stringify({
          nickname: "JazzCash PKR Business",
          bankName: "JazzCash",
          accountTitle: "Edclipse Mobile",
          accountNumber: "03019876543",
          raastId: "03019876543",
          localMethod: "JazzCash",
          currency: "PKR",
          currencyVerified: true,
        }),
      })
    );
    const createJazzJson = await createJazzRes.json();
    const jazzId = createJazzJson.bankAccount.id;
    createdBankAccountIds.push(jazzId);

    await patchAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${jazzId}`, {
        method: "PATCH",
        body: JSON.stringify({ isEnabled: true, currencyVerified: true }),
      }),
      { params: Promise.resolve({ id: jazzId }) }
    );

    await updateBankTransferConfig({ bankTransferEnabled: true });

    // Now test the exact live bug scenario:
    // Only PKR bank accounts are enabled (0 USD accounts). Student opens:
    // 1. Wallet Top-Up ($20.00 USD)
    // 2. Membership Checkout ($3.99 USD)
    // 3. Course Checkout ($29.99 USD)
    setActiveSessionCookie(usdStudentToken);

    const topupCfgWithUsdRes = await getCheckoutConfig(
      new Request("http://localhost:3000/api/checkout/config?purpose=WALLET_TOP_UP&currency=USD&amountMinor=2000")
    );
    const topupCfgWithUsd = await topupCfgWithUsdRes.json();

    const topupCfgWithPkrRes = await getCheckoutConfig(
      new Request("http://localhost:3000/api/checkout/config?purpose=WALLET_TOP_UP&walletCurrency=USD&currency=PKR&amountMinor=2000")
    );
    const topupCfgWithPkr = await topupCfgWithPkrRes.json();

    assert(
      topupCfgWithUsd.methods?.BANK_TRANSFER?.available === false &&
        topupCfgWithPkr.hasOperationalExternalRails === true &&
        topupCfgWithPkr.methods?.BANK_TRANSFER?.available === true,
      "Payments 5.3.1: USD checkout never offers PKR bank transfer, while selecting currency=PKR enables PKR bank transfer with USD->PKR quote"
    );

    const pkrMethodInTopup = (topupCfgWithPkr.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_PKR"
    );
    const jazzMethodInTopup = (topupCfgWithPkr.methodCatalog || []).find(
      (m: any) => m.key === "JAZZCASH_PKR"
    );
    assert(
      pkrMethodInTopup?.effectiveStatus === "AVAILABLE" &&
        pkrMethodInTopup?.isSelectable === true &&
        pkrMethodInTopup?.settlementQuote?.baseAmountMinor === 2000 &&
        pkrMethodInTopup?.settlementQuote?.baseCurrency === "USD" &&
        pkrMethodInTopup?.settlementQuote?.settlementAmountMinor === 557000 &&
        pkrMethodInTopup?.settlementQuote?.settlementCurrency === "PKR",
      "BANK_TRANSFER_PKR is AVAILABLE for $20.00 USD top-up (when currency=PKR selected) with exact USD->PKR quote (Rs 5,570.00 @ 278.50)"
    );
    assert(
      jazzMethodInTopup?.effectiveStatus === "AVAILABLE" &&
        jazzMethodInTopup?.isSelectable === true &&
        jazzMethodInTopup?.settlementQuote?.settlementAmountMinor === 557000,
      "JAZZCASH_PKR is AVAILABLE as a distinct local PKR method with exact USD->PKR quote"
    );

    // Check Membership ($3.99 USD -> Rs 1,111.00 PKR) config when currency=PKR is selected
    const subCfgRes = await getCheckoutConfig(
      new Request("http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&currency=PKR&amountMinor=399")
    );
    const subCfgJson = await subCfgRes.json();
    const subPkrMethod = (subCfgJson.methodCatalog || []).find((m: any) => m.key === "BANK_TRANSFER_PKR");
    assert(
      subCfgJson.methods?.BANK_TRANSFER?.available === true &&
        subPkrMethod?.isSelectable === true &&
        subPkrMethod?.settlementQuote?.settlementCurrency === "PKR" &&
        subPkrMethod?.settlementQuote?.settlementAmountMinor === 111100,
      "Membership ($3.99 USD with currency=PKR) offers BANK_TRANSFER_PKR with server-validated PKR quote (Rs 1,111.00)"
    );

    // =========================================================================
    // SECTION 3: END-TO-END USD -> PKR SETTLEMENT & STAFF APPROVAL VERIFICATION
    // =========================================================================
    console.log("\n--- Section 3: End-to-End USD -> PKR Settlement & Staff Verification ---");

    // Student creates a $20.00 USD Wallet Top-Up order with PKR settlement currency
    const topupOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "WALLET_TOP_UP",
          amountMinor: 2000,
          currency: "PKR",
        }),
      })
    );
    const topupOrderJson = await topupOrderRes.json();
    assert(
      topupOrderRes.status === 200 && topupOrderJson.order?.currency === "USD" && topupOrderJson.order?.amountMinor === 2000,
      "Created $20.00 USD WALLET_TOP_UP order settled in PKR when PKR bank accounts are enabled"
    );
    const topupOrderId = topupOrderJson.order.id;
    createdOrderIds.push(topupOrderId);

    // Student selects JAZZCASH_PKR (or jazzId)
    const jazzAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: topupOrderId,
          method: "BANK_TRANSFER",
          subMethod: "JAZZCASH_PKR",
          bankAccountId: jazzId,
        }),
      })
    );
    const jazzAttemptJson = await jazzAttemptRes.json();
    assert(
      jazzAttemptRes.status === 200 &&
        jazzAttemptJson.attempt?.subMethod === "JAZZCASH_PKR" &&
        jazzAttemptJson.attempt?.settlementQuote?.baseAmountMinor === 2000 &&
        jazzAttemptJson.attempt?.settlementQuote?.settlementAmountMinor === 557000 &&
        jazzAttemptJson.attempt?.settlementQuote?.settlementCurrency === "PKR",
      "PaymentAttempt locks JAZZCASH_PKR subMethod and cross-currency quote ($20.00 USD -> Rs 5,570.00 PKR)"
    );

    // Verify DB Order and PaymentAttempt persisted the settlement snapshot
    const dbTopupOrder = await prisma.order.findUnique({ where: { id: topupOrderId } });
    assert(
      dbTopupOrder?.amountMinor === 2000 &&
        dbTopupOrder?.currency === "USD" &&
        dbTopupOrder?.settlementAmountMinor === 557000 &&
        dbTopupOrder?.settlementCurrency === "PKR" &&
        dbTopupOrder?.fxRateMicros === 278500000,
      "Order record immutably stores both base USD amount (2000) and PKR settlement amount (557000)"
    );

    // Student uploads receipt
    const pngBytes = Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001737501180000000049454e44ae426082",
      "hex"
    );
    const receiptForm = new FormData();
    receiptForm.append("receipt", new File([pngBytes], "jazzcash_receipt.png", { type: "image/png" }));
    receiptForm.append("notes", "Paid Rs 5,570 via JazzCash TID 99887766");

    const uploadRes = await uploadReceiptRoute(
      new NextRequest(`http://localhost:3000/api/orders/${topupOrderId}/receipt`, {
        method: "POST",
        body: receiptForm,
      }),
      { params: Promise.resolve({ id: topupOrderId }) }
    );
    const uploadJson = await uploadRes.json();
    const uploadedReceiptKey = uploadJson.receiptKey;
    assert(
      uploadRes.status === 200 && Boolean(uploadedReceiptKey),
      "Student uploaded JazzCash PKR receipt for USD top-up order"
    );

    // Staff verification: must verify PKR 557000 (not USD 2000)
    setActiveSessionCookie(adminToken);

    const wrongCurrApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost:3000/api/admin/payments/orders/${topupOrderId}/approve-transfer`, {
        method: "POST",
        body: JSON.stringify({
          fundsReceivedConfirmed: true,
          receiptKey: uploadedReceiptKey,
          settledCurrency: "USD",
          settledAmountMinor: 2000,
          settlementReference: `REF_WRONG_CURR_${runId}`,
        }),
      }),
      { params: Promise.resolve({ id: topupOrderId }) }
    );
    const wrongCurrJson = await wrongCurrApproveRes.json();
    assert(
      wrongCurrApproveRes.status === 400 && wrongCurrJson.code === "SETTLEMENT_CURRENCY_MISMATCH",
      "Staff approval rejects USD settledCurrency when payment attempt settled in PKR"
    );

    const wrongAmtApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost:3000/api/admin/payments/orders/${topupOrderId}/approve-transfer`, {
        method: "POST",
        body: JSON.stringify({
          fundsReceivedConfirmed: true,
          receiptKey: uploadedReceiptKey,
          settledCurrency: "PKR",
          settledAmountMinor: 2000, // Wrong! $20 != Rs 20
          settlementReference: `REF_WRONG_AMT_${runId}`,
        }),
      }),
      { params: Promise.resolve({ id: topupOrderId }) }
    );
    const wrongAmtJson = await wrongAmtApproveRes.json();
    assert(
      wrongAmtApproveRes.status === 400 && wrongAmtJson.code === "UNDERPAID_SETTLEMENT_BLOCKED",
      "Staff approval rejects Rs 20.00 (2000 paisas) and requires exact converted Rs 5,570.00 (557000 paisas)"
    );

    const validApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost:3000/api/admin/payments/orders/${topupOrderId}/approve-transfer`, {
        method: "POST",
        body: JSON.stringify({
          fundsReceivedConfirmed: true,
          receiptKey: uploadedReceiptKey,
          settledCurrency: "PKR",
          settledAmountMinor: 557000,
          settlementReference: `JAZZCASH_SETTLED_${runId}`,
          notes: "Verified Rs 5,570 received in JazzCash business account",
        }),
      }),
      { params: Promise.resolve({ id: topupOrderId }) }
    );
    assert(validApproveRes.status === 200, "Staff approval succeeds when exact PKR 557,000 minor units verified");

    // Verify student's USD wallet was credited with $20.00 (2000 cents USD), NOT 557000 cents!
    const updatedStudent = await prisma.user.findUnique({ where: { id: usdStudentId } });
    assert(
      updatedStudent?.walletBalanceMinor === 2000 && updatedStudent?.walletCurrency === "USD",
      "Student USD wallet credited with exact base amount $20.00 (2000 cents USD) after PKR settlement approval"
    );

    // =========================================================================
    // SECTION 4: SCHEDULED MAINTENANCE WINDOWS & IN-FLIGHT PAYMENT SURVIVAL
    // =========================================================================
    console.log("\n--- Section 4: Scheduled Maintenance Windows & In-Flight Payment Survival ---");

    // First, student initiates a Course Purchase order ($29.99 USD / Rs 4,500 PKR) and creates a BANK_TRANSFER_PKR attempt BEFORE maintenance
    setActiveSessionCookie(usdStudentToken);
    const courseOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
          currency: "PKR",
        }),
      })
    );
    const courseOrderJson = await courseOrderRes.json();
    const courseOrderId = courseOrderJson.order.id;
    createdOrderIds.push(courseOrderId);

    const preMaintAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: courseOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    assert(preMaintAttemptRes.status === 200, "In-flight BANK_TRANSFER_PKR attempt created before maintenance window");

    // Admin configures an active scheduled maintenance window on BANK_TRANSFER_PKR
    setActiveSessionCookie(adminToken);

    // Validate timezone check
    const badTzRes = await putAdminAvailability(
      new NextRequest("http://localhost:3000/api/admin/payments/availability", {
        method: "PUT",
        body: JSON.stringify({
          methodKey: "BANK_TRANSFER_PKR",
          status: "AVAILABLE",
          maintenanceTimezone: "Invalid/Timezone_Name",
        }),
      })
    );
    assert(badTzRes.status === 400, "Invalid IANA timezone rejected with 400");

    const nowMs = Date.now();
    const activeWindowRes = await putAdminAvailability(
      new NextRequest("http://localhost:3000/api/admin/payments/availability", {
        method: "PUT",
        body: JSON.stringify({
          methodKey: "BANK_TRANSFER_PKR",
          status: "AVAILABLE",
          customMessage: "Scheduled Raast maintenance until +1h",
          maintenanceStartsAt: new Date(nowMs - 10 * 60 * 1000).toISOString(),
          maintenanceEndsAt: new Date(nowMs + 60 * 60 * 1000).toISOString(),
          maintenanceTimezone: "Asia/Karachi",
        }),
      })
    );
    const activeWindowJson = await activeWindowRes.json();
    assert(
      activeWindowRes.status === 200 &&
        activeWindowJson.method?.adminStatus === "AVAILABLE" &&
        activeWindowJson.method?.effectiveStatus === "UNDER_MAINTENANCE" &&
        activeWindowJson.method?.isSelectable === false,
      "Active scheduled maintenance window automatically transitions effectiveStatus to UNDER_MAINTENANCE"
    );

    // Verify AuditLog was written
    const maintAudit = await prisma.auditLog.findFirst({
      where: {
        adminId,
        action: "PAYMENT_METHOD_AVAILABILITY_UPDATED",
      },
      orderBy: { createdAt: "desc" },
    });
    assert(Boolean(maintAudit), "AuditLog records PAYMENT_METHOD_AVAILABILITY_UPDATED for BANK_TRANSFER_PKR");

    // Verify new checkout attempt on BANK_TRANSFER_PKR is blocked during maintenance
    setActiveSessionCookie(usdStudentToken);
    const subOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "SUBSCRIPTION_PURCHASE",
          tierId,
          currency: "PKR",
        }),
      })
    );
    const subOrderJson = await subOrderRes.json();
    const subOrderId = subOrderJson.order.id;
    createdOrderIds.push(subOrderId);

    const blockedAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: subOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const blockedAttemptJson = await blockedAttemptRes.json();
    assert(
      blockedAttemptRes.status === 400 && blockedAttemptJson.code === "METHOD_UNDER_MAINTENANCE",
      "Backend blocks NEW payment attempt on BANK_TRANSFER_PKR during active maintenance window"
    );

    // Verify IN-FLIGHT attempt (courseOrderId) CAN STILL upload receipt during maintenance!
    const inFlightForm = new FormData();
    inFlightForm.append("receipt", new File([pngBytes], "meezan_inflight.png", { type: "image/png" }));
    inFlightForm.append("notes", "In-flight transfer completed during maintenance");
    const inFlightUploadRes = await uploadReceiptRoute(
      new NextRequest(`http://localhost:3000/api/orders/${courseOrderId}/receipt`, {
        method: "POST",
        body: inFlightForm,
      }),
      { params: Promise.resolve({ id: courseOrderId }) }
    );
    assert(
      inFlightUploadRes.status === 200,
      "In-flight pending payment attempt created before maintenance can still upload receipt safely"
    );

    // Verify expired maintenance window automatically restores BANK_TRANSFER_PKR to AVAILABLE
    setActiveSessionCookie(adminToken);
    const expiredWindowRes = await putAdminAvailability(
      new NextRequest("http://localhost:3000/api/admin/payments/availability", {
        method: "PUT",
        body: JSON.stringify({
          methodKey: "BANK_TRANSFER_PKR",
          status: "AVAILABLE",
          maintenanceStartsAt: new Date(nowMs - 120 * 60 * 1000).toISOString(),
          maintenanceEndsAt: new Date(nowMs - 60 * 60 * 1000).toISOString(),
          maintenanceTimezone: "Asia/Karachi",
        }),
      })
    );
    const expiredWindowJson = await expiredWindowRes.json();
    assert(
      expiredWindowRes.status === 200 &&
        expiredWindowJson.method?.effectiveStatus === "AVAILABLE" &&
        expiredWindowJson.method?.isSelectable === true,
      "Expired scheduled maintenance window automatically restores BANK_TRANSFER_PKR to AVAILABLE"
    );

    // =========================================================================
    // SECTION 5: INR BANK TRANSFER / UPI ENABLEMENT & HIDDEN STATUS
    // =========================================================================
    console.log("\n--- Section 5: INR Bank Transfer / UPI Enablement & HIDDEN Status ---");

    // Add and enable a verified INR receiving account
    const createInrRes = await postAdminBankAccount(
      new NextRequest("http://localhost:3000/api/admin/payments/bank-accounts", {
        method: "POST",
        body: JSON.stringify({
          nickname: "HDFC India UPI / NEFT",
          bankName: "HDFC Bank",
          accountTitle: "Edclipse India",
          accountNumber: "50100234567890",
          routingNumber: "HDFC0001234",
          localMethod: "UPI / IMPS / NEFT",
          currency: "INR",
          currencyVerified: true,
        }),
      })
    );
    const createInrJson = await createInrRes.json();
    const inrBankId = createInrJson.bankAccount.id;
    createdBankAccountIds.push(inrBankId);

    await patchAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${inrBankId}`, {
        method: "PATCH",
        body: JSON.stringify({ isEnabled: true, isDefault: true, currencyVerified: true }),
      }),
      { params: Promise.resolve({ id: inrBankId }) }
    );

    // Now admin can set BANK_TRANSFER_INR to AVAILABLE
    const enableInrAvailRes = await putAdminAvailability(
      new NextRequest("http://localhost:3000/api/admin/payments/availability", {
        method: "PUT",
        body: JSON.stringify({
          methodKey: "BANK_TRANSFER_INR",
          status: "AVAILABLE",
        }),
      })
    );
    const enableInrAvailJson = await enableInrAvailRes.json();
    assert(
      enableInrAvailRes.status === 200 &&
        enableInrAvailJson.method?.effectiveStatus === "AVAILABLE" &&
        enableInrAvailJson.method?.isSelectable === true,
      "BANK_TRANSFER_INR transitions from COMING_SOON to AVAILABLE once a verified INR account is enabled"
    );

    // Test HIDDEN status on SADAPAY_PKR
    const hideSadaRes = await putAdminAvailability(
      new NextRequest("http://localhost:3000/api/admin/payments/availability", {
        method: "PUT",
        body: JSON.stringify({
          methodKey: "SADAPAY_PKR",
          status: "HIDDEN",
        }),
      })
    );
    const hideSadaJson = await hideSadaRes.json();
    assert(
      hideSadaRes.status === 200 &&
        hideSadaJson.method?.effectiveStatus === "HIDDEN" &&
        hideSadaJson.method?.isVisibleToStudent === false &&
        hideSadaJson.method?.isSelectable === false,
      "HIDDEN status hides SADAPAY_PKR from student checkout and marks it non-selectable"
    );

    // =========================================================================
    // SECTION 6: QUOTE EXPIRY PROTECTION ON CROSS-CURRENCY ORDERS
    // =========================================================================
    console.log("\n--- Section 6: Quote Expiry Protection on Cross-Currency Orders ---");

    setActiveSessionCookie(usdStudentToken);
    const subAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: subOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const subAttemptJson = await subAttemptRes.json();
    const subAttemptId = subAttemptJson.attempt.id;

    // Simulate quote expiration in PostgreSQL prior to receipt upload
    await prisma.paymentAttempt.update({
      where: { id: subAttemptId },
      data: { quoteExpiresAt: new Date(Date.now() - 5 * 60 * 1000) },
    });

    const expiredUploadForm = new FormData();
    expiredUploadForm.append("receipt", new File([pngBytes], "expired_quote.png", { type: "image/png" }));
    const expiredUploadRes = await uploadReceiptRoute(
      new NextRequest(`http://localhost:3000/api/orders/${subOrderId}/receipt`, {
        method: "POST",
        body: expiredUploadForm,
      }),
      { params: Promise.resolve({ id: subOrderId }) }
    );
    const expiredUploadJson = await expiredUploadRes.json();
    assert(
      expiredUploadRes.status === 409 && expiredUploadJson.code === "FX_QUOTE_EXPIRED",
      "Expired cross-currency FX quote rejects late initial receipt upload with 409 FX_QUOTE_EXPIRED"
    );

    // =========================================================================
    // SECTION 7: PR #9 HARDENING — NO FALLBACK FX RATES, QUOTE PARITY, STRICT
    //            SUBMETHODS, KILL-SWITCH & QUOTE EXPIRY / RE-QUOTE PROTECTION
    // =========================================================================
    console.log("\n--- Section 7: PR #9 Hardening — FX Fail-Closed, Parity, SubMethods & Re-Quote Safety ---");

    // 7.1 Missing FX Configuration: Remove configured FX rates and verify zero fallback rates
    await updateFxPricingConfig({
      pricingMode: "MANUAL",
      fxRatePKR: null,
      fxRateINR: null,
      fxProvider: "ADMIN_CONFIGURED_RATE",
      fxRoundingMode: "WHOLE_MAJOR",
      fxMaxAgeMinutes: 10080,
      fxRatesUpdatedAt: new Date(),
    });

    const missingFxTopupCfgPkrRes = await getCheckoutConfig(
      new Request("http://localhost:3000/api/checkout/config?purpose=WALLET_TOP_UP&walletCurrency=USD&currency=PKR&amountMinor=2000")
    );
    const missingFxTopupCfgPkr = await missingFxTopupCfgPkrRes.json();
    const missingFxPkrMethod = (missingFxTopupCfgPkr.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_PKR"
    );

    const missingFxTopupCfgInrRes = await getCheckoutConfig(
      new Request("http://localhost:3000/api/checkout/config?purpose=WALLET_TOP_UP&walletCurrency=USD&currency=INR&amountMinor=2000")
    );
    const missingFxTopupCfgInr = await missingFxTopupCfgInrRes.json();
    const missingFxInrMethod = (missingFxTopupCfgInr.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_INR"
    );
    assert(
      missingFxPkrMethod?.effectiveStatus === "CURRENTLY_UNAVAILABLE" &&
        missingFxPkrMethod?.available === false &&
        missingFxPkrMethod?.isSelectable === false &&
        missingFxPkrMethod?.readinessCode === "FX_RATE_MISSING" &&
        missingFxPkrMethod?.settlementQuote === null &&
        missingFxInrMethod?.effectiveStatus === "CURRENTLY_UNAVAILABLE" &&
        missingFxInrMethod?.readinessCode === "FX_RATE_MISSING",
      "Missing FX rate marks cross-currency methods CURRENTLY_UNAVAILABLE (FX_RATE_MISSING) and never substitutes fallback rates"
    );

    // Create a USD top-up order settled in PKR while FX is temporarily valid, then remove FX and verify create-attempt rejects with FX_RATE_MISSING
    await updateFxPricingConfig({
      fxRatePKR: 280.0,
      fxRatesUpdatedAt: new Date(),
    });
    const fxTestOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "WALLET_TOP_UP",
          amountMinor: 2500,
          currency: "PKR",
        }),
      })
    );
    const fxTestOrderJson = await fxTestOrderRes.json();
    const fxTestOrderId = fxTestOrderJson.order.id;
    createdOrderIds.push(fxTestOrderId);

    await updateFxPricingConfig({
      fxRatePKR: null,
      fxRateINR: null,
    });

    const missingFxAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const missingFxAttemptJson = await missingFxAttemptRes.json();
    assert(
      missingFxAttemptRes.status === 400 && missingFxAttemptJson.code === "FX_RATE_MISSING",
      "POST /api/checkout/create-attempt rejects cross-currency payment with 400 FX_RATE_MISSING when no manual price or FX rate exists"
    );

    // 7.2 Manual Regional Price Parity Without FX Rate:
    // Course has explicit manual regional price (pricePKRMinor = 450000, priceINRMinor = 150000).
    // Even with fxRatePKR = null, course purchase must be AVAILABLE and lock the exact same manual regional amount (450000) in both config and create-attempt!
    const parityStudentEmail = `student_parity_${runId}@edclipse.test`;
    const parityStudent = await prisma.user.create({
      data: {
        email: parityStudentEmail,
        name: "Parity Student",
        passwordHash: "hash",
        role: "STUDENT",
        status: "ACTIVE",
        pricingRegion: "GLOBAL",
        walletCurrency: "USD",
        walletBalanceMinor: 0,
      },
    });
    const parityStudentToken = await signSessionToken({
      userId: parityStudent.id,
      email: parityStudent.email,
      name: parityStudent.name,
      role: "STUDENT",
      status: "ACTIVE",
    });
    setActiveSessionCookie(parityStudentToken);

    const parityCourseOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
          currency: "PKR",
        }),
      })
    );
    const parityCourseOrderJson = await parityCourseOrderRes.json();
    const parityCourseOrderId = parityCourseOrderJson.order.id;
    createdOrderIds.push(parityCourseOrderId);

    const parityCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=COURSE_PURCHASE&orderId=${parityCourseOrderId}`
      )
    );
    const parityCfgJson = await parityCfgRes.json();
    const parityCfgPkr = (parityCfgJson.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_PKR"
    );

    const parityAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: parityCourseOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const parityAttemptJson = await parityAttemptRes.json();
    assert(
      parityCfgPkr?.effectiveStatus === "AVAILABLE" &&
        parityCfgPkr?.settlementQuote?.settlementAmountMinor === 450000 &&
        parityCfgPkr?.settlementQuote?.fxRateSource === "MANUAL_REGIONAL_PRICE_PKR" &&
        parityAttemptRes.status === 200 &&
        parityAttemptJson.attempt?.settlementAmountMinor === 450000 &&
        parityAttemptJson.attempt?.settlementQuote?.settlementAmountMinor === 450000 &&
        parityAttemptJson.attempt?.settlementQuote?.fxRateSource === "MANUAL_REGIONAL_PRICE_PKR",
      "Displayed checkout quote and created payment attempt use the exact same validated manual regional price (Rs 4,500.00 / 450000 minor) without requiring an FX rate"
    );

    // 7.3 Stale FX Rate Rejection (FX_RATE_STALE)
    setActiveSessionCookie(usdStudentToken);
    await updateFxPricingConfig({
      pricingMode: "MANUAL",
      fxRatePKR: 280.0,
      fxRateINR: 84.0,
      fxProvider: "ADMIN_CONFIGURED_RATE",
      fxRoundingMode: "WHOLE_MAJOR",
      fxMaxAgeMinutes: 60,
      fxRatesUpdatedAt: new Date(Date.now() - 180 * 60 * 1000), // 3 hours old (> 60m max age)
    });

    const staleCfgRes = await getCheckoutConfig(
      new Request("http://localhost:3000/api/checkout/config?purpose=WALLET_TOP_UP&walletCurrency=USD&currency=PKR&amountMinor=2500")
    );
    const staleCfgJson = await staleCfgRes.json();
    const stalePkrMethod = (staleCfgJson.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_PKR"
    );
    assert(
      stalePkrMethod?.effectiveStatus === "CURRENTLY_UNAVAILABLE" &&
        stalePkrMethod?.isSelectable === false &&
        stalePkrMethod?.readinessCode === "FX_RATE_STALE",
      "Stale FX rate marks cross-currency method CURRENTLY_UNAVAILABLE with FX_RATE_STALE"
    );

    const staleAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const staleAttemptJson = await staleAttemptRes.json();
    assert(
      staleAttemptRes.status === 400 && staleAttemptJson.code === "FX_RATE_STALE",
      "POST /api/checkout/create-attempt blocks payment creation with 400 FX_RATE_STALE when FX rate is expired"
    );

    // Restore fresh FX rates (280.0 PKR/USD, 84.0 INR/USD)
    await updateFxPricingConfig({
      pricingMode: "MANUAL",
      fxRatePKR: 280.0,
      fxRateINR: 84.0,
      fxProvider: "ADMIN_CONFIGURED_RATE",
      fxRoundingMode: "WHOLE_MAJOR",
      fxMaxAgeMinutes: 10080,
      fxRatesUpdatedAt: new Date(),
    });

    // 7.4 Strict subMethod Validation (unknown, mismatched parent, hidden, coming soon, account mismatch)
    const unknownSubRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "UNKNOWN_PAYMENT_RAIL_XYZ",
        }),
      })
    );
    const unknownSubJson = await unknownSubRes.json();
    assert(
      unknownSubRes.status === 400 && unknownSubJson.code === "INVALID_SUB_METHOD",
      "Rejects unknown subMethod identifier with 400 INVALID_SUB_METHOD"
    );

    const mismatchParentRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "CARD_SAFEPAY",
        }),
      })
    );
    const mismatchParentJson = await mismatchParentRes.json();
    assert(
      mismatchParentRes.status === 400 && mismatchParentJson.code === "SUB_METHOD_MISMATCH",
      "Rejects non-BANK_TRANSFER subMethod on BANK_TRANSFER request with 400 SUB_METHOD_MISMATCH"
    );

    const hiddenSubRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "SADAPAY_PKR", // Set to HIDDEN in Section 5
        }),
      })
    );
    const hiddenSubJson = await hiddenSubRes.json();
    assert(
      hiddenSubRes.status === 400 && hiddenSubJson.code === "METHOD_HIDDEN",
      "Rejects direct API request for HIDDEN subMethod (SADAPAY_PKR) with 400 METHOD_HIDDEN"
    );

    const comingSoonSubRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "EASYPAISA_PKR", // Unconfigured / non-available
        }),
      })
    );
    const comingSoonSubJson = await comingSoonSubRes.json();
    assert(
      comingSoonSubRes.status === 400 &&
        ["NO_RECEIVING_ACCOUNT", "METHOD_COMING_SOON", "METHOD_CURRENTLY_UNAVAILABLE"].includes(
          comingSoonSubJson.code
        ),
      "Rejects direct API request for unavailable EASYPAISA_PKR subMethod"
    );

    const mismatchAccountSubRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_INR",
          bankAccountId: meezanId, // Meezan is BANK_TRANSFER_PKR, not BANK_TRANSFER_INR!
        }),
      })
    );
    const mismatchAccountSubJson = await mismatchAccountSubRes.json();
    assert(
      mismatchAccountSubRes.status === 400 &&
        mismatchAccountSubJson.code === "SUB_METHOD_ACCOUNT_MISMATCH",
      "Rejects mismatched subMethod and bankAccountId pair with 400 SUB_METHOD_ACCOUNT_MISMATCH"
    );

    // 7.5 Global Kill Switch & Account-Level Restriction Enforcement
    setActiveSessionCookie(adminToken);
    await patchAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${inrBankId}`, {
        method: "PATCH",
        body: JSON.stringify({ isEnabled: false }),
      }),
      { params: Promise.resolve({ id: inrBankId }) }
    );

    setActiveSessionCookie(usdStudentToken);
    const disabledAccRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_INR",
          bankAccountId: inrBankId,
        }),
      })
    );
    assert(
      disabledAccRes.status === 400,
      "Backend blocks payment attempt when target receiving bank account is disabled"
    );

    await updateBankTransferConfig({ bankTransferEnabled: false });
    const killSwitchRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const killSwitchJson = await killSwitchRes.json();
    assert(
      killSwitchRes.status === 400 && killSwitchJson.code === "BANK_TRANSFER_DISABLED",
      "Global bank-transfer kill switch (bankTransferEnabled=false) blocks create-attempt with 400 BANK_TRANSFER_DISABLED"
    );
    await updateBankTransferConfig({ bankTransferEnabled: true });

    // 7.6 Repeated Payment Attempts, Quote Expiry Protection & Explicit Safe Re-Quote Flow
    // Step A: Create Attempt #1 on fxTestOrderId ($25.00 USD @ 280.0 PKR/USD = Rs 7,000.00 / 700,000 paisas)
    const attempt1Res = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const attempt1Json = await attempt1Res.json();
    const attempt1Id = attempt1Json.attempt?.id;
    assert(
      attempt1Res.status === 200 &&
        attempt1Json.attempt?.attemptNumber === 1 &&
        attempt1Json.attempt?.settlementAmountMinor === 700000,
      "Created Attempt #1 on $25.00 USD order with locked settlementAmountMinor = 700,000 PKR minor (@ 280.0)"
    );

    // Step B: Admin updates FX rate to 290.0 PKR/USD (which would be 725,000 paisas).
    // Repeated call to create-attempt while Attempt #1 is still valid MUST return Attempt #1's locked 700,000 amount!
    await updateFxPricingConfig({
      fxRatePKR: 290.0,
      fxRatesUpdatedAt: new Date(),
    });

    const repeatValidRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const repeatValidJson = await repeatValidRes.json();
    assert(
      repeatValidRes.status === 200 &&
        repeatValidJson.attempt?.id === attempt1Id &&
        repeatValidJson.attempt?.attemptNumber === 1 &&
        repeatValidJson.attempt?.settlementAmountMinor === 700000 &&
        repeatValidJson.attempt?.settlementQuote?.settlementAmountMinor === 700000,
      "Repeated create-attempt while quote is active returns Attempt #1's locked amount (700,000) without silently recomputing at new FX rate"
    );

    // Step C: Simulate Attempt #1 quote expiration. Calling create-attempt without refreshQuote: true MUST return 409 FX_QUOTE_EXPIRED
    await prisma.paymentAttempt.update({
      where: { id: attempt1Id },
      data: { quoteExpiresAt: new Date(Date.now() - 10 * 60 * 1000) },
    });

    const expiredRepeatRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    const expiredRepeatJson = await expiredRepeatRes.json();
    const dbAttempt1AfterExpiry = await prisma.paymentAttempt.findUnique({
      where: { id: attempt1Id },
    });
    assert(
      expiredRepeatRes.status === 409 &&
        expiredRepeatJson.code === "FX_QUOTE_EXPIRED" &&
        expiredRepeatJson.requiresRequote === true &&
        dbAttempt1AfterExpiry?.status === "EXPIRED" &&
        dbAttempt1AfterExpiry?.settlementAmountMinor === 700000 &&
        Boolean(dbAttempt1AfterExpiry?.bankAccountSnapshot),
      "Expired quote returns 409 FX_QUOTE_EXPIRED (never silently replaces amount) and preserves Attempt #1 snapshot & 700,000 amount"
    );

    // Calling create-attempt a second time after Attempt #1 is already EXPIRED without refreshQuote: true STILL returns 409 FX_QUOTE_EXPIRED
    const expiredRepeat2Res = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
        }),
      })
    );
    assert(
      expiredRepeat2Res.status === 409,
      "Subsequent create-attempt without refreshQuote: true continues to return 409 FX_QUOTE_EXPIRED"
    );

    // Step D: Explicit quote refresh (refreshQuote: true) creates Attempt #2 at the new rate (725,000) while preserving Attempt #1's historical snapshot
    const refreshedAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
          refreshQuote: true,
        }),
      })
    );
    const refreshedAttemptJson = await refreshedAttemptRes.json();
    const attempt2Id = refreshedAttemptJson.attempt?.id;
    const dbAttempt1Preserved = await prisma.paymentAttempt.findUnique({
      where: { id: attempt1Id },
    });
    assert(
      refreshedAttemptRes.status === 200 &&
        attempt2Id !== attempt1Id &&
        refreshedAttemptJson.attempt?.attemptNumber === 2 &&
        refreshedAttemptJson.attempt?.settlementAmountMinor === 725000 &&
        dbAttempt1Preserved?.status === "EXPIRED" &&
        dbAttempt1Preserved?.settlementAmountMinor === 700000 &&
        Boolean(dbAttempt1Preserved?.bankAccountSnapshot),
      "Explicit refreshQuote: true creates Attempt #2 at new FX rate (725,000) while preserving Attempt #1 historical snapshot (700,000)"
    );

    // Step E: Upload receipt on Attempt #2 (status -> UNDER_REVIEW) and verify re-quoting or switching method is blocked with 409 ATTEMPT_UNDER_REVIEW
    const attempt2Form = new FormData();
    attempt2Form.append("receipt", new File([pngBytes], "attempt2_receipt.png", { type: "image/png" }));
    const attempt2UploadRes = await uploadReceiptRoute(
      new NextRequest(`http://localhost:3000/api/orders/${fxTestOrderId}/receipt`, {
        method: "POST",
        body: attempt2Form,
      }),
      { params: Promise.resolve({ id: fxTestOrderId }) }
    );
    assert(attempt2UploadRes.status === 200, "Uploaded receipt for refreshed Attempt #2 (status -> UNDER_REVIEW)");

    const underReviewRefreshRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: fxTestOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: meezanId,
          refreshQuote: true,
        }),
      })
    );
    const underReviewRefreshJson = await underReviewRefreshRes.json();
    const dbAttempt2After = await prisma.paymentAttempt.findUnique({
      where: { id: attempt2Id },
    });
    assert(
      underReviewRefreshRes.status === 409 &&
        underReviewRefreshJson.code === "ATTEMPT_UNDER_REVIEW" &&
        dbAttempt2After?.status === "UNDER_REVIEW" &&
        dbAttempt2After?.settlementAmountMinor === 725000,
      "Attempt in UNDER_REVIEW blocks refreshQuote with 409 ATTEMPT_UNDER_REVIEW and preserves locked 725,000 payable amount"
    );

    await prisma.user.deleteMany({ where: { email: parityStudentEmail } });
  } finally {
    // Clean up test records
    try {
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.walletTransaction.deleteMany({ where: { userId: usdStudentId } });
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
      await prisma.bankAccount.deleteMany({ where: { id: { in: createdBankAccountIds } } });
      await prisma.paymentMethodAvailability.deleteMany({});
      if (tierId) await prisma.membershipTier.deleteMany({ where: { id: tierId } });
      if (courseId) await prisma.course.deleteMany({ where: { id: courseId } });
      await prisma.user.deleteMany({
        where: { id: { in: [adminId, unprivStaffId, usdStudentId].filter(Boolean) } },
      });
    } catch (cleanupErr) {
      console.error("Cleanup warning:", cleanupErr);
    }
  }

  console.log("\n============================================================================");
  console.log(`📊 PAYMENTS 5.3 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("============================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unhandled error in test_payments_5_3:", err);
  process.exit(1);
});
