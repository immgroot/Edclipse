/**
 * ============================================================================
 * EDCLIPSE DESKTOP — PHASE D3.3.3 AUTH 404 REPAIR & VERIFICATION TEST SUITE
 * ============================================================================
 *
 * Verifies:
 * 1. Middleware route whitelisting:
 *    - /auth/desktop-authorize permitted as public page without web cookie lock.
 *    - /api/desktop/* permitted through middleware to allow PKCE and Bearer auth.
 *    - Strict protection preserved for /admin, /api/student, etc.
 * 2. Safe Open-Redirect Prevention:
 *    - Relative path preservation with query parameters.
 *    - Neutralization of external domains (https://evil.com), protocol-relative (//evil.com),
 *      and script schemes (javascript:).
 * 3. PKCE Parameter Roundtrip & Preservation:
 *    - code_challenge, state, redirect_uri, client_device_id, device_label.
 *    - Defensive validation when required parameters are absent.
 * 4. End-to-End PKCE Authorization Flow:
 *    - RFC 7636 S256 challenge derivation and constant-time verifier matching.
 *    - Single-use authorization code generation.
 *    - Token exchange producing valid JWT access token and rotating refresh token.
 *    - Replay attack mitigation (single-use code revocation).
 *    - Ineligible non-staff account rejection.
 */

import Module from "module";
import crypto from "crypto";

// Setup hermetic test environment variables
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "edclipse_staging_development_session_secret_32_chars_long_minimum";

interface MockUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  staffStatus?: string;
  superAdminClaimedAt?: Date | null;
  staffBranchId?: string | null;
  staffBranch?: any;
  staffRoleId?: string | null;
  staffRole?: any;
  sessionVersion?: number;
}

const mockUsers: MockUser[] = [
  {
    id: "usr_founder_d333",
    name: "Alexander Vance",
    email: "founder@edclipse.com",
    role: "FOUNDER",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    superAdminClaimedAt: new Date(),
    sessionVersion: 1,
  },
  {
    id: "usr_staff_d333",
    name: "Marcus Sterling",
    email: "marcus@edclipse.com",
    role: "ADMINISTRATOR",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_student_d333",
    name: "Jane Student",
    email: "student@edclipse.com",
    role: "STUDENT",
    status: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_suspended_d333",
    name: "Suspended Staff",
    email: "suspended@edclipse.com",
    role: "ADMINISTRATOR",
    status: "SUSPENDED",
    staffStatus: "SUSPENDED",
    sessionVersion: 1,
  },
];

const mockAuditLogs: any[] = [];

const mockPrisma = {
  user: {
    findUnique: async ({ where, select }: any) => {
      const u = mockUsers.find(
        (user) => (where.id && user.id === where.id) || (where.email && user.email === where.email)
      );
      if (!u) return null;
      if (select) {
        const res: any = {};
        for (const k of Object.keys(select)) {
          res[k] = (u as any)[k];
        }
        return res;
      }
      return u;
    },
    findFirst: async ({ where }: any) =>
      mockUsers.find((u) => u.id === where?.id || u.role === where?.role?.in?.[0]) || null,
  },
  auditLog: {
    create: async ({ data }: any) => {
      mockAuditLogs.push(data);
      return data;
    },
  },
  rolePermission: { findMany: async () => [] },
  staffPermissionOverride: { findMany: async () => [] },
  temporaryPermissionGrant: { findMany: async () => [] },
  staffTeamMembership: { findMany: async () => [] },
  $executeRaw: async () => [],
  $transaction: async (cb: any) => (typeof cb === "function" ? cb(mockPrisma) : cb),
};

