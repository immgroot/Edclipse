async function run() {
  const baseUrl = process.argv[2] || "https://edclipse.com";
  const sessionCookie = process.argv[3] || "";
  console.log(`[AUTHENTICATED APP SMOKE TEST] Target: ${baseUrl}`);
  console.log(
    `Session Mode: ${
      sessionCookie
        ? "AUTHENTICATED (Cookie Provided)"
        : "SECURITY GUARD AUDIT (Unauthenticated Guard Verification)"
    }`
  );

  let allPassed = true;

  // 1. Session Status Endpoint (/api/auth/session-status)
  const res1 = await fetch(`${baseUrl}/api/auth/session-status`, {
    headers: sessionCookie ? { Cookie: sessionCookie } : {},
  });
  console.log(`1. GET /api/auth/session-status -> Status: ${res1.status}`);
  if (res1.status === 200) {
    try {
      const json1 = await res1.json();
      console.log(
        `   Session State: ${
          json1.authenticated
            ? "AUTHENTICATED (User Active)"
            : "UNAUTHENTICATED (Correct Security Baseline)"
        }`
      );
    } catch {
      allPassed = false;
      console.error("   FAIL: Invalid JSON");
    }
  } else {
    allPassed = false;
    console.error("   FAIL: Status", res1.status);
  }

  // 2. Auth Guard Profile Endpoint (/api/auth/me)
  const res2 = await fetch(`${baseUrl}/api/auth/me`, {
    headers: sessionCookie ? { Cookie: sessionCookie } : {},
  });
  console.log(`2. GET /api/auth/me -> Status: ${res2.status}`);
  if (sessionCookie) {
    if (res2.status === 200) {
      console.log("   Authenticated Profile Resolved Successfully (HTTP 200)");
    } else {
      allPassed = false;
      console.error("   FAIL: Authenticated session rejected:", await res2.text());
    }
  } else {
    if (res2.status === 401) {
      console.log("   Unauthenticated Guard Enforced Correctly (HTTP 401 UNAUTHORIZED)");
    } else {
      allPassed = false;
      console.error("   FAIL: Expected 401 for unauthenticated request, got:", res2.status);
    }
  }

  // 3. Protected Tier Route Guard (/api/membership/tiers)
  const res3 = await fetch(`${baseUrl}/api/membership/tiers`, {
    headers: sessionCookie ? { Cookie: sessionCookie } : {},
  });
  console.log(`3. GET /api/membership/tiers -> Status: ${res3.status}`);
  if (sessionCookie) {
    if (res3.status === 200) {
      console.log("   Tiers Catalog Loaded Successfully under active session (HTTP 200)");
    } else {
      allPassed = false;
      console.error("   FAIL: Expected 200, got:", res3.status);
    }
  } else {
    if (res3.status === 401) {
      console.log("   Protected Tier Endpoint Guard Enforced Correctly (HTTP 401 UNAUTHORIZED)");
    } else {
      allPassed = false;
      console.error("   FAIL: Expected 401, got:", res3.status);
    }
  }

  // 4. Guest & Active Storefront Course Catalog (/api/courses)
  // Storefront Modernization (DEC-025): Guests browse published courses with regional pricing (HTTP 200)
  const res4 = await fetch(`${baseUrl}/api/courses`, {
    headers: sessionCookie ? { Cookie: sessionCookie } : {},
  });
  console.log(`4. GET /api/courses -> Status: ${res4.status}`);
  if (res4.status === 200) {
    try {
      const json4 = await res4.json();
      const count = json4.courses ? json4.courses.length : 0;
      console.log(`   Courses Catalog Loaded Successfully (HTTP 200, published count: ${count})`);
    } catch {
      allPassed = false;
      console.error("   FAIL: Invalid JSON in /api/courses");
    }
  } else {
    allPassed = false;
    console.error("   FAIL: Expected 200 for course catalog, got:", res4.status);
  }

  if (allPassed) {
    console.log("\n[VERDICT] ALL APP SECURITY & GUARD CHECKS PASSED (100% NON-DESTRUCTIVE)");
  } else {
    console.error("\n[VERDICT] ONE OR MORE APP SECURITY CHECKS FAILED");
    process.exit(1);
  }
}

run().catch((err) => {
  console.error("App test failed:", err.message);
  process.exit(1);
});
