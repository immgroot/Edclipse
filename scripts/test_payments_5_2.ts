/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.2 — REAL POSTGRESQL INTEGRATION & SECURITY TEST SUITE
 * ============================================================================
 *
 * Verifies all requirements of GitHub Issue #4 against the isolated local
 * PostgreSQL 16 instance:
 * - Priority 1: Multiple Bank Accounts (USD, PKR, INR), Add/Edit/Enable/Disable/
 *   Default/Archive, disabled by default, currency verification, student bank
 *   account selection at checkout, immutable PaymentAttempt bankAccountSnapshot,
 *   and deletion protection when referenced.
 * - Priority 2: Pricing Controls (Manual Pricing default vs AUTO_FX conversion,
 *   fresh/stale/missing FX rate fail-closed rules, deterministic rounding, and
 *   strict immutability of existing created orders).
 * - Priority 3: Secure Payment Verification (receipt upload, settled funds
 *   confirmation, currency/amount validation, duplicate settlementReference
 *   prevention, RBAC enforcement, and concurrent approval race safety).
 * - Priority 4: Telegram Stars (XTR) adapter & webhook verification (strictly
 *   disabled by default on web checkout, quote & secret token validation).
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
  console.log("🚀 STARTING EDCLIPSE PAYMENTS 5.2 POSTGRESQL INTEGRATION TEST SUITE");
  console.log("============================================================================");

  const { prisma } = await import("../src/lib/db");
  const { signSessionToken } = await import("../src/lib/auth-server");
  const {
    updateBankTransferConfig,
  } = await import("../src/lib/payments/bank-config");
  const {
    getFxPricingConfig,
    updateFxPricingConfig,
    resolveAuthoritativeItemPrice,
  } = await import("../src/lib/payments/regional");
  const { telegramStarsAdapter } = await import("../src/lib/payments/adapters/telegram-stars");
  const { GET: getCheckoutConfig } = await import("../src/app/api/checkout/config/route");
  const {
    GET: getAdminBankAccounts,
    POST: postAdminBankAccount,
  } = await import("../src/app/api/admin/payments/bank-accounts/route");
  const {
    PATCH: patchAdminBankAccount,
    DELETE: deleteAdminBankAccount,
  } = await import("../src/app/api/admin/payments/bank-accounts/[id]/route");
  const { POST: createOrderRoute } = await import("../src/app/api/checkout/create-order/route");
  const { POST: createAttemptRoute } = await import("../src/app/api/checkout/create-attempt/route");
  const { POST: uploadReceiptRoute } = await import("../src/app/api/orders/[id]/receipt/route");
  const { POST: approveTransferRoute } = await import("../src/app/api/admin/payments/orders/[id]/approve-transfer/route");

  const runId = Date.now().toString().slice(-6);
  const adminEmail = `admin_p52_${runId}@edclipse.test`;
  const unprivStaffEmail = `staff_noperm_p52_${runId}@edclipse.test`;
  const pkStudentEmail = `student_pk_p52_${runId}@edclipse.test`;
  const inStudentEmail = `student_in_p52_${runId}@edclipse.test`;
  const usdStudentEmail = `student_usd_p52_${runId}@edclipse.test`;

  let adminId = "";
  let unprivStaffId = "";
  let pkStudentId = "";
  let inStudentId = "";
  let usdStudentId = "";
  let courseId = "";
  const createdBankAccountIds: string[] = [];
  const createdOrderIds: string[] = [];

  try {
    // Clean any leftover bank accounts from prior local test runs
    await prisma.paymentAttempt.updateMany({
      where: { bankAccountId: { not: null } },
      data: { bankAccountId: null },
    });
    await prisma.bankAccount.deleteMany({});
    await updateBankTransferConfig({
      bankTransferEnabled: false,
      bankName: null,
      bankAccountTitle: null,
      bankAccountNumber: null,
      bankIban: null,
    });
    await updateFxPricingConfig({
      pricingMode: "MANUAL",
      fxRatePKR: null,
      fxRateINR: null,
      fxRatesUpdatedAt: null,
    });

    // Create test users
    const [adminUser, unprivStaff, pkStudent, inStudent, usdStudent] = await Promise.all([
      prisma.user.create({
        data: {
          name: "Payments 5.2 Admin",
          email: adminEmail,
          passwordHash: "hashed",
          role: "SUPER_ADMIN",
          status: "ACTIVE",
          superAdminClaimedAt: new Date(),
          pricingRegion: "GLOBAL",
        },
      }),
      prisma.user.create({
        data: {
          name: "Unprivileged Support",
          email: unprivStaffEmail,
          passwordHash: "hashed",
          role: "SUPPORT",
          status: "ACTIVE",
          pricingRegion: "GLOBAL",
        },
      }),
      prisma.user.create({
        data: {
          name: "PK Student",
          email: pkStudentEmail,
          passwordHash: "hashed",
          role: "STUDENT",
          status: "ACTIVE",
          pricingRegion: "PK",
          walletCurrency: "PKR",
        },
      }),
      prisma.user.create({
        data: {
          name: "IN Student",
          email: inStudentEmail,
          passwordHash: "hashed",
          role: "STUDENT",
          status: "ACTIVE",
          pricingRegion: "IN",
          walletCurrency: "INR",
        },
      }),
      prisma.user.create({
        data: {
          name: "USD Student",
          email: usdStudentEmail,
          passwordHash: "hashed",
          role: "STUDENT",
          status: "ACTIVE",
          pricingRegion: "GLOBAL",
          walletCurrency: "USD",
        },
      }),
    ]);

    adminId = adminUser.id;
    unprivStaffId = unprivStaff.id;
    pkStudentId = pkStudent.id;
    inStudentId = inStudent.id;
    usdStudentId = usdStudent.id;

    // Create test course with manual regional overrides
    const testCourse = await prisma.course.create({
      data: {
        title: `Payments 5.2 Masterclass ${runId}`,
        slug: `payments-5-2-masterclass-${runId}`,
        description: "Test course for Payments 5.2 multi-bank & FX",
        status: "PUBLISHED",
        priceMinor: 5000, // $50.00 USD
        currency: "USD",
        pricePKRMinor: 950000, // Rs 9,500 PKR (manual override)
        priceINRMinor: 350000, // ₹3,500 INR (manual override)
      },
    });
    courseId = testCourse.id;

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
    const pkStudentToken = await signSessionToken({
      userId: pkStudent.id,
      email: pkStudent.email,
      name: pkStudent.name,
      role: "STUDENT",
      status: "ACTIVE",
    });
    const inStudentToken = await signSessionToken({
      userId: inStudent.id,
      email: inStudent.email,
      name: inStudent.name,
      role: "STUDENT",
      status: "ACTIVE",
    });
    const usdStudentToken = await signSessionToken({
      userId: usdStudent.id,
      email: usdStudent.email,
      name: usdStudent.name,
      role: "STUDENT",
      status: "ACTIVE",
    });

    // ========================================================================
    // SUITE 1: PRIORITY 1 — MULTIPLE BANK ACCOUNTS & ADMIN RBAC
    // ========================================================================
    console.log("\n--- SUITE 1: MULTIPLE BANK ACCOUNTS (USD, PKR, INR) & RBAC ---");

    // 1.1 Student cannot create or list admin bank accounts
    setActiveSessionCookie(pkStudentToken);
    const studentGetBanks = await getAdminBankAccounts(
      new Request("http://localhost/api/admin/payments/bank-accounts")
    );
    assert(
      studentGetBanks.status === 401 || studentGetBanks.status === 403,
      "Student is blocked from GET /api/admin/payments/bank-accounts",
      `Got status ${studentGetBanks.status}`
    );

    const studentPostBank = await postAdminBankAccount(
      new Request("http://localhost/api/admin/payments/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: "Unauthorized Account",
          bankName: "Fake Bank",
          accountTitle: "Attacker",
          accountNumber: "123456",
          currency: "USD",
        }),
      })
    );
    assert(
      studentPostBank.status === 401 || studentPostBank.status === 403,
      "Student is blocked from POST /api/admin/payments/bank-accounts",
      `Got status ${studentPostBank.status}`
    );

    // 1.2 Admin creates multiple bank accounts (2 PKR, 1 USD, 1 INR)
    // Verify new accounts are ALWAYS disabled by default even if isEnabled: true is passed
    setActiveSessionCookie(adminToken);

    const createPkr1Res = await postAdminBankAccount(
      new Request("http://localhost/api/admin/payments/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: "Meezan PKR Primary",
          bankName: "Meezan Bank Limited",
          accountTitle: "Edclipse Education Pvt Ltd",
          accountNumber: "01020304050607",
          iban: "PK36MEZN0001020304050607",
          swiftCode: "MEZNPKKA",
          raastId: "edclipse@meezan",
          currency: "PKR",
          currencyVerified: true,
          isDefault: true,
          isEnabled: true, // Should be ignored on creation -> disabled by default!
        }),
      })
    );
    const createPkr1Data = await createPkr1Res.json();
    assert(createPkr1Res.status === 201 && createPkr1Data.success, "Admin created PKR Bank Account #1 (Meezan)");
    const pkrAcc1 = createPkr1Data.bankAccount;
    createdBankAccountIds.push(pkrAcc1.id);
    assert(
      pkrAcc1.isEnabled === false,
      "New bank account is strictly disabled by default even if isEnabled=true was requested"
    );

    const createPkr2Res = await postAdminBankAccount(
      new Request("http://localhost/api/admin/payments/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: "HBL PKR Corporate",
          bankName: "Habib Bank Limited",
          accountTitle: "Edclipse Education Pvt Ltd",
          accountNumber: "998877665544",
          iban: "PK11HABB0000998877665544",
          currency: "PKR",
          currencyVerified: true,
          isDefault: false,
        }),
      })
    );
    const createPkr2Data = await createPkr2Res.json();
    assert(createPkr2Res.status === 201 && createPkr2Data.success, "Admin created PKR Bank Account #2 (HBL — multiple same-currency accounts)");
    const pkrAcc2 = createPkr2Data.bankAccount;
    createdBankAccountIds.push(pkrAcc2.id);
    assert(pkrAcc2.isEnabled === false, "PKR Bank Account #2 is disabled by default");

    const createUsdRes = await postAdminBankAccount(
      new Request("http://localhost/localhost/api/admin/payments/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: "Mercury USD Wire",
          bankName: "Mercury / Evolve Bank & Trust",
          accountTitle: "Edclipse Global LLC",
          accountNumber: "200011223344",
          routingNumber: "084009519",
          swiftCode: "EVOLUS44",
          currency: "USD",
          currencyVerified: false, // Unverified initially
          isDefault: true,
        }),
      })
    );
    const createUsdData = await createUsdRes.json();
    assert(createUsdRes.status === 201 && createUsdData.success, "Admin created USD Bank Account (Mercury)");
    const usdAcc = createUsdData.bankAccount;
    createdBankAccountIds.push(usdAcc.id);

    const createInrRes = await postAdminBankAccount(
      new Request("http://localhost/api/admin/payments/bank-accounts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: "HDFC INR Domestic",
          bankName: "HDFC Bank India",
          accountTitle: "Edclipse India Learning",
          accountNumber: "50100234567890",
          routingNumber: "HDFC0001234",
          raastId: "edclipse@hdfcbank",
          localMethod: "NEFT / IMPS / UPI",
          currency: "INR",
          currencyVerified: true,
          isDefault: true,
        }),
      })
    );
    const createInrData = await createInrRes.json();
    assert(createInrRes.status === 201 && createInrData.success, "Admin created INR Bank Account (HDFC)");
    const inrAcc = createInrData.bankAccount;
    createdBankAccountIds.push(inrAcc.id);

    // 1.3 Reject enabling an unverified currency account
    const enableUnverifiedUsd = await patchAdminBankAccount(
      new Request(`http://localhost/api/admin/payments/bank-accounts/${usdAcc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEnabled: true }),
      }),
      { params: Promise.resolve({ id: usdAcc.id }) }
    );
    assert(
      enableUnverifiedUsd.status === 400,
      "Cannot enable a bank account when currencyVerified is false"
    );

    // 1.4 Verify and enable USD account, plus enable both PKR accounts ( keep INR disabled for now )
    const enableUsdRes = await patchAdminBankAccount(
      new Request(`http://localhost/api/admin/payments/bank-accounts/${usdAcc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currencyVerified: true, isEnabled: true }),
      }),
      { params: Promise.resolve({ id: usdAcc.id }) }
    );
    assert(enableUsdRes.status === 200, "Enabled USD account after currencyVerified=true");

    await patchAdminBankAccount(
      new Request(`http://localhost/api/admin/payments/bank-accounts/${pkrAcc1.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEnabled: true, isDefault: true }),
      }),
      { params: Promise.resolve({ id: pkrAcc1.id }) }
    );
    await patchAdminBankAccount(
      new Request(`http://localhost/api/admin/payments/bank-accounts/${pkrAcc2.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEnabled: true }),
      }),
      { params: Promise.resolve({ id: pkrAcc2.id }) }
    );

    // Enable master Bank Transfer rail
    await updateBankTransferConfig({ bankTransferEnabled: true });

    // 1.5 Verify currency-aware checkout config
    const pkrConfigRes = await getCheckoutConfig(
      new Request("http://localhost/api/checkout/config?currency=PKR")
    );
    const pkrConfig = await pkrConfigRes.json();
    assert(
      pkrConfig.methods.BANK_TRANSFER.available === true &&
        pkrConfig.bankAccounts.length === 2 &&
        pkrConfig.bankAccounts.every((b: any) => b.currency === "PKR"),
      "GET /api/checkout/config?currency=PKR returns both enabled PKR accounts and zero USD/INR accounts"
    );

    const usdConfigRes = await getCheckoutConfig(
      new Request("http://localhost/api/checkout/config?currency=USD")
    );
    const usdConfig = await usdConfigRes.json();
    assert(
      usdConfig.methods.BANK_TRANSFER.available === true &&
        usdConfig.bankAccounts.length === 1 &&
        usdConfig.bankAccounts[0].id === usdAcc.id,
      "GET /api/checkout/config?currency=USD returns only the enabled USD account"
    );

    const inrConfigDisabledRes = await getCheckoutConfig(
      new Request("http://localhost/api/checkout/config?currency=INR")
    );
    const inrConfigDisabled = await inrConfigDisabledRes.json();
    assert(
      inrConfigDisabled.methods.BANK_TRANSFER.available === false &&
        inrConfigDisabled.bankAccounts.length === 0,
      "GET /api/checkout/config?currency=INR reports BANK_TRANSFER unavailable while INR account is disabled"
    );

    // Enable INR account now and verify INR becomes available
    await patchAdminBankAccount(
      new Request(`http://localhost/api/admin/payments/bank-accounts/${inrAcc.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isEnabled: true }),
      }),
      { params: Promise.resolve({ id: inrAcc.id }) }
    );
    const inrConfigEnabledRes = await getCheckoutConfig(
      new Request("http://localhost/api/checkout/config?currency=INR")
    );
    const inrConfigEnabled = await inrConfigEnabledRes.json();
    assert(
      inrConfigEnabled.methods.BANK_TRANSFER.available === true &&
        inrConfigEnabled.bankAccounts.length === 1 &&
        inrConfigEnabled.bankAccounts[0].currency === "INR",
      "GET /api/checkout/config?currency=INR reports BANK_TRANSFER available after INR account is enabled"
    );

    // ========================================================================
    // SUITE 2: STUDENT BANK SELECTION, SNAPSHOT IMMUTABILITY & ARCHIVE PROTECTION
    // ========================================================================
    console.log("\n--- SUITE 2: STUDENT BANK SELECTION & SNAPSHOT IMMUTABILITY ---");

    setActiveSessionCookie(pkStudentToken);
    const pkOrderRes = await createOrderRoute(
      new Request("http://localhost/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
        }),
      })
    );
    const pkOrderData = await pkOrderRes.json();
    assert(
      pkOrderRes.status === 200 &&
        pkOrderData.order.currency === "PKR" &&
        pkOrderData.order.amountMinor === 950000,
      "PK student order created in MANUAL pricing mode with manual PKR price (Rs 9,500)"
    );
    const pkOrderId = pkOrderData.order.id;
    createdOrderIds.push(pkOrderId);

    // 2.1 Reject selecting a USD bank account for a PKR order
    const mismatchAttemptRes = await createAttemptRoute(
      new Request("http://localhost/api/checkout/create-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: pkOrderId,
          method: "BANK_TRANSFER",
          bankAccountId: usdAcc.id,
        }),
      })
    );
    assert(
      mismatchAttemptRes.status === 400,
      "Student cannot select a USD bank account for a PKR order (currency mismatch blocked)"
    );

    // 2.2 Student explicitly selects the 2nd PKR bank account (HBL PKR Corporate)
    const validAttemptRes = await createAttemptRoute(
      new Request("http://localhost/api/checkout/create-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: pkOrderId,
          method: "BANK_TRANSFER",
          bankAccountId: pkrAcc2.id,
        }),
      })
    );
    const validAttemptData = await validAttemptRes.json();
    assert(
      validAttemptRes.status === 200 &&
        validAttemptData.attempt.bankAccountId === pkrAcc2.id &&
        validAttemptData.attempt.instructions.bankName === "Habib Bank Limited",
      "Student selected PKR Bank Account #2 (HBL) and received HBL instructions"
    );

    // 2.3 Edit and disable PKR Bank Account #2, then verify PaymentAttempt snapshot is immutable
    setActiveSessionCookie(adminToken);
    await patchAdminBankAccount(
      new Request(`http://localhost/api/admin/payments/bank-accounts/${pkrAcc2.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bankName: "Renamed Bank After Order",
          accountNumber: "0000000000",
          isEnabled: false,
        }),
      }),
      { params: Promise.resolve({ id: pkrAcc2.id }) }
    );

    const storedAttempt = await prisma.paymentAttempt.findUnique({
      where: { id: validAttemptData.attempt.id },
    });
    const parsedSnapshot = storedAttempt?.bankAccountSnapshot
      ? JSON.parse(storedAttempt.bankAccountSnapshot)
      : null;
    assert(
      parsedSnapshot?.bankName === "Habib Bank Limited" &&
        parsedSnapshot?.accountNumber === "998877665544" &&
        parsedSnapshot?.currency === "PKR",
      "PaymentAttempt bankAccountSnapshot remains 100% immutable after bank account is edited and disabled"
    );

    // 2.4 Block permanent deletion of a bank account referenced by a PaymentAttempt
    const hardDeleteReferencedRes = await deleteAdminBankAccount(
      new Request(
        `http://localhost/api/admin/payments/bank-accounts/${pkrAcc2.id}?permanent=true`,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ id: pkrAcc2.id }) }
    );
    assert(
      hardDeleteReferencedRes.status === 409,
      "Permanent deletion of a bank account referenced by a PaymentAttempt is blocked (409)"
    );

    // Safe archiving of referenced account succeeds and preserves snapshot
    const archiveReferencedRes = await deleteAdminBankAccount(
      new Request(
        `http://localhost/api/admin/payments/bank-accounts/${pkrAcc2.id}`,
        { method: "DELETE" }
      ),
      { params: Promise.resolve({ id: pkrAcc2.id }) }
    );
    const archiveReferencedData = await archiveReferencedRes.json();
    assert(
      archiveReferencedRes.status === 200 &&
        archiveReferencedData.action === "ARCHIVED" &&
        archiveReferencedData.bankAccount.isArchived === true &&
        archiveReferencedData.bankAccount.isEnabled === false,
      "Archiving a referenced bank account succeeds safely and disables it for future checkouts"
    );

    // ========================================================================
    // SUITE 3: PRIORITY 2 — PRICING CONTROLS (MANUAL DEFAULT vs AUTO_FX)
    // ========================================================================
    console.log("\n--- SUITE 3: PRICING CONTROLS (MANUAL vs AUTO_FX & ORDER IMMUTABILITY) ---");

    // 3.1 Verify Manual Pricing is default
    const initialFxConfig = await getFxPricingConfig();
    assert(
      initialFxConfig.pricingMode === "MANUAL",
      "Manual Pricing (MANUAL) is the default pricing mode"
    );

    // 3.2 Switch to AUTO_FX with fresh mocked rates (1 USD = 280 PKR, 1 USD = 85 INR)
    await updateFxPricingConfig({
      pricingMode: "AUTO_FX",
      fxRatePKR: 280,
      fxRateINR: 85,
      fxRatesUpdatedAt: new Date(),
      fxMaxAgeMinutes: 1440,
      fxRoundingMode: "WHOLE_MAJOR",
    });

    const autoPkrQuote = await resolveAuthoritativeItemPrice({
      pricingRegion: "PK",
      basePriceMinor: testCourse.priceMinor, // 5000 ($50.00)
      baseCurrency: "USD",
      pricePKRMinor: testCourse.pricePKRMinor, // 950000 (manual override ignored in AUTO_FX)
      priceINRMinor: testCourse.priceINRMinor,
      strictFx: true,
    });
    assert(
      autoPkrQuote.pricingMode === "AUTO_FX" &&
        autoPkrQuote.effectiveCurrency === "PKR" &&
        autoPkrQuote.effectivePriceMinor === 1400000, // $50 * 280 = Rs 14,000 (1,400,000 paisa)
      "AUTO_FX mode converts $50.00 USD at rate 280 -> Rs 14,000 PKR (1400000 minor)"
    );

    const autoInrQuote = await resolveAuthoritativeItemPrice({
      pricingRegion: "IN",
      basePriceMinor: testCourse.priceMinor, // 5000 ($50.00)
      baseCurrency: "USD",
      pricePKRMinor: testCourse.pricePKRMinor,
      priceINRMinor: testCourse.priceINRMinor,
      strictFx: true,
    });
    assert(
      autoInrQuote.pricingMode === "AUTO_FX" &&
        autoInrQuote.effectiveCurrency === "INR" &&
        autoInrQuote.effectivePriceMinor === 425000, // $50 * 85 = ₹4,250 INR (425,000 paise)
      "AUTO_FX mode converts $50.00 USD at rate 85 -> ₹4,250 INR (425000 minor)"
    );

    // 3.3 Verify existing created order (pkOrderId) NEVER changed its amount or currency!
    const existingPkOrderAfterFxSwitch = await prisma.order.findUnique({
      where: { id: pkOrderId },
    });
    assert(
      existingPkOrderAfterFxSwitch?.amountMinor === 950000 &&
        existingPkOrderAfterFxSwitch?.currency === "PKR",
      "Existing created order amountMinor (950000) and currency (PKR) remained strictly immutable after switching to AUTO_FX"
    );

    // Even if PK student calls create-order again while pkOrderId is PENDING, it returns the existing order without mutating its amount
    setActiveSessionCookie(pkStudentToken);
    const reusedOrderRes = await createOrderRoute(
      new Request("http://localhost/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
        }),
      })
    );
    const reusedOrderData = await reusedOrderRes.json();
    assert(
      reusedOrderData.order.id === pkOrderId &&
        reusedOrderData.order.amountMinor === 950000,
      "Re-fetching pending order at checkout never mutates existing order amount"
    );

    // 3.4 Fail closed when FX rate is stale in AUTO_FX mode
    await updateFxPricingConfig({
      pricingMode: "AUTO_FX",
      fxRatePKR: 280,
      fxRateINR: 85,
      fxRatesUpdatedAt: new Date(Date.now() - 48 * 60 * 60 * 1000), // 48 hours old (> 1440m)
      fxMaxAgeMinutes: 60,
    });

    setActiveSessionCookie(inStudentToken);
    const staleFxOrderRes = await createOrderRoute(
      new Request("http://localhost/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
        }),
      })
    );
    const staleFxOrderData = await staleFxOrderRes.json();
    assert(
      staleFxOrderRes.status === 400 && staleFxOrderData.code === "FX_RATE_STALE",
      "AUTO_FX mode fails closed (400 FX_RATE_STALE) when FX rate timestamp is stale"
    );

    // 3.5 Switch back to MANUAL mode and verify manual prices are immediately restored
    await updateFxPricingConfig({
      pricingMode: "MANUAL",
    });
    const restoredManualInrOrderRes = await createOrderRoute(
      new Request("http://localhost/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
        }),
      })
    );
    const restoredManualInrOrderData = await restoredManualInrOrderRes.json();
    assert(
      restoredManualInrOrderRes.status === 200 &&
        restoredManualInrOrderData.order.currency === "INR" &&
        restoredManualInrOrderData.order.amountMinor === 350000,
      "Switching back to MANUAL mode immediately restores manual INR price (₹3,500)"
    );
    createdOrderIds.push(restoredManualInrOrderData.order.id);

    // ========================================================================
    // SUITE 4: PRIORITY 3 — SECURE PAYMENT VERIFICATION & CONCURRENCY
    // ========================================================================
    console.log("\n--- SUITE 4: SECURE PAYMENT VERIFICATION & CONCURRENCY ---");

    // 4.1 PK Student uploads receipt for pkOrderId
    setActiveSessionCookie(pkStudentToken);
    const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const receiptFile = new File([pngHeader], "bank_receipt.png", { type: "image/png" });
    const formData = new FormData();
    formData.append("file", receiptFile);
    formData.append("notes", "Transferred Rs 9,500 from Meezan app");

    const uploadRes = await uploadReceiptRoute(
      new NextRequest(`http://localhost/api/orders/${pkOrderId}/receipt`, {
        method: "POST",
        body: formData,
      }),
      { params: Promise.resolve({ id: pkOrderId }) }
    );
    const uploadData = await uploadRes.json();
    assert(
      uploadRes.status === 200 && uploadData.status === "UNDER_REVIEW",
      "Student uploaded receipt and attempt transitioned to UNDER_REVIEW"
    );

    // 4.2 Unprivileged staff without commerce.payments.verify is blocked from approving
    setActiveSessionCookie(unprivToken);
    const unprivApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost/api/admin/payments/orders/${pkOrderId}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundsReceivedConfirmed: true,
          settledAmountMinor: 950000,
          settledCurrency: "PKR",
        }),
      }),
      { params: Promise.resolve({ id: pkOrderId }) }
    );
    assert(
      unprivApproveRes.status === 403,
      "Unprivileged staff without commerce.payments.verify is blocked from approving transfer (403)"
    );

    // 4.3 Authorized admin: reject when fundsReceivedConfirmed is false
    setActiveSessionCookie(adminToken);
    const unconfirmedApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost/api/admin/payments/orders/${pkOrderId}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundsReceivedConfirmed: false,
          settledAmountMinor: 950000,
          settledCurrency: "PKR",
        }),
      }),
      { params: Promise.resolve({ id: pkOrderId }) }
    );
    const unconfirmedApproveData = await unconfirmedApproveRes.json();
    assert(
      unconfirmedApproveRes.status === 400 &&
        unconfirmedApproveData.code === "FUNDS_NOT_CONFIRMED",
      "Approval rejected when fundsReceivedConfirmed is false (screenshot alone cannot fulfill)"
    );

    // 4.4 Reject when settledCurrency mismatches order currency
    const wrongCurrApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost/api/admin/payments/orders/${pkOrderId}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundsReceivedConfirmed: true,
          settledAmountMinor: 950000,
          settledCurrency: "USD",
        }),
      }),
      { params: Promise.resolve({ id: pkOrderId }) }
    );
    const wrongCurrApproveData = await wrongCurrApproveRes.json();
    assert(
      wrongCurrApproveRes.status === 400 &&
        wrongCurrApproveData.code === "SETTLEMENT_CURRENCY_MISMATCH",
      "Approval rejected when settledCurrency (USD) mismatches order currency (PKR)"
    );

    // 4.5 Reject when settledAmountMinor is underpaid
    const underpaidApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost/api/admin/payments/orders/${pkOrderId}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundsReceivedConfirmed: true,
          settledAmountMinor: 500000, // Underpaid (< 950000)
          settledCurrency: "PKR",
        }),
      }),
      { params: Promise.resolve({ id: pkOrderId }) }
    );
    const underpaidApproveData = await underpaidApproveRes.json();
    assert(
      underpaidApproveRes.status === 400 &&
        underpaidApproveData.code === "UNDERPAID_SETTLEMENT_BLOCKED",
      "Approval rejected when settledAmountMinor is less than order.amountMinor"
    );

    // 4.6 Concurrent approval race test (two simultaneous approvals on pkOrderId)
    const settlementRef1 = `RAAST-REF-${runId}-001`;
    const [raceRes1, raceRes2] = await Promise.all([
      approveTransferRoute(
        new NextRequest(`http://localhost/api/admin/payments/orders/${pkOrderId}/approve-transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fundsReceivedConfirmed: true,
            settledAmountMinor: 950000,
            settledCurrency: "PKR",
            settlementReference: settlementRef1,
            staffNotes: "Verified on HBL statement",
          }),
        }),
        { params: Promise.resolve({ id: pkOrderId }) }
      ),
      approveTransferRoute(
        new NextRequest(`http://localhost/api/admin/payments/orders/${pkOrderId}/approve-transfer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            fundsReceivedConfirmed: true,
            settledAmountMinor: 950000,
            settledCurrency: "PKR",
            settlementReference: settlementRef1,
            staffNotes: "Concurrent duplicate click",
          }),
        }),
        { params: Promise.resolve({ id: pkOrderId }) }
      ),
    ]);

    assert(
      raceRes1.status === 200 || raceRes2.status === 200,
      "Concurrent bank transfer approval completed safely under PostgreSQL row locks"
    );

    const enrollmentsCount = await prisma.enrollment.count({
      where: { userId: pkStudentId, courseId, status: "ACTIVE" },
    });
    assert(
      enrollmentsCount === 1,
      "Exactly ONE active course enrollment created after concurrent approval race"
    );

    // 4.7 Reject reusing the same settlementReference on a different order
    const inOrderId = restoredManualInrOrderData.order.id;
    setActiveSessionCookie(inStudentToken);
    await createAttemptRoute(
      new Request("http://localhost/api/checkout/create-attempt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: inOrderId,
          method: "BANK_TRANSFER",
          bankAccountId: inrAcc.id,
        }),
      })
    );
    const inFormData = new FormData();
    inFormData.append("file", new File([pngHeader], "inr_receipt.png", { type: "image/png" }));
    await uploadReceiptRoute(
      new NextRequest(`http://localhost/api/orders/${inOrderId}/receipt`, {
        method: "POST",
        body: inFormData,
      }),
      { params: Promise.resolve({ id: inOrderId }) }
    );

    setActiveSessionCookie(adminToken);
    const dupRefApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost/api/admin/payments/orders/${inOrderId}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundsReceivedConfirmed: true,
          settledAmountMinor: 350000,
          settledCurrency: "INR",
          settlementReference: settlementRef1, // Reused reference!
        }),
      }),
      { params: Promise.resolve({ id: inOrderId }) }
    );
    const dupRefApproveData = await dupRefApproveRes.json();
    assert(
      dupRefApproveRes.status === 409 &&
        dupRefApproveData.code === "DUPLICATE_SETTLEMENT_REFERENCE",
      "Reusing an existing settlementReference across orders is blocked (409 DUPLICATE_SETTLEMENT_REFERENCE)"
    );

    // Approve INR order with unique reference
    const validInrApproveRes = await approveTransferRoute(
      new NextRequest(`http://localhost/api/admin/payments/orders/${inOrderId}/approve-transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fundsReceivedConfirmed: true,
          settledAmountMinor: 350000,
          settledCurrency: "INR",
          settlementReference: `UTR-INR-${runId}-002`,
        }),
      }),
      { params: Promise.resolve({ id: inOrderId }) }
    );
    assert(
      validInrApproveRes.status === 200,
      "INR order approved and fulfilled with unique INR settlement reference"
    );

    // ========================================================================
    // SUITE 5: PRIORITY 4 — TELEGRAM STARS (XTR) FEASIBILITY & ADAPTER
    // ========================================================================
    console.log("\n--- SUITE 5: TELEGRAM STARS (XTR) OFF BY DEFAULT & ADAPTER VERIFICATION ---");

    // 5.1 Verify Telegram Stars is strictly OFF by default
    const defaultCfgRes = await getCheckoutConfig(
      new Request("http://localhost/api/checkout/config?currency=USD")
    );
    const defaultCfg = await defaultCfgRes.json();
    assert(
      defaultCfg.methods?.TELEGRAM_STARS?.enabled === false &&
        defaultCfg.methods?.TELEGRAM_STARS?.available === false &&
        !defaultCfg.availableMethods.includes("TELEGRAM_STARS"),
      "Telegram Stars is strictly disabled by default and omitted from availableMethods"
    );

    const disabledTgCreate = await telegramStarsAdapter.createPayment({
      orderId: "ord_test_tg",
      orderNumber: "EDC-TG-1",
      attemptId: "att_test_tg",
      attemptNumber: 1,
      userId: usdStudentId,
      customerEmail: usdStudentEmail,
      amountMinor: 5000,
      currency: "USD",
      purpose: "COURSE_PURCHASE",
      description: "Test Course",
      method: "TELEGRAM_STARS",
      provider: "TELEGRAM",
    });
    assert(
      disabledTgCreate.success === false &&
        disabledTgCreate.code === "TELEGRAM_STARS_DISABLED",
      "TelegramStarsAdapter.createPayment fails closed with TELEGRAM_STARS_DISABLED when disabled"
    );

    // 5.2 Controlled test-only activation of Telegram Stars
    const prevTgEnabled = process.env.TELEGRAM_STARS_ENABLED;
    const prevTgToken = process.env.TELEGRAM_BOT_TOKEN;
    const prevTgSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
    try {
      process.env.TELEGRAM_STARS_ENABLED = "true";
      process.env.TELEGRAM_BOT_TOKEN = "123456:TEST-BOT-TOKEN-NOT-REAL";
      process.env.TELEGRAM_WEBHOOK_SECRET = "tg_test_webhook_secret_52";

      const enabledTgCreate = await telegramStarsAdapter.createPayment({
        orderId: "ord_test_tg",
        orderNumber: "EDC-TG-1",
        attemptId: "att_test_tg",
        attemptNumber: 1,
        userId: usdStudentId,
        customerEmail: usdStudentEmail,
        amountMinor: 5000, // $50.00 -> 2500 XTR at default 50 Stars/USD
        currency: "USD",
        purpose: "COURSE_PURCHASE",
        description: "Test Course",
        method: "TELEGRAM_STARS",
        provider: "TELEGRAM",
      });
      assert(
        enabledTgCreate.success === true &&
          enabledTgCreate.instructions?.currency === "XTR" &&
          enabledTgCreate.instructions?.starsAmount === 2500,
        "TelegramStarsAdapter generates deterministic XTR quote when enabled in test environment"
      );

      // Verify webhook rejects wrong secret token
      const badWebhook = await telegramStarsAdapter.verifyWebhook(
        JSON.stringify({
          update_id: 1001,
          message: {
            successful_payment: {
              currency: "XTR",
              total_amount: 2500,
              invoice_payload: "EDC-TG-1",
              telegram_payment_charge_id: "tg_charge_999",
            },
          },
        }),
        { "x-telegram-bot-api-secret-token": "wrong_secret" }
      );
      assert(
        badWebhook.isValid === false &&
          Boolean(badWebhook.error?.includes("INVALID_WEBHOOK_SECRET")),
        "TelegramStarsAdapter rejects webhook with invalid X-Telegram-Bot-Api-Secret-Token"
      );

      // Verify webhook accepts valid secret token and binds telegram_payment_charge_id
      const goodWebhook = await telegramStarsAdapter.verifyWebhook(
        JSON.stringify({
          update_id: 1002,
          message: {
            successful_payment: {
              currency: "XTR",
              total_amount: 2500,
              invoice_payload: "EDC-TG-1",
              telegram_payment_charge_id: "tg_charge_999",
            },
          },
        }),
        { "x-telegram-bot-api-secret-token": "tg_test_webhook_secret_52" }
      );
      assert(
        goodWebhook.isValid === true &&
          goodWebhook.normalizedStatus === "PAID" &&
          goodWebhook.providerPaymentId === "tg_charge_999" &&
          goodWebhook.paidCurrency === "XTR" &&
          goodWebhook.paidAmountMinor === 2500,
        "TelegramStarsAdapter verifies authentic successful_payment webhook and binds telegram_payment_charge_id"
      );
    } finally {
      if (prevTgEnabled === undefined) delete process.env.TELEGRAM_STARS_ENABLED;
      else process.env.TELEGRAM_STARS_ENABLED = prevTgEnabled;
      if (prevTgToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = prevTgToken;
      if (prevTgSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
      else process.env.TELEGRAM_WEBHOOK_SECRET = prevTgSecret;
    }

    // ========================================================================
    // SUITE 6: ZERO AVAILABLE METHODS & SAFE FALLBACK
    // ========================================================================
    console.log("\n--- SUITE 6: ZERO AVAILABLE METHODS & SAFE FALLBACK ---");

    await updateBankTransferConfig({ bankTransferEnabled: false });
    const zeroMethodsRes = await getCheckoutConfig(
      new Request("http://localhost/api/checkout/config?currency=USD")
    );
    const zeroMethodsData = await zeroMethodsRes.json();
    assert(
      zeroMethodsData.hasOperationalExternalMethod === false &&
        zeroMethodsData.availableMethods.length === 0 &&
        Boolean(zeroMethodsData.supportFallback?.discordSupportUrl),
      "When all payment rails are disabled, checkout config cleanly reports hasOperationalExternalMethod=false with Discord fallback"
    );
  } finally {
    // Cleanup all test data and reset SiteSetting to safe defaults
    await prisma.enrollment.deleteMany({
      where: { userId: { in: [pkStudentId, inStudentId, usdStudentId].filter(Boolean) } },
    });
    await prisma.payment.deleteMany({
      where: { orderId: { in: createdOrderIds } },
    });
    await prisma.paymentAttempt.deleteMany({
      where: { orderId: { in: createdOrderIds } },
    });
    await prisma.order.deleteMany({
      where: { id: { in: createdOrderIds } },
    });
    await prisma.bankAccount.deleteMany({
      where: { id: { in: createdBankAccountIds } },
    });
    if (courseId) {
      await prisma.course.deleteMany({ where: { id: courseId } });
    }
    await prisma.user.deleteMany({
      where: {
        id: {
          in: [adminId, unprivStaffId, pkStudentId, inStudentId, usdStudentId].filter(Boolean),
        },
      },
    });
    await updateBankTransferConfig({
      bankTransferEnabled: false,
      bankName: null,
      bankAccountTitle: null,
      bankAccountNumber: null,
      bankIban: null,
    });
    await updateFxPricingConfig({
      pricingMode: "MANUAL",
      fxRatePKR: null,
      fxRateINR: null,
      fxRatesUpdatedAt: null,
    });
  }

  console.log("\n============================================================================");
  console.log(`📊 PAYMENTS 5.2 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
  console.log("============================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Fatal error in test_payments_5_2:", err);
  process.exit(1);
});
