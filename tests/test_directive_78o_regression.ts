import { NextRequest } from "next/server";
import { middleware } from "../src/middleware";
import * as fs from "fs";
import * as path from "path";

// Color helpers for terminal output
const PASS = "\x1b[32m[PASS]\x1b[0m";
const FAIL = "\x1b[31m[FAIL]\x1b[0m";
let totalTests = 0;
let passedTests = 0;

function assert(condition: boolean | undefined | null, desc: string, detail?: string) {
  totalTests++;
  if (Boolean(condition)) {
    passedTests++;
    console.log(`${PASS} ${desc}`);
  } else {
    console.error(`${FAIL} ${desc}`);
    if (detail) console.error(`       Details: ${detail}`);
  }
}

async function runRegressionSuite() {
  console.log("================================================================================");
  console.log("EDCLIPSE FOUNDER DIRECTIVE 78O — PHASE 1 REGRESSION TEST MATRIX");
  console.log("Governance: Master Rules 17 & 18");
  console.log("Baseline SHA: c8b77a4");
  console.log("================================================================================\n");

  // ---------------------------------------------------------------------------
  // TEST GROUP 1: PWA Manifest & Browser Metadata Authentication (Gate 2A)
  // ---------------------------------------------------------------------------
  console.log("--- TEST GROUP 1: PWA Manifest & Browser Metadata Configuration ---");
  const layoutContent = fs.readFileSync(path.resolve(__dirname, "../src/app/layout.tsx"), "utf8");
  assert(
    layoutContent.includes('crossOrigin="use-credentials"'),
    "1.1: Root layout renders <link rel=\"manifest\"> with crossOrigin=\"use-credentials\""
  );
  assert(
    !layoutContent.includes('manifest: "/site.webmanifest"'),
    "1.2: Root layout removes uncredentialed manifest property from metadata export"
  );

  const manifestPath = path.resolve(__dirname, "../public/site.webmanifest");
  assert(fs.existsSync(manifestPath), "1.3: public/site.webmanifest static asset exists on disk");
  try {
    const manifestJson = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    assert(manifestJson.name.includes("Edclipse"), "1.4: site.webmanifest contains valid Edclipse metadata JSON");
  } catch (err: any) {
    assert(false, "1.4: site.webmanifest contains valid Edclipse metadata JSON", err.message);
  }

  // ---------------------------------------------------------------------------
  // TEST GROUP 2: Next.js RSC Background Prefetch Gating (Gate 2B)
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 2: Next.js RSC Background Prefetch Gating ---");

  // 2.1: Protected route /subscribe with next-router-prefetch: 1 returns 204 No Content
  const prefetchReq = new NextRequest("https://staging.edclipse.com/subscribe?_rsc=test1234", {
    headers: { "next-router-prefetch": "1", "rsc": "1" },
  });
  const prefetchRes = await middleware(prefetchReq);
  assert(
    prefetchRes?.status === 204,
    "2.1: Protected /subscribe with next-router-prefetch: 1 returns HTTP 204 No Content",
    `Received status ${prefetchRes?.status}`
  );
  assert(
    !prefetchRes?.headers.get("location"),
    "2.2: HTTP 204 response has NO Location header (zero 307 redirect triggered)",
    `Location header was: ${prefetchRes?.headers.get("location")}`
  );

  // 2.3: Protected /faq with next-router-prefetch: 1 returns 204 No Content (no redirect loop)
  const prefetchFaqReq = new NextRequest("https://staging.edclipse.com/faq?_rsc=test1234", {
    headers: { "next-router-prefetch": "1", "rsc": "1" },
  });
  const prefetchFaqRes = await middleware(prefetchFaqReq);
  assert(
    prefetchFaqRes?.status === 204,
    "2.3: Protected /faq with next-router-prefetch: 1 returns HTTP 204 No Content",
    `Received status ${prefetchFaqRes?.status}`
  );

  // 2.4: Protected /account with next-router-prefetch: 1 returns 204 No Content
  const prefetchAccountReq = new NextRequest("https://staging.edclipse.com/account?_rsc=test1234", {
    headers: { "next-router-prefetch": "1", "rsc": "1" },
  });
  const prefetchAccountRes = await middleware(prefetchAccountReq);
  assert(
    prefetchAccountRes?.status === 204,
    "2.4: Protected /account with next-router-prefetch: 1 returns HTTP 204 No Content",
    `Received status ${prefetchAccountRes?.status}`
  );

  // 2.5: Purpose: prefetch header also returns 204 No Content
  const purposePrefetchReq = new NextRequest("https://staging.edclipse.com/rewards?_rsc=test1234", {
    headers: { "purpose": "prefetch" },
  });
  const purposePrefetchRes = await middleware(purposePrefetchReq);
  assert(
    purposePrefetchRes?.status === 204,
    "2.5: Protected /rewards with Purpose: prefetch returns HTTP 204 No Content",
    `Received status ${purposePrefetchRes?.status}`
  );

  // 2.6: Real document navigation to /subscribe STILL redirects unauthenticated users to /login
  const navReq = new NextRequest("https://staging.edclipse.com/subscribe");
  const navRes = await middleware(navReq);
  assert(
    navRes?.status === 307,
    "2.6: Real top-level document navigation to /subscribe returns HTTP 307 Temporary Redirect",
    `Received status ${navRes?.status}`
  );
  assert(
    navRes?.headers.get("location")?.includes("/login?from=%2Fsubscribe"),
    "2.7: Top-level document redirect targets /login?from=%2Fsubscribe with full return context",
    `Target was: ${navRes?.headers.get("location")}`
  );

  // 2.8: Real document navigation to /faq STILL redirects unauthenticated users to /login
  const navFaqReq = new NextRequest("https://staging.edclipse.com/faq");
  const navFaqRes = await middleware(navFaqReq);
  assert(
    navFaqRes?.status === 307 && navFaqRes?.headers.get("location")?.includes("/login?from=%2Ffaq"),
    "2.8: Real top-level document navigation to /faq returns HTTP 307 redirect to /login?from=%2Ffaq",
    `Target was: ${navFaqRes?.headers.get("location")}`
  );

  // ---------------------------------------------------------------------------
  // TEST GROUP 3: Public Whitelist & Settings Audit (Gate 2D)
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 3: Public Whitelist & API Invariants ---");

  // 3.1: Private platform invariant (Directive 79): unauthenticated visitor to / is redirected to /login
  const homeReq = new NextRequest("https://staging.edclipse.com/");
  const homeRes = await middleware(homeReq);
  assert(
    homeRes?.status === 307 && homeRes?.headers.get("location")?.includes("/login"),
    "3.1: Unauthenticated visitor to (/) redirected to /login (Directive 79 Private Platform Invariant)",
    `Status: ${homeRes?.status}, loc: ${homeRes?.headers.get("location")}`
  );

  // 3.2: Public contact page allowed
  const contactReq = new NextRequest("https://staging.edclipse.com/contact");
  const contactRes = await middleware(contactReq);
  assert(contactRes?.status === 200, "3.2: Public contact page (/contact) allowed without session");

  // 3.3: Public contact API allowed
  const contactApiReq = new NextRequest("https://staging.edclipse.com/api/contact");
  const contactApiRes = await middleware(contactApiReq);
  assert(contactApiRes?.status === 200, "3.3: Public contact API (/api/contact) allowed without session");

  // 3.4: /api/settings requires student authentication per DEC-025 invariant
  const settingsApiReq = new NextRequest("https://staging.edclipse.com/api/settings");
  const settingsApiRes = await middleware(settingsApiReq);
  assert(
    settingsApiRes?.status === 401,
    "3.4: /api/settings requires authentication (returns HTTP 401 JSON for guests per DEC-025)",
    `Status: ${settingsApiRes?.status}`
  );

  // 3.5: /api/faq requires student authentication per DEC-025 invariant
  const faqApiReq = new NextRequest("https://staging.edclipse.com/api/faq");
  const faqApiRes = await middleware(faqApiReq);
  assert(
    faqApiRes?.status === 401,
    "3.5: /api/faq requires authentication (returns HTTP 401 JSON for guests per DEC-025)",
    `Status: ${faqApiRes?.status}`
  );

  // ---------------------------------------------------------------------------
  // TEST GROUP 4: Support Widget Gating & Source Code Contracts (Gate 2C)
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 4: Support Widget & Navigation Link Contracts ---");
  const widgetContent = fs.readFileSync(path.resolve(__dirname, "../src/components/support/FloatingSupportWidget.tsx"), "utf8");
  assert(
    widgetContent.includes("const { user } = useSession();"),
    "4.1: FloatingSupportWidget extracts user from SessionContext"
  );
  assert(
    widgetContent.includes("if (!user)") && widgetContent.includes("setHasUnreadReply(false)"),
    "4.2: FloatingSupportWidget short-circuits polling when user is unauthenticated"
  );
  assert(
    widgetContent.includes("prefetch={Boolean(user)}"),
    "4.3: FloatingSupportWidget suppresses prefetching of /support for guests"
  );

  const navbarContent = fs.readFileSync(path.resolve(__dirname, "../src/components/Navbar.tsx"), "utf8");
  assert(
    navbarContent.includes('prefetch={link.href === "/subscribe" && !user ? false : undefined}'),
    "4.4: Navbar disables prefetching of /subscribe for unauthenticated guests"
  );

  const footerContent = fs.readFileSync(path.resolve(__dirname, "../src/components/Footer.tsx"), "utf8").replace(/\r\n/g, "\n");
  assert(
    footerContent.includes('href="/subscribe"\n                  prefetch={false}'),
    "4.5: Footer disables prefetching on /subscribe"
  );
  assert(
    footerContent.includes('href="/account"\n                  prefetch={false}'),
    "4.6: Footer disables prefetching on /account"
  );
  assert(
    footerContent.includes('href="/support"\n                  prefetch={false}'),
    "4.7: Footer disables prefetching on /support"
  );

  // ---------------------------------------------------------------------------
  // TEST GROUP 5: Security Enforcement on Protected Endpoints (Gate 3)
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 5: Security Enforcement on Protected Endpoints ---");

  // 5.1: Admin API blocked without session (returns HTTP 401 JSON)
  const adminApiReq = new NextRequest("https://staging.edclipse.com/api/admin/users");
  const adminApiRes = await middleware(adminApiReq);
  assert(
    adminApiRes?.status === 401,
    "5.1: Unauthenticated request to /api/admin/users returns HTTP 401 Unauthorized",
    `Status: ${adminApiRes?.status}`
  );

  // 5.2: Support API blocked without session (returns HTTP 401 JSON)
  const supportApiReq = new NextRequest("https://staging.edclipse.com/api/support");
  const supportApiRes = await middleware(supportApiReq);
  assert(
    supportApiRes?.status === 401,
    "5.2: Unauthenticated request to /api/support returns HTTP 401 Unauthorized",
    `Status: ${supportApiRes?.status}`
  );

  // 5.3: Sensitive course trial API blocked without session (4 segments: /api/courses/[slug]/trial)
  const trialApiReq = new NextRequest("https://staging.edclipse.com/api/courses/staging-course/trial");
  const trialApiRes = await middleware(trialApiReq);
  assert(
    trialApiRes?.status === 401,
    "5.3: Unauthenticated request to /api/courses/[slug]/trial returns HTTP 401 Unauthorized",
    `Status: ${trialApiRes?.status}`
  );

  // 5.4: Sensitive course enroll API blocked without session
  const enrollApiReq = new NextRequest("https://staging.edclipse.com/api/courses/staging-course/enroll");
  const enrollApiRes = await middleware(enrollApiReq);
  assert(
    enrollApiRes?.status === 401,
    "5.4: Unauthenticated request to /api/courses/[slug]/enroll returns HTTP 401 Unauthorized",
    `Status: ${enrollApiRes?.status}`
  );

  // 5.5: Sensitive course purchase API blocked without session
  const purchaseApiReq = new NextRequest("https://staging.edclipse.com/api/courses/staging-course/purchase");
  const purchaseApiRes = await middleware(purchaseApiReq);
  assert(
    purchaseApiRes?.status === 401,
    "5.5: Unauthenticated request to /api/courses/[slug]/purchase returns HTTP 401 Unauthorized",
    `Status: ${purchaseApiRes?.status}`
  );

  // 5.6: Non-GET (POST) request to course overview API blocked without session
  const postCourseApiReq = new NextRequest("https://staging.edclipse.com/api/courses/staging-course", {
    method: "POST",
  });
  const postCourseApiRes = await middleware(postCourseApiReq);
  assert(
    postCourseApiRes?.status === 401,
    "5.6: Non-GET (POST) request to /api/courses/[slug] returns HTTP 401 Unauthorized",
    `Status: ${postCourseApiRes?.status}`
  );

  // 5.7: Admin page blocked without session (redirects to /login)
  const adminPageReq = new NextRequest("https://staging.edclipse.com/admin/users");
  const adminPageRes = await middleware(adminPageReq);
  assert(
    adminPageRes?.status === 307 && adminPageRes?.headers.get("location")?.includes("/login"),
    "5.7: Unauthenticated request to /admin/users redirects to /login",
    `Status: ${adminPageRes?.status}, Location: ${adminPageRes?.headers.get("location")}`
  );

  // 5.8: Course catalog /api/courses requires authentication (Directive 79)
  const coursesApiReq = new NextRequest("https://staging.edclipse.com/api/courses");
  const coursesApiRes = await middleware(coursesApiReq);
  assert(
    coursesApiRes?.status === 401,
    "5.8: Course catalog /api/courses returns HTTP 401 for unauthenticated guests (Directive 79)",
    `Status: ${coursesApiRes?.status}`
  );

  // 5.9: Course overview GET /api/courses/[slug] requires authentication (Directive 79)
  const courseOverviewApiReq = new NextRequest("https://staging.edclipse.com/api/courses/staging-course");
  const courseOverviewApiRes = await middleware(courseOverviewApiReq);
  assert(
    courseOverviewApiRes?.status === 401,
    "5.9: Course overview GET /api/courses/[slug] returns HTTP 401 for unauthenticated guests (Directive 79)",
    `Status: ${courseOverviewApiRes?.status}`
  );

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`TOTAL TESTS: ${totalTests} | PASSED: ${passedTests} | FAILED: ${totalTests - passedTests}`);
  if (passedTests === totalTests) {
    console.log("VERDICT: 100% PASS — ALL DIRECTIVE 78O REGRESSION GATES SATISFIED");
  } else {
    console.error("VERDICT: FAILED — REGRESSION DETECTED");
    process.exit(1);
  }
  console.log("================================================================================\n");
}

runRegressionSuite().catch((err) => {
  console.error("FATAL ERROR IN TEST HARNESS:", err);
  process.exit(1);
});
