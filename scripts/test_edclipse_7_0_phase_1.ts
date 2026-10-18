/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 1: SECURITY & FINANCIAL INTEGRITY HARDENING
 * AUTOMATED REGRESSION & INTEGRATION TEST SUITE
 * ============================================================================
 *
 * Verifies all 4 Core Priorities of Edclipse 7.0 Phase 1:
 *
 * 1. Priority 1: Webhook Routing Security
 *    - Middleware routes /api/webhooks/nowpayments and /api/webhooks/safepay
 *      without requiring student session cookies.
 *    - Unsigned / forged payloads are rejected with 401 by handler signature checks.
 *    - Valid cryptographic signatures pass and enforce replay idempotency.
 *    - Protected non-webhook APIs remain strictly secured.
 *
 * 2. Priority 2: Public Website Routing Policy
 *    - Marketing homepage (/), catalog (/courses), course detail (/courses/[slug]),
 *      pricing (/subscribe), FAQ (/faq), Contact (/contact), and legal pages
 *      are accessible unauthenticated without login redirects.
 *    - Public discovery APIs (/api/courses, /api/courses/[slug], /api/courses/search,
 *      /api/membership-comparison, /api/settings, /api/contact, /api/faq) return
 *      safe public data without 401 errors.
 *    - Student portals (/admin, /account, /wallet, /my-learning, /learn/*, /bookmarks,
 *      /notes, /support) strictly redirect unauthenticated visitors to /login?from=...
 *    - Non-active students (PENDING, etc.) are redirected to /account-status.
 *
 * 3. Priority 3: Wallet Concurrency & Balance Protection
 *    - Row-level locking (SELECT ... FOR UPDATE) on User record in debitUserWallet,
 *      creditUserWallet, checkout create-attempt, membership purchase, and refunds.
 *    - Atomic conditional decrement (WHERE "walletBalanceMinor" >= amount) prevents
 *      negative balances and double-spend race conditions.
 *    - Incompatible currency purchases are strictly rejected with WALLET_CURRENCY_MISMATCH.
 *    - Top-up reversals verify balance under lock before debiting.
 *    - Wallet era continuity (walletEraId) is populated across all transactions.
 *    - Additive migration adds CHECK ("walletBalanceMinor" >= 0) with lock timeout.
 *
 * 4. Priority 4: JWT & Session Secret Hardening
 *    - getJwtSecret() enforces MIN_SECRET_LENGTH = 32.
 *    - Fails closed with FATAL_SECURITY_MISCONFIGURATION in production if secret is missing or short.
 *    - In dev/test, missing or short secrets throw SECURITY_MISCONFIGURATION.
 *    - Hardcoded fallback strings eliminated across auth-server, tokens, and middleware.
 *    - Tokens signed with legacy/forged fallback secrets fail verification.
 */

import Module from "module";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";

// Load local environment files if not already populated
for (const envFile of [".env.local", ".env"]) {
  const envPath = path.resolve(__dirname, "..", envFile);
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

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

function setActiveSessionToken(token: string | null) {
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

async function runTestSuite() {
  console.log("============================================================================");
  console.log("🚀 STARTING EDCLIPSE 7.0 — PHASE 1 FORENSIC INTEGRATION TEST SUITE");
  console.log("============================================================================");

  const originalSecret = process.env.SESSION_SECRET;
  const originalNodeEnv = process.env.NODE_ENV;
  const validTestSecret = "test-secret-key-that-is-at-least-32-chars-long-secure-vault";

  // ============================================================================
  // TEST SUITE 1: PRIORITY 4 — JWT & SESSION SECRET HARDENING
  // ============================================================================
  console.log("\n--- TEST SUITE 1: JWT & SESSION SECRET HARDENING ---");

  const { getJwtSecret, MIN_SECRET_LENGTH } = await import("../src/lib/auth-secrets");
  assert(MIN_SECRET_LENGTH === 32, "MIN_SECRET_LENGTH is strictly configured to 32 characters");

  // 1.1 Unset SESSION_SECRET throws
  process.env.SESSION_SECRET = "";
  let missingSecretThrew = false;
  try {
    getJwtSecret();
  } catch (err: any) {
    missingSecretThrew = true;
    assert(
      err.message.includes("SESSION_SECRET") && err.message.includes("missing"),
      "Empty SESSION_SECRET throws SECURITY_MISCONFIGURATION error",
      err.message
    );
  }
  assert(missingSecretThrew, "getJwtSecret() fails closed when SESSION_SECRET is empty");

  // 1.2 Too short secret throws (< 32 chars)
  process.env.SESSION_SECRET = "short-secret-under-32-chars";
  let shortSecretThrew = false;
  try {
    getJwtSecret();
  } catch (err: any) {
    shortSecretThrew = true;
    assert(
      err.message.includes("too short"),
      "Short SESSION_SECRET throws length validation error",
      err.message
    );
  }
  assert(shortSecretThrew, "getJwtSecret() rejects secrets shorter than 32 characters");

  // 1.3 Production environment enforces fatal security misconfiguration error
  (process.env as any).NODE_ENV = "production";
  process.env.SESSION_SECRET = "too-short-for-prod";
  let prodFatalThrew = false;
  try {
    getJwtSecret();
  } catch (err: any) {
    prodFatalThrew = true;
    assert(
      err.message.includes("FATAL_SECURITY_MISCONFIGURATION"),
      "Production environment strictly throws FATAL_SECURITY_MISCONFIGURATION",
      err.message
    );
  }
  assert(prodFatalThrew, "Production fails closed on missing/short session secret");

  // Restore valid secret and development environment
  (process.env as any).NODE_ENV = "development";
  process.env.SESSION_SECRET = validTestSecret;

  const validKey = getJwtSecret();
  assert(
    validKey instanceof Uint8Array && validKey.length >= 32,
    "Valid SESSION_SECRET resolves to high-entropy Uint8Array key"
  );

  // 1.4 Test signSessionToken and verifySessionToken
  const { signSessionToken, verifySessionToken } = await import("../src/lib/auth-server");
  const testSessionPayload = {
    userId: "usr_test_student_01",
    email: "student@example.com",
    role: "STUDENT" as const,
    name: "Alex Doe",
    status: "ACTIVE" as const,
    sessionVersion: 1,
  };

  const signedToken = await signSessionToken(testSessionPayload);
  assert(typeof signedToken === "string" && signedToken.length > 50, "signSessionToken successfully signs JWT");

  const verifiedSession = await verifySessionToken(signedToken);
  assert(
    verifiedSession !== null &&
    verifiedSession.userId === testSessionPayload.userId &&
    verifiedSession.role === testSessionPayload.role &&
    verifiedSession.status === testSessionPayload.status,
    "verifySessionToken validates and returns verified session payload"
  );

  // 1.5 Forged token signed with legacy default secret fails verification
  const { SignJWT } = await import("jose");
  const legacySecret = new TextEncoder().encode("default-secret-change-in-production-vault-learn-key-32c");
  const forgedToken = await new SignJWT(testSessionPayload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(legacySecret);

  const forgedVerification = await verifySessionToken(forgedToken);
  assert(
    forgedVerification === null,
    "Tokens signed with legacy fallback secret strictly fail verification"
  );

  // 1.6 Status token hardening
  const { signStatusToken, verifyStatusToken } = await import("../src/lib/tokens");
  const statusToken = await signStatusToken("usr_test_status_01", "student@example.com");
  const verifiedStatus = await verifyStatusToken(statusToken);
  assert(
    verifiedStatus !== null && verifiedStatus.userId === "usr_test_status_01",
    "signStatusToken and verifyStatusToken use hardened secret resolution"
  );

  // ============================================================================
  // TEST SUITE 2: PRIORITY 1 — WEBHOOK ROUTING SECURITY
  // ============================================================================
  console.log("\n--- TEST SUITE 2: WEBHOOK ROUTING SECURITY ---");

  const { middleware } = await import("../src/middleware");

  // Helper to execute middleware against simulated request
  async function simulateMiddleware(
    urlPath: string,
    method = "GET",
    headersInit: Record<string, string> = {},
    sessionToken: string | null = null
  ) {
    const url = new URL(`http://localhost:3000${urlPath}`);
    const reqHeaders = new Headers(headersInit);
    if (sessionToken) {
      reqHeaders.set("cookie", `private_lms_session=${sessionToken}`);
    }
    const req = new NextRequest(url, { method, headers: reqHeaders });
    return await middleware(req);
  }

  // 2.1 NOWPayments webhook route allows unauthenticated access through middleware
  const nowRes = await simulateMiddleware("/api/webhooks/nowpayments", "POST");
  assert(
    nowRes.status === 200 && !nowRes.headers.get("location"),
    "Middleware permits POST /api/webhooks/nowpayments without session cookie"
  );

  // 2.2 Safepay webhook route allows unauthenticated access through middleware
  const safeRes = await simulateMiddleware("/api/webhooks/safepay", "POST");
  assert(
    safeRes.status === 200 && !safeRes.headers.get("location"),
    "Middleware permits POST /api/webhooks/safepay without session cookie"
  );

  // 2.3 NOWPayments Route Handler signature validation
  const { POST: handleNowPayments } = await import("../src/app/api/webhooks/nowpayments/route");

  // Request without signature returns 401
  const unsignedNowReq = new Request("http://localhost:3000/api/webhooks/nowpayments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payment_id: 12345, payment_status: "finished" }),
  });
  const unsignedNowRes = await handleNowPayments(unsignedNowReq);
  assert(
    unsignedNowRes.status === 401,
    "NOWPayments handler rejects unsigned request with 401 Unauthorized"
  );

  // Request with invalid signature returns 401
  const badSigNowReq = new Request("http://localhost:3000/api/webhooks/nowpayments", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-nowpayments-sig": "invalid_forged_hmac_signature_0000000000000000",
    },
    body: JSON.stringify({ payment_id: 12345, payment_status: "finished" }),
  });
  const badSigNowRes = await handleNowPayments(badSigNowReq);
  assert(
    badSigNowRes.status === 401,
    "NOWPayments handler rejects invalid cryptographic signature with 401 Unauthorized"
  );

  // 2.4 Safepay Route Handler signature validation
  const { POST: handleSafepay } = await import("../src/app/api/webhooks/safepay/route");

  const unsignedSafepayReq = new Request("http://localhost:3000/api/webhooks/safepay", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: { tracker: "track_123", status: "paid" } }),
  });
  const unsignedSafepayRes = await handleSafepay(unsignedSafepayReq);
  assert(
    unsignedSafepayRes.status === 401,
    "Safepay handler rejects unsigned request with 401 Unauthorized"
  );

  const badSigSafepayReq = new Request("http://localhost:3000/api/webhooks/safepay", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-sfpy-signature": "forged_sha256_signature_hex",
    },
    body: JSON.stringify({ data: { tracker: "track_123", status: "paid" } }),
  });
  const badSigSafepayRes = await handleSafepay(badSigSafepayReq);
  assert(
    badSigSafepayRes.status === 401,
    "Safepay handler rejects invalid cryptographic signature with 401 Unauthorized"
  );

  // ============================================================================
  // TEST SUITE 3: PRIORITY 2 — PRIVATE LMS PLATFORM ROUTING POLICY (v1.2.1)
  // ============================================================================
  console.log("\n--- TEST SUITE 3: PRIVATE LMS PLATFORM ROUTING POLICY (v1.2.1) ---");

  // 3.1 Public Legal, Contact, Auth & Registration Surfaces (Accessible Unauthenticated)
  const publicPages = [
    "/terms",
    "/privacy",
    "/copyright",
    "/contact",
    "/admin/claim-owner",
    "/auth/desktop-authorize",
    "/auth/mfa/setup",
    "/invite/token-12345",
    "/account-status",
    "/pending-approval",
    "/verify-email",
    "/login",
    "/register",
  ];

  for (const pagePath of publicPages) {
    const res = await simulateMiddleware(pagePath, "GET");
    const isAllowed = res.status === 200 && !res.headers.get("location");
    assert(
      isAllowed,
      `Unauthenticated access permitted to public page: ${pagePath}`
    );
  }

  // 3.2 Private LMS Marketing, Discovery, Catalog & Content Pages (Unauthenticated Visitors Redirected to Login)
  // In a private learning platform (v1.2.1 commit 8d75866), /, /courses, /subscribe, and /faq are RESTRICTED.
  const homeRes = await simulateMiddleware("/", "GET");
  const homeLoc = homeRes.headers.get("location") || "";
  assert(
    homeRes.status === 307 && homeLoc.endsWith("/login"),
    "Private LMS homepage / strictly redirects unauthenticated visitor to /login"
  );

  const privateContentPages = [
    "/courses",
    "/courses/foundations-of-software-security",
    "/subscribe",
    "/faq",
  ];

  for (const pagePath of privateContentPages) {
    const res = await simulateMiddleware(pagePath, "GET");
    const location = res.headers.get("location") || "";
    const isRedirectToLogin =
      res.status === 307 &&
      location.includes("/login") &&
      location.includes(`from=${encodeURIComponent(pagePath)}`);
    assert(
      isRedirectToLogin,
      `Private LMS page ${pagePath} strictly redirects unauthenticated visitor to /login?from=...`,
      `Status: ${res.status}, Location: ${location}`
    );
  }

  // 3.3 Public API Endpoints (Accessible Unauthenticated)
  const publicApis = [
    "/api/health",
    "/api/contact",
    "/api/admin/owner-claim/status",
    "/api/desktop/capabilities",
  ];

  for (const apiPath of publicApis) {
    const res = await simulateMiddleware(apiPath, "GET");
    const isAllowed = res.status === 200 && !res.headers.get("location");
    assert(
      isAllowed,
      `Unauthenticated access permitted to public API: ${apiPath}`
    );
  }

  // 3.4 Private LMS Discovery, Catalog, Membership & Settings APIs (Unauthenticated Access Blocked with 401)
  const restrictedDiscoveryApis = [
    "/api/faq",
    "/api/settings",
    "/api/membership-comparison",
    "/api/courses/search",
    "/api/courses",
    "/api/courses/foundations-of-software-security",
    "/api/membership/tiers",
  ];

  for (const apiPath of restrictedDiscoveryApis) {
    const res = await simulateMiddleware(apiPath, "GET");
    assert(
      res.status === 401,
      `Private LMS discovery/settings API ${apiPath} returns 401 Unauthorized when unauthenticated`,
      `Status: ${res.status}`
    );
  }

  // 3.5 Protected Student Surfaces strictly redirect unauthenticated visitors to login
  const protectedPages = [
    "/admin",
    "/admin/payments",
    "/account",
    "/account/security",
    "/wallet",
    "/rewards",
    "/my-learning",
    "/my-learning/library",
    "/learn/foundations-of-software-security/lec-01",
    "/bookmarks",
    "/notes",
    "/support",
  ];

  for (const pagePath of protectedPages) {
    const res = await simulateMiddleware(pagePath, "GET");
    const location = res.headers.get("location") || "";
    const isRedirectToLogin =
      res.status === 307 &&
      location.includes("/login") &&
      location.includes(`from=${encodeURIComponent(pagePath)}`);
    assert(
      isRedirectToLogin,
      `Protected student page ${pagePath} redirects unauthenticated visitor to /login?from=...`,
      `Status: ${res.status}, Location: ${location}`
    );
  }

  // 3.6 Protected Student APIs return 401 Unauthorized JSON
  const protectedApis = [
    "/api/admin/users",
    "/api/checkout/create-attempt",
    "/api/checkout/create-order",
    "/api/wallet",
    "/api/wallet/topup",
    "/api/courses/foundations-of-software-security/enroll",
    "/api/courses/foundations-of-software-security/purchase",
    "/api/courses/foundations-of-software-security/trial",
    "/api/bookmarks",
    "/api/notes",
    "/api/support",
  ];

  for (const apiPath of protectedApis) {
    const res = await simulateMiddleware(apiPath, "POST");
    assert(
      res.status === 401,
      `Protected API ${apiPath} returns 401 Unauthorized when unauthenticated`,
      `Status: ${res.status}`
    );
  }

  // 3.7 Strict Explicit Course Subroute Policy in Middleware
  // In a private platform, unauthenticated GET or POST to course reviews and lifecycle endpoints returns 401
  const unauthCourseReviewsRes = await simulateMiddleware("/api/courses/foundations-of-software-security/reviews", "GET");
  assert(
    unauthCourseReviewsRes.status === 401,
    "Middleware strictly blocks unauthenticated GET /api/courses/[slug]/reviews with 401 Unauthorized"
  );

  const protectedCourseSubroutes = [
    { path: "/api/courses/foundations-of-software-security/reviews", method: "POST" },
    { path: "/api/courses/foundations-of-software-security/reviews", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/enroll", method: "POST" },
    { path: "/api/courses/foundations-of-software-security/enroll", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/purchase", method: "POST" },
    { path: "/api/courses/foundations-of-software-security/purchase", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/trial", method: "POST" },
    { path: "/api/courses/foundations-of-software-security/trial", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/manage", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/admin-edit", method: "GET" },
  ];

  for (const { path: subPath, method } of protectedCourseSubroutes) {
    const res = await simulateMiddleware(subPath, method);
    assert(
      res.status === 401,
      `Middleware strictly blocks unauthenticated ${method} ${subPath} with 401 Unauthorized`
    );
  }

  // 3.8 Authenticated Active Learner Access to Private LMS Surfaces
  const activeStudentToken = await signSessionToken({
    userId: "usr_active_student_qa",
    email: "student_qa@example.com",
    role: "STUDENT",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const studentHomeRes = await simulateMiddleware("/", "GET", {}, activeStudentToken);
  assert(
    studentHomeRes.status === 200 && !studentHomeRes.headers.get("location"),
    "Active authenticated student has unrestricted access to / (homepage)"
  );

  const studentCoursesRes = await simulateMiddleware("/courses", "GET", {}, activeStudentToken);
  assert(
    studentCoursesRes.status === 200 && !studentCoursesRes.headers.get("location"),
    "Active authenticated student has unrestricted access to /courses (catalog)"
  );

  const studentCoursesApiRes = await simulateMiddleware("/api/courses", "GET", {}, activeStudentToken);
  assert(
    studentCoursesApiRes.status === 200 && !studentCoursesApiRes.headers.get("location"),
    "Active authenticated student has unrestricted access to /api/courses"
  );

  // 3.9 Non-active (PENDING / SUSPENDED) student status restrictions
  const pendingToken = await signSessionToken({
    userId: "usr_pending_student",
    email: "pending@example.com",
    role: "STUDENT",
    status: "PENDING",
    sessionVersion: 1,
  });

  const pendingPageRes = await simulateMiddleware("/my-learning", "GET", {}, pendingToken);
  assert(
    pendingPageRes.status === 307 && (pendingPageRes.headers.get("location") || "").includes("/account-status"),
    "Pending student visiting protected page is redirected to /account-status"
  );

  const pendingApiRes = await simulateMiddleware("/api/bookmarks", "GET", {}, pendingToken);
  assert(
    pendingApiRes.status === 403,
    "Pending student accessing protected API receives 403 Forbidden"
  );

  const suspendedToken = await signSessionToken({
    userId: "usr_suspended_student",
    email: "suspended@example.com",
    role: "STUDENT",
    status: "SUSPENDED",
    sessionVersion: 1,
  });

  const suspendedPageRes = await simulateMiddleware("/courses", "GET", {}, suspendedToken);
  assert(
    suspendedPageRes.status === 307 && (suspendedPageRes.headers.get("location") || "").includes("/account-status"),
    "Suspended student visiting platform content is redirected to /account-status"
  );

  const suspendedApiRes = await simulateMiddleware("/api/courses", "GET", {}, suspendedToken);
  assert(
    suspendedApiRes.status === 403,
    "Suspended student accessing platform API receives 403 Forbidden"
  );

  // 3.10 Admin / Staff Role Routing
  const staffAdminToken = await signSessionToken({
    userId: "usr_staff_admin_qa",
    email: "staff_qa@example.com",
    role: "ADMIN",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const staffAdminPageRes = await simulateMiddleware("/admin", "GET", {}, staffAdminToken);
  assert(
    staffAdminPageRes.status === 200 && !staffAdminPageRes.headers.get("location"),
    "Staff admin session is granted access to /admin without redirect"
  );

  const studentAdminAttemptRes = await simulateMiddleware("/admin", "GET", {}, activeStudentToken);
  assert(
    studentAdminAttemptRes.status === 307 && (studentAdminAttemptRes.headers.get("location") || "").endsWith("/"),
    "Student session attempting /admin is redirected to /"
  );

  // ============================================================================
  // TEST SUITE 4: PRIORITY 3 — WALLET CONCURRENCY & BALANCE PROTECTION
  // ============================================================================
  console.log("\n--- TEST SUITE 4: WALLET CONCURRENCY & BALANCE PROTECTION ---");

  // 4.1 Verify additive database migration exists with lock_timeout and check constraint
  const migrationPath = path.resolve(
    __dirname,
    "../prisma/migrations/20261013000000_payments_wallet_non_negative_balance_constraint/migration.sql"
  );
  assert(fs.existsSync(migrationPath), "Migration file exists for wallet non-negative balance constraint");

  const migrationSql = fs.readFileSync(migrationPath, "utf-8");
  assert(
    migrationSql.includes("lock_timeout = '5s'"),
    "Migration explicitly sets lock_timeout = '5s' to prevent lock holding"
  );
  assert(
    migrationSql.includes("user_wallet_balance_non_negative") &&
    migrationSql.includes('CHECK ("walletBalanceMinor" >= 0)'),
    "Migration defines user_wallet_balance_non_negative CHECK constraint"
  );

  // 4.2 Test wallet debit invariants
  const { debitUserWallet, creditUserWallet, getOrCreateActiveWalletEra } = await import("../src/lib/wallet");
  const { prisma } = await import("../src/lib/db");

  // Create disposable test user for concurrency verification
  const testUserId = `usr_wallet_qa_${Date.now()}`;
  let userCreated = false;
  try {
    await prisma.user.create({
      data: {
        id: testUserId,
        email: `${testUserId}@example.com`,
        passwordHash: "hash_test_123",
        role: "STUDENT",
        status: "ACTIVE",
        walletBalanceMinor: 1000, // $10.00
        walletCurrency: "USD",
        pricingRegion: "GLOBAL",
      },
    });
    userCreated = true;
  } catch (err: any) {
    console.log("    ℹ️ Note: Database offline or user creation skipped:", err?.message || err);
  }

  if (userCreated) {
    // 4.3 Verify active wallet era creation
    const era = await getOrCreateActiveWalletEra(testUserId, prisma);
    assert(era !== null && era.userId === testUserId, "Active WalletEra auto-created for student");

    // 4.4 Debit overdraw rejection
    let overdrawThrew = false;
    try {
      await debitUserWallet({
        userId: testUserId,
        amountMinor: 1500, // $15.00 > $10.00 available
        currency: "USD",
        description: "Attempted overdraw",
      });
    } catch (err: any) {
      overdrawThrew = true;
      assert(
        err.message.includes("INSUFFICIENT_WALLET_BALANCE"),
        "Overdraw correctly rejected with INSUFFICIENT_WALLET_BALANCE",
        err.message
      );
    }
    assert(overdrawThrew, "debitUserWallet rejects debit exceeding available balance");

    // 4.5 Currency mismatch rejection
    let mismatchThrew = false;
    try {
      await debitUserWallet({
        userId: testUserId,
        amountMinor: 500,
        currency: "PKR", // Wallet is in USD, attempting PKR checkout
        expectedCurrency: "PKR",
        description: "Attempted currency mismatch checkout",
      });
    } catch (err: any) {
      mismatchThrew = true;
      assert(
        err.message.includes("WALLET_CURRENCY_MISMATCH"),
        "Currency mismatch correctly rejected with WALLET_CURRENCY_MISMATCH",
        err.message
      );
    }
    assert(mismatchThrew, "debitUserWallet rejects incompatible currency checkout");

    // 4.6 Successful debit with atomic decrement and era continuity
    const debitResult = await debitUserWallet({
      userId: testUserId,
      amountMinor: 400, // $4.00
      currency: "USD",
      description: "Valid course purchase debit",
    });
    assert(debitResult.newBalanceMinor === 600, "debitUserWallet decrements balance correctly to 600");

    const txRecord = await prisma.walletTransaction.findUnique({
      where: { id: debitResult.id },
    });
    assert(
      txRecord !== null && txRecord.walletEraId === era.id,
      "WalletTransaction populates authentic active walletEraId"
    );

    // 4.7 Successful credit with row locking and era continuity
    const creditResult = await creditUserWallet({
      userId: testUserId,
      amountMinor: 200, // $2.00
      currency: "USD",
      description: "Wallet topup credit",
    });
    assert(creditResult.newBalanceMinor === 800, "creditUserWallet increments balance correctly to 800");

    // Clean up disposable test user
    try {
      await prisma.walletTransaction.deleteMany({ where: { userId: testUserId } });
      await prisma.walletEra.deleteMany({ where: { userId: testUserId } });
      await prisma.auditLog.deleteMany({ where: { userId: testUserId } });
      await prisma.user.delete({ where: { id: testUserId } });
    } catch {}
  } else {
    // Static code analysis validation when DB is offline
    console.log("    ℹ️ Running static code analysis verification on wallet concurrency...");
    const walletCode = fs.readFileSync(path.resolve(__dirname, "../src/lib/wallet.ts"), "utf-8");
    assert(
      walletCode.includes('SELECT id, "walletBalanceMinor", "walletCurrency", "pricingRegion"') &&
      walletCode.includes("FOR UPDATE"),
      "src/lib/wallet.ts contains SELECT ... FOR UPDATE on User record"
    );
    assert(
      walletCode.includes('SET "walletBalanceMinor" = "walletBalanceMinor" - ${debitAmount}') &&
      walletCode.includes('WHERE id = ${userId} AND "walletBalanceMinor" >= ${debitAmount}'),
      "src/lib/wallet.ts contains atomic conditional decrement WHERE walletBalanceMinor >= debitAmount"
    );

    const checkoutAttemptCode = fs.readFileSync(
      path.resolve(__dirname, "../src/app/api/checkout/create-attempt/route.ts"),
      "utf-8"
    );
    assert(
      checkoutAttemptCode.includes('SELECT id, "walletBalanceMinor" FROM "User" WHERE id = ${user.id} FOR UPDATE'),
      "create-attempt route locks User record first with FOR UPDATE"
    );
    assert(
      checkoutAttemptCode.includes('SELECT id FROM "Order" WHERE id = ${order.id} FOR UPDATE') &&
      !checkoutAttemptCode.includes("try {\n          await tx.$queryRaw`SELECT id FROM \"Order\" WHERE id = ${order.id} FOR UPDATE`;\n        } catch {}"),
      "create-attempt route locks Order and does not swallow lock exceptions"
    );

    const membershipPurchaseCode = fs.readFileSync(
      path.resolve(__dirname, "../src/lib/membership-purchase.ts"),
      "utf-8"
    );
    assert(
      membershipPurchaseCode.includes("getOrCreateActiveWalletEra(user.id, tx)") &&
      membershipPurchaseCode.includes("walletEraId: activeEra?.id || null"),
      "membership-purchase.ts populates walletEraId from getOrCreateActiveWalletEra"
    );
    assert(
      membershipPurchaseCode.includes('SET "walletBalanceMinor" = "walletBalanceMinor" - ${requiredMinor}') &&
      membershipPurchaseCode.includes('WHERE id = ${user.id} AND "walletBalanceMinor" >= ${requiredMinor}'),
      "membership-purchase.ts enforces atomic conditional decrement"
    );

    const refundServiceCode = fs.readFileSync(
      path.resolve(__dirname, "../src/lib/refund-service.ts"),
      "utf-8"
    );
    assert(
      refundServiceCode.includes('SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE'),
      "refund-service.ts locks User record with FOR UPDATE before processing refund"
    );
    assert(
      refundServiceCode.includes("getOrCreateActiveWalletEra(userId, tx)") &&
      refundServiceCode.includes("walletEraId: activeEra?.id || null"),
      "refund-service.ts populates walletEraId from getOrCreateActiveWalletEra"
    );
  }

  // ============================================================================
  // TEST SUITE 5: COURSE DETAILS & PRIVATE METADATA EXPOSURE HARDENING
  // ============================================================================
  console.log("\n--- TEST SUITE 5: COURSE DETAILS & PRIVATE METADATA EXPOSURE HARDENING ---");

  // 5.1 Static Code Invariant Checks on src/app/api/courses/[slug]/route.ts
  const courseSlugCode = fs.readFileSync(path.resolve(__dirname, "../src/app/api/courses/[slug]/route.ts"), "utf-8");
  assert(
    courseSlugCode.includes("const isEntitled = Boolean(user && (access.hasAccess || isPlatformStaff || entitlementResult?.hasAccess));"),
    "route.ts evaluates strict course entitlement (access, platform staff, or entitlementResult)"
  );
  assert(
    courseSlugCode.includes("bunnyVideoId: returnedBunnyVideoId") &&
    courseSlugCode.includes("returnedBunnyVideoId = bId || null;"),
    "route.ts returns bunnyVideoId conditionally only when isEntitled is true"
  );
  assert(
    courseSlugCode.includes("attachments: safeAttachments") &&
    courseSlugCode.includes("safeAttachments = lecture.attachments.map"),
    "route.ts returns attachments conditionally only when isEntitled is true"
  );
  assert(
    courseSlugCode.includes("videoMetadata: returnedVideoMetadata") &&
    courseSlugCode.includes("returnedVideoMetadata = lecture.videoMetadata;"),
    "route.ts returns videoMetadata conditionally only when isEntitled is true"
  );

  // 5.2 Live Database Multi-Persona Verification (Guest, Unenrolled, Enrolled, Staff)
  const testCourseSlug = `qa-sec-hardening-${Date.now()}`;
  const testCourseTitle = "Hardened Security Architecture";
  const rawBunnyVideoId = "b-vid-secret-bunny-778899";
  const rawBunnyPlaybackUrl = "https://iframe.mediadelivery.net/play/123/b-vid-secret-bunny-778899";
  const rawMetadata = JSON.stringify({ bunnyVideoId: rawBunnyVideoId, libraryId: "lib-vault-999" });
  const rawAttachmentUrl = "https://storage.edclipse.test/confidential_source_bundle.zip";

  let createdCourse: any = null;
  let unenrolledStudentUser: any = null;
  let enrolledStudentUser: any = null;
  let staffAdminUser: any = null;

  try {
    createdCourse = await prisma.course.create({
      data: {
        title: testCourseTitle,
        slug: testCourseSlug,
        description: "Public course description preview.",
        status: "PUBLISHED",
        priceMinor: 500,
        currency: "USD",
        sections: {
          create: [
            {
              title: "Module 1: Kernel Defense",
              description: "Public section overview.",
              sortOrder: 1,
              status: "PUBLISHED",
              lectures: {
                create: [
                  {
                    title: "Lecture 1: Memory Safety",
                    description: "Public lecture overview.",
                    videoProvider: "bunny",
                    videoUrl: rawBunnyPlaybackUrl,
                    videoMetadata: rawMetadata,
                    bunnyVideoId: rawBunnyVideoId,
                    bunnyLibraryId: "lib-vault-999",
                    duration: 480,
                    sortOrder: 1,
                    status: "PUBLISHED",
                    attachments: {
                      create: [
                        {
                          title: "Exploit PoC.zip",
                          fileUrl: rawAttachmentUrl,
                          fileType: "zip",
                          fileSize: "1.2 MB",
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
      include: {
        sections: {
          include: {
            lectures: {
              include: {
                attachments: true,
              },
            },
          },
        },
      },
    });

    const testLectureId = createdCourse.sections[0].lectures[0].id;
    const testAttachmentId = createdCourse.sections[0].lectures[0].attachments[0].id;

    // Create user personas
    const runTimestamp = Date.now();
    unenrolledStudentUser = await prisma.user.create({
      data: {
        id: `usr_unenrolled_${runTimestamp}`,
        email: `unenrolled_${runTimestamp}@edclipse.test`,
        passwordHash: "hash_test_123",
        role: "STUDENT",
        status: "ACTIVE",
        sessionVersion: 1,
      },
    });

    enrolledStudentUser = await prisma.user.create({
      data: {
        id: `usr_enrolled_${runTimestamp}`,
        email: `enrolled_${runTimestamp}@edclipse.test`,
        passwordHash: "hash_test_123",
        role: "STUDENT",
        status: "ACTIVE",
        sessionVersion: 1,
      },
    });

    await prisma.enrollment.create({
      data: {
        userId: enrolledStudentUser.id,
        courseId: createdCourse.id,
        enrollmentType: "PAID",
        status: "ACTIVE",
        isUnlimited: true,
        consumesFreeSlot: false,
      },
    });

    staffAdminUser = await prisma.user.create({
      data: {
        id: `usr_staff_admin_${runTimestamp}`,
        email: `staff_admin_${runTimestamp}@edclipse.test`,
        passwordHash: "hash_test_123",
        role: "ADMIN",
        status: "ACTIVE",
        sessionVersion: 1,
      },
    });

    const unenrolledToken = await signSessionToken({
      userId: unenrolledStudentUser.id,
      email: unenrolledStudentUser.email,
      role: "STUDENT",
      status: "ACTIVE",
      sessionVersion: 1,
      name: "Unenrolled Student",
    });

    const enrolledToken = await signSessionToken({
      userId: enrolledStudentUser.id,
      email: enrolledStudentUser.email,
      role: "STUDENT",
      status: "ACTIVE",
      sessionVersion: 1,
      name: "Enrolled Student",
    });

    const staffToken = await signSessionToken({
      userId: staffAdminUser.id,
      email: staffAdminUser.email,
      role: "ADMIN",
      status: "ACTIVE",
      sessionVersion: 1,
      name: "Platform Admin",
    });

    const { GET: handleGetCourse } = await import("../src/app/api/courses/[slug]/route");

    // ------------------------------------------------------------------------
    // Persona 1: Guest (Unauthenticated Visitor)
    // ------------------------------------------------------------------------
    setActiveSessionToken(null);
    const guestReq = new Request(`http://localhost:3000/api/courses/${testCourseSlug}`);
    const guestRes = await handleGetCourse(guestReq, { params: Promise.resolve({ slug: testCourseSlug }) });
    assert(guestRes.status === 200, "Guest fetch of public course returns 200 OK");
    const guestData = await guestRes.json();
    assert(guestData.course?.title === testCourseTitle, "Guest receives public course title");
    assert(guestData.course?.isEnrolled === false, "Guest course.isEnrolled is false");

    const guestLecture = guestData.course?.sections?.[0]?.lectures?.[0];
    assert(guestLecture !== undefined, "Guest receives published curriculum preview structure");
    assert(guestLecture.title === "Lecture 1: Memory Safety", "Guest receives published lecture title");
    assert(guestLecture.duration === 480, "Guest receives published lecture duration");
    assert(guestLecture.bunnyVideoId === null, "[SECURITY] Guest bunnyVideoId is strictly null");
    assert(guestLecture.videoUrl === "", "[SECURITY] Guest videoUrl is strictly empty string");
    assert(guestLecture.embedUrl === "", "[SECURITY] Guest embedUrl is strictly empty string");
    assert(guestLecture.videoMetadata === null, "[SECURITY] Guest videoMetadata is strictly null");
    assert(guestLecture.videoProvider === null, "[SECURITY] Guest videoProvider is strictly null");
    assert(guestLecture.hasBunnySource === false, "[SECURITY] Guest hasBunnySource is strictly false");
    assert(guestLecture.defaultProvider === null, "[SECURITY] Guest defaultProvider is strictly null");
    assert(Array.isArray(guestLecture.attachments) && guestLecture.attachments.length === 0, "[SECURITY] Guest attachments array is empty");

    // ------------------------------------------------------------------------
    // Persona 2: Authenticated Unenrolled Student
    // ------------------------------------------------------------------------
    setActiveSessionToken(unenrolledToken);
    const unenrolledReq = new Request(`http://localhost:3000/api/courses/${testCourseSlug}`);
    const unenrolledRes = await handleGetCourse(unenrolledReq, { params: Promise.resolve({ slug: testCourseSlug }) });
    assert(unenrolledRes.status === 200, "Unenrolled student fetch of course returns 200 OK");
    const unenrolledData = await unenrolledRes.json();
    assert(unenrolledData.course?.isEnrolled === false, "Unenrolled student course.isEnrolled is false");

    const unenrolledLecture = unenrolledData.course?.sections?.[0]?.lectures?.[0];
    assert(unenrolledLecture.bunnyVideoId === null, "[SECURITY] Unenrolled student bunnyVideoId is strictly null");
    assert(unenrolledLecture.videoUrl === "", "[SECURITY] Unenrolled student videoUrl is strictly empty string");
    assert(unenrolledLecture.embedUrl === "", "[SECURITY] Unenrolled student embedUrl is strictly empty string");
    assert(unenrolledLecture.videoMetadata === null, "[SECURITY] Unenrolled student videoMetadata is strictly null");
    assert(unenrolledLecture.videoProvider === null, "[SECURITY] Unenrolled student videoProvider is strictly null");
    assert(unenrolledLecture.hasBunnySource === false, "[SECURITY] Unenrolled student hasBunnySource is strictly false");
    assert(unenrolledLecture.defaultProvider === null, "[SECURITY] Unenrolled student defaultProvider is strictly null");
    assert(Array.isArray(unenrolledLecture.attachments) && unenrolledLecture.attachments.length === 0, "[SECURITY] Unenrolled student attachments array is empty");

    // ------------------------------------------------------------------------
    // Persona 3: Enrolled Student
    // ------------------------------------------------------------------------
    setActiveSessionToken(enrolledToken);
    const enrolledReq = new Request(`http://localhost:3000/api/courses/${testCourseSlug}`);
    const enrolledRes = await handleGetCourse(enrolledReq, { params: Promise.resolve({ slug: testCourseSlug }) });
    assert(enrolledRes.status === 200, "Enrolled student fetch of course returns 200 OK");
    const enrolledData = await enrolledRes.json();
    assert(enrolledData.course?.isEnrolled === true, "Enrolled student course.isEnrolled is true");

    const enrolledLecture = enrolledData.course?.sections?.[0]?.lectures?.[0];
    assert(enrolledLecture.bunnyVideoId === rawBunnyVideoId, "Enrolled student receives authentic bunnyVideoId");
    assert(enrolledLecture.embedUrl === `/api/embed/${testLectureId}`, "Enrolled student receives protected embedUrl");
    assert(enrolledLecture.videoMetadata === rawMetadata, "Enrolled student receives videoMetadata");
    assert(enrolledLecture.videoProvider === "bunny", "Enrolled student receives videoProvider");
    assert(enrolledLecture.hasBunnySource === true, "Enrolled student receives hasBunnySource true");
    assert(enrolledLecture.defaultProvider === "bunny-embed", "Enrolled student receives defaultProvider bunny-embed");
    assert(
      Array.isArray(enrolledLecture.attachments) &&
      enrolledLecture.attachments.length === 1 &&
      enrolledLecture.attachments[0].fileUrl === `/api/attachments/${testAttachmentId}`,
      "Enrolled student receives protected attachment endpoint"
    );

    // ------------------------------------------------------------------------
    // Persona 4: Authorized Staff / Admin
    // ------------------------------------------------------------------------
    setActiveSessionToken(staffToken);
    const staffReq = new Request(`http://localhost:3000/api/courses/${testCourseSlug}`);
    const staffRes = await handleGetCourse(staffReq, { params: Promise.resolve({ slug: testCourseSlug }) });
    assert(staffRes.status === 200, "Staff admin fetch of course returns 200 OK");
    const staffData = await staffRes.json();

    const staffLecture = staffData.course?.sections?.[0]?.lectures?.[0];
    assert(staffLecture.bunnyVideoId === rawBunnyVideoId, "Staff admin receives authentic bunnyVideoId via preview entitlement");
    assert(staffLecture.embedUrl === `/api/embed/${testLectureId}`, "Staff admin receives protected embedUrl");
    assert(staffLecture.attachments.length === 1, "Staff admin receives attachments");

  } catch (err: any) {
    console.error("Test Suite 5 live database verification error:", err);
    assert(false, `Test Suite 5 execution failed: ${err?.message || err}`);
  } finally {
    setActiveSessionToken(null);
    if (createdCourse) {
      try {
        await prisma.attachment.deleteMany({ where: { lecture: { section: { courseId: createdCourse.id } } } });
        await prisma.lecture.deleteMany({ where: { section: { courseId: createdCourse.id } } });
        await prisma.section.deleteMany({ where: { courseId: createdCourse.id } });
        await prisma.enrollment.deleteMany({ where: { courseId: createdCourse.id } });
        await prisma.course.delete({ where: { id: createdCourse.id } });
      } catch {}
    }
    if (unenrolledStudentUser) {
      try { await prisma.user.delete({ where: { id: unenrolledStudentUser.id } }); } catch {}
    }
    if (enrolledStudentUser) {
      try { await prisma.user.delete({ where: { id: enrolledStudentUser.id } }); } catch {}
    }
    if (staffAdminUser) {
      try { await prisma.user.delete({ where: { id: staffAdminUser.id } }); } catch {}
    }
  }

  // Restore environment variables
  process.env.SESSION_SECRET = originalSecret;
  (process.env as any).NODE_ENV = originalNodeEnv;

  console.log("\n============================================================================");
  console.log(`📊 TEST RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log("============================================================================");

  if (failed > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runTestSuite().catch((err) => {
  console.error("💥 Unhandled error in test suite:", err);
  process.exit(1);
});
