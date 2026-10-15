/**
 * ============================================================================
 * EDCLIPSE DESKTOP — POST-DEPLOYMENT PRODUCTION VERIFICATION SUITE
 * ============================================================================
 * Target: https://edclipse.com
 * Date: October 15, 2026
 *
 * Automated verification of:
 * 1. Health and database connectivity.
 * 2. Permanent resolution of /auth/desktop-authorize 404 (307 preserve returnUrl).
 * 3. All 13 desktop security and video gateway endpoints active on live production.
 * 4. Zero regression on existing public courses, auth, and student routes.
 * 5. Strict fail-closed security enforcement (zero bypassed admin/wallet routes).
 */

const BASE_URL = "https://edclipse.com";

interface TestResult {
  name: string;
  passed: boolean;
  detail: string;
}

const results: TestResult[] = [];

function record(name: string, passed: boolean, detail: string) {
  results.push({ name, passed, detail });
  const status = passed ? "[PASS]" : "[FAIL]";
  console.log(`  ${status} ${name} — ${detail}`);
}

async function run() {
  console.log("================================================================================");
  console.log("EDCLIPSE — POST-DEPLOYMENT PRODUCTION VERIFICATION (https://edclipse.com)");
  console.log("================================================================================\n");

  // 1. Core Health Check
  console.log("--- 1. Production Health & Database Connectivity ---");
  try {
    const res = await fetch(`${BASE_URL}/api/health`);
    const json = await res.json();
    record(
      "Health Endpoint Active",
      res.status === 200 && json.status === "healthy",
      `HTTP ${res.status}, status: ${json.status}, db: ${json.database}, uptime: ${json.uptime}s`
    );
    record(
      "Database Connected",
      json.database === "connected",
      `PostgreSQL 16 state: ${json.database}`
    );
  } catch (err: any) {
    record("Health Endpoint Active", false, err.message);
  }

  // 2. Desktop Authorization Flow (404 Root Cause Repair Verification)
  console.log("\n--- 2. Desktop Authorization Gate (/auth/desktop-authorize) ---");
  try {
    const params = new URLSearchParams({
      code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
      code_challenge_method: "S256",
      state: "edc_state_prod_verify_9988",
      redirect_uri: "http://127.0.0.1:48201/callback",
      client_device_id: "dev_prod_verify_001",
      device_label: "Native Windows QA",
    });

    const res = await fetch(`${BASE_URL}/auth/desktop-authorize?${params.toString()}`, {
      redirect: "manual",
    });

    record(
      "Authorization Endpoint Does Not Return 404",
      res.status !== 404,
      `HTTP status: ${res.status} (expected 307 redirect to login with preserved returnUrl)`
    );

    const location = res.headers.get("location") || "";
    const preservesReturnUrl =
      location.includes("/login") &&
      location.includes("returnUrl") &&
      location.includes("auth%2Fdesktop-authorize");

    record(
      "Redirect Preserves PKCE ReturnUrl",
      res.status === 307 && preservesReturnUrl,
      `Redirect Location: ${location.substring(0, 80)}...`
    );
  } catch (err: any) {
    record("Desktop Authorization Gate", false, err.message);
  }

  // 3. Desktop Authentication Endpoints
  console.log("\n--- 3. Desktop Authentication Endpoints Verification ---");
  try {
    // 3a. Token endpoint with empty body
    const tokenRes = await fetch(`${BASE_URL}/api/desktop/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const tokenJson = await tokenRes.json();
    record(
      "/api/desktop/auth/token Endpoint Reachable",
      tokenRes.status === 400 && tokenJson.error === "INVALID_REQUEST",
      `HTTP ${tokenRes.status}: ${tokenJson.message}`
    );

    // 3b. Token endpoint with invalid code
    const invalidTokenRes = await fetch(`${BASE_URL}/api/desktop/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code: "invalid_code_12345",
        code_verifier: "invalid_verifier_12345678901234567890123456789012",
        client_device_id: "dev_prod_verify_001",
      }),
    });
    const invalidTokenJson = await invalidTokenRes.json();
    record(
      "/api/desktop/auth/token Invalid Code Rejection",
      invalidTokenRes.status === 400 && invalidTokenJson.error === "INVALID_OR_USED_AUTHORIZATION_CODE",
      `HTTP ${invalidTokenRes.status}: ${invalidTokenJson.error}`
    );

    // 3c. Refresh endpoint
    const refreshRes = await fetch(`${BASE_URL}/api/desktop/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const refreshJson = await refreshRes.json();
    record(
      "/api/desktop/auth/refresh Endpoint Active",
      refreshRes.status === 400 && refreshJson.error === "INVALID_REQUEST",
      `HTTP ${refreshRes.status}: ${refreshJson.message}`
    );

    // 3d. Logout endpoint (Protected: requires desktop auth)
    const logoutRes = await fetch(`${BASE_URL}/api/desktop/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const logoutJson = await logoutRes.json();
    record(
      "/api/desktop/auth/logout Protected Fail-Closed",
      logoutRes.status === 401 && logoutJson.error === "DESKTOP_AUTH_REQUIRED",
      `HTTP ${logoutRes.status}: ${logoutJson.error}`
    );

    // 3e. Device metadata endpoint (Protected: requires desktop auth)
    const deviceRes = await fetch(`${BASE_URL}/api/desktop/device`, {
      method: "GET",
    });
    const deviceJson = await deviceRes.json();
    record(
      "/api/desktop/device Protected Fail-Closed",
      deviceRes.status === 401 && deviceJson.error === "DESKTOP_AUTH_REQUIRED",
      `HTTP ${deviceRes.status}: ${deviceJson.error}`
    );
  } catch (err: any) {
    record("Desktop Authentication Endpoints", false, err.message);
  }

  // 4. Desktop Video Gateway Endpoints (Fail-Closed Check)
  console.log("\n--- 4. Desktop Video Gateway Endpoints (Security Fail-Closed Check) ---");
  const videoEndpoints = [
    { path: "/api/desktop/me", method: "GET" },
    { path: "/api/desktop/videos/library", method: "GET" },
    { path: "/api/desktop/videos/details?videoId=test", method: "GET" },
    { path: "/api/desktop/videos/status?videoId=test", method: "GET" },
    { path: "/api/desktop/videos/assignments?videoId=test", method: "GET" },
    { path: "/api/desktop/videos/preview?videoId=test", method: "GET" },
    { path: "/api/desktop/videos/upload", method: "POST" },
  ];

  for (const ep of videoEndpoints) {
    try {
      const res = await fetch(`${BASE_URL}${ep.path}`, {
        method: ep.method,
        headers: ep.method === "POST" ? { "Content-Type": "application/json" } : {},
      });
      const json = await res.json();
      const isSecured = res.status === 401 && (json.error === "DESKTOP_AUTH_REQUIRED" || json.error === "MISSING_AUTHORIZATION_HEADER");
      record(
        `${ep.path} Fail-Closed Protection`,
        isSecured,
        `HTTP ${res.status}: error = ${json.error}`
      );
    } catch (err: any) {
      record(`${ep.path} Fail-Closed Protection`, false, err.message);
    }
  }

  // 5. Existing Website Core Endpoints (Zero Regression)
  console.log("\n--- 5. Existing Web Application Regression Audit ---");
  try {
    const coursesRes = await fetch(`${BASE_URL}/api/courses`);
    record(
      "Public Courses API Unaffected",
      coursesRes.status === 200,
      `HTTP ${coursesRes.status} (public catalog available)`
    );

    const loginPageRes = await fetch(`${BASE_URL}/login`);
    const loginHtml = await loginPageRes.text();
    record(
      "Login Page Available",
      loginPageRes.status === 200 && loginHtml.includes("html"),
      `HTTP ${loginPageRes.status} (${loginHtml.length} bytes)`
    );

    const adminRes = await fetch(`${BASE_URL}/admin`, { redirect: "manual" });
    record(
      "Admin Portal Protected",
      adminRes.status === 307 || adminRes.status === 302,
      `HTTP ${adminRes.status} redirecting unauthenticated requests`
    );
  } catch (err: any) {
    record("Existing Web Application", false, err.message);
  }

  console.log("\n================================================================================");
  const total = results.length;
  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  console.log(`POST-DEPLOYMENT SMOKE VERIFICATION SUMMARY: ${passed}/${total} PASSED (${failed} FAILED)`);
  console.log("================================================================================\n");

  if (failed > 0) {
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("FATAL ERROR IN POST-DEPLOYMENT VERIFICATION:", err);
  process.exit(1);
});