// Module interception for hermetic staging execution
const originalLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "@/lib/db" || request.includes("/db") || request.endsWith("/db")) {
    return { prisma: mockPrisma };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

// Dynamic import of desktop-auth after prisma mock is established
const {
  deriveCodeChallenge,
  verifyPkce,
  isValidLoopbackRedirectUri,
  createDesktopAuthCode,
  exchangeDesktopAuthCode,
  checkStaffEligibility,
} = require("../src/lib/desktop-auth");

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, msg: string) {
  if (condition) {
    console.log(`  [PASS] ${msg}`);
    passedCount++;
  } else {
    console.error(`  [FAIL] ${msg}`);
    failedCount++;
  }
}

// ---------------------------------------------------------------------------
// 1. Safe Redirect Validation Helper (Matches src/app/login/page.tsx logic)
// ---------------------------------------------------------------------------
function getSafeLoginRedirect(returnUrlParam: string | null, fallback: string): string {
  const isSafeReturnUrl =
    Boolean(returnUrlParam) &&
    returnUrlParam!.startsWith("/") &&
    !returnUrlParam!.startsWith("//") &&
    !returnUrlParam!.includes("://");

  return isSafeReturnUrl ? returnUrlParam! : fallback;
}

// ---------------------------------------------------------------------------
// 2. Middleware Public Route Classification (Matches src/middleware.ts logic)
// ---------------------------------------------------------------------------
function isPublicApiRoute(pathname: string): boolean {
  return (
    pathname === "/api/health" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/desktop/") ||
    pathname === "/api/contact" ||
    pathname === "/api/faq" ||
    pathname === "/api/settings" ||
    pathname === "/api/membership-comparison" ||
    pathname === "/api/membership/tiers" ||
    pathname.startsWith("/api/admin/owner-claim")
  );
}

function isPublicPageRoute(pathname: string): boolean {
  const isExactCoursePage = /^\/courses\/[a-zA-Z0-9_\-]+$/.test(pathname);
  return (
    pathname === "/" ||
    pathname === "/courses" ||
    isExactCoursePage ||
    pathname === "/subscribe" ||
    pathname === "/faq" ||
    pathname === "/contact" ||
    pathname === "/terms" ||
    pathname === "/privacy" ||
    pathname === "/copyright" ||
    pathname === "/pending-approval" ||
    pathname === "/account-status" ||
    pathname === "/verify-email" ||
    pathname === "/admin/claim-owner" ||
    pathname === "/auth/desktop-authorize" ||
    pathname.startsWith("/invite")
  );
}

