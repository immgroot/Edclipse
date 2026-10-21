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
  console.log("MIDDLEWARE ROUTING VERIFICATION (DEC-025 & SECURITY)");
  console.log("=======================================================\n");

  let passed = 0;
  let failed = 0;

  function test(name: string, ok: boolean, detail: string = "") {
    if (ok) {
      console.log(`  [PASS] ${name}`);
      passed++;
    } else {
      console.error(`  [FAIL] ${name} ${detail}`);
      failed++;
    }
  }

  // 1. Unauthenticated guest access to public storefront
  const publicStorefrontPages = ["/", "/courses", "/courses/foundations-of-software-security", "/terms", "/privacy"];
  for (const page of publicStorefrontPages) {
    const res = await simulateMiddleware(page, "GET");
    test(`Guest access permitted to ${page}`, res.status === 200 && !res.headers.get("location"));
  }

  // 2. Unauthenticated guest access to gated pages
  const gatedPages = ["/subscribe", "/faq", "/wallet", "/admin", "/account"];
  for (const page of gatedPages) {
    const res = await simulateMiddleware(page, "GET");
    const loc = res.headers.get("location") || "";
    test(
      `Guest access strictly redirected to /login from ${page}`,
      res.status === 307 && loc.includes("/login") && (page === "/" ? true : loc.includes(encodeURIComponent(page))),
      `status=${res.status}, loc=${loc}`
    );
  }

  // 3. Unauthenticated guest access to public APIs
  const publicApis = ["/api/health", "/api/contact", "/api/courses", "/api/courses/foundations-of-software-security"];
  for (const api of publicApis) {
    const res = await simulateMiddleware(api, "GET");
    test(`Guest access permitted to API ${api}`, res.status === 200 && !res.headers.get("location"));
  }

  // 4. Unauthenticated guest access to protected APIs
  const protectedApis = [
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
    { path: "/api/faq", method: "GET" },
    { path: "/api/settings", method: "GET" },
    { path: "/api/membership-comparison", method: "GET" },
    { path: "/api/membership/tiers", method: "GET" },
  ];
  for (const { path: api, method } of protectedApis) {
    const res = await simulateMiddleware(api, method);
    test(`Guest blocked with 401 on protected API ${method} ${api}`, res.status === 401, `status=${res.status}`);
  }

  // 5. Suspended student session
  const suspendedToken = await signSessionToken({
    userId: "usr_suspended",
    email: "suspended@example.com",
    role: "STUDENT",
    status: "SUSPENDED",
    sessionVersion: 1,
  });

  const suspCoursesRes = await simulateMiddleware("/courses", "GET", {}, suspendedToken);
  test(
    "Suspended student visiting /courses is redirected to /account-status",
    suspCoursesRes.status === 307 && (suspCoursesRes.headers.get("location") || "").includes("/account-status"),
    `status=${suspCoursesRes.status}, loc=${suspCoursesRes.headers.get("location")}`
  );

  const suspApiRes = await simulateMiddleware("/api/courses", "GET", {}, suspendedToken);
  test("Suspended student calling /api/courses receives 403 Forbidden", suspApiRes.status === 403, `status=${suspApiRes.status}`);

  // 6. Active student session
  const activeToken = await signSessionToken({
    userId: "usr_active",
    email: "active@example.com",
    role: "STUDENT",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const actCoursesRes = await simulateMiddleware("/courses", "GET", {}, activeToken);
  test("Active student access permitted to /courses", actCoursesRes.status === 200 && !actCoursesRes.headers.get("location"));

  const actHomeRes = await simulateMiddleware("/", "GET", {}, activeToken);
  test("Active student access permitted to /", actHomeRes.status === 200 && !actHomeRes.headers.get("location"));

  const actAdminRes = await simulateMiddleware("/admin", "GET", {}, activeToken);
  test("Active student visiting /admin redirected to /", actAdminRes.status === 307 && Boolean(actAdminRes.headers.get("location")?.endsWith("/")));

  console.log("\n=======================================================");
  console.log(`TOTAL PASSED: ${passed}`);
  console.log(`TOTAL FAILED: ${failed}`);
  console.log("=======================================================\n");

  if (failed > 0) process.exit(1);
}

testMiddlewareRouting().catch(console.error);
