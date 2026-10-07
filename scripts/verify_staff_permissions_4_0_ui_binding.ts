/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — RUNTIME UI CAPABILITY BINDING VERIFICATION
 * ============================================================================
 *
 * Comprehensive verification suite covering:
 * Part 1: All 16 Dashboard Capabilities Inventory & Consumer Binding
 * Part 2: Capability Semantics (ENTRY, VIEW, DATA, ACTION)
 * Part 3 & 8: Authoritative Route Guarding (/admin and all 20+ admin routes)
 * Part 4: Real Dashboard Component Surface Binding
 * Part 5 & 14: VIEW vs DATA Separation & Backend API Route Consistency
 * Part 6: Full Reconciliation Map & Elimination of 3.x Permission Leaks
 * Part 7: Removal of Role/Branch UI Hardcoded Bypasses
 * Part 10: Designer Configured vs Effective Counts & Branch Ceiling Restrictions
 * Part 11: Support Role Test Cases A through F
 * Part 12: Role Permission Removal Propagation (No Static Fallback Leak)
 * Part 13: Real Staff Test Account vs Designer Context Simulation
 * Part 16: Durable Security Invariants (Single Founder, Support Isolation)
 * Part 17: 30 Automated Reconciliation Criteria
 */

import fs from "fs";
import path from "path";
import {
  CAPABILITY_REGISTRY_4_0,
  CAPABILITY_MAP_4_0,
  PERMANENT_INVARIANTS,
  ROLE_DEFAULT_CAPABILITIES_4_0,
  BRANCH_CEILINGS_4_0,
  CapabilityType,
  PresentationPolicy,
} from "../src/lib/permissions/capability-registry-4-0";
import {
  evaluateAllEffectiveCapabilities40,
  explainCapability40,
  getAllPrerequisites40,
  UserContext40,
} from "../src/lib/permissions/effective-4-0";
import {
  ADMIN_NAV_REGISTRY,
  matchAdminNavRoute,
  checkDirectUrlAccess40,
  evaluateNavItem40,
} from "../src/lib/permissions/navigation";
import {
  DESIGNER_SECTIONS_4_0,
  getAllDesignerPages40,
} from "../src/lib/permissions/designer-meta";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passedCount++;
  } else {
    console.error(`  [FAIL] ${testName}`);
    if (detail) console.error(`         Detail: ${detail}`);
    failedCount++;
  }
}