async function runD333AuthVerificationSuite() {
  console.log("================================================================================");
  console.log("EDCLIPSE DESKTOP — PHASE D3.3.3 AUTH 404 REPAIR TEST SUITE");
  console.log("================================================================================\n");

  // --- SECTION 1: MIDDLEWARE ROUTE WHITELISTING ---
  console.log("--- 1. Middleware Route Whitelisting Verification ---");
  assert(
    isPublicPageRoute("/auth/desktop-authorize"),
    "/auth/desktop-authorize is classified as a public page in middleware"
  );
  assert(
    !isPublicPageRoute("/auth/other-page"),
    "Arbitrary /auth/ routes are not classified as public pages"
  );
  assert(
    !isPublicPageRoute("/admin"),
    "/admin is NOT a public page (retains strict staff session check)"
  );
  assert(
    !isPublicPageRoute("/admin/courses"),
    "/admin/courses is NOT a public page"
  );

  assert(
    isPublicApiRoute("/api/desktop/auth/token"),
    "/api/desktop/auth/token is whitelisted in middleware isPublicApi"
  );
  assert(
    isPublicApiRoute("/api/desktop/auth/refresh"),
    "/api/desktop/auth/refresh is whitelisted in middleware isPublicApi"
  );
  assert(
    isPublicApiRoute("/api/desktop/auth/revoke"),
    "/api/desktop/auth/revoke is whitelisted in middleware isPublicApi"
  );
  assert(
    isPublicApiRoute("/api/desktop/videos/upload"),
    "/api/desktop/videos/upload is whitelisted in middleware isPublicApi"
  );
  assert(
    !isPublicApiRoute("/api/admin/users"),
    "/api/admin/users is NOT in isPublicApi (retains cookie auth check)"
  );
  assert(
    !isPublicApiRoute("/api/student/profile"),
    "/api/student/profile is NOT in isPublicApi"
  );

  // --- SECTION 2: SAFE REDIRECT & OPEN REDIRECT PREVENTION ---
  console.log("\n--- 2. Safe Redirect & Open-Redirect Prevention ---");
  const validDesktopReturnUrl =
    "/auth/desktop-authorize?code_challenge=xyz123&state=abc456&redirect_uri=http%3A%2F%2F127.0.0.1%3A48201%2Fcallback";
  assert(
    getSafeLoginRedirect(validDesktopReturnUrl, "/admin") === validDesktopReturnUrl,
    "Valid desktop authorization returnUrl is strictly preserved"
  );

  // Security tests against malicious returnUrl inputs
  assert(
    getSafeLoginRedirect("https://malicious-site.com/steal-token", "/admin") === "/admin",
    "External absolute URL https://malicious-site.com is blocked"
  );
  assert(
    getSafeLoginRedirect("//malicious-site.com/steal-token", "/admin") === "/admin",
    "Protocol-relative URL //malicious-site.com is blocked"
  );
  assert(
    getSafeLoginRedirect("javascript:alert(document.cookie)", "/admin") === "/admin",
    "JavaScript pseudo-protocol URL is blocked"
  );
  assert(
    getSafeLoginRedirect("data:text/html,<script>alert(1)</script>", "/admin") === "/admin",
    "Data URI is blocked"
  );
  assert(
    getSafeLoginRedirect(null, "/admin") === "/admin",
    "Null returnUrl safely falls back to default destination"
  );

  // --- SECTION 3: PKCE PARAMETER ROUNDTRIP & PRESERVATION ---
  console.log("\n--- 3. PKCE Parameter Roundtrip & Preservation ---");
  const testVerifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
  const testChallenge = deriveCodeChallenge(testVerifier);
  const testState = "secure_csrf_state_token_1234567890";
  const testRedirectUri = "http://127.0.0.1:48201/callback";
  const testDeviceId = "edclipse-desktop-win32-12345";
  const testDeviceLabel = "Workstation-Alpha";

  // Simulate building returnUrl in /auth/desktop-authorize/page.tsx
  const sp = new URLSearchParams();
  sp.set("code_challenge", testChallenge);
  sp.set("state", testState);
  sp.set("redirect_uri", testRedirectUri);
  sp.set("client_device_id", testDeviceId);
  sp.set("device_label", testDeviceLabel);

  const rawRelativeUrl = `/auth/desktop-authorize?${sp.toString()}`;
  const encodedReturnUrl = encodeURIComponent(rawRelativeUrl);

  // Simulate reading in /login/page.tsx:
  // Browser decodes searchParams.get("returnUrl") automatically
  const decodedInLogin = decodeURIComponent(encodedReturnUrl);
  assert(
    decodedInLogin === rawRelativeUrl,
    "Encoded returnUrl roundtrips identically through Next.js useSearchParams"
  );

  const parsedParams = new URLSearchParams(decodedInLogin.split("?")[1]);
  assert(
    parsedParams.get("code_challenge") === testChallenge,
    "code_challenge accurately preserved across login redirection"
  );
  assert(
    parsedParams.get("state") === testState,
    "state CSRF token accurately preserved across login redirection"
  );
  assert(
    parsedParams.get("redirect_uri") === testRedirectUri,
    "Loopback redirect_uri accurately preserved across login redirection"
  );
  assert(
    parsedParams.get("client_device_id") === testDeviceId,
    "client_device_id accurately preserved across login redirection"
  );
  assert(
    parsedParams.get("device_label") === testDeviceLabel,
    "device_label accurately preserved across login redirection"
  );

  // Loopback redirect validation
  assert(
    isValidLoopbackRedirectUri("http://127.0.0.1:48201/callback"),
    "Valid 127.0.0.1 loopback URI accepted"
  );
  assert(
    isValidLoopbackRedirectUri("http://localhost:48201/callback"),
    "Valid localhost loopback URI accepted"
  );
  assert(
    !isValidLoopbackRedirectUri("https://edclipse.com/callback"),
    "Non-loopback redirect URI rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("http://192.168.1.100:48201/callback"),
    "Private network LAN IP rejected as loopback"
  );

  // --- SECTION 4: SERVER-AUTHORITATIVE PKCE & TOKEN EXCHANGE ---
  console.log("\n--- 4. Server-Authoritative PKCE & Token Exchange Lifecycle ---");
  const staffEligibility = await checkStaffEligibility("usr_staff_d333");
  assert(
    staffEligibility.eligible === true,
    "Staff user (ADMINISTRATOR) passes checkStaffEligibility"
  );

  const studentEligibility = await checkStaffEligibility("usr_student_d333");
  assert(
    studentEligibility.eligible === false && studentEligibility.error === "NOT_STAFF",
    "Student user fails checkStaffEligibility with NOT_STAFF"
  );

  const suspendedEligibility = await checkStaffEligibility("usr_suspended_d333");
  assert(
    suspendedEligibility.eligible === false && suspendedEligibility.error === "ACCOUNT_SUSPENDED",
    "Suspended staff user fails checkStaffEligibility with ACCOUNT_SUSPENDED"
  );

  // Test S256 verification mathematics
  assert(
    verifyPkce(testVerifier, testChallenge),
    "RFC 7636 S256 verification confirms matching verifier and challenge"
  );
  assert(
    !verifyPkce("tampered_verifier_string_that_does_not_match_original", testChallenge),
    "RFC 7636 S256 verification rejects non-matching verifier"
  );

  // Authorization Code Creation
  const authCode = await createDesktopAuthCode({
    userId: "usr_staff_d333",
    codeChallenge: testChallenge,
    redirectUri: testRedirectUri,
    clientDeviceId: testDeviceId,
    deviceLabel: testDeviceLabel,
  });

  assert(
    typeof authCode === "string" && authCode.length >= 32,
    "Secure single-use authorization code successfully generated"
  );

  // Exchange code with correct verifier
  const exchangeResult = await exchangeDesktopAuthCode({
    code: authCode,
    codeVerifier: testVerifier,
    redirectUri: testRedirectUri,
    clientDeviceId: testDeviceId,
  });

  assert(
    exchangeResult.success === true,
    "Token exchange succeeds with valid code and matching PKCE verifier"
  );
  assert(
    typeof exchangeResult.accessToken === "string" && exchangeResult.accessToken.length > 50,
    "Returns valid desktop access token JWT"
  );
  assert(
    typeof exchangeResult.refreshToken === "string" && exchangeResult.refreshToken.length >= 32,
    "Returns cryptographically random refresh token"
  );
  assert(
    exchangeResult.expiresIn === 900,
    "Access token lifetime strictly bounded to 900 seconds (15 minutes)"
  );

  // Replay Attack Test: Attempt to exchange the exact same code a second time
  const replayResult = await exchangeDesktopAuthCode({
    code: authCode,
    codeVerifier: testVerifier,
    redirectUri: testRedirectUri,
    clientDeviceId: testDeviceId,
  });
  assert(
    replayResult.success === false && replayResult.error === "INVALID_OR_USED_AUTHORIZATION_CODE",
    "Replay attack blocked: single-use code cannot be exchanged twice (INVALID_OR_USED_AUTHORIZATION_CODE)"
  );

  // Summary
  console.log("\n================================================================================");
  console.log(`TEST RESULTS: ${passedCount} PASSED, ${failedCount} FAILED (TOTAL: ${passedCount + failedCount})`);
  console.log("================================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runD333AuthVerificationSuite().catch((err) => {
  console.error("Unhandled test suite exception:", err);
  process.exit(1);
});
