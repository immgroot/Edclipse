import assert from "node:assert";
import { NextRequest } from "next/server";

async function runDirective79Suite() {
  process.env.SESSION_SECRET = "test-secret-key-that-is-at-least-32-chars-long-secure-vault";
  const { signSessionToken } = await import("../src/lib/auth-server");
  const { middleware } = await import("../src/middleware");

  async function simulate(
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

  console.log("================================================================================");
  console.log("EDCLIPSE FOUNDER DIRECTIVE 79 — PRIVATE ACADEMY ACCESS VERIFICATION SUITE");
  console.log("Governance: Master Rules 17 & 18");
  console.log("Objective: Verify complete restoration of private academy access & fail-closed gates");
  console.log("================================================================================\n");

  let passed = 0;
  let failed = 0;

  function test(name: string, ok: boolean, detail: string = "") {
    if (ok) {
      console.log(`  ✓ [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  ✗ [FAIL] ${name} ${detail}`);
      failed++;
    }
  }

  // --- GATE 1: UNAUTHENTICATED GUEST ROUTING (STRICT REDIRECTION TO /login) ---
  console.log("--- GATE 1: Unauthenticated Guest Ingress ---");
  const guestHome = await simulate("/", "GET");
  test(
    "1.1: Unauthenticated visitor to root (/) redirected to /login",
    guestHome.status === 307 && guestHome.headers.get("location")?.endsWith("/login") === true,
    `Status: ${guestHome.status}, Loc: ${guestHome.headers.get("location")}`
  );

  const guestCatalog = await simulate("/courses", "GET");
  test(
    "1.2: Unauthenticated visitor to /courses redirected to /login?from=/courses",
    guestCatalog.status === 307 && guestCatalog.headers.get("location")?.includes("/login?from=%2Fcourses") === true,
    `Status: ${guestCatalog.status}, Loc: ${guestCatalog.headers.get("location")}`
  );

  const guestCourseDetail = await simulate("/courses/foundations-of-software-security", "GET");
  test(
    "1.3: Unauthenticated visitor to /courses/[slug] redirected to /login?from=/courses/[slug]",
    guestCourseDetail.status === 307 && guestCourseDetail.headers.get("location")?.includes("/login?from=%2Fcourses%2Ffoundations-of-software-security") === true,
    `Status: ${guestCourseDetail.status}, Loc: ${guestCourseDetail.headers.get("location")}`
  );

  // --- GATE 2: UNAUTHENTICATED GUEST API DEFENSE (HTTP 401 UNAUTHORIZED) ---
  console.log("\n--- GATE 2: Unauthenticated Guest API Boundaries ---");
  const guestCoursesApi = await simulate("/api/courses", "GET");
  test(
    "2.1: Unauthenticated request to /api/courses returns HTTP 401 Unauthorized",
    guestCoursesApi.status === 401,
    `Status: ${guestCoursesApi.status}`
  );

  const guestCourseDetailApi = await simulate("/api/courses/foundations-of-software-security", "GET");
  test(
    "2.2: Unauthenticated request to /api/courses/[slug] returns HTTP 401 Unauthorized",
    guestCourseDetailApi.status === 401,
    `Status: ${guestCourseDetailApi.status}`
  );

  // --- GATE 3: UNVERIFIED APPLICANT ENFORCEMENT (STATUS: UNVERIFIED) ---
  console.log("\n--- GATE 3: Unverified Applicant Boundaries ---");
  const unverifiedToken = await signSessionToken({
    userId: "usr_unverified_1",
    email: "applicant@example.com",
    role: "STUDENT",
    status: "UNVERIFIED",
    sessionVersion: 1,
  });

  const unverifiedHome = await simulate("/", "GET", {}, unverifiedToken);
  test(
    "3.1: Unverified applicant visiting (/) redirected to /account-status",
    unverifiedHome.status === 307 && unverifiedHome.headers.get("location")?.includes("/account-status") === true,
    `Status: ${unverifiedHome.status}, Loc: ${unverifiedHome.headers.get("location")}`
  );

  const unverifiedCatalog = await simulate("/courses", "GET", {}, unverifiedToken);
  test(
    "3.2: Unverified applicant visiting /courses redirected to /account-status",
    unverifiedCatalog.status === 307 && unverifiedCatalog.headers.get("location")?.includes("/account-status") === true,
    `Status: ${unverifiedCatalog.status}, Loc: ${unverifiedCatalog.headers.get("location")}`
  );

  const unverifiedCoursesApi = await simulate("/api/courses", "GET", {}, unverifiedToken);
  test(
    "3.3: Unverified applicant calling /api/courses receives HTTP 403 Forbidden",
    unverifiedCoursesApi.status === 403,
    `Status: ${unverifiedCoursesApi.status}`
  );

  // --- GATE 4: PENDING APPLICANT ENFORCEMENT (STATUS: PENDING) ---
  console.log("\n--- GATE 4: Pending Applicant Boundaries ---");
  const pendingToken = await signSessionToken({
    userId: "usr_pending_1",
    email: "pending@example.com",
    role: "STUDENT",
    status: "PENDING",
    sessionVersion: 1,
  });

  const pendingHome = await simulate("/", "GET", {}, pendingToken);
  test(
    "4.1: Pending applicant visiting (/) redirected to /account-status",
    pendingHome.status === 307 && pendingHome.headers.get("location")?.includes("/account-status") === true,
    `Status: ${pendingHome.status}, Loc: ${pendingHome.headers.get("location")}`
  );

  const pendingCatalog = await simulate("/courses", "GET", {}, pendingToken);
  test(
    "4.2: Pending applicant visiting /courses redirected to /account-status",
    pendingCatalog.status === 307 && pendingCatalog.headers.get("location")?.includes("/account-status") === true,
    `Status: ${pendingCatalog.status}, Loc: ${pendingCatalog.headers.get("location")}`
  );

  const pendingCoursesApi = await simulate("/api/courses", "GET", {}, pendingToken);
  test(
    "4.3: Pending applicant calling /api/courses receives HTTP 403 Forbidden",
    pendingCoursesApi.status === 403,
    `Status: ${pendingCoursesApi.status}`
  );

  // --- GATE 5: SUSPENDED / REJECTED ACCOUNT ENFORCEMENT ---
  console.log("\n--- GATE 5: Suspended & Rejected Account Enforcement ---");
  const suspendedToken = await signSessionToken({
    userId: "usr_suspended_1",
    email: "suspended@example.com",
    role: "STUDENT",
    status: "SUSPENDED",
    sessionVersion: 1,
  });

  const suspendedHome = await simulate("/", "GET", {}, suspendedToken);
  test(
    "5.1: Suspended student visiting (/) redirected to /account-status",
    suspendedHome.status === 307 && suspendedHome.headers.get("location")?.includes("/account-status") === true
  );

  const suspendedCoursesApi = await simulate("/api/courses", "GET", {}, suspendedToken);
  test(
    "5.2: Suspended student calling /api/courses receives HTTP 403 Forbidden",
    suspendedCoursesApi.status === 403
  );

  const rejectedToken = await signSessionToken({
    userId: "usr_rejected_1",
    email: "rejected@example.com",
    role: "STUDENT",
    status: "REJECTED",
    sessionVersion: 1,
  });

  const rejectedHome = await simulate("/", "GET", {}, rejectedToken);
  test(
    "5.3: Rejected user visiting (/) redirected to /account-status",
    rejectedHome.status === 307 && rejectedHome.headers.get("location")?.includes("/account-status") === true
  );

  // --- GATE 6: ACTIVE MEMBER ACCESS PERMITTED ---
  console.log("\n--- GATE 6: Active Member Ingress ---");
  const activeStudentToken = await signSessionToken({
    userId: "usr_active_member",
    email: "member@example.com",
    role: "STUDENT",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const activeHome = await simulate("/", "GET", {}, activeStudentToken);
  test(
    "6.1: Active member visiting (/) permitted (HTTP 200)",
    activeHome.status === 200 && !activeHome.headers.get("location")
  );

  const activeCatalog = await simulate("/courses", "GET", {}, activeStudentToken);
  test(
    "6.2: Active member visiting /courses permitted (HTTP 200)",
    activeCatalog.status === 200 && !activeCatalog.headers.get("location")
  );

  const activeDetail = await simulate("/courses/foundations-of-software-security", "GET", {}, activeStudentToken);
  test(
    "6.3: Active member visiting /courses/[slug] permitted (HTTP 200)",
    activeDetail.status === 200 && !activeDetail.headers.get("location")
  );

  // --- GATE 7: STAFF / FOUNDER ACCESS PERMITTED ---
  console.log("\n--- GATE 7: Platform Staff Ingress ---");
  const founderToken = await signSessionToken({
    userId: "usr_founder",
    email: "founder@edclipse.com",
    role: "FOUNDER",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const founderHome = await simulate("/", "GET", {}, founderToken);
  test(
    "7.1: Founder visiting (/) permitted (HTTP 200)",
    founderHome.status === 200 && !founderHome.headers.get("location")
  );

  const founderAdmin = await simulate("/admin", "GET", {}, founderToken);
  test(
    "7.2: Founder visiting /admin permitted with admin context",
    founderAdmin.status === 200
  );

  // --- GATE 8: PUBLIC ESSENTIALS REMAIN FUNCTIONAL ---
  console.log("\n--- GATE 8: Public Essentials & Webhooks ---");
  const publicTerms = await simulate("/terms", "GET");
  test("8.1: Legal terms page (/terms) public access permitted (HTTP 200)", publicTerms.status === 200);

  const publicPrivacy = await simulate("/privacy", "GET");
  test("8.2: Privacy policy page (/privacy) public access permitted (HTTP 200)", publicPrivacy.status === 200);

  const publicContact = await simulate("/contact", "GET");
  test("8.3: Contact page (/contact) public access permitted (HTTP 200)", publicContact.status === 200);

  const healthApi = await simulate("/api/health", "GET");
  test("8.4: Health check API (/api/health) public access permitted (HTTP 200)", healthApi.status === 200);

  const webhookNowpayments = await simulate("/api/webhooks/nowpayments", "POST");
  test("8.5: Payment webhook NOWPayments public access permitted (HTTP 200)", webhookNowpayments.status === 200);

  const webhookSafepay = await simulate("/api/webhooks/safepay", "POST");
  test("8.6: Payment webhook Safepay public access permitted (HTTP 200)", webhookSafepay.status === 200);

  const desktopAuth = await simulate("/auth/desktop-authorize", "GET");
  test("8.7: Desktop PKCE loopback (/auth/desktop-authorize) public access permitted (HTTP 200)", desktopAuth.status === 200);

  console.log("\n================================================================================");
  console.log(`TOTAL TESTS: ${passed + failed} | PASSED: ${passed} | FAILED: ${failed}`);
  console.log(`VERDICT: ${failed === 0 ? "100% PASS — FOUNDER DIRECTIVE 79 VERIFIED" : "FAILED"}`);
  console.log("================================================================================\n");

  if (failed > 0) process.exit(1);
}

runDirective79Suite().catch((err) => {
  console.error("FATAL ERROR IN DIRECTIVE 79 TEST SUITE:", err);
  process.exit(1);
});
