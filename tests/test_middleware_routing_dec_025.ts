import assert from "node:assert";
import { NextRequest } from "next/server";

async function testMiddlewareRouting() {
  process.env.SESSION_SECRET = "test-secret-key-that-is-at-least-32-chars-long-secure-vault";
  const { signSessionToken } = await import("../src/lib/auth-server");
  const { middleware } = await import("../src/middleware");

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

  console.log("=======================================================");
  console.log("MIDDLEWARE & ENTITLEMENT REGRESSION SUITE (DEC-025)");
  console.log("=======================================================\n");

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

  // 1. Anonymous public legal and contact pages (Directive 79)
  const publicStorefrontPages = [
    "/terms",
    "/privacy",
    "/copyright",
    "/contact",
  ];
  for (const page of publicStorefrontPages) {
    const res = await simulateMiddleware(page, "GET");
    test(`Anonymous public access permitted to legal/contact page ${page}`, res.status === 200 && !res.headers.get("location"));
  }

  // 2. Unauthenticated access to payment webhooks (Priority 1)
  const webhooks = ["/api/webhooks/nowpayments", "/api/webhooks/safepay"];
  for (const wh of webhooks) {
    const res = await simulateMiddleware(wh, "POST");
    test(`Unauthenticated payment webhook access permitted to ${wh}`, res.status === 200 && !res.headers.get("location"));
  }

  // 3. Unauthenticated guest access to gated academy pages (Directive 79 Private Academy Invariant)
  const gatedPages = ["/", "/courses", "/courses/foundations-of-software-security", "/subscribe", "/faq", "/wallet", "/admin", "/account", "/my-learning"];
  for (const page of gatedPages) {
    const res = await simulateMiddleware(page, "GET");
    const loc = res.headers.get("location") || "";
    test(
      `Guest access strictly redirected to /login from ${page}`,
      res.status === 307 && loc.includes("/login") && (page === "/" ? true : loc.includes(encodeURIComponent(page))),
      `status=${res.status}, loc=${loc}`
    );
  }

  // 4. Public platform utility APIs
  const publicApis = [
    "/api/health",
    "/api/contact",
    "/api/admin/owner-claim/status",
    "/api/desktop/capabilities",
  ];
  for (const api of publicApis) {
    const res = await simulateMiddleware(api, "GET");
    test(`Guest access permitted to public API ${api}`, res.status === 200 && !res.headers.get("location"));
  }

  // 5. Protected course catalog, sub-routes & APIs (require authentication -> 401)
  const protectedApis = [
    { path: "/api/courses", method: "GET" },
    { path: "/api/courses/foundations-of-software-security", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/enroll", method: "POST" },
    { path: "/api/courses/foundations-of-software-security/enroll", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/purchase", method: "POST" },
    { path: "/api/courses/foundations-of-software-security/purchase", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/trial", method: "POST" },
    { path: "/api/courses/foundations-of-software-security/trial", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/reviews", method: "POST" },
    { path: "/api/courses/foundations-of-software-security/reviews", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/manage", method: "GET" },
    { path: "/api/courses/foundations-of-software-security/admin-edit", method: "GET" },
    { path: "/api/wallet", method: "GET" },
    { path: "/api/wallet/topup", method: "POST" },
    { path: "/api/checkout/create-attempt", method: "POST" },
    { path: "/api/checkout/create-order", method: "POST" },
    { path: "/api/faq", method: "GET" },
    { path: "/api/settings", method: "GET" },
    { path: "/api/membership-comparison", method: "GET" },
    { path: "/api/membership/tiers", method: "GET" },
  ];
  for (const { path: api, method } of protectedApis) {
    const res = await simulateMiddleware(api, method);
    test(`Guest blocked with 401 on protected API ${method} ${api}`, res.status === 401, `status=${res.status}`);
  }

  // 6. Suspended student restrictions
  const suspendedToken = await signSessionToken({
    userId: "usr_suspended",
    email: "suspended@example.com",
    role: "STUDENT",
    status: "SUSPENDED",
    sessionVersion: 1,
  });

  const suspCoursesRes = await simulateMiddleware("/courses", "GET", {}, suspendedToken);
  test(
    "Suspended student visiting /courses redirected to /account-status",
    suspCoursesRes.status === 307 && (suspCoursesRes.headers.get("location") || "").includes("/account-status"),
    `status=${suspCoursesRes.status}, loc=${suspCoursesRes.headers.get("location")}`
  );

  const suspApiRes = await simulateMiddleware("/api/courses", "GET", {}, suspendedToken);
  test("Suspended student calling /api/courses receives 403 Forbidden", suspApiRes.status === 403, `status=${suspApiRes.status}`);

  // 7. Pending student restrictions
  const pendingToken = await signSessionToken({
    userId: "usr_pending",
    email: "pending@example.com",
    role: "STUDENT",
    status: "PENDING",
    sessionVersion: 1,
  });

  const pendCoursesRes = await simulateMiddleware("/courses", "GET", {}, pendingToken);
  test(
    "Pending student visiting /courses redirected to /account-status",
    pendCoursesRes.status === 307 && (pendCoursesRes.headers.get("location") || "").includes("/account-status")
  );

  const pendApiRes = await simulateMiddleware("/api/courses", "GET", {}, pendingToken);
  test("Pending student calling /api/courses receives 403 Forbidden", pendApiRes.status === 403);

  // 8. Account status routes accessibility
  const accountStatusGuestRes = await simulateMiddleware("/account-status", "GET");
  test("Guest access allowed to /account-status", accountStatusGuestRes.status === 200);

  const accountStatusSuspRes = await simulateMiddleware("/account-status", "GET", {}, suspendedToken);
  test("Suspended student access allowed to /account-status", accountStatusSuspRes.status === 200);

  // 9. Staff and Admin access routing
  const staffToken = await signSessionToken({
    userId: "usr_staff",
    email: "staff@example.com",
    role: "ADMIN",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const staffAdminRes = await simulateMiddleware("/admin", "GET", {}, staffToken);
  test(
    "Staff admin access permitted to /admin with x-admin-pathname header",
    staffAdminRes.status === 200 && staffAdminRes.headers.get("x-middleware-rewrite") === null
  );

  const staffApiAdminRes = await simulateMiddleware("/api/admin/users", "GET", {}, staffToken);
  test("Staff admin access permitted to /api/admin/*", staffApiAdminRes.status === 200);

  // 10. Student session attempting /admin redirected to /
  const activeStudentToken = await signSessionToken({
    userId: "usr_active_student",
    email: "student@example.com",
    role: "STUDENT",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const studentAdminRes = await simulateMiddleware("/admin", "GET", {}, activeStudentToken);
  test(
    "Student session attempting /admin redirected to /",
    studentAdminRes.status === 307 && Boolean(studentAdminRes.headers.get("location")?.endsWith("/"))
  );

  const studentHomeRes = await simulateMiddleware("/", "GET", {}, activeStudentToken);
  test("Active student access permitted to /", studentHomeRes.status === 200 && !studentHomeRes.headers.get("location"));

  const studentCoursesRes = await simulateMiddleware("/courses", "GET", {}, activeStudentToken);
  test("Active student access permitted to /courses", studentCoursesRes.status === 200 && !studentCoursesRes.headers.get("location"));

  console.log("\n=======================================================");
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
}

testMiddlewareRouting().catch(console.error);