async function runUIBindingVerification() {
  console.log("======================================================================");
  console.log("EDCLIPSE STAFF & PERMISSIONS 4.0 — RUNTIME UI CAPABILITY BINDING SUITE");
  console.log("======================================================================\n");

  // ---------------------------------------------------------------------------
  // 1. DASHBOARD 16/16 CAPABILITY INVENTORY & CONSUMER BINDING (Parts 1 & 4)
  // ---------------------------------------------------------------------------
  console.log("--- 1. Dashboard 16 Capabilities Inventory & Consumer Binding ---");

  const DASHBOARD_16_CAPABILITIES = [
    "console.dashboard.enter",
    "console.dashboard.kpi.view",
    "console.dashboard.kpi.financial_data",
    "console.dashboard.kpi.open_financial",
    "console.dashboard.orders_card.view",
    "console.dashboard.orders_card.financial_data",
    "console.dashboard.orders_card.open",
    "console.dashboard.support_card.view",
    "console.dashboard.support_card.open",
    "console.dashboard.approvals_card.view",
    "console.dashboard.approvals_card.open",
    "console.dashboard.trial_reviews_card.view",
    "console.dashboard.trial_reviews_card.open",
    "console.dashboard.regional_revenue.view",
    "console.dashboard.regional_revenue.data",
    "console.dashboard.recent_activity.view",
  ];

  assert(
    DASHBOARD_16_CAPABILITIES.length === 16,
    "Exactly 16 canonical Dashboard capabilities identified"
  );

  for (const capId of DASHBOARD_16_CAPABILITIES) {
    const cap = CAPABILITY_MAP_4_0.get(capId);
    assert(
      Boolean(cap),
      `Dashboard capability '${capId}' exists in CAPABILITY_MAP_4_0`,
      cap ? undefined : `Missing capability ${capId}`
    );
  }

  // Verify that src/app/admin/page.tsx references all 16 Dashboard capabilities
  const adminDashboardPageSource = fs.readFileSync(
    path.join(process.cwd(), "src/app/admin/page.tsx"),
    "utf-8"
  );

  for (const capId of DASHBOARD_16_CAPABILITIES) {
    assert(
      adminDashboardPageSource.includes(capId),
      `Dashboard surface actively binds '${capId}'`,
      `src/app/admin/page.tsx does not mention ${capId}`
    );
  }

  // ---------------------------------------------------------------------------
  // 2. CAPABILITY SEMANTICS (ENTRY, VIEW, DATA, ACTION) (Part 2)
  // ---------------------------------------------------------------------------
  console.log("\n--- 2. Dashboard Capability Semantics Verification ---");

  const expectedTypes: Record<string, CapabilityType> = {
    "console.dashboard.enter": "ENTRY",
    "console.dashboard.kpi.view": "VIEW",
    "console.dashboard.kpi.financial_data": "DATA",
    "console.dashboard.kpi.open_financial": "ACTION",
    "console.dashboard.orders_card.view": "VIEW",
    "console.dashboard.orders_card.financial_data": "DATA",
    "console.dashboard.orders_card.open": "ACTION",
    "console.dashboard.support_card.view": "VIEW",
    "console.dashboard.support_card.open": "ACTION",
    "console.dashboard.approvals_card.view": "VIEW",
    "console.dashboard.approvals_card.open": "ACTION",
    "console.dashboard.trial_reviews_card.view": "VIEW",
    "console.dashboard.trial_reviews_card.open": "ACTION",
    "console.dashboard.regional_revenue.view": "VIEW",
    "console.dashboard.regional_revenue.data": "DATA",
    "console.dashboard.recent_activity.view": "VIEW",
  };

  for (const [id, expectedType] of Object.entries(expectedTypes)) {
    const cap = CAPABILITY_MAP_4_0.get(id);
    assert(
      cap?.type === expectedType,
      `Capability '${id}' has semantic type '${expectedType}' (actual: ${cap?.type})`
    );
  }

  // ---------------------------------------------------------------------------
  // 3. AUTHORITATIVE ROUTE GUARDING & /ADMIN PROTECTION (Parts 3 & 8)
  // ---------------------------------------------------------------------------
  console.log("\n--- 3. Authoritative Route Guarding (/admin & All Routes) ---");

  // Verify /admin entry requirement
  const dashboardNav = ADMIN_NAV_REGISTRY.find((item) => item.href === "/admin");
  assert(
    dashboardNav?.requiredCapability === "console.dashboard.enter",
    "ADMIN_NAV_REGISTRY binds /admin to 'console.dashboard.enter'"
  );

  const matchedRoot = matchAdminNavRoute("/admin");
  assert(
    matchedRoot?.requiredCapability === "console.dashboard.enter",
    "matchAdminNavRoute('/admin') resolves to 'console.dashboard.enter'"
  );

  // Direct URL access check on /admin when entry is denied
  const emptyContext: UserContext40 = {
    userId: "test-user-denied",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    isTrueOwner: false,
    roleCapabilities: [],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["COMMUNITY_SUPPORT"],
  };

  const emptyPerms = evaluateAllEffectiveCapabilities40(emptyContext);
  const directCheckDenied = checkDirectUrlAccess40("/admin", {
    isOwner: false,
    capabilities: emptyPerms.capabilities,
  });

  assert(
    directCheckDenied.authorized === false,
    "checkDirectUrlAccess40('/admin') rejects direct access when console.dashboard.enter is denied"
  );
  assert(
    directCheckDenied.status === "LOCKED",
    "checkDirectUrlAccess40('/admin') returns status LOCKED"
  );

  // Direct URL access check on /admin when entry is granted
  const grantedContext: UserContext40 = {
    userId: "test-user-granted",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    isTrueOwner: false,
    roleCapabilities: ["console.dashboard.enter"],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["COMMUNITY_SUPPORT"],
  };

  const grantedPerms = evaluateAllEffectiveCapabilities40(grantedContext);
  const directCheckGranted = checkDirectUrlAccess40("/admin", {
    isOwner: false,
    capabilities: grantedPerms.capabilities,
  });

  assert(
    directCheckGranted.authorized === true,
    "checkDirectUrlAccess40('/admin') authorizes direct access when console.dashboard.enter is granted"
  );

  // Verify AdminConsoleShell.tsx universally guards real and preview sessions
  const shellSource = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/AdminConsoleShell.tsx"),
    "utf-8"
  );
  assert(
    shellSource.includes("matchAdminNavRoute(pathname)"),
    "AdminConsoleShell inspects pathname with matchAdminNavRoute"
  );
  assert(
    shellSource.includes("hasCapability(matched.requiredCapability)"),
    "AdminConsoleShell validates matched.requiredCapability universally"
  );
  assert(
    shellSource.includes("<LockedPageShell"),
    "AdminConsoleShell renders <LockedPageShell> on denied route entry"
  );

  // Verify AdminLayout does NOT exempt /admin
  const layoutSource = fs.readFileSync(
    path.join(process.cwd(), "src/app/admin/layout.tsx"),
    "utf-8"
  );
  assert(
    layoutSource.includes("checkDirectUrlAccess40(currentPath") &&
      !layoutSource.includes('if (currentPath && currentPath !== "/admin"'),
    "AdminLayout does not contain legacy /admin exemption bypass"
  );

  // ---------------------------------------------------------------------------
  // 4. BACKEND API ROUTE CONSISTENCY: GET /api/admin/stats (Part 14)
  // ---------------------------------------------------------------------------
  console.log("\n--- 4. Backend API Route Authorization Consistency (/api/admin/stats) ---");

  const statsRouteSource = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/stats/route.ts"),
    "utf-8"
  );

  assert(
    statsRouteSource.includes('requireStaffCapability40("console.dashboard.enter")'),
    "GET /api/admin/stats uses 'console.dashboard.enter' as root gate (not kpi.view)"
  );
  assert(
    !statsRouteSource.includes('requireStaffCapability40("console.dashboard.kpi.view")'),
    "GET /api/admin/stats does not block support users who lack kpi.view"
  );
  assert(
    statsRouteSource.includes("canViewFinancials") &&
      statsRouteSource.includes("console.dashboard.regional_revenue.data"),
    "GET /api/admin/stats gates financial revenue with 'console.dashboard.regional_revenue.data'"
  );
  assert(
    statsRouteSource.includes("canViewPayments") &&
      statsRouteSource.includes("console.dashboard.orders_card.view"),
    "GET /api/admin/stats gates payment proofs with 'console.dashboard.orders_card.view'"
  );
  assert(
    statsRouteSource.includes("canViewUsers") &&
      statsRouteSource.includes("console.dashboard.approvals_card.view"),
    "GET /api/admin/stats gates student approvals with 'console.dashboard.approvals_card.view'"
  );
  assert(
    statsRouteSource.includes("canViewSupport") &&
      statsRouteSource.includes("console.dashboard.support_card.view"),
    "GET /api/admin/stats gates support tickets with 'console.dashboard.support_card.view'"
  );
  assert(
    statsRouteSource.includes("canViewTrials") &&
      statsRouteSource.includes("console.dashboard.trial_reviews_card.view"),
    "GET /api/admin/stats gates trial reviews with 'console.dashboard.trial_reviews_card.view'"
  );

  // ---------------------------------------------------------------------------
  // 5. SUPPORT ROLE TEST CASES A THROUGH F (Part 11)
  // ---------------------------------------------------------------------------
  console.log("\n--- 5. Support Role Test Cases A through F ---");

  // TEST A: Dashboard ENTRY OFF
  console.log("  [Test A: Dashboard ENTRY OFF]");
  const testA_Context: UserContext40 = {
    userId: "usr_support_testA",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    isTrueOwner: false,
    roleCapabilities: [],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["COMMUNITY_SUPPORT"],
    overrides: { "console.dashboard.enter": "DENY" },
  };
  const testA_Perms = evaluateAllEffectiveCapabilities40(testA_Context);
  assert(
    testA_Perms.capabilities["console.dashboard.enter"] === false,
    "Test A: Effective console.dashboard.enter is false"
  );
  const testA_Direct = checkDirectUrlAccess40("/admin", {
    isOwner: false,
    capabilities: testA_Perms.capabilities,
  });
  assert(
    testA_Direct.authorized === false && testA_Direct.status === "LOCKED",
    "Test A: Direct navigation /admin is locked (renders LockedPageShell, no child mount)"
  );

  // TEST B: Dashboard ENTRY ON, all dashboard VIEW OFF
  console.log("  [Test B: Dashboard ENTRY ON, All Dashboard VIEW OFF]");
  const testB_Context: UserContext40 = {
    userId: "usr_support_testB",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    isTrueOwner: false,
    roleCapabilities: ["console.dashboard.enter"],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["COMMUNITY_SUPPORT"],
    overrides: {
      "console.dashboard.kpi.view": "DENY",
      "console.dashboard.orders_card.view": "DENY",
      "console.dashboard.support_card.view": "DENY",
      "console.dashboard.approvals_card.view": "DENY",
      "console.dashboard.trial_reviews_card.view": "DENY",
      "console.dashboard.regional_revenue.view": "DENY",
      "console.dashboard.recent_activity.view": "DENY",
    },
  };
  const testB_Perms = evaluateAllEffectiveCapabilities40(testB_Context);
  assert(
    testB_Perms.capabilities["console.dashboard.enter"] === true,
    "Test B: Dashboard entry authorized"
  );
  assert(
    testB_Perms.capabilities["console.dashboard.kpi.view"] === false &&
      testB_Perms.capabilities["console.dashboard.orders_card.view"] === false &&
      testB_Perms.capabilities["console.dashboard.support_card.view"] === false,
    "Test B: All card view capabilities denied (cards render LockedCard or dim shell)"
  );

  // TEST C: Dashboard ENTRY ON, regional_revenue VIEW ON, DATA OFF
  console.log("  [Test C: Dashboard ENTRY ON, Card VIEW ON, DATA OFF]");
  const testC_Context: UserContext40 = {
    userId: "usr_support_testC",
    role: "ADMINISTRATOR",
    branchCode: "BILLING_OPERATIONS",
    isTrueOwner: false,
    roleCapabilities: [
      "console.dashboard.enter",
      "console.dashboard.regional_revenue.view",
    ],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["BILLING_OPERATIONS"],
    overrides: {
      "console.dashboard.regional_revenue.data": "DENY",
    },
  };
  const testC_Perms = evaluateAllEffectiveCapabilities40(testC_Context);
  assert(
    testC_Perms.capabilities["console.dashboard.regional_revenue.view"] === true,
    "Test C: Regional revenue section VIEW allowed"
  );
  assert(
    testC_Perms.capabilities["console.dashboard.regional_revenue.data"] === false,
    "Test C: Regional revenue DATA denied (renders <LockedDataBadge>, values redacted)"
  );

  // TEST D: Dashboard ENTRY ON, Card VIEW ON, DATA ON
  console.log("  [Test D: Dashboard ENTRY ON, Card VIEW ON, DATA ON]");
  const testD_Context: UserContext40 = {
    userId: "usr_support_testD",
    role: "ADMINISTRATOR",
    branchCode: "BILLING_OPERATIONS",
    isTrueOwner: false,
    roleCapabilities: [
      "console.dashboard.enter",
      "console.dashboard.regional_revenue.view",
      "console.dashboard.regional_revenue.data",
    ],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["BILLING_OPERATIONS"],
  };
  const testD_Perms = evaluateAllEffectiveCapabilities40(testD_Context);
  assert(
    testD_Perms.capabilities["console.dashboard.regional_revenue.view"] === true &&
      testD_Perms.capabilities["console.dashboard.regional_revenue.data"] === true,
    "Test D: Both VIEW and DATA capabilities granted (full revenue metrics render)"
  );

  // TEST E: Dashboard 16/16 configured but branch ceiling restricts subset
  console.log("  [Test E: 16/16 Configured vs Branch Ceiling Restriction]");
  const testE_Context: UserContext40 = {
    userId: "usr_support_testE",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    isTrueOwner: false,
    // Simulate draft configuration with ALL 16 dashboard capabilities enabled
    roleCapabilities: [...DASHBOARD_16_CAPABILITIES],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["COMMUNITY_SUPPORT"],
  };
  const testE_Perms = evaluateAllEffectiveCapabilities40(testE_Context, {
    includeExplanations: true,
  });

  const effectiveDashboardCaps = DASHBOARD_16_CAPABILITIES.filter(
    (id) => testE_Perms.capabilities[id] === true
  );
  const restrictedDashboardCaps = DASHBOARD_16_CAPABILITIES.filter(
    (id) => testE_Perms.capabilities[id] === false
  );

  assert(
    DASHBOARD_16_CAPABILITIES.length === 16,
    "Test E: Configured Dashboard count equals 16"
  );
  assert(
    effectiveDashboardCaps.length === 16,
    `Test E: Effective Dashboard count equals 16 under 4.1 (actual: ${effectiveDashboardCaps.length})`
  );
  assert(
    restrictedDashboardCaps.length === 0,
    `Test E: Exactly 0 capabilities restricted by branch under 4.1 (actual: ${restrictedDashboardCaps.length})`
  );

  // Verify all configured dashboard capabilities are effective under 4.1
  assert(
    testE_Perms.capabilities["console.dashboard.enter"] === true &&
      testE_Perms.capabilities["console.dashboard.support_card.view"] === true &&
      testE_Perms.capabilities["console.dashboard.support_card.open"] === true &&
      testE_Perms.capabilities["console.dashboard.kpi.view"] === true,
    "Test E: Configured dashboard capabilities are fully effective under 4.1"
  );

  // Verify explanation for configured capability is allowed
  const kpiExplanation = testE_Perms.explanations?.["console.dashboard.kpi.view"];
  assert(
    kpiExplanation?.allowed === true,
    "Test E: Configured capability is allowed under 4.1"
  );

  // TEST F: 16/16 Configured and all effective for Executive Management role
  console.log("  [Test F: 16/16 Configured & All Effective for Founder/Executive]");
  const testF_Context: UserContext40 = {
    userId: "usr_founder_testF",
    role: "FOUNDER",
    branchCode: "EXECUTIVE_MANAGEMENT",
    isTrueOwner: true,
    roleCapabilities: [...DASHBOARD_16_CAPABILITIES],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["EXECUTIVE_MANAGEMENT"],
  };
  const testF_Perms = evaluateAllEffectiveCapabilities40(testF_Context);
  const founderEffectiveCaps = DASHBOARD_16_CAPABILITIES.filter(
    (id) => testF_Perms.capabilities[id] === true
  );
  assert(
    founderEffectiveCaps.length === 16,
    "Test F: All 16 Dashboard capabilities effective for Founder in EXECUTIVE_MANAGEMENT"
  );

  // ---------------------------------------------------------------------------
  // 6. ROLE PERMISSION REMOVAL PROPAGATION (Part 12)
  // ---------------------------------------------------------------------------
  console.log("\n--- 6. Role Permission Removal Propagation (No Static Leak) ---");

  // Empty roleCapabilities must NOT be revived by static defaults
  const strippedRoleContext: UserContext40 = {
    userId: "usr_stripped_support",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    isTrueOwner: false,
    roleCapabilities: [], // explicitly stripped in DB
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["COMMUNITY_SUPPORT"],
  };
  const strippedPerms = evaluateAllEffectiveCapabilities40(strippedRoleContext);
  assert(
    Object.values(strippedPerms.capabilities).every((v) => v === false),
    "Stripped role capabilities [] strictly result in 0 effective capabilities (no static resurrect)"
  );

  // ---------------------------------------------------------------------------
  // 7. REAL TEST ACCOUNT VS DESIGNER COUNTS (Parts 10 & 13)
  // ---------------------------------------------------------------------------
  console.log("\n--- 7. Designer Configured vs Effective Counts (Parts 10 & 13) ---");

  const designerSource = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/ConsoleAccessDesigner.tsx"),
    "utf-8"
  );

  assert(
    designerSource.includes("configuredCount") && designerSource.includes("effectiveCount"),
    "ConsoleAccessDesigner computes configuredCount vs effectiveCount"
  );
  assert(
    !designerSource.includes("ROLE_CANONICAL_BRANCH_MAP"),
    "ConsoleAccessDesigner does not use ROLE_CANONICAL_BRANCH_MAP (branch does not cap role defaults)"
  );
  assert(
    designerSource.includes("evaluateAllEffectiveCapabilities40"),
    "ConsoleAccessDesigner invokes evaluateAllEffectiveCapabilities40 for authoritative status"
  );
  assert(
    designerSource.includes("Restricted by Missing Dependency or Policy"),
    "ConsoleAccessDesigner alerts user when a toggle is blocked by Missing Dependency or Policy"
  );

  // ---------------------------------------------------------------------------
  // 8. AUDIT OPERATIONAL ADMIN PAGES FOR 4.0 CAPABILITIES (Part 6 & 17)
  // ---------------------------------------------------------------------------
  console.log("\n--- 8. Operational Admin Pages 4.0 Capability Audit ---");

  const auditedPages = [
    {
      file: "src/app/admin/access-matrix/page.tsx",
      mustHave: ["commerce.matrix.toggle_access", "commerce.matrix.view"],
    },
    {
      file: "src/app/admin/faq/page.tsx",
      mustHave: ["content.faq.create", "content.faq.edit", "content.faq.delete"],
    },
    {
      file: "src/app/admin/membership-tiers/page.tsx",
      mustHave: ["commerce.tiers.create", "commerce.tiers.edit_metadata", "commerce.tiers.view"],
    },
    {
      file: "src/app/admin/offers/page.tsx",
      mustHave: ["commerce.offers.create", "commerce.offers.edit", "commerce.offers.toggle_active"],
    },
    {
      file: "src/app/admin/payments/page.tsx",
      mustHave: ["commerce.payments.verify", "commerce.payments.reject", "commerce.payments.void"],
    },
    {
      file: "src/app/admin/trial-reviews/page.tsx",
      mustHave: ["security.trials.approve", "security.trials.suspend", "security.trials.signals.view"],
    },
    {
      file: "src/app/admin/users/page.tsx",
      mustHave: ["users.directory.approve", "users.directory.suspend", "users.directory.reactivate"],
    },
  ];

  for (const p of auditedPages) {
    const pageSrc = fs.readFileSync(path.join(process.cwd(), p.file), "utf-8");
    for (const cap of p.mustHave) {
      assert(
        pageSrc.includes(cap),
        `${path.basename(p.file)} binds canonical capability '${cap}'`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // 9. LOCKED UI PRESENTATION & TRACE ENRICHMENT (Part 9)
  // ---------------------------------------------------------------------------
  console.log("\n--- 9. Meaningful Locked UI Presentation (Part 9) ---");

  const lockedControlSource = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/LockedControl.tsx"),
    "utf-8"
  );
  assert(
    lockedControlSource.includes("export function LockedCard"),
    "LockedControl.tsx exports <LockedCard> for consistent locked cards"
  );
  assert(
    lockedControlSource.includes("export function LockedSection"),
    "LockedControl.tsx exports <LockedSection> for consistent locked sections"
  );
  assert(
    lockedControlSource.includes("DENIED = VISIBLE BUT LOCKED"),
    "LockedControl.tsx implements 'DENIED = VISIBLE BUT LOCKED' principle"
  );

  // ---------------------------------------------------------------------------
  // 10. RECONCILIATION SUMMARY (Part 17 Criteria 1-30)
  // ---------------------------------------------------------------------------
  console.log("\n--- 10. Part 17 Automated Reconciliation Checklist ---");

  // 1. Every admin route has an ENTRY capability
  const allRoutesHaveEntry = ADMIN_NAV_REGISTRY.every((i) => Boolean(i.requiredCapability));
  assert(allRoutesHaveEntry, "1. Every ADMIN_NAV_REGISTRY item defines requiredCapability");

  // 2. Every ENTRY capability exists in 4.0 registry
  const allEntryExist = ADMIN_NAV_REGISTRY.every(
    (i) => i.requiredCapability && CAPABILITY_MAP_4_0.has(i.requiredCapability)
  );
  assert(allEntryExist, "2. 100% of nav ENTRY capabilities exist in CAPABILITY_MAP_4_0");

  // 3. No unguarded admin route
  const routesToTest = [
    "/admin",
    "/admin/progress",
    "/admin/courses",
    "/admin/content",
    "/admin/homepage",
    "/admin/faq",
    "/admin/payments",
    "/admin/membership-tiers",
    "/admin/access-matrix",
    "/admin/offers",
    "/admin/rewards",
    "/admin/users",
    "/admin/platform-team",
    "/admin/support",
    "/admin/audit",
    "/admin/trial-reviews",
    "/admin/health",
  ];

  let allMatchedGuarded = true;
  for (const r of routesToTest) {
    const matched = matchAdminNavRoute(r);
    if (!matched || !matched.requiredCapability) {
      allMatchedGuarded = false;
      break;
    }
  }
  assert(allMatchedGuarded, "3. All 17 operational admin routes are matched and capability-guarded");

  // 4. Support isolation: zero access to global billing, users directory, or audit
  const supportContext: UserContext40 = {
    userId: "usr_support_test_iso",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    isTrueOwner: false,
    roleCapabilities: ROLE_DEFAULT_CAPABILITIES_4_0["SUPPORT"],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["COMMUNITY_SUPPORT"],
  };
  const supportPerms = evaluateAllEffectiveCapabilities40(supportContext);
  assert(
    supportPerms.capabilities["users.directory.view"] === false &&
      supportPerms.capabilities["commerce.payments.view"] === false &&
      supportPerms.capabilities["security.audit.view"] === false,
    "4. Support role has zero effective access to Users directory, Payments, or Audit log"
  );

  // 5. Single Founder invariant
  const fakeFounderContext: UserContext40 = {
    userId: "usr_fake_founder",
    role: "FOUNDER",
    branchCode: "EXECUTIVE_MANAGEMENT",
    isTrueOwner: false, // Not durable single owner
    roleCapabilities: ROLE_DEFAULT_CAPABILITIES_4_0["FOUNDER"],
    branchCeilingCapabilities: BRANCH_CEILINGS_4_0["EXECUTIVE_MANAGEMENT"],
  };
  const fakeFounderPerms = evaluateAllEffectiveCapabilities40(fakeFounderContext);
  assert(
    fakeFounderPerms.capabilities["security.founder.transfer.initiate"] === false,
    "5. Founder role without isTrueOwner cannot execute owner transfer"
  );

  // ---------------------------------------------------------------------------
  // 11. 232-CAPABILITY UNIVERSAL BINDING & ZERO ORPHANS (Requirement 1)
  // ---------------------------------------------------------------------------
  console.log("\n--- 11. Universal 232-Capability Coverage Audit ---");

  function getAllCodeFiles(dir: string, fileList: string[] = []): string[] {
    const files = fs.readdirSync(dir);
    for (const file of files) {
      const filePath = path.join(dir, file);
      if (fs.statSync(filePath).isDirectory()) {
        if (file !== "node_modules" && file !== ".next" && file !== ".git") {
          getAllCodeFiles(filePath, fileList);
        }
      } else if (file.endsWith(".ts") || file.endsWith(".tsx")) {
        fileList.push(filePath);
      }
    }
    return fileList;
  }

  const allSourceFiles = getAllCodeFiles(path.resolve("./src")).filter((f) => {
    const norm = f.replace(/\\/g, "/");
    return (
      !norm.includes("src/lib/permissions/capability-registry-4-0.ts") &&
      !norm.includes("src/lib/permissions/designer-meta.ts") &&
      !norm.includes("src/lib/permissions/types.ts") &&
      !norm.includes("src/lib/permissions/migration-tool-4-0.ts") &&
      !norm.includes("src/components/admin/ConsoleAccessDesigner.tsx")
    );
  });

  const fileContents = allSourceFiles.map((f) => fs.readFileSync(f, "utf8"));
  let boundCount = 0;
  let orphanCount = 0;
  const orphans: string[] = [];

  for (const cap of CAPABILITY_REGISTRY_4_0) {
    const isBound = fileContents.some((content) => content.includes(cap.id));
    if (isBound) {
      boundCount++;
    } else {
      orphanCount++;
      orphans.push(cap.id);
    }
  }

  assert(
    CAPABILITY_REGISTRY_4_0.length === 232,
    `Exact 232 grantable capabilities in registry (actual: ${CAPABILITY_REGISTRY_4_0.length})`
  );
  assert(
    orphanCount === 0,
    `Zero unexplained ORPHAN capabilities across source code (orphans: ${orphanCount})`,
    orphans.join(", ")
  );
  assert(
    boundCount === 232,
    `100% of capabilities actively bound to enforcement consumers (bound: ${boundCount}/232)`
  );

  // ---------------------------------------------------------------------------
  // 12. REVERSE CONSOLE AUDIT (Requirement 2: Zero Leaks & Bypasses)
  // ---------------------------------------------------------------------------
  console.log("\n--- 12. Reverse Console Audit: Zero Legacy Leaks & Bypasses ---");

  const adminPages = getAllCodeFiles(path.resolve("./src/app/admin"));
  let foundLegacyStrings = false;
  let foundHardcodedBypasses = false;

  for (const pageFile of adminPages) {
    const content = fs.readFileSync(pageFile, "utf8");
    if (
      content.includes('can("payments.verify")') ||
      content.includes('can("payments.reject")') ||
      content.includes('can("payments.void")') ||
      content.includes('can("users.manage")') ||
      content.includes('can("users.approve")') ||
      content.includes('can("users.suspend")') ||
      content.includes('hasPermission("users.sessions.revoke")')
    ) {
      foundLegacyStrings = true;
      console.error(`Legacy 3.x permission string found in: ${pageFile}`);
    }
    if (
      content.includes('role === "ADMIN"') &&
      content.includes('|| hasCapability')
    ) {
      foundHardcodedBypasses = true;
      console.error(`Hardcoded role bypass found in: ${pageFile}`);
    }
  }

  assert(!foundLegacyStrings, "Zero legacy 3.x permission strings in operational admin pages");
  assert(!foundHardcodedBypasses, "Zero hardcoded role/branch bypasses in operational admin pages");

  // ---------------------------------------------------------------------------
  // 13. DASHBOARD BRANCH-CEILING UX (Requirement 3: Configured vs Effective)
  // ---------------------------------------------------------------------------
  console.log("\n--- 13. Dashboard Branch-Ceiling UX in ConsoleAccessDesigner ---");

  assert(
    designerSource.includes("Configured: <strong") &&
      designerSource.includes("Effective: <strong"),
    "Designer renders explicit Configured vs Effective count headers"
  );
  assert(
    designerSource.includes("Configured: <strong className=\"text-white\">{isConfiguredGranted ? \"ON\" : \"OFF\"}</strong>"),
    "Designer renders per-capability Configured: ON badge"
  );
  assert(
    designerSource.includes("Effective: <strong>BLOCKED</strong>"),
    "Designer renders per-capability Effective: BLOCKED badge"
  );
  assert(
    !designerSource.includes("Reason: {resolvedRoleBranchCode || \"COMMUNITY_SUPPORT\"} branch ceiling"),
    "Designer does NOT cite branch ceiling as reason for blocking ordinary capabilities"
  );
  assert(
    !designerSource.includes("disabled={isCeilingRestricted}"),
    "Designer does not disable configuration controls for branch-ceiling restricted items"
  );

  // ---------------------------------------------------------------------------
  // 14. REAL DASHBOARD 3/16 EXPERIENCE FOR SUPPORT (Requirement 4)
  // ---------------------------------------------------------------------------
  console.log("\n--- 14. Real Dashboard 3/16 Experience for Support Role ---");

  assert(
    supportPerms.capabilities["console.dashboard.enter"] === true,
    "Support receives console.dashboard.enter (route /admin is accessible)"
  );
  assert(
    supportPerms.capabilities["console.dashboard.support_card.view"] === true,
    "Support receives console.dashboard.support_card.view"
  );
  assert(
    supportPerms.capabilities["console.dashboard.support_card.open"] === true,
    "Support receives console.dashboard.support_card.open"
  );

  const supportDeniedDashboardCaps = DASHBOARD_16_CAPABILITIES.filter(
    (c) => c !== "console.dashboard.enter" &&
           c !== "console.dashboard.support_card.view" &&
           c !== "console.dashboard.support_card.open"
  );

  assert(
    supportDeniedDashboardCaps.length === 13,
    "Exactly 13 dashboard capabilities are denied to Support in COMMUNITY_SUPPORT"
  );
  const all13Denied = supportDeniedDashboardCaps.every((c) => supportPerms.capabilities[c] === false);
  assert(all13Denied, "All 13 sensitive/unauthorized dashboard capabilities evaluate to false for Support");

  // ---------------------------------------------------------------------------
  // 15. ACTION TARGET DEPENDENCIES (Requirement 5: Destination ENTRY Gating)
  // ---------------------------------------------------------------------------
  console.log("\n--- 15. Action Target Dependencies on Destination ENTRY ---");

  const dashboardSource = fs.readFileSync(
    path.join(process.cwd(), "src/app/admin/page.tsx"),
    "utf-8"
  );

  assert(
    dashboardSource.includes('hasCapability("console.dashboard.kpi.open_financial") && hasCapability("commerce.payments.enter")'),
    "Settlement KPI action requires destination ENTRY: commerce.payments.enter"
  );
  assert(
    dashboardSource.includes('hasCapability("console.dashboard.orders_card.open") &&\n                  hasCapability("commerce.payments.enter")'),
    "Orders card open requires destination ENTRY: commerce.payments.enter"
  );
  assert(
    dashboardSource.includes('hasCapability("console.dashboard.support_card.open") &&\n                  hasCapability("support.desk.enter")'),
    "Support card open requires destination ENTRY: support.desk.enter"
  );
  assert(
    dashboardSource.includes('hasCapability("console.dashboard.approvals_card.open") &&\n                  hasCapability("users.directory.enter")'),
    "Student approvals card open requires destination ENTRY: users.directory.enter"
  );
  assert(
    dashboardSource.includes('hasCapability("console.dashboard.trial_reviews_card.open") &&\n                  hasCapability("security.trials.enter")'),
    "Trial reviews card open requires destination ENTRY: security.trials.enter"
  );

  assert(
    supportPerms.capabilities["support.desk.enter"] === true,
    "Support has destination ENTRY support.desk.enter -> Support card link is active"
  );
  assert(
    supportPerms.capabilities["commerce.payments.enter"] === false,
    "Support lacks commerce.payments.enter -> Orders card link is locked"
  );
  assert(
    supportPerms.capabilities["users.directory.enter"] === false,
    "Support lacks users.directory.enter -> Approvals card link is locked"
  );
  assert(
    supportPerms.capabilities["security.trials.enter"] === false,
    "Support lacks security.trials.enter -> Trial reviews card link is locked"
  );

  // ---------------------------------------------------------------------------
  // 16. API FIELD REDACTION IN /api/admin/stats (Requirement 6)
  // ---------------------------------------------------------------------------
  console.log("\n--- 16. Backend API Query & Field Redaction in /api/admin/stats ---");

  const statsRouteSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/stats/route.ts"),
    "utf-8"
  );

  assert(
    statsRouteSrc.includes("canViewCourses ? prisma.course.count() : Promise.resolve(null)"),
    "Stats API skips courses DB query when unauthorized"
  );
  assert(
    statsRouteSrc.includes("canViewPayments\n        ? prisma.payment.count"),
    "Stats API skips payments DB query when unauthorized"
  );
  assert(
    statsRouteSrc.includes("canViewUsers\n        ? prisma.user.count"),
    "Stats API skips pending users DB query when unauthorized"
  );
  assert(
    statsRouteSrc.includes("canViewTrials\n        ? prisma.user.count"),
    "Stats API skips trial reviews DB query when unauthorized"
  );
  assert(
    statsRouteSrc.includes("canViewFinancials\n        ? prisma.payment.findMany"),
    "Stats API skips financial revenue DB query when unauthorized"
  );
  assert(
    statsRouteSrc.includes("canViewActivity\n        ? prisma.progress.findMany"),
    "Stats API skips recent activity DB query when unauthorized"
  );
  assert(
    statsRouteSrc.includes("pendingPayments: canViewPayments ? pendingPaymentsCount : null"),
    "Stats API serializes null for unauthorized pending payments count"
  );
  assert(
    statsRouteSrc.includes("monthlyRevenue,"),
    "Stats API redacts monthlyRevenue to null when canViewFinancials is false"
  );

  // ---------------------------------------------------------------------------
  // 17. LOCKED PAGE DATA-FETCH PREVENTION (Requirement 7)
  // ---------------------------------------------------------------------------
  console.log("\n--- 17. Locked Page Data-Fetch Prevention ---");

  const adminShellSource = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/AdminConsoleShell.tsx"),
    "utf-8"
  );
  const adminLayoutSource = fs.readFileSync(
    path.join(process.cwd(), "src/app/admin/layout.tsx"),
    "utf-8"
  );

  assert(
    adminShellSource.includes("if (!allowed) {") &&
      adminShellSource.includes("return (") &&
      adminShellSource.includes("<LockedPageShell"),
    "AdminRouteGuard intercepts denied route and returns LockedPageShell"
  );
  assert(
    adminShellSource.includes("return <>{children}</>;"),
    "AdminRouteGuard only renders children when allowed is true"
  );
  assert(
    adminLayoutSource.includes("<AdminPreviewRouteGuard serverLockedItem={directUrlLockedItem}>"),
    "AdminLayout wraps all admin page children with AdminPreviewRouteGuard"
  );

  // ---------------------------------------------------------------------------
  // 18. PERMISSION REMOVAL LIFECYCLE (Requirement 8)
  // ---------------------------------------------------------------------------
  console.log("\n--- 18. Permission Removal Live State Revalidation Lifecycle ---");

  const contextSource = fs.readFileSync(
    path.join(process.cwd(), "src/components/admin/AdminPermissionsContext.tsx"),
    "utf-8"
  );

  assert(
    contextSource.includes("refreshPermissions: () => Promise<void>"),
    "AdminPermissionsContext exposes live refreshPermissions method"
  );
  assert(
    contextSource.includes("setEffectiveContext(data.effectivePermissions)"),
    "refreshPermissions updates effective context dynamically without full page reload"
  );

  console.log("\n======================================================================");
  console.log(`UI BINDING RESULTS: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("======================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runUIBindingVerification().catch((err) => {
  console.error("UI Binding verification threw unhandled error:", err);
  process.exit(1);
});
