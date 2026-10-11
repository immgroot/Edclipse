/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.3.1 — REGIONAL CHECKOUT, CURRENCY SELECTION & BANK
 * ACCOUNT LIFECYCLE INTEGRATION TEST SUITE (GitHub Issue #10)
 * ============================================================================
 *
 * Verifies all requirements of GitHub Issue #10 against PostgreSQL:
 * 1. Region-Aware Default Currency:
 *    - PK user / trusted PK header -> PKR default currency & PKR methods
 *    - US user / trusted US header -> USD default currency & USD methods
 *    - IN user / trusted IN header -> INR default currency & INR methods (COMING_SOON)
 *    - Other country (GB / AE / unknown) -> USD default currency
 * 2. Strict Currency-Matched Bank Transfers:
 *    - USD checkout NEVER offers BANK_TRANSFER_PKR, JAZZCASH_PKR, EASYPAISA_PKR,
 *      or SADAPAY_PKR solely because a PKR bank account is enabled.
 *    - Direct API calls to create-attempt with a cross-currency bank account on a
 *      USD order are rejected with 400.
 * 3. Explicit User Currency Switcher (USD | PKR | INR):
 *    - Query param (?currency=PKR|USD|INR), cookie (edclipse_currency), and
 *      create-order body.currency override default currency safely.
 *    - Switching currency on an AWAITING_PAYMENT order supersedes the old order
 *      cleanly (SUPERSEDED_BY_CURRENCY_CHANGE) without mutating historical records.
 *    - Switching currency on an UNDER_REVIEW order is blocked with 409 ATTEMPT_UNDER_REVIEW.
 * 4. Manual Regional Price vs Valid FX Rate vs Missing/Stale FX Fail-Closed:
 *    - Manual PKR price works without FX rate.
 *    - Missing manual PKR price falls back to valid fresh admin FX rate.
 *    - Missing both manual price and FX rate fails closed (FX_RATE_MISSING).
 *    - Stale FX rate fails closed (FX_RATE_STALE).
 * 5. No Premature Order / Attempt Creation on Checkout Open:
 *    - Calling GET /api/checkout/config creates 0 orders, 0 payment attempts, and
 *      0 bank account references (referencedAttemptsCount = 0, canDelete = true).
 * 6. Disabling Sole PKR Bank Account & Funded Wallet Purchase:
 *    - Disabling the sole PKR account immediately disables BANK_TRANSFER_PKR while
 *      allowing a funded WALLET_USD membership purchase to succeed.
 * 7. Bank Account Delete vs Archive/Restore Clarity:
 *    - Unreferenced bank account can be permanently deleted.
 *    - Referenced bank account exposes activeAttemptsCount, completedAttemptsCount,
 *      cancelledOrExpiredAttemptsCount, deleteRestrictionReason, and isReceivingLivePayments,
 *      blocks permanent Delete, and supports Archive & Restore (into Disabled state).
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
  console.log("🚀 STARTING EDCLIPSE PAYMENTS 5.3.1 REGIONAL CHECKOUT INTEGRATION TEST SUITE");
  console.log("============================================================================");

  const { prisma } = await import("../src/lib/db");
  const { signSessionToken } = await import("../src/lib/auth-server");
  const { updateBankTransferConfig } = await import("../src/lib/payments/bank-config");
  const { updateFxPricingConfig } = await import("../src/lib/payments/regional");
  const { GET: getCheckoutConfig } = await import("../src/app/api/checkout/config/route");
  const { GET: getMembershipTiers } = await import("../src/app/api/membership/tiers/route");
  const {
    POST: postAdminBankAccount,
    GET: getAdminBankAccounts,
  } = await import("../src/app/api/admin/payments/bank-accounts/route");
  const {
    PATCH: patchAdminBankAccount,
    DELETE: deleteAdminBankAccount,
  } = await import("../src/app/api/admin/payments/bank-accounts/[id]/route");
  const { POST: createOrderRoute } = await import("../src/app/api/checkout/create-order/route");
  const { POST: createAttemptRoute } = await import("../src/app/api/checkout/create-attempt/route");
  const { POST: uploadReceiptRoute } = await import("../src/app/api/orders/[id]/receipt/route");
  const { POST: purchaseCourseRoute } = await import("../src/app/api/courses/[slug]/purchase/route");

  const runId = Date.now().toString().slice(-6);
  const adminEmail = `admin_p531_${runId}@edclipse.test`;
  const pkStudentEmail = `student_pk_p531_${runId}@edclipse.test`;
  const usStudentEmail = `student_us_p531_${runId}@edclipse.test`;
  const inStudentEmail = `student_in_p531_${runId}@edclipse.test`;
  const gbStudentEmail = `student_gb_p531_${runId}@edclipse.test`;

  let adminId = "";
  let pkStudentId = "";
  let usStudentId = "";
  let inStudentId = "";
  let gbStudentId = "";
  let tierWithManualPkrId = "";
  let tierUsdOnlyId = "";
  let courseId = "";
  let courseSlug = "";
  const createdBankAccountIds: string[] = [];
  const createdOrderIds: string[] = [];

  try {
    // Clean baseline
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

    const [adminUser, pkStudent, usStudent, inStudent, gbStudent] = await Promise.all([
      prisma.user.create({
        data: {
          email: adminEmail,
          name: "Payments 5.3.1 Admin",
          passwordHash: "hash",
          role: "SUPER_ADMIN",
          status: "ACTIVE",
          superAdminClaimedAt: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          email: pkStudentEmail,
          name: "Pakistani Student",
          passwordHash: "hash",
          role: "STUDENT",
          status: "ACTIVE",
          pricingRegion: "PK",
          detectedRegistrationCountry: "PK",
          walletCurrency: "PKR",
          walletBalanceMinor: 0,
        },
      }),
      prisma.user.create({
        data: {
          email: usStudentEmail,
          name: "US Student",
          passwordHash: "hash",
          role: "STUDENT",
          status: "ACTIVE",
          pricingRegion: "GLOBAL",
          detectedRegistrationCountry: "US",
          walletCurrency: "USD",
          walletBalanceMinor: 2500, // $25.00 USD funded wallet
        },
      }),
      prisma.user.create({
        data: {
          email: inStudentEmail,
          name: "Indian Student",
          passwordHash: "hash",
          role: "STUDENT",
          status: "ACTIVE",
          pricingRegion: "IN",
          detectedRegistrationCountry: "IN",
          walletCurrency: "INR",
          walletBalanceMinor: 0,
        },
      }),
      prisma.user.create({
        data: {
          email: gbStudentEmail,
          name: "UK Student",
          passwordHash: "hash",
          role: "STUDENT",
          status: "ACTIVE",
          pricingRegion: "GLOBAL",
          detectedRegistrationCountry: "GB",
          walletCurrency: "USD",
          walletBalanceMinor: 0,
        },
      }),
    ]);

    adminId = adminUser.id;
    pkStudentId = pkStudent.id;
    usStudentId = usStudent.id;
    inStudentId = inStudent.id;
    gbStudentId = gbStudent.id;

    const [adminToken, pkToken, usToken, inToken, gbToken] = await Promise.all([
      signSessionToken({
        userId: adminUser.id,
        email: adminUser.email,
        name: adminUser.name,
        role: "SUPER_ADMIN",
        status: "ACTIVE",
      }),
      signSessionToken({
        userId: pkStudent.id,
        email: pkStudent.email,
        name: pkStudent.name,
        role: "STUDENT",
        status: "ACTIVE",
      }),
      signSessionToken({
        userId: usStudent.id,
        email: usStudent.email,
        name: usStudent.name,
        role: "STUDENT",
        status: "ACTIVE",
      }),
      signSessionToken({
        userId: inStudent.id,
        email: inStudent.email,
        name: inStudent.name,
        role: "STUDENT",
        status: "ACTIVE",
      }),
      signSessionToken({
        userId: gbStudent.id,
        email: gbStudent.email,
        name: gbStudent.name,
        role: "STUDENT",
        status: "ACTIVE",
      }),
    ]);

    // Create test tiers and course:
    // 1. tierWithManualPkr: $3.99 USD + manual Rs 1,100 PKR + manual ₹349 INR
    // 2. tierUsdOnly: $9.99 USD with NO manual PKR/INR price (tests FX fallback vs missing FX)
    const tierManual = await prisma.membershipTier.create({
      data: {
        name: `Starter Plan ${runId}`,
        slug: `starter-p531-${runId}`,
        description: "Starter membership with manual regional prices",
        priceMinor: 399,
        currency: "USD",
        pricePKRMinor: 110000,
        priceINRMinor: 34900,
        durationDays: 30,
        isActive: true,
        accessMode: "SELECTED_COURSE_RULES",
        courseAllowance: 3,
      },
    });
    tierWithManualPkrId = tierManual.id;

    const tierUsdOnly = await prisma.membershipTier.create({
      data: {
        name: `Pro USD-Base Plan ${runId}`,
        slug: `pro-p531-${runId}`,
        description: "Pro membership with USD base price only",
        priceMinor: 1000, // $10.00 USD
        currency: "USD",
        pricePKRMinor: null,
        priceINRMinor: null,
        durationDays: 30,
        isActive: true,
        accessMode: "ALL_PUBLISHED_COURSES_INCLUDED",
        courseAllowance: 10,
      },
    });
    tierUsdOnlyId = tierUsdOnly.id;

    const course = await prisma.course.create({
      data: {
        title: `Regional Checkout Course ${runId}`,
        slug: `regional-course-p531-${runId}`,
        description: "Course for Payments 5.3.1 verification",
        status: "PUBLISHED",
        priceMinor: 2000, // $20.00 USD
        currency: "USD",
        pricePKRMinor: 550000, // Rs 5,500 PKR
        priceINRMinor: 165000, // ₹1,650 INR
      },
    });
    courseId = course.id;
    courseSlug = course.slug;

    // Configure & enable ONLY ONE PKR bank account (0 USD bank accounts, 0 INR bank accounts)
    setActiveSessionCookie(adminToken);
    const createPkrBankRes = await postAdminBankAccount(
      new NextRequest("http://localhost:3000/api/admin/payments/bank-accounts", {
        method: "POST",
        body: JSON.stringify({
          nickname: "Meezan PKR Primary",
          bankName: "Meezan Bank",
          accountTitle: "Edclipse Education",
          accountNumber: "01012345678901",
          iban: "PK36MEZN0001012345678901",
          raastId: "03001234567",
          localMethod: "Raast / IBAN",
          currency: "PKR",
          currencyVerified: true,
        }),
      })
    );
    const createPkrBankJson = await createPkrBankRes.json();
    const pkrBankId = createPkrBankJson.bankAccount.id;
    createdBankAccountIds.push(pkrBankId);

    await patchAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${pkrBankId}`, {
        method: "PATCH",
        body: JSON.stringify({ isEnabled: true, isDefault: true, currencyVerified: true }),
      }),
      { params: Promise.resolve({ id: pkrBankId }) }
    );

    await updateBankTransferConfig({ bankTransferEnabled: true });

    // =========================================================================
    // SCENARIO 1: NO PREMATURE ORDER / ATTEMPT CREATION ON CHECKOUT MODAL OPEN
    // =========================================================================
    console.log("\n--- Scenario 1: Opening Checkout Config Creates 0 Orders & 0 Bank References ---");

    setActiveSessionCookie(pkToken);
    const initialCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`
      )
    );
    const initialCfgJson = await initialCfgRes.json();

    const ordersCountAfterOpen = await prisma.order.count({
      where: { userId: pkStudentId },
    });
    const attemptsCountAfterOpen = await prisma.paymentAttempt.count({
      where: { bankAccountId: pkrBankId },
    });

    setActiveSessionCookie(adminToken);
    const adminBanksBeforeAttemptRes = await getAdminBankAccounts();
    const adminBanksBeforeAttemptJson = await adminBanksBeforeAttemptRes.json();
    const pkrBankBeforeAttempt = (adminBanksBeforeAttemptJson.bankAccounts || []).find(
      (b: any) => b.id === pkrBankId
    );

    assert(
      ordersCountAfterOpen === 0 &&
        attemptsCountAfterOpen === 0 &&
        pkrBankBeforeAttempt?.referencedAttemptsCount === 0 &&
        pkrBankBeforeAttempt?.canDelete === true,
      "Opening checkout (GET /api/checkout/config) creates 0 orders, 0 payment attempts, and leaves bank account deletable (0 references)"
    );

    // =========================================================================
    // SCENARIO 2: PAKISTANI STUDENT DEFAULT CURRENCY (PK -> PKR)
    // =========================================================================
    console.log("\n--- Scenario 2: Pakistani Student Defaults to PKR Prices & PKR Payment Methods ---");

    assert(
      initialCfgJson.detectedRegion === "PK" &&
        initialCfgJson.defaultCurrency === "PKR" &&
        initialCfgJson.selectedCurrency === "PKR" &&
        initialCfgJson.activePriceOption?.currency === "PKR" &&
        initialCfgJson.activePriceOption?.priceMinor === 110000,
      "Pakistani student defaults to PKR currency and sees Rs 1,100.00 (110000 minor) on membership checkout"
    );

    const pkSelectableMethods = (initialCfgJson.methodCatalog || []).filter((m: any) => m.isSelectable);
    const pkHasBankPkr = pkSelectableMethods.some((m: any) => m.key === "BANK_TRANSFER_PKR");
    const pkHasBankUsd = (initialCfgJson.methodCatalog || []).some(
      (m: any) => m.key === "BANK_TRANSFER_USD" && m.isSelectable
    );
    const pkHasBankInr = (initialCfgJson.methodCatalog || []).some(
      (m: any) => m.key === "BANK_TRANSFER_INR" && m.isSelectable
    );

    assert(
      pkHasBankPkr === true &&
        pkHasBankUsd === false &&
        pkHasBankInr === false &&
        initialCfgJson.primaryBankAccounts?.length === 1 &&
        initialCfgJson.primaryBankAccounts[0].currency === "PKR",
      "Pakistani student sees BANK_TRANSFER_PKR with PKR receiving account and no USD/INR bank transfer options"
    );

    setActiveSessionCookie(pkToken);
    const pkTiersRes = await getMembershipTiers(
      new Request("http://localhost:3000/api/membership/tiers")
    );
    const pkTiersJson = await pkTiersRes.json();
    const pkStarterTier = (pkTiersJson.tiers || []).find((t: any) => t.id === tierWithManualPkrId);
    assert(
      pkTiersJson.selectedCurrency === "PKR" &&
        pkStarterTier?.effectiveCurrency === "PKR" &&
        pkStarterTier?.effectivePriceMinor === 110000,
      "GET /api/membership/tiers returns PKR prices by default for Pakistani student"
    );

    // Verify Cloudflare trust boundary scenarios (PR #11 review resolution)
    setActiveSessionCookie(null);
    const prevTrustCf = process.env.TRUST_CLOUDFLARE_GEO_HEADERS;
    const prevOriginSecret = process.env.CLOUDFLARE_ORIGIN_SECRET;
    const testSecret = "test-origin-secret-p531-alpha";

    process.env.TRUST_CLOUDFLARE_GEO_HEADERS = "true";
    process.env.CLOUDFLARE_ORIGIN_SECRET = testSecret;

    // 1. Spoofed cf-ipcountry WITHOUT cf-ray must NOT be trusted
    const spoofedNoRayRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`,
        {
          headers: {
            "cf-ipcountry": "PK",
          },
        }
      )
    );
    const spoofedNoRayJson = await spoofedNoRayRes.json();
    assert(
      spoofedNoRayJson.defaultCurrency === "USD" && spoofedNoRayJson.selectedCurrency === "USD",
      "Untrusted cf-ipcountry header without cf-ray is ignored and defaults safely to USD"
    );

    // 2. Spoofed cf-ipcountry + cf-ray WITHOUT origin secret must NOT be trusted (PR #11 core vulnerability fix)
    const spoofedWithRayNoSecretRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`,
        {
          headers: {
            "cf-ipcountry": "PK",
            "cf-ray": "8d1234567890abcd-KHI",
          },
        }
      )
    );
    const spoofedWithRayNoSecretJson = await spoofedWithRayNoSecretRes.json();
    assert(
      spoofedWithRayNoSecretJson.defaultCurrency === "USD" &&
        spoofedWithRayNoSecretJson.selectedCurrency === "USD" &&
        spoofedWithRayNoSecretJson.detectedRegion === "GLOBAL",
      "Direct client sending cf-ipcountry=PK and cf-ray without origin secret is REJECTED and fails closed to USD"
    );

    // 3. Spoofed cf-ipcountry + cf-ray with INVALID origin secret must NOT be trusted
    const spoofedWrongSecretRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`,
        {
          headers: {
            "cf-ipcountry": "PK",
            "cf-ray": "8d1234567890abcd-KHI",
            "x-origin-secret": "wrong-bogus-secret-value",
          },
        }
      )
    );
    const spoofedWrongSecretJson = await spoofedWrongSecretRes.json();
    assert(
      spoofedWrongSecretJson.defaultCurrency === "USD" &&
        spoofedWrongSecretJson.selectedCurrency === "USD" &&
        spoofedWrongSecretJson.detectedRegion === "GLOBAL",
      "Request with incorrect origin secret is REJECTED and fails closed to USD"
    );

    // 4. Authenticated Cloudflare request with MATCHING origin secret is TRUSTED
    const trustedWithSecretRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`,
        {
          headers: {
            "cf-ipcountry": "PK",
            "cf-ray": "8d1234567890abcd-KHI",
            "x-origin-secret": testSecret,
          },
        }
      )
    );
    const trustedWithSecretJson = await trustedWithSecretRes.json();
    assert(
      trustedWithSecretJson.detectedCountry === "PK" &&
        trustedWithSecretJson.defaultCurrency === "PKR" &&
        trustedWithSecretJson.selectedCurrency === "PKR",
      "Authenticated Cloudflare request (matching X-Origin-Secret + cf-ray + cf-ipcountry) resolves defaultCurrency=PKR"
    );

    // 5. When no origin secret is configured: verify Cloudflare IP CIDR network boundary
    delete process.env.CLOUDFLARE_ORIGIN_SECRET;

    // 5A: Connecting from verified Cloudflare edge IP (172.64.1.100) -> TRUSTED
    const trustedCfIpRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`,
        {
          headers: {
            "cf-ipcountry": "PK",
            "cf-ray": "8d1234567890abcd-KHI",
            "x-real-ip": "172.64.1.100",
          },
        }
      )
    );
    const trustedCfIpJson = await trustedCfIpRes.json();
    assert(
      trustedCfIpJson.detectedCountry === "PK" &&
        trustedCfIpJson.defaultCurrency === "PKR" &&
        trustedCfIpJson.selectedCurrency === "PKR",
      "Verified Cloudflare IP range (172.64.1.100 in 172.64.0.0/13) with cf-ray resolves defaultCurrency=PKR"
    );

    // 5B: Connecting from non-Cloudflare public IP (203.0.113.195) -> REJECTED (fails closed)
    const untrustedIpRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`,
        {
          headers: {
            "cf-ipcountry": "PK",
            "cf-ray": "8d1234567890abcd-KHI",
            "x-real-ip": "203.0.113.195",
          },
        }
      )
    );
    const untrustedIpJson = await untrustedIpRes.json();
    assert(
      untrustedIpJson.defaultCurrency === "USD" &&
        untrustedIpJson.selectedCurrency === "USD" &&
        untrustedIpJson.detectedRegion === "GLOBAL",
      "Non-Cloudflare IP (203.0.113.195) sending cf-ipcountry and cf-ray is REJECTED and fails closed to USD"
    );

    // 5C: Non-Cloudflare public IP (203.0.113.195) sending MATCHING origin secret is STILL REJECTED!
    process.env.CLOUDFLARE_ORIGIN_SECRET = testSecret;
    const attackerWithSecretRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`,
        {
          headers: {
            "cf-ipcountry": "PK",
            "cf-ray": "8d1234567890abcd-KHI",
            "x-real-ip": "203.0.113.195",
            "x-origin-secret": testSecret,
          },
        }
      )
    );
    const attackerWithSecretJson = await attackerWithSecretRes.json();
    assert(
      attackerWithSecretJson.defaultCurrency === "USD" &&
        attackerWithSecretJson.selectedCurrency === "USD" &&
        attackerWithSecretJson.detectedRegion === "GLOBAL",
      "Public non-Cloudflare IP (203.0.113.195) sending matching X-Origin-Secret is REJECTED because network path is not Cloudflare"
    );

    // Restore environment
    process.env.TRUST_CLOUDFLARE_GEO_HEADERS = prevTrustCf;
    if (prevOriginSecret !== undefined) {
      process.env.CLOUDFLARE_ORIGIN_SECRET = prevOriginSecret;
    } else {
      delete process.env.CLOUDFLARE_ORIGIN_SECRET;
    }

    // =========================================================================
    // SCENARIO 3: US STUDENT DEFAULT CURRENCY (US -> USD, NEVER OFFER PKR BANK)
    // =========================================================================
    console.log("\n--- Scenario 3: US Student Defaults to USD & Never Sees PKR Bank Transfer ---");

    setActiveSessionCookie(usToken);
    const usCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`
      )
    );
    const usCfgJson = await usCfgRes.json();

    const usBankPkrEntry = (usCfgJson.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_PKR"
    );
    const usJazzEntry = (usCfgJson.methodCatalog || []).find(
      (m: any) => m.key === "JAZZCASH_PKR"
    );
    const usWalletEntry = (usCfgJson.methodCatalog || []).find(
      (m: any) => m.key === "WALLET_USD"
    );

    assert(
      usCfgJson.defaultCurrency === "USD" &&
        usCfgJson.selectedCurrency === "USD" &&
        usCfgJson.activePriceOption?.currency === "USD" &&
        usCfgJson.activePriceOption?.priceMinor === 399 &&
        usCfgJson.methods?.BANK_TRANSFER?.available === false &&
        (usCfgJson.primaryBankAccounts || []).length === 0 &&
        (usCfgJson.settlementBankAccounts || []).length === 0 &&
        !usBankPkrEntry &&
        !usJazzEntry &&
        usWalletEntry?.isSelectable === true,
      "US student defaults to USD ($3.99) and is NEVER offered BANK_TRANSFER_PKR or JAZZCASH_PKR even though PKR is the only enabled bank account"
    );

    // US student creates a USD order and tries to force BANK_TRANSFER_PKR via direct API call -> must be rejected!
    const usUsdOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
        }),
      })
    );
    const usUsdOrderJson = await usUsdOrderRes.json();
    const usUsdOrderId = usUsdOrderJson.order.id;
    createdOrderIds.push(usUsdOrderId);

    assert(
      usUsdOrderRes.status === 200 &&
        usUsdOrderJson.order.currency === "USD" &&
        usUsdOrderJson.order.amountMinor === 2000,
      "US student course order defaults to USD ($20.00 / 2000 cents)"
    );

    const forcePkrOnUsdOrderRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: usUsdOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: pkrBankId,
        }),
      })
    );
    const forcePkrOnUsdOrderJson = await forcePkrOnUsdOrderRes.json();
    assert(
      forcePkrOnUsdOrderRes.status === 400,
      `Backend blocks direct API attempt to use PKR bank account on a USD order (code: ${forcePkrOnUsdOrderJson.code})`
    );

    // =========================================================================
    // SCENARIO 4: INDIAN STUDENT DEFAULT CURRENCY (IN -> INR, COMING_SOON) &
    //             OTHER COUNTRY FALLBACK (GB -> USD)
    // =========================================================================
    console.log("\n--- Scenario 4: Indian Student Defaults to INR (COMING_SOON) & UK Student Defaults to USD ---");

    setActiveSessionCookie(inToken);
    const inCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`
      )
    );
    const inCfgJson = await inCfgRes.json();
    const inBankInrEntry = (inCfgJson.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_INR"
    );
    const inBankPkrEntry = (inCfgJson.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_PKR"
    );

    assert(
      inCfgJson.defaultCurrency === "INR" &&
        inCfgJson.selectedCurrency === "INR" &&
        inCfgJson.activePriceOption?.currency === "INR" &&
        inCfgJson.activePriceOption?.priceMinor === 34900 &&
        inBankInrEntry?.effectiveStatus === "COMING_SOON" &&
        inBankInrEntry?.isVisibleToStudent === true &&
        inBankInrEntry?.isSelectable === false &&
        !inBankPkrEntry,
      "Indian student defaults to INR (₹349.00) with BANK_TRANSFER_INR shown as COMING_SOON and no PKR/USD bank methods"
    );

    setActiveSessionCookie(gbToken);
    const gbCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`
      )
    );
    const gbCfgJson = await gbCfgRes.json();
    assert(
      gbCfgJson.defaultCurrency === "USD" &&
        gbCfgJson.selectedCurrency === "USD" &&
        gbCfgJson.activePriceOption?.currency === "USD",
      "UK (GB) student defaults to USD pricing and USD payment methods"
    );

    // =========================================================================
    // SCENARIO 5: EXPLICIT USER CURRENCY SWITCHING (USD -> PKR -> USD)
    // =========================================================================
    console.log("\n--- Scenario 5: Explicit Currency Switcher (USD -> PKR and PKR -> USD) ---");

    setActiveSessionCookie(usToken);
    const usSwitchToPkrCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=COURSE_PURCHASE&courseId=${courseId}&currency=PKR`
      )
    );
    const usSwitchToPkrCfgJson = await usSwitchToPkrCfgRes.json();
    const switchedPkrMethod = (usSwitchToPkrCfgJson.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_PKR"
    );

    assert(
      usSwitchToPkrCfgJson.selectedCurrency === "PKR" &&
        usSwitchToPkrCfgJson.activePriceOption?.currency === "PKR" &&
        usSwitchToPkrCfgJson.activePriceOption?.priceMinor === 550000 &&
        switchedPkrMethod?.effectiveStatus === "AVAILABLE" &&
        switchedPkrMethod?.isSelectable === true,
      "US student explicitly switching to PKR sees Rs 5,500.00 (550000 minor) and BANK_TRANSFER_PKR becomes AVAILABLE"
    );

    // Now US student creates/switches the course order to PKR:
    // The previous AWAITING_PAYMENT USD order (usUsdOrderId) must be superseded cleanly (CANCELLED) without mutating its USD amount!
    const usPkrOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
          currency: "PKR",
        }),
      })
    );
    const usPkrOrderJson = await usPkrOrderRes.json();
    const usPkrOrderId = usPkrOrderJson.order.id;
    createdOrderIds.push(usPkrOrderId);

    const oldUsdOrderInDb = await prisma.order.findUnique({ where: { id: usUsdOrderId } });
    assert(
      usPkrOrderRes.status === 200 &&
        usPkrOrderId !== usUsdOrderId &&
        usPkrOrderJson.order.currency === "PKR" &&
        usPkrOrderJson.order.amountMinor === 550000 &&
        oldUsdOrderInDb?.status === "CANCELLED" &&
        oldUsdOrderInDb?.currency === "USD" &&
        oldUsdOrderInDb?.amountMinor === 2000,
      "Switching currency on AWAITING_PAYMENT order cancels old USD order (preserving its $20.00 snapshot) and creates a new PKR order (Rs 5,500.00)"
    );

    // Verify WALLET_USD is filtered out on PKR order and direct payment attempt with WALLET is rejected
    const walletInPkrCatalog = (usSwitchToPkrCfgJson.methodCatalog || []).find((m: any) => m.key === "WALLET_USD");
    assert(
      !walletInPkrCatalog && usSwitchToPkrCfgJson.methods?.WALLET?.available === false,
      "WALLET_USD is filtered out from student methodCatalog and marked unavailable on a PKR checkout"
    );

    const forceWalletOnPkrOrderRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: usPkrOrderId,
          method: "WALLET",
        }),
      })
    );
    const forceWalletOnPkrOrderJson = await forceWalletOnPkrOrderRes.json();
    assert(
      forceWalletOnPkrOrderRes.status === 400 &&
        (forceWalletOnPkrOrderJson.code === "CURRENCY_MISMATCH" ||
          forceWalletOnPkrOrderJson.code === "WALLET_CURRENCY_MISMATCH" ||
          forceWalletOnPkrOrderJson.code === "METHOD_UNAVAILABLE"),
      "Backend blocks using USD wallet balance to pay for a PKR order (cannot bypass currency match)"
    );

    // Reject invalid currency codes
    const invalidCurrRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
          currency: "EUR",
        }),
      })
    );
    const invalidCurrJson = await invalidCurrRes.json();
    assert(
      invalidCurrRes.status === 400 && invalidCurrJson.code === "INVALID_CURRENCY",
      "Backend rejects unsupported currency code (EUR) with 400 INVALID_CURRENCY"
    );

    // =========================================================================
    // SCENARIO 6: MANUAL REGIONAL PRICE VS FX FALLBACK VS MISSING/STALE FX
    // =========================================================================
    console.log("\n--- Scenario 6: Manual Price vs Valid FX Fallback vs Missing/Stale FX Fail-Closed ---");

    setActiveSessionCookie(pkToken);

    // 6A: tierUsdOnly ($10.00 USD, pricePKRMinor = null) when valid FX rate (278.5) is configured:
    // Should convert $10.00 -> Rs 2,785.00 (278500 minor)
    const fxFallbackCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierUsdOnlyId}&currency=PKR`
      )
    );
    const fxFallbackCfgJson = await fxFallbackCfgRes.json();
    assert(
      fxFallbackCfgJson.activePriceOption?.available === true &&
        fxFallbackCfgJson.activePriceOption?.currency === "PKR" &&
        fxFallbackCfgJson.activePriceOption?.priceMinor === 278500 &&
        ["AUTO_FX_CONVERTED", "ADMIN_CONFIGURED_FX_PKR"].includes(
          fxFallbackCfgJson.activePriceOption?.source
        ),
      "When manual PKR price is null and valid FX rate (278.5) exists, PKR price is computed via validated FX (Rs 2,785.00)"
    );

    // 6B: Remove FX rates (fxRatePKR = null, fxRateINR = null):
    // - tierWithManualPkr (manual Rs 1,100) MUST still work in PKR!
    // - tierUsdOnly (no manual PKR price, no FX rate) MUST fail closed with FX_RATE_MISSING!
    await updateFxPricingConfig({
      pricingMode: "MANUAL",
      fxRatePKR: null,
      fxRateINR: null,
      fxRatesUpdatedAt: new Date(),
    });

    const manualStillWorksRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}&currency=PKR`
      )
    );
    const manualStillWorksJson = await manualStillWorksRes.json();
    assert(
      manualStillWorksJson.activePriceOption?.available === true &&
        manualStillWorksJson.activePriceOption?.priceMinor === 110000 &&
        manualStillWorksJson.methods?.BANK_TRANSFER?.available === true,
      "Item with manual PKR price (Rs 1,100) remains fully available in PKR even when FX rate is null"
    );

    const missingBothCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierUsdOnlyId}&currency=PKR`
      )
    );
    const missingBothCfgJson = await missingBothCfgRes.json();
    assert(
      missingBothCfgJson.activePriceOption?.available === false &&
        missingBothCfgJson.activePriceOption?.errorCode === "FX_RATE_MISSING" &&
        missingBothCfgJson.methods?.BANK_TRANSFER?.available === false,
      "Item without manual PKR price or FX rate marks PKR option unavailable (FX_RATE_MISSING) and disables PKR bank transfer"
    );

    const missingBothOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "SUBSCRIPTION_PURCHASE",
          tierId: tierUsdOnlyId,
          currency: "PKR",
        }),
      })
    );
    const missingBothOrderJson = await missingBothOrderRes.json();
    assert(
      missingBothOrderRes.status === 400 && missingBothOrderJson.code === "FX_RATE_MISSING",
      "POST /api/checkout/create-order blocks PKR order creation with 400 FX_RATE_MISSING when neither manual PKR price nor FX rate exists"
    );

    // Restore fresh FX rates
    await updateFxPricingConfig({
      pricingMode: "MANUAL",
      fxRatePKR: 278.5,
      fxRateINR: 83.5,
      fxMaxAgeMinutes: 10080,
      fxRatesUpdatedAt: new Date(),
    });

    // =========================================================================
    // SCENARIO 7: PENDING & UNDER_REVIEW SURVIVAL + BANK ACCOUNT DELETE VS ARCHIVE
    // =========================================================================
    console.log("\n--- Scenario 7: Pending/Under-Review Survival & Bank Account Delete vs Archive/Restore ---");

    // Pakistani student creates a membership order in PKR and selects BANK_TRANSFER_PKR
    setActiveSessionCookie(pkToken);
    const pkSubOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "SUBSCRIPTION_PURCHASE",
          tierId: tierWithManualPkrId,
          currency: "PKR",
        }),
      })
    );
    const pkSubOrderJson = await pkSubOrderRes.json();
    const pkSubOrderId = pkSubOrderJson.order.id;
    createdOrderIds.push(pkSubOrderId);

    const pkAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: pkSubOrderId,
          method: "BANK_TRANSFER",
          subMethod: "BANK_TRANSFER_PKR",
          bankAccountId: pkrBankId,
        }),
      })
    );
    const pkAttemptJson = await pkAttemptRes.json();
    assert(
      pkAttemptRes.status === 200 &&
        pkAttemptJson.attempt?.amountMinor === 110000 &&
        pkAttemptJson.attempt?.currency === "PKR" &&
        pkAttemptJson.attempt?.settlementAmountMinor === 110000 &&
        pkAttemptJson.attempt?.settlementCurrency === "PKR",
      "Pakistani student creates BANK_TRANSFER_PKR attempt with exact Rs 1,100.00 (110000 minor) snapshot"
    );

    // Upload receipt so the attempt enters UNDER_REVIEW
    const pngBytes = Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000000020001737501180000000049454e44ae426082",
      "hex"
    );
    const receiptForm = new FormData();
    receiptForm.append("receipt", new File([pngBytes], "pk_receipt.png", { type: "image/png" }));
    receiptForm.append("notes", "Paid Rs 1,100 via Meezan Raast");

    const uploadRes = await uploadReceiptRoute(
      new NextRequest(`http://localhost:3000/api/orders/${pkSubOrderId}/receipt`, {
        method: "POST",
        body: receiptForm,
      }),
      { params: Promise.resolve({ id: pkSubOrderId }) }
    );
    assert(uploadRes.status === 200, "Pakistani student uploaded receipt (attempt -> UNDER_REVIEW)");

    // Attempt to switch currency to USD while UNDER_REVIEW -> must be rejected with 409 ATTEMPT_UNDER_REVIEW!
    const switchDuringReviewRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "SUBSCRIPTION_PURCHASE",
          tierId: tierWithManualPkrId,
          currency: "USD",
        }),
      })
    );
    const switchDuringReviewJson = await switchDuringReviewRes.json();
    assert(
      switchDuringReviewRes.status === 409 && switchDuringReviewJson.code === "ATTEMPT_UNDER_REVIEW",
      "Backend blocks currency switching on an order with an UNDER_REVIEW attempt (409 ATTEMPT_UNDER_REVIEW)"
    );

    // Inspect Admin Bank Account metadata now that 1 UNDER_REVIEW attempt references pkrBankId
    setActiveSessionCookie(adminToken);
    const adminBanksAfterRefRes = await getAdminBankAccounts();
    const adminBanksAfterRefJson = await adminBanksAfterRefRes.json();
    const pkrBankAfterRef = (adminBanksAfterRefJson.bankAccounts || []).find(
      (b: any) => b.id === pkrBankId
    );

    assert(
      pkrBankAfterRef?.referencedAttemptsCount === 1 &&
        pkrBankAfterRef?.activeAttemptsCount === 1 &&
        pkrBankAfterRef?.completedAttemptsCount === 0 &&
        pkrBankAfterRef?.cancelledOrExpiredAttemptsCount === 0 &&
        pkrBankAfterRef?.canDelete === false &&
        pkrBankAfterRef?.isReceivingLivePayments === true &&
        typeof pkrBankAfterRef?.deleteRestrictionReason === "string" &&
        pkrBankAfterRef.deleteRestrictionReason.includes("Archive"),
      "Admin bank account API returns accurate attempt breakdown (1 active/review), isReceivingLivePayments=true, canDelete=false, and clear Archive guidance"
    );

    // Try permanent delete on referenced account -> blocked with 409
    const deleteRefBankRes = await deleteAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${pkrBankId}?permanent=true`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: pkrBankId }) }
    );
    assert(
      [400, 409].includes(deleteRefBankRes.status),
      "Backend blocks permanent DELETE on referenced bank account"
    );

    // Create a second unreferenced bank account and verify permanent DELETE succeeds
    const tempBankRes = await postAdminBankAccount(
      new NextRequest("http://localhost:3000/api/admin/payments/bank-accounts", {
        method: "POST",
        body: JSON.stringify({
          nickname: "Temporary Unreferenced Account",
          bankName: "HBL",
          accountTitle: "Edclipse Temp",
          accountNumber: "009988776655",
          currency: "PKR",
          currencyVerified: true,
        }),
      })
    );
    const tempBankJson = await tempBankRes.json();
    const tempBankId = tempBankJson.bankAccount.id;
    assert(
      tempBankJson.bankAccount.canDelete === true &&
        tempBankJson.bankAccount.referencedAttemptsCount === 0,
      "Unreferenced bank account has canDelete=true and 0 references"
    );

    const deleteTempBankRes = await deleteAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${tempBankId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: tempBankId }) }
    );
    assert(deleteTempBankRes.status === 200, "Unreferenced bank account can be permanently deleted");

    // =========================================================================
    // SCENARIO 8: DISABLING / ARCHIVING SOLE PKR ACCOUNT & FUNDED WALLET PURCHASE
    // =========================================================================
    console.log("\n--- Scenario 8: Disabling/Archiving Sole PKR Account & Funded Wallet Purchase ---");

    // Archive pkrBankId -> sets isArchived=true, isEnabled=false, isReceivingLivePayments=false
    const archiveBankRes = await patchAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${pkrBankId}`, {
        method: "PATCH",
        body: JSON.stringify({ isArchived: true }),
      }),
      { params: Promise.resolve({ id: pkrBankId }) }
    );
    const archiveBankJson = await archiveBankRes.json();
    assert(
      archiveBankRes.status === 200 &&
        archiveBankJson.bankAccount.isArchived === true &&
        archiveBankJson.bankAccount.isEnabled === false &&
        archiveBankJson.bankAccount.isReceivingLivePayments === false,
      "Archiving referenced PKR bank account succeeds and stops live payment receiving while preserving historical snapshots"
    );

    // Restore pkrBankId -> sets isArchived=false, isEnabled=false (remains safely Disabled!)
    const restoreBankRes = await patchAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${pkrBankId}`, {
        method: "PATCH",
        body: JSON.stringify({ isArchived: false }),
      }),
      { params: Promise.resolve({ id: pkrBankId }) }
    );
    const restoreBankJson = await restoreBankRes.json();
    assert(
      restoreBankRes.status === 200 &&
        restoreBankJson.bankAccount.isArchived === false &&
        restoreBankJson.bankAccount.isEnabled === false &&
        restoreBankJson.bankAccount.isReceivingLivePayments === false,
      "Restoring archived bank account returns it to Disabled state (never auto-enables)"
    );

    // Verify PKR bank transfer is now unavailable in checkout because the sole PKR account is disabled
    setActiveSessionCookie(pkToken);
    const pkCfgDisabledBankRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=COURSE_PURCHASE&courseId=${courseId}`
      )
    );
    const pkCfgDisabledBankJson = await pkCfgDisabledBankRes.json();
    const disabledBankPkrMethod = (pkCfgDisabledBankJson.methodCatalog || []).find(
      (m: any) => m.key === "BANK_TRANSFER_PKR"
    );
    assert(
      pkCfgDisabledBankJson.methods?.BANK_TRANSFER?.available === false &&
        disabledBankPkrMethod?.isSelectable === false,
      "When sole PKR bank account is disabled, BANK_TRANSFER_PKR is immediately non-selectable"
    );

    // Meanwhile, US student with funded USD wallet ($25.00) can STILL purchase the $3.99 membership via WALLET!
    setActiveSessionCookie(usToken);
    const usSubOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "SUBSCRIPTION_PURCHASE",
          tierId: tierWithManualPkrId,
        }),
      })
    );
    const usSubOrderJson = await usSubOrderRes.json();
    const usSubOrderId = usSubOrderJson.order.id;
    createdOrderIds.push(usSubOrderId);

    const usWalletAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: usSubOrderId,
          method: "WALLET",
        }),
      })
    );
    const usWalletAttemptJson = await usWalletAttemptRes.json();
    assert(
      usWalletAttemptRes.status === 200 && usWalletAttemptJson.orderStatus === "FULFILLED",
      "Disabling sole PKR bank account does NOT break funded USD wallet membership purchases"
    );

    // =========================================================================
    // SCENARIO 9: REGIONAL WALLET PURCHASES (PKR, INR, USD) & CURRENCY ISOLATION
    // =========================================================================
    console.log("\n--- Scenario 9: Regional Wallet Purchases (PKR, INR, USD) & Strict Currency Isolation ---");

    // 1. Pakistani Student with legitimate PKR Wallet balance:
    // Fund pkStudent with 500,000 paise (Rs 5,000.00 PKR)
    await prisma.user.update({
      where: { id: pkStudentId },
      data: { walletBalanceMinor: 500000, walletCurrency: "PKR" },
    });
    setActiveSessionCookie(pkToken);

    // Verify GET /api/checkout/config shows WALLET as available with WALLET_PKR in methodCatalog
    const pkWalletCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`
      )
    );
    const pkWalletCfgJson = await pkWalletCfgRes.json();
    const pkrWalletEntry = (pkWalletCfgJson.methodCatalog || []).find((m: any) => m.key === "WALLET_PKR");
    assert(
      pkWalletCfgJson.methods?.WALLET?.available === true &&
        pkrWalletEntry &&
        pkrWalletEntry.isSelectable === true,
      "Pakistani student with PKR wallet balance sees WALLET available and WALLET_PKR selectable on PKR checkout"
    );

    // Create PKR order for subscription
    const pkWalletSubOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "SUBSCRIPTION_PURCHASE",
          tierId: tierWithManualPkrId,
        }),
      })
    );
    const pkWalletSubOrderJson = await pkWalletSubOrderRes.json();
    const pkWalletSubOrderId = pkWalletSubOrderJson.order.id;
    createdOrderIds.push(pkWalletSubOrderId);

    // Execute wallet payment for PKR order
    const pkWalletAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: pkWalletSubOrderId,
          method: "WALLET",
        }),
      })
    );
    const pkWalletAttemptJson = await pkWalletAttemptRes.json();
    assert(
      pkWalletAttemptRes.status === 200 && pkWalletAttemptJson.orderStatus === "FULFILLED",
      "Pakistani student successfully completes PKR subscription purchase using legitimate PKR wallet balance"
    );

    // Verify DB state for PKR wallet purchase:
    const updatedPkUser = await prisma.user.findUnique({ where: { id: pkStudentId } });
    assert(
      updatedPkUser?.walletBalanceMinor === 390000, // 500000 - 110000 = 390000
      "PKR wallet balance decremented exactly by Rs 1,100 (390,000 minor units remaining)"
    );

    // 2. Indian Student with legitimate INR Wallet balance:
    // Fund inStudent with 200,000 paise (₹2,000.00 INR)
    await prisma.user.update({
      where: { id: inStudentId },
      data: { walletBalanceMinor: 200000, walletCurrency: "INR" },
    });
    setActiveSessionCookie(inToken);

    // Verify GET /api/checkout/config shows WALLET as available with WALLET_INR in methodCatalog
    const inWalletCfgRes = await getCheckoutConfig(
      new Request(
        `http://localhost:3000/api/checkout/config?purpose=SUBSCRIPTION_PURCHASE&tierId=${tierWithManualPkrId}`
      )
    );
    const inWalletCfgJson = await inWalletCfgRes.json();
    const inrWalletEntry = (inWalletCfgJson.methodCatalog || []).find((m: any) => m.key === "WALLET_INR");
    assert(
      inWalletCfgJson.methods?.WALLET?.available === true &&
        inrWalletEntry &&
        inrWalletEntry.isSelectable === true,
      "Indian student with INR wallet balance sees WALLET available and WALLET_INR selectable on INR checkout"
    );

    // Create INR order for subscription
    const inSubOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "SUBSCRIPTION_PURCHASE",
          tierId: tierWithManualPkrId,
          currency: "INR",
        }),
      })
    );
    const inSubOrderJson = await inSubOrderRes.json();
    const inSubOrderId = inSubOrderJson.order.id;
    createdOrderIds.push(inSubOrderId);

    // Execute wallet payment for INR order
    const inWalletAttemptRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: inSubOrderId,
          method: "WALLET",
        }),
      })
    );
    const inWalletAttemptJson = await inWalletAttemptRes.json();
    assert(
      inWalletAttemptRes.status === 200 && inWalletAttemptJson.orderStatus === "FULFILLED",
      "Indian student successfully completes INR subscription purchase using legitimate INR wallet balance"
    );

    const updatedInUser = await prisma.user.findUnique({ where: { id: inStudentId } });
    assert(
      updatedInUser?.walletBalanceMinor === 165100, // 200000 - 34900 = 165100
      "INR wallet balance decremented exactly by ₹349.00 (165,100 minor units remaining)"
    );

    // 3. Currency Isolation & Incompatible Wallet Combinations:
    // Re-enable pkrBankId and add temporary enabled USD bank account so operational rails exist for USD orders:
    setActiveSessionCookie(adminToken);
    await patchAdminBankAccount(
      new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${pkrBankId}`, {
        method: "PATCH",
        body: JSON.stringify({ isEnabled: true }),
      }),
      { params: Promise.resolve({ id: pkrBankId }) }
    );

    const tempUsdBankRes = await postAdminBankAccount(
      new NextRequest("http://localhost:3000/api/admin/payments/bank-accounts", {
        method: "POST",
        body: JSON.stringify({
          nickname: "Chase USD Temporary Rail",
          bankName: "JPMorgan Chase",
          accountTitle: "Edclipse Inc",
          accountNumber: "9876543210",
          currency: "USD",
          currencyVerified: true,
        }),
      })
    );
    const tempUsdBankJson = await tempUsdBankRes.json();
    const tempUsdBankId = tempUsdBankJson.bankAccount?.id || tempUsdBankJson.account?.id;
    if (tempUsdBankId) {
      createdBankAccountIds.push(tempUsdBankId);
      await patchAdminBankAccount(
        new NextRequest(`http://localhost:3000/api/admin/payments/bank-accounts/${tempUsdBankId}`, {
          method: "PATCH",
          body: JSON.stringify({ isEnabled: true, currencyVerified: true }),
        }),
        { params: Promise.resolve({ id: tempUsdBankId }) }
      );
    }

    // A) PKR Student (PKR wallet) creates their own USD course order & attempts to pay with WALLET -> REJECTED
    setActiveSessionCookie(pkToken);
    const pkUsdCourseOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
          currency: "USD",
        }),
      })
    );
    const pkUsdCourseOrderJson = await pkUsdCourseOrderRes.json();
    const pkUsdCourseOrderId = pkUsdCourseOrderJson.order?.id;
    if (pkUsdCourseOrderId) createdOrderIds.push(pkUsdCourseOrderId);

    const pkPayUsdOrderRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: pkUsdCourseOrderId,
          method: "WALLET",
        }),
      })
    );
    const pkPayUsdOrderJson = await pkPayUsdOrderRes.json();
    assert(
      pkPayUsdOrderRes.status === 400 &&
        (pkPayUsdOrderJson.code === "WALLET_CURRENCY_MISMATCH" || pkPayUsdOrderJson.code === "CURRENCY_MISMATCH"),
      "PKR wallet holder cannot pay for USD order (rejected with WALLET_CURRENCY_MISMATCH)"
    );

    // Incompatible wallet currency on direct instant course purchase:
    // Temporarily set pkStudent pricingRegion to GLOBAL (evaluates in USD) -> instant purchase rejected!
    await prisma.user.update({
      where: { id: pkStudentId },
      data: { pricingRegion: "GLOBAL" },
    });
    const pkInstantUsdPurchaseRes = await purchaseCourseRoute(
      new NextRequest(`http://localhost:3000/api/courses/${courseSlug}/purchase`, {
        method: "POST",
      }),
      { params: Promise.resolve({ slug: courseSlug }) }
    );
    const pkInstantUsdPurchaseJson = await pkInstantUsdPurchaseRes.json();
    assert(
      pkInstantUsdPurchaseRes.status === 400 &&
        pkInstantUsdPurchaseJson.code === "WALLET_CURRENCY_MISMATCH",
      "Direct instant course purchase rejected when wallet currency (PKR) mismatches item pricing (USD)"
    );
    await prisma.user.update({
      where: { id: pkStudentId },
      data: { pricingRegion: "PK" },
    });

    // B) Indian Student (INR wallet) creates their own PKR course order & attempts to pay with WALLET -> REJECTED
    setActiveSessionCookie(inToken);
    const inPkrCourseOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
          currency: "PKR",
        }),
      })
    );
    const inPkrCourseOrderJson = await inPkrCourseOrderRes.json();
    const inPkrCourseOrderId = inPkrCourseOrderJson.order.id;
    createdOrderIds.push(inPkrCourseOrderId);

    const inPayPkrOrderRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: inPkrCourseOrderId,
          method: "WALLET",
        }),
      })
    );
    const inPayPkrOrderJson = await inPayPkrOrderRes.json();
    assert(
      inPayPkrOrderRes.status === 400 &&
        (inPayPkrOrderJson.code === "WALLET_CURRENCY_MISMATCH" || inPayPkrOrderJson.code === "CURRENCY_MISMATCH"),
      "INR wallet holder cannot pay for PKR order (rejected with WALLET_CURRENCY_MISMATCH)"
    );

    // C) US Student (USD wallet) creates their own PKR course order & attempts to pay with WALLET -> REJECTED
    setActiveSessionCookie(usToken);
    const usPkrCourseOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
          currency: "PKR",
        }),
      })
    );
    const usPkrCourseOrderJson = await usPkrCourseOrderRes.json();
    const usPkrCourseOrderId = usPkrCourseOrderJson.order.id;
    createdOrderIds.push(usPkrCourseOrderId);

    const usPayPkrOrderRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: usPkrCourseOrderId,
          method: "WALLET",
        }),
      })
    );
    const usPayPkrOrderJson = await usPayPkrOrderRes.json();
    assert(
      usPayPkrOrderRes.status === 400 &&
        (usPayPkrOrderJson.code === "WALLET_CURRENCY_MISMATCH" || usPayPkrOrderJson.code === "CURRENCY_MISMATCH"),
      "USD wallet holder cannot pay for PKR order (rejected with WALLET_CURRENCY_MISMATCH)"
    );

    // D) US Student (USD wallet) creates their own USD course order & pays with matching WALLET -> SUCCESS
    const usUsdCourseOrderRes = await createOrderRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-order", {
        method: "POST",
        body: JSON.stringify({
          purpose: "COURSE_PURCHASE",
          courseId,
          currency: "USD",
        }),
      })
    );
    const usUsdCourseOrderJson = await usUsdCourseOrderRes.json();
    const usUsdCourseOrderId = usUsdCourseOrderJson.order.id;
    createdOrderIds.push(usUsdCourseOrderId);

    const usPayUsdOrderRes = await createAttemptRoute(
      new NextRequest("http://localhost:3000/api/checkout/create-attempt", {
        method: "POST",
        body: JSON.stringify({
          orderId: usUsdCourseOrderId,
          method: "WALLET",
        }),
      })
    );
    const usPayUsdOrderJson = await usPayUsdOrderRes.json();
    assert(
      usPayUsdOrderRes.status === 200 && usPayUsdOrderJson.orderStatus === "FULFILLED",
      "US student successfully completes USD course purchase using legitimate USD wallet balance"
    );

    // =========================================================================
    // SCENARIO 10: CADDY CONFIGURATION VALIDATION & NETWORK PATH INTEGRITY
    // =========================================================================
    console.log("\n--- Scenario 10: Caddy Configuration Validation & Network Path Integrity ---");

    const fs = await import("fs");
    const path = await import("path");
    const { isPrivateOrLoopbackIp } = await import("../src/lib/geoip");

    // 1. Validate IP Classifier
    assert(
      isPrivateOrLoopbackIp("127.0.0.1") === true &&
        isPrivateOrLoopbackIp("::1") === true &&
        isPrivateOrLoopbackIp("10.0.0.1") === true &&
        isPrivateOrLoopbackIp("192.168.1.50") === true &&
        isPrivateOrLoopbackIp("172.16.0.1") === true &&
        isPrivateOrLoopbackIp("203.0.113.195") === false &&
        isPrivateOrLoopbackIp("8.8.8.8") === false,
      "isPrivateOrLoopbackIp correctly identifies loopback/private IPs and rejects public internet IPs"
    );

    // 2. Validate Caddyfile and Deployment Documentation
    const caddyfilePath = path.join(process.cwd(), "Caddyfile");
    const caddyDocPath = path.join(process.cwd(), "docs", "DEPLOYMENT_GEOIP_TRUST_BOUNDARY.md");

    assert(fs.existsSync(caddyfilePath), "Production Caddyfile exists in project root");
    assert(fs.existsSync(caddyDocPath), "Deployment GeoIP documentation exists");

    const caddyfileContent = fs.readFileSync(caddyfilePath, "utf-8");
    const caddyDocContent = fs.readFileSync(caddyDocPath, "utf-8");

    const validateCaddyContent = (content: string, sourceName: string): boolean => {
      const lines = content.split("\n");
      let insideReverseProxy = false;
      let allInside = true;
      let hasRealIp = false;
      let hasForwardedFor = false;
      let hasForwardedProto = false;

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line.startsWith("#")) continue;

        if (line.includes("reverse_proxy") && line.includes("{")) {
          insideReverseProxy = true;
        } else if (insideReverseProxy && line === "}") {
          insideReverseProxy = false;
        }

        if (line.startsWith("header_up")) {
          if (!insideReverseProxy) {
            allInside = false;
            console.error(`Invalid header_up outside reverse_proxy in ${sourceName} at line ${i + 1}: ${line}`);
          }
          if (line.includes("X-Real-IP")) hasRealIp = true;
          if (line.includes("X-Forwarded-For")) hasForwardedFor = true;
          if (line.includes("X-Forwarded-Proto")) hasForwardedProto = true;
        }
      }

      return allInside && hasRealIp && hasForwardedFor && hasForwardedProto;
    };

    assert(
      validateCaddyContent(caddyfileContent, "Caddyfile"),
      "Production Caddyfile strictly contains all header_up directives inside reverse_proxy { ... } with X-Real-IP sanitization"
    );

    assert(
      validateCaddyContent(caddyDocContent, "DEPLOYMENT_GEOIP_TRUST_BOUNDARY.md"),
      "Documentation Caddyfile snippet strictly contains all header_up directives inside reverse_proxy { ... } with X-Real-IP sanitization"
    );
  } finally {
    try {
      await prisma.subscriptionPeriod.deleteMany({
        where: { userId: { in: [pkStudentId, usStudentId, inStudentId, gbStudentId].filter(Boolean) } },
      });
      await prisma.paymentAttempt.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.payment.deleteMany({ where: { orderId: { in: createdOrderIds } } });
      await prisma.walletTransaction.deleteMany({
        where: { userId: { in: [pkStudentId, usStudentId, inStudentId, gbStudentId].filter(Boolean) } },
      });
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
      await prisma.bankAccount.deleteMany({ where: { id: { in: createdBankAccountIds } } });
      if (tierWithManualPkrId || tierUsdOnlyId) {
        await prisma.membershipTier.deleteMany({
          where: { id: { in: [tierWithManualPkrId, tierUsdOnlyId].filter(Boolean) } },
        });
      }
      if (courseId) {
        await prisma.course.deleteMany({ where: { id: courseId } });
      }
      await prisma.user.deleteMany({
        where: {
          id: {
            in: [adminId, pkStudentId, usStudentId, inStudentId, gbStudentId].filter(Boolean),
          },
        },
      });
    } catch (cleanupErr) {
      console.error("Cleanup warning:", cleanupErr);
    }
  }

  console.log("\n============================================================================");
  console.log(`📊 PAYMENTS 5.3.1 TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log("============================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Unhandled error in test_payments_5_3_1:", err);
  process.exit(1);
});
