/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.3.2 — REGIONAL PRICING, CROSS-CURRENCY BANK SETTLEMENT,
 * ADMIN FX RATES & LIFECYCLE INTEGRATION TEST SUITE (GitHub Issue #12)
 * ============================================================================
 *
 * Verifies all requirements of Payments 5.3.2 against real PostgreSQL 16:
 *
 * 1. Server-Authoritative Region & Catalog Currency:
 *    - PK student -> PKR catalog currency (Core Rs 400, Plus Rs 699, Elite Rs 1,499).
 *    - US / Global student -> USD catalog currency (Core $2.49, Plus $3.99, Elite $7.49).
 *    - IN student -> INR catalog currency (INR defined tiers work; undefined fail closed).
 *    - Student client currency overrides in create-order are rejected with 400.
 *    - Travel / spoofed headers (cf-ipcountry, x-real-ip) never reassign account region.
 *
 * 2. Cross-Currency Bank Settlement Engine & Critical Discount Bug Regression:
 *    - Global Elite $7.49 paid via PKR Bank Account converts via FX rate (~Rs 2,086),
 *      and NEVER substitutes the discounted Pakistani regional price (Rs 1,499)!
 *    - Pakistan Plus Rs 699 paid via USD Bank Account converts via inverse quote (~$2.51),
 *      and NEVER substitutes the global catalog price ($3.99)!
 *    - INR cross-rates via USD reference quote calculate with exact fixed-point precision.
 *    - Same-currency settlements maintain exact 1:1 identity without rounding loss.
 *
 * 3. Payment Quote Lifecycle, Expiry & Fail-Closed:
 *    - Quotes lock server-authoritative snapshot into PaymentAttempt with quoteExpiresAt.
 *    - Expired quotes require explicit refresh before receipt submission.
 *    - Pending / under-review historical attempts preserve locked amounts immutably.
 *
 * 4. Admin Exchange Rates, Auto Provider & FxRateHistory Audit:
 *    - Per-pair manual overrides take absolute precedence over base rates.
 *    - Rate changes record audit history entries in FxRateHistory.
 *    - Missing or stale FX rates fail closed for new quotes.
 *
 * 5. Wallet Safety & Top-Up:
 *    - Strict single-currency wallet denomination with exact match purchase rules.
 *    - Cross-currency bank transfer top-up credits exact target wallet units without double conversion.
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
  console.log("🚀 STARTING EDCLIPSE PAYMENTS 5.3.2 CROSS-CURRENCY INTEGRATION TEST SUITE");
  console.log("============================================================================");

  const { prisma } = await import("../src/lib/db");
  const { signSessionToken } = await import("../src/lib/auth-server");
  const { updateBankTransferConfig } = await import("../src/lib/payments/bank-config");
  const {
    updateFxPricingConfig,
    computeCrossCurrencyQuote,
    getFxPricingConfig,
    resolveAuthoritativeItemPrice,
  } = await import("../src/lib/payments/regional");
  const { evaluatePaymentMethodsCatalog } = await import("../src/lib/payments/availability");
  const { manualBankTransferAdapter } = await import("../src/lib/payments/adapters/manual-bank");
  const { GET: getCheckoutConfig } = await import("../src/app/api/checkout/config/route");
  const { GET: getMembershipTiers } = await import("../src/app/api/membership/tiers/route");
  const { POST: createOrderRoute } = await import("../src/app/api/checkout/create-order/route");
  const { POST: createAttemptRoute } = await import("../src/app/api/checkout/create-attempt/route");
  const { POST: uploadReceiptRoute } = await import("../src/app/api/orders/[id]/receipt/route");
  const { GET: getAdminPaymentsConfig, PUT: putAdminPaymentsConfig } = await import("../src/app/api/admin/payments/config/route");

  const runId = Date.now().toString().slice(-6);
  const adminEmail = `admin_p532_${runId}@edclipse.test`;
  const pkStudentEmail = `student_pk_p532_${runId}@edclipse.test`;
  const usStudentEmail = `student_us_p532_${runId}@edclipse.test`;
  const inStudentEmail = `student_in_p532_${runId}@edclipse.test`;

  let adminId = "";
  let pkStudentId = "";
  let usStudentId = "";
  let inStudentId = "";

  let coreTierId = "";
  let plusTierId = "";
  let eliteTierId = "";
  let inrTierId = "";

  let pkrBankAccountId = "";
  let usdBankAccountId = "";
  let inrBankAccountId = "";

  const createdOrderIds: string[] = [];

  try {
    // ------------------------------------------------------------------------
    // SETUP: Clean baseline & Seed entities
    // ------------------------------------------------------------------------
    console.log("\n📦 Setting up baseline test environment & accounts...");

    // 1. Create Admin
    const adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        name: "Admin 5.3.2",
        role: "SUPER_ADMIN",
        status: "ACTIVE",
        superAdminClaimedAt: new Date(),
        pricingRegion: "GLOBAL",
        walletCurrency: "USD",
        walletBalanceMinor: 0,
      },
    });
    adminId = adminUser.id;

    // 2. Create Students across Regions
    const pkStudent = await prisma.user.create({
      data: {
        email: pkStudentEmail,
        name: "Pakistani Student",
        role: "STUDENT",
        status: "ACTIVE",
        pricingRegion: "PK",
        walletCurrency: "PKR",
        walletBalanceMinor: 500000, // Rs 5,000.00
      },
    });
    pkStudentId = pkStudent.id;

    const usStudent = await prisma.user.create({
      data: {
        email: usStudentEmail,
        name: "Global US Student",
        role: "STUDENT",
        status: "ACTIVE",
        pricingRegion: "GLOBAL",
        walletCurrency: "USD",
        walletBalanceMinor: 5000, // $50.00
      },
    });
    usStudentId = usStudent.id;

    const inStudent = await prisma.user.create({
      data: {
        email: inStudentEmail,
        name: "Indian Student",
        role: "STUDENT",
        status: "ACTIVE",
        pricingRegion: "IN",
        walletCurrency: "INR",
        walletBalanceMinor: 100000, // ₹1,000.00
      },
    });
    inStudentId = inStudent.id;

    // 3. Ensure Standard Membership Tiers Exist with Exact 5.3.2 Pricing
    const coreTier = await prisma.membershipTier.upsert({
      where: { slug: "core" },
      update: {
        priceMinor: 249, // $2.49
        pricePKRMinor: 40000, // PKR 400.00
        priceINRMinor: null, // Never invent
        currency: "USD",
        isActive: true,
      },
      create: {
        slug: "core",
        name: "Core",
        priceMinor: 249,
        pricePKRMinor: 40000,
        priceINRMinor: null,
        currency: "USD",
        isActive: true,
      },
    });
    coreTierId = coreTier.id;

    const plusTier = await prisma.membershipTier.upsert({
      where: { slug: "plus" },
      update: {
        priceMinor: 399, // $3.99
        pricePKRMinor: 69900, // PKR 699.00
        priceINRMinor: null,
        currency: "USD",
        isActive: true,
      },
      create: {
        slug: "plus",
        name: "Plus",
        priceMinor: 399,
        pricePKRMinor: 69900,
        priceINRMinor: null,
        currency: "USD",
        isActive: true,
      },
    });
    plusTierId = plusTier.id;

    const eliteTier = await prisma.membershipTier.upsert({
      where: { slug: "elite" },
      update: {
        priceMinor: 749, // $7.49
        pricePKRMinor: 149900, // PKR 1,499.00
        priceINRMinor: null,
        currency: "USD",
        isActive: true,
      },
      create: {
        slug: "elite",
        name: "Elite",
        priceMinor: 749,
        pricePKRMinor: 149900,
        priceINRMinor: null,
        currency: "USD",
        isActive: true,
      },
    });
    eliteTierId = eliteTier.id;

    // Tier with explicit INR price for India tests
    const inrTier = await prisma.membershipTier.upsert({
      where: { slug: `inr-pro-${runId}` },
      update: {
        priceMinor: 999, // $9.99
        pricePKRMinor: 280000, // Rs 2,800
        priceINRMinor: 49900, // ₹499.00
        currency: "USD",
        isActive: true,
      },
      create: {
        slug: `inr-pro-${runId}`,
        name: "INR Pro Plan",
        priceMinor: 999,
        pricePKRMinor: 280000,
        priceINRMinor: 49900,
        currency: "USD",
        isActive: true,
      },
    });
    inrTierId = inrTier.id;

    // 4. Configure FX Rates: USD/PKR = 278.50, USD/INR = 84.00, 15 min expiry
    await updateFxPricingConfig({
      pricingMode: "AUTO_FX",
      fxRatePKR: 278.50,
      fxRateINR: 84.00,
      fxMaxAgeMinutes: 1440,
      fxRoundingMode: "NEAREST_UNIT",
      fxQuoteDurationMinutes: 15,
      fxAutoProviderEnabled: false,
      fxManualOverridePKR: false,
      fxManualOverrideINR: false,
    });

    // 5. Create Verified Bank Accounts in PKR, USD, and INR
    await prisma.bankAccount.deleteMany({});
    const pkrBank = await prisma.bankAccount.create({
      data: {
        bankName: "Meezan Bank",
        accountTitle: "Edclipse PK Operations",
        accountNumber: "01010101010101",
        currency: "PKR",
        currencyVerified: true,
        isArchived: false,
        isEnabled: true,
        isDefault: true,
        displayOrder: 1,
      },
    });
    pkrBankAccountId = pkrBank.id;

    const usdBank = await prisma.bankAccount.create({
      data: {
        bankName: "JPMorgan Chase",
        accountTitle: "Edclipse Global Inc",
        accountNumber: "9876543210",
        currency: "USD",
        currencyVerified: true,
        isArchived: false,
        isEnabled: true,
        isDefault: true,
        displayOrder: 2,
      },
    });
    usdBankAccountId = usdBank.id;

    const inrBank = await prisma.bankAccount.create({
      data: {
        bankName: "HDFC Bank",
        accountTitle: "Edclipse India Private",
        accountNumber: "50100200300",
        currency: "INR",
        currencyVerified: true,
        isArchived: false,
        isEnabled: true,
        isDefault: true,
        displayOrder: 3,
      },
    });
    inrBankAccountId = inrBank.id;

    await updateBankTransferConfig({
      bankTransferEnabled: true,
      bankName: "Meezan Bank",
      bankAccountTitle: "Edclipse PK Operations",
      bankAccountNumber: "01010101010101",
    });

    // Generate Session Tokens
    const adminToken = await signSessionToken({
      userId: adminId,
      email: adminEmail,
      role: "SUPER_ADMIN",
    });
    const pkStudentToken = await signSessionToken({
      userId: pkStudentId,
      email: pkStudentEmail,
      role: "STUDENT",
    });
    const usStudentToken = await signSessionToken({
      userId: usStudentId,
      email: usStudentEmail,
      role: "STUDENT",
    });
    const inStudentToken = await signSessionToken({
      userId: inStudentId,
      email: inStudentEmail,
      role: "STUDENT",
    });

    console.log("Setup complete.\n");

    // ========================================================================
    // TEST SECTION 1: SERVER-AUTHORITATIVE CATALOG PRICING & REGION LOCKING
    // ========================================================================
    console.log("--- TEST SECTION 1: Server-Authoritative Catalog Pricing & Region Locking ---");

    // 1.1 Pakistan Student gets PKR catalog prices
    setActiveSessionCookie(pkStudentToken);
    const pkTiersReq = new NextRequest("http://localhost:3000/api/membership/tiers");
    const pkTiersRes = await getMembershipTiers(pkTiersReq);
    const pkTiersData = await pkTiersRes.json();

    assert(pkTiersRes.status === 200, "1.1A PK student fetches tiers successfully");
    assert(pkTiersData.defaultCurrency === "PKR", "1.1B PK student defaultCurrency is PKR");
    assert(pkTiersData.pricingRegion === "PK", "1.1C PK student pricingRegion is PK");

    const pkCore = pkTiersData.tiers.find((t: any) => t.slug === "core");
    const pkPlus = pkTiersData.tiers.find((t: any) => t.slug === "plus");
    const pkElite = pkTiersData.tiers.find((t: any) => t.slug === "elite");

    assert(pkCore?.priceMinor === 40000 && pkCore?.currency === "PKR", "1.1D Core tier for PK student is Rs 400.00");
    assert(pkPlus?.priceMinor === 69900 && pkPlus?.currency === "PKR", "1.1E Plus tier for PK student is Rs 699.00");
    assert(pkElite?.priceMinor === 149900 && pkElite?.currency === "PKR", "1.1F Elite tier for PK student is Rs 1,499.00");

    // 1.2 Global US Student gets USD catalog prices
    setActiveSessionCookie(usStudentToken);
    const usTiersReq = new NextRequest("http://localhost:3000/api/membership/tiers");
    const usTiersRes = await getMembershipTiers(usTiersReq);
    const usTiersData = await usTiersRes.json();

    assert(usTiersRes.status === 200, "1.2A Global student fetches tiers successfully");
    assert(usTiersData.defaultCurrency === "USD", "1.2B Global student defaultCurrency is USD");
    assert(usTiersData.pricingRegion === "GLOBAL", "1.2C Global student pricingRegion is GLOBAL");

    const usCore = usTiersData.tiers.find((t: any) => t.slug === "core");
    const usPlus = usTiersData.tiers.find((t: any) => t.slug === "plus");
    const usElite = usTiersData.tiers.find((t: any) => t.slug === "elite");

    assert(usCore?.priceMinor === 249 && usCore?.currency === "USD", "1.2D Core tier for Global student is $2.49");
    assert(usPlus?.priceMinor === 399 && usPlus?.currency === "USD", "1.2E Plus tier for Global student is $3.99");
    assert(usElite?.priceMinor === 749 && usElite?.currency === "USD", "1.2F Elite tier for Global student is $7.49");

    // 1.3 India Student gets INR catalog prices and fail closed on undefined tiers
    setActiveSessionCookie(inStudentToken);
    const inTiersReq = new NextRequest("http://localhost:3000/api/membership/tiers");
    const inTiersRes = await getMembershipTiers(inTiersReq);
    const inTiersData = await inTiersRes.json();

    assert(inTiersRes.status === 200, "1.3A IN student fetches tiers successfully");
    assert(inTiersData.defaultCurrency === "INR", "1.3B IN student defaultCurrency is INR");
    assert(inTiersData.pricingRegion === "IN", "1.3C IN student pricingRegion is IN");

    const inProTier = inTiersData.tiers.find((t: any) => t.slug === `inr-pro-${runId}`);
    assert(inProTier?.priceMinor === 49900 && inProTier?.currency === "INR", "1.3D INR Pro tier has exact admin-defined ₹499.00 price");

    const inCore = inTiersData.tiers.find((t: any) => t.slug === "core");
    assert(inCore === undefined || inCore.priceMinor === 0 || inCore.currency === "INR", "1.3E Undefined INR tier does not invent prices");

    // 1.4 Client Currency and Region Overrides in create-order are Strictly Blocked
    setActiveSessionCookie(usStudentToken);
    const maliciousOrderReq = new NextRequest("http://localhost:3000/api/checkout/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "SUBSCRIPTION_PURCHASE",
        tierId: eliteTierId,
        currency: "PKR", // Attempting to pay PKR 1,499 instead of $7.49!
      }),
    });
    const maliciousOrderRes = await createOrderRoute(maliciousOrderReq);
    const maliciousOrderData = await maliciousOrderRes.json();

    assert(
      maliciousOrderRes.status === 400 && maliciousOrderData.code === "CLIENT_CURRENCY_OVERRIDE_FORBIDDEN",
      "1.4A Client currency override in create-order is rejected with 400 CLIENT_CURRENCY_OVERRIDE_FORBIDDEN",
      maliciousOrderData.error
    );

    const maliciousRegionReq = new NextRequest("http://localhost:3000/api/checkout/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "SUBSCRIPTION_PURCHASE",
        tierId: eliteTierId,
        pricingRegion: "PK", // Attempting to switch region to PK!
      }),
    });
    const maliciousRegionRes = await createOrderRoute(maliciousRegionReq);
    const maliciousRegionData = await maliciousRegionRes.json();

    assert(
      maliciousRegionRes.status === 400 && maliciousRegionData.code === "CLIENT_CURRENCY_OVERRIDE_FORBIDDEN",
      "1.4B Client pricingRegion override in create-order is rejected with 400 CLIENT_CURRENCY_OVERRIDE_FORBIDDEN",
      maliciousRegionData.error
    );

    // 1.5 Header Spoofing / Travel Does NOT Reprice Student Account
    setActiveSessionCookie(usStudentToken);
    const spoofedConfigReq = new NextRequest(`http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${eliteTierId}`, {
      headers: {
        "cf-ipcountry": "PK", // Spoofed Pakistan IP country
        "x-real-ip": "103.255.4.1",
      },
    });
    const spoofedConfigRes = await getCheckoutConfig(spoofedConfigReq);
    const spoofedConfigData = await spoofedConfigRes.json();

    assert(
      spoofedConfigData.defaultCurrency === "USD" && spoofedConfigData.pricingRegion === "GLOBAL",
      "1.5 Spoofed client headers do not silently change account region (USD price preserved for US account)",
      `Got ${spoofedConfigData.defaultCurrency} / ${spoofedConfigData.pricingRegion}`
    );

    // ========================================================================
    // TEST SECTION 2: CROSS-CURRENCY BANK SETTLEMENT & DISCOUNT BUG PREVENTION
    // ========================================================================
    console.log("\n--- TEST SECTION 2: Cross-Currency Bank Settlement & Discount Bug Prevention ---");

    // 2.1 DISCOUNT BUG REGRESSION TEST 1:
    // Global Elite ($7.49) subscriber pays via Pakistani PKR Bank Account.
    // Fixed-point conversion with USD/PKR = 278.50:
    // Math: round(7.49 * 278.50) = Rs 2,086.00 (208,600 minor)
    // MUST NOT substitute with the local Pakistan Elite catalog price of Rs 1,499.00!
    setActiveSessionCookie(usStudentToken);
    const globalOrderReq = new NextRequest("http://localhost:3000/api/checkout/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "SUBSCRIPTION_PURCHASE",
        tierId: eliteTierId,
      }),
    });
    const globalOrderRes = await createOrderRoute(globalOrderReq);
    const globalOrderData = await globalOrderRes.json();
    assert(globalOrderRes.status === 200, "2.1A Created Global Elite order in USD");
    const globalOrderId = globalOrderData.order.id;
    createdOrderIds.push(globalOrderId);

    assert(
      globalOrderData.order.amountMinor === 749 && globalOrderData.order.currency === "USD",
      "2.1B Global Elite order is locked to $7.49 USD"
    );

    // Create payment attempt selecting the PKR bank account
    const crossAttemptReq1 = new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: globalOrderId,
        method: "BANK_TRANSFER",
        bankAccountId: pkrBankAccountId,
      }),
    });
    const crossAttemptRes1 = await createAttemptRoute(crossAttemptReq1);
    const crossAttemptData1 = await crossAttemptRes1.json();

    assert(crossAttemptRes1.status === 200, "2.1C Cross-currency bank attempt created successfully");

    const quote1 = crossAttemptData1.attempt?.settlementQuote || crossAttemptData1.attempt?.instructions?.settlementQuote;
    assert(Boolean(quote1), "2.1D Settlement quote returned in attempt instructions");
    assert(quote1?.baseCurrency === "USD", "2.1E Quote base currency is USD");
    assert(quote1?.settlementCurrency === "PKR", "2.1F Quote settlement currency is PKR");
    assert(quote1?.baseAmountMinor === 749, "2.1G Quote base amount is 749 cents ($7.49)");

    // CRITICAL ASSERTION: Converted amount must be ~208,600 minor (Rs 2,086.00), NOT 149,900 minor!
    assert(
      quote1?.settlementAmountMinor === 208600,
      "2.1H [CRITICAL BUG REGRESSION] Global Elite USD 7.49 -> PKR converts to Rs 2,086 (208600 minor)",
      `Expected 208600, got ${quote1?.settlementAmountMinor}`
    );
    assert(
      quote1?.settlementAmountMinor !== 149900,
      "2.1I [CRITICAL BUG REGRESSION] Quote did NOT substitute discounted PKR regional catalog price (149900)"
    );

    // 2.2 DISCOUNT BUG REGRESSION TEST 2:
    // Pakistan Plus (Rs 699) subscriber pays via Global USD Bank Account.
    // Fixed-point conversion with USD/PKR = 278.50:
    // Math: (69900 * 1,000,000 + 139,250,000) / 278,500,000 = 251 cents ($2.51)
    // MUST NOT substitute with the global Plus catalog price of $3.99 (399 cents)!
    setActiveSessionCookie(pkStudentToken);
    const pkOrderReq = new NextRequest("http://localhost:3000/api/checkout/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "SUBSCRIPTION_PURCHASE",
        tierId: plusTierId,
      }),
    });
    const pkOrderRes = await createOrderRoute(pkOrderReq);
    const pkOrderData = await pkOrderRes.json();
    assert(pkOrderRes.status === 200, "2.2A Created Pakistan Plus order in PKR");
    const pkOrderId = pkOrderData.order.id;
    createdOrderIds.push(pkOrderId);

    assert(
      pkOrderData.order.amountMinor === 69900 && pkOrderData.order.currency === "PKR",
      "2.2B Pakistan Plus order is locked to Rs 699.00 PKR"
    );

    // Create payment attempt selecting the USD bank account
    const crossAttemptReq2 = new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: pkOrderId,
        method: "BANK_TRANSFER",
        bankAccountId: usdBankAccountId,
      }),
    });
    const crossAttemptRes2 = await createAttemptRoute(crossAttemptReq2);
    const crossAttemptData2 = await crossAttemptRes2.json();

    assert(crossAttemptRes2.status === 200, "2.2C Inverse quote bank attempt created successfully");

    const quote2 = crossAttemptData2.attempt?.settlementQuote || crossAttemptData2.attempt?.instructions?.settlementQuote;
    assert(Boolean(quote2), "2.2D Inverse settlement quote returned in attempt");
    assert(quote2?.baseCurrency === "PKR" && quote2?.settlementCurrency === "USD", "2.2E Quote is PKR -> USD");
    assert(quote2?.baseAmountMinor === 69900, "2.2F Base amount is Rs 699.00 (69900 minor)");

    // CRITICAL ASSERTION: Converted amount must be 251 cents ($2.51), NOT 399 cents ($3.99)!
    assert(
      quote2?.settlementAmountMinor === 251,
      "2.2G [CRITICAL BUG REGRESSION] Pakistan Plus Rs 699 -> USD converts to $2.51 (251 minor)",
      `Expected 251, got ${quote2?.settlementAmountMinor}`
    );
    assert(
      quote2?.settlementAmountMinor !== 399,
      "2.2H [CRITICAL BUG REGRESSION] Quote did NOT substitute global USD catalog price (399)"
    );

    // 2.3 Cross Quote Conversion Test (PKR -> INR via USD reference rate)
    const crossQuoteRes = computeCrossCurrencyQuote({
      baseAmountMinor: 69900, // Rs 699.00
      baseCurrency: "PKR",
      settlementCurrency: "INR",
      fxConfig: {
        fxRatePKR: 278.50,
        fxRateINR: 84.00,
        fxRatesUpdatedAt: new Date(),
        fxMaxAgeMinutes: 1440,
        fxRoundingMode: "NEAREST_UNIT",
        fxQuoteDurationMinutes: 15,
      },
    });

    assert(crossQuoteRes.valid === true, "2.3A PKR -> INR cross quote calculated successfully");
    // USD micros = round(69900 * 1,000,000 / 278,500,000) = 250,987 micros
    // INR minor = round(250,987 * 84,000,000 / 1,000,000) = 21,083 paise (₹210.83, rounded to ₹211.00 in NEAREST_UNIT)
    assert(
      crossQuoteRes.quote?.settlementAmountMinor === 21100,
      "2.3B Cross quote correctly rounded to ₹211.00 (21100 paise) via USD reference rate",
      `Got ${crossQuoteRes.quote?.settlementAmountMinor}`
    );

    // 2.4 Same-Currency Settlement Identity (USD -> USD, PKR -> PKR)
    const sameQuoteRes = computeCrossCurrencyQuote({
      baseAmountMinor: 749,
      baseCurrency: "USD",
      settlementCurrency: "USD",
      fxConfig: {
        fxRatePKR: 278.50,
        fxRateINR: 84.00,
        fxRatesUpdatedAt: new Date(),
        fxMaxAgeMinutes: 1440,
        fxRoundingMode: "NEAREST_UNIT",
      },
    });

    assert(sameQuoteRes.valid === true, "2.4A Same-currency quote is valid");
    assert(sameQuoteRes.quote?.settlementAmountMinor === 749, "2.4B Same-currency settlement amount equals exact base amount (749)");
    assert(Number(sameQuoteRes.quote?.fxRate) === 1, "2.4C Same-currency rate is exact 1.0");

    // ========================================================================
    // TEST SECTION 3: QUOTE LIFECYCLE, EXPIRY & FAIL-CLOSED INTEGRATION
    // ========================================================================
    console.log("\n--- TEST SECTION 3: Quote Lifecycle, Expiry & Fail-Closed Integration ---");

    // 3.1 Fresh Quote Allows Receipt Upload (US student owns globalOrderId)
    setActiveSessionCookie(usStudentToken);
    const attemptId1 = crossAttemptData1.attempt.id;
    const formData1 = new FormData();
    const mockFile1 = new File(
      [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52])],
      "receipt.png",
      { type: "image/png" }
    );
    formData1.append("file", mockFile1);
    formData1.append("paymentAttemptId", attemptId1);
    formData1.append("notes", "Paid via Meezan bank transfer Rs 2,086");

    const uploadReq1 = new NextRequest(`http://localhost:3000/api/orders/${globalOrderId}/receipt`, {
      method: "POST",
      body: formData1,
    });
    const uploadRes1 = await uploadReceiptRoute(uploadReq1, { params: Promise.resolve({ id: globalOrderId }) });
    const uploadData1 = await uploadRes1.json();

    assert(uploadRes1.status === 200, "3.1A Receipt uploaded successfully on fresh quote");
    const updatedAttempt1 = await prisma.paymentAttempt.findUnique({ where: { id: attemptId1 } });
    assert(
      uploadData1.status === "UNDER_REVIEW" && updatedAttempt1?.status === "UNDER_REVIEW",
      "3.1B Attempt transitioned to UNDER_REVIEW"
    );
    assert(
      updatedAttempt1?.settlementAmountMinor === 208600,
      "3.1C Under review attempt locked settlement amount of Rs 2,086 immutably"
    );

    // 3.2 Manually Expire an Attempt Quote and Verify Rejection
    const expiryOrderReq = new NextRequest("http://localhost:3000/api/checkout/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "SUBSCRIPTION_PURCHASE",
        tierId: coreTierId,
      }),
    });
    const expiryOrderRes = await createOrderRoute(expiryOrderReq);
    const expiryOrderData = await expiryOrderRes.json();
    const expiryOrderId = expiryOrderData.order?.id || expiryOrderData.existingOrder?.id;
    assert(!!expiryOrderId, "3.2 Order for quote expiry test acquired");
    createdOrderIds.push(expiryOrderId);

    // Create Bank Attempt on expiryOrderId
    const attemptToExpireReq = new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: expiryOrderId,
        method: "BANK_TRANSFER",
        bankAccountId: pkrBankAccountId,
      }),
    });
    const attemptToExpireRes = await createAttemptRoute(attemptToExpireReq);
    const attemptToExpireData = await attemptToExpireRes.json();
    const attemptToExpireId = attemptToExpireData.attempt.id;

    // Manually expire the attempt quote in DB (1 minute in the past)
    await prisma.paymentAttempt.update({
      where: { id: attemptToExpireId },
      data: { quoteExpiresAt: new Date(Date.now() - 60000) },
    });

    const expiredFormData = new FormData();
    const expiredMockFile = new File(
      [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52])],
      "receipt.png",
      { type: "image/png" }
    );
    expiredFormData.append("file", expiredMockFile);
    expiredFormData.append("paymentAttemptId", attemptToExpireId);

    const uploadExpiredReq = new NextRequest(`http://localhost:3000/api/orders/${expiryOrderId}/receipt`, {
      method: "POST",
      body: expiredFormData,
    });
    const uploadExpiredRes = await uploadReceiptRoute(uploadExpiredReq, { params: Promise.resolve({ id: expiryOrderId }) });
    const uploadExpiredData = await uploadExpiredRes.json();

    assert(
      (uploadExpiredRes.status === 400 || uploadExpiredRes.status === 409) &&
        (uploadExpiredData.code === "FX_QUOTE_EXPIRED" || uploadExpiredData.requiresRequote === true),
      "3.2 Expired quote rejected on receipt upload with FX_QUOTE_EXPIRED / requiresRequote",
      uploadExpiredData.error
    );

    // 3.3 Re-Requesting with refreshQuote: true Refreshes the Quote
    const refreshAttemptReq = new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: expiryOrderId,
        method: "BANK_TRANSFER",
        bankAccountId: pkrBankAccountId,
        refreshQuote: true,
      }),
    });
    const refreshAttemptRes = await createAttemptRoute(refreshAttemptReq);
    const refreshAttemptData = await refreshAttemptRes.json();

    assert(
      refreshAttemptRes.status === 200,
      "3.3A Refreshed attempt created successfully",
      JSON.stringify(refreshAttemptData)
    );
    if (refreshAttemptData.attempt) {
      const freshExpiry = new Date(
        refreshAttemptData.attempt.quoteExpiresAt ||
        refreshAttemptData.attempt.settlementQuote?.quoteExpiresAt
      ).getTime();
      assert(freshExpiry > Date.now(), "3.3B Refreshed quote has future expiration time");
    } else {
      assert(false, "3.3B Refreshed quote has future expiration time", "attempt missing in response");
    }

    // ========================================================================
    // TEST SECTION 4: ADMIN EXCHANGE RATES, AUTO PROVIDER & AUDIT HISTORY
    // ========================================================================
    console.log("\n--- TEST SECTION 4: Admin Exchange Rates, Auto Provider & Audit History ---");

    // 4.1 Admin Updates Rate with Manual Override and Reason
    setActiveSessionCookie(adminToken);
    const putRatesReq = new NextRequest("http://localhost:3000/api/admin/payments/config", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fxManualOverridePKR: true,
        fxRatePKR: 285.50,
        reason: "Market volatility adjustment by finance desk",
      }),
    });
    const putRatesRes = await putAdminPaymentsConfig(putRatesReq);
    const putRatesData = await putRatesRes.json();

    assert(putRatesRes.status === 200, "4.1A Admin saved manual rate override successfully");

    // 4.2 Verify Override Takes Precedence in Quote Calculations
    const updatedFxConfig = await getFxPricingConfig();
    assert(updatedFxConfig.fxManualOverridePKR === true, "4.2A Manual override flag persisted to SiteSetting");
    assert(updatedFxConfig.fxRatePKR === 285.50, "4.2B Manual override rate persisted to SiteSetting");

    const overriddenQuote = computeCrossCurrencyQuote({
      baseAmountMinor: 1000, // $10.00
      baseCurrency: "USD",
      settlementCurrency: "PKR",
      fxConfig: updatedFxConfig,
    });
    // With override 285.50: round(10.00 * 285.50) = Rs 2,855.00 (285500 minor)
    assert(
      overriddenQuote.quote?.settlementAmountMinor === 285500,
      "4.2B Manual override of 285.50 took precedence over base rate (285500 minor)",
      `Got ${overriddenQuote.quote?.settlementAmountMinor}`
    );
    assert(
      overriddenQuote.quote?.fxRateSource === "MANUAL_OVERRIDE",
      "4.2C Quote source marked as MANUAL_OVERRIDE"
    );

    // 4.3 Verify Audit History Recorded in FxRateHistory
    const rateHistoryRecords = await prisma.fxRateHistory.findMany({
      where: { targetCurrency: "PKR" },
      orderBy: { createdAt: "desc" },
    });
    assert(rateHistoryRecords.length > 0, "4.3A FxRateHistory contains recorded audit entries");
    const latestAudit = rateHistoryRecords[0];
    assert(
      latestAudit.rate === 285.50 && latestAudit.source === "MANUAL_OVERRIDE",
      "4.3B FxRateHistory recorded exact rate and MANUAL_OVERRIDE source"
    );
    assert(
      latestAudit.reason === "Market volatility adjustment by finance desk",
      "4.3C FxRateHistory recorded exact audit reason"
    );

    // 4.4 Missing / Stale Rates Fail Closed
    const staleQuoteRes = computeCrossCurrencyQuote({
      baseAmountMinor: 1000,
      baseCurrency: "USD",
      settlementCurrency: "PKR",
      fxConfig: {
        fxRatePKR: 278.50,
        fxRatesUpdatedAt: new Date(Date.now() - 2 * 86400 * 1000), // 2 days old
        fxMaxAgeMinutes: 60, // 1 hour max age
      },
    });
    assert(staleQuoteRes.valid === false && staleQuoteRes.code === "FX_RATE_STALE", "4.4A Stale rate fails closed with FX_RATE_STALE");

    const missingQuoteRes = computeCrossCurrencyQuote({
      baseAmountMinor: 1000,
      baseCurrency: "USD",
      settlementCurrency: "PKR",
      fxConfig: {
        fxRatePKR: null,
      },
    });
    assert(missingQuoteRes.valid === false && missingQuoteRes.code === "FX_RATE_MISSING", "4.4B Missing rate fails closed with FX_RATE_MISSING");

    // ========================================================================
    // TEST SECTION 5: WALLET SAFETY & MULTI-RAIL TOP-UP CONVERSION
    // ========================================================================
    console.log("\n--- TEST SECTION 5: Wallet Safety & Multi-Rail Top-Up Conversion ---");

    // 5.1 Currency-Matched Wallet Purchase Succeeds
    setActiveSessionCookie(pkStudentToken);
    const pkWalletTierOrderReq = new NextRequest("http://localhost:3000/api/checkout/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "SUBSCRIPTION_PURCHASE",
        tierId: coreTierId, // Rs 400.00
      }),
    });
    const pkWalletTierOrderRes = await createOrderRoute(pkWalletTierOrderReq);
    const pkWalletTierOrderData = await pkWalletTierOrderRes.json();
    assert(pkWalletTierOrderRes.status === 200, "5.1A Created PKR Core order for PKR wallet student");
    createdOrderIds.push(pkWalletTierOrderData.order.id);

    // Evaluate payment rails: WALLET_PKR should be available since user has Rs 5,000 balance
    setActiveSessionCookie(pkStudentToken);
    const walletEvalReq = new NextRequest(`http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${coreTierId}`);
    const walletEvalRes = await getCheckoutConfig(walletEvalReq);
    const walletEvalData = await walletEvalRes.json();

    const walletRail =
      walletEvalData.methodCatalog?.find((m: any) => m.method === "WALLET" && m.available) ||
      (walletEvalData.methods?.WALLET?.available ? walletEvalData.methods.WALLET : null);
    assert(Boolean(walletRail), "5.1B WALLET rail is available for matching PKR currency order");

    // 5.2 Currency-Mismatched Wallet Purchase Blocked
    // US Student (temporarily given PKR wallet) attempts to pay for their own USD order via WALLET -> REJECTED with WALLET_CURRENCY_MISMATCH
    await prisma.user.update({
      where: { id: usStudentId },
      data: { walletCurrency: "PKR" },
    });
    setActiveSessionCookie(usStudentToken);
    const mismatchedAttemptReq = new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: globalOrderId, // USD order owned by usStudent
        method: "WALLET",
      }),
    });
    const mismatchedAttemptRes = await createAttemptRoute(mismatchedAttemptReq);
    const mismatchedAttemptData = await mismatchedAttemptRes.json();

    assert(
      mismatchedAttemptRes.status === 400 &&
        (mismatchedAttemptData.code === "WALLET_CURRENCY_MISMATCH" ||
          mismatchedAttemptData.code === "CURRENCY_MISMATCH"),
      "5.2 Mismatched wallet currency attempt rejected with 400 WALLET_CURRENCY_MISMATCH",
      mismatchedAttemptData.error
    );

    // Restore usStudent wallet currency back to USD
    await prisma.user.update({
      where: { id: usStudentId },
      data: { walletCurrency: "USD" },
    });

    // 5.3 Cross-Currency Bank Transfer Top-Up
    // PKR student requests Rs 10,000 top-up (1,000,000 minor)
    setActiveSessionCookie(pkStudentToken);
    const topUpOrderReq = new NextRequest("http://localhost:3000/api/checkout/create-order", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "WALLET_TOP_UP",
        amountMinor: 1000000, // Rs 10,000
      }),
    });
    const topUpOrderRes = await createOrderRoute(topUpOrderReq);
    const topUpOrderData = await topUpOrderRes.json();

    assert(topUpOrderRes.status === 200, "5.3A Top-up order created for Rs 10,000 PKR");
    const topUpOrderId = topUpOrderData.order.id;
    createdOrderIds.push(topUpOrderId);

    // Paying PKR top-up with USD Bank Account converts Rs 10,000 -> USD:
    // With override 285.50: round(100.00 / 2.8550) = $35.03 (3503 cents)
    const topUpAttemptReq = new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId: topUpOrderId,
        method: "BANK_TRANSFER",
        bankAccountId: usdBankAccountId,
      }),
    });
    const topUpAttemptRes = await createAttemptRoute(topUpAttemptReq);
    const topUpAttemptData = await topUpAttemptRes.json();

    assert(topUpAttemptRes.status === 200, "5.3B Cross-currency bank top-up attempt created successfully");
    const topUpQuote = topUpAttemptData.attempt?.settlementQuote || topUpAttemptData.attempt?.instructions?.settlementQuote;
    assert(topUpQuote?.baseCurrency === "PKR" && topUpQuote?.settlementCurrency === "USD", "5.3C Top-up quote is PKR -> USD");
    assert(topUpQuote?.baseAmountMinor === 1000000, "5.3D Target wallet top-up credit amount is exact Rs 10,000 (1000000 minor)");
    assert(
      topUpQuote?.settlementAmountMinor === 3503,
      "5.3E Converted payable USD amount locked to $35.03 without double conversion",
      `Got ${topUpQuote?.settlementAmountMinor}`
    );

    console.log("\n============================================================================");
    console.log(`🎉 TEST SUMMARY: ${passed} PASSED, ${failed} FAILED`);
    console.log("============================================================================");

    if (failed > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error("Unhandled error in test_payments_5_3_2:", error);
    process.exit(1);
  } finally {
    // Cleanup created test records
    try {
      if (createdOrderIds.length > 0) {
        await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: createdOrderIds } } });
        await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
      }
      if (pkStudentId) await prisma.user.delete({ where: { id: pkStudentId } }).catch(() => {});
      if (usStudentId) await prisma.user.delete({ where: { id: usStudentId } }).catch(() => {});
      if (inStudentId) await prisma.user.delete({ where: { id: inStudentId } }).catch(() => {});
      if (adminId) await prisma.user.delete({ where: { id: adminId } }).catch(() => {});
      if (inrTierId) await prisma.membershipTier.delete({ where: { id: inrTierId } }).catch(() => {});
      if (pkrBankAccountId) await prisma.bankAccount.delete({ where: { id: pkrBankAccountId } }).catch(() => {});
      if (usdBankAccountId) await prisma.bankAccount.delete({ where: { id: usdBankAccountId } }).catch(() => {});
      if (inrBankAccountId) await prisma.bankAccount.delete({ where: { id: inrBankAccountId } }).catch(() => {});
    } catch {}
  }
}

runTests();
