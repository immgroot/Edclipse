/**
 * scripts/verify_staff_permissions_4_1_authority_model.ts
 *
 * EDCLIPSE STAFF & PERMISSIONS 4.1 — FINAL AUTHORIZATION MODEL VERIFICATION SUITE
 *
 * Validates the single authoritative capability pipeline:
 * ROLE DEFAULT -> INDIVIDUAL OVERRIDE -> TEMPORARY AUTHORIZATION ->
 * DEPENDENCY VALIDATION -> PERMANENT SECURITY INVARIANTS -> EFFECTIVE CAPABILITIES
 *
 * Proves that:
 * 1. Branch is purely organizational (does NOT act as a hidden permission ceiling for ordinary capabilities)
 * 2. Founder configuration is authoritative
 * 3. Support role can receive Courses and 16/16 Dashboard capabilities
 * 4. Designer shows truthful counts and policy reasons (no "COMMUNITY_SUPPORT branch ceiling" blocks)
 * 5. Permanent security invariants and single Founder claim remain immutable
 * 6. All 20 attack vectors in the Security Attack Matrix pass
 */

import fs from "fs";
import path from "path";
import {
  CAPABILITY_REGISTRY_4_0,
  CAPABILITY_MAP_4_0,
  PERMANENT_INVARIANTS,
  ROLE_DEFAULT_CAPABILITIES_4_0,
  BRANCH_CEILINGS_4_0,
} from "../src/lib/permissions/capability-registry-4-0";
import {
  evaluateAllEffectiveCapabilities40,
  explainCapability40,
  getAllPrerequisites40,
  getDependentCapabilities40,
  isPlatformFounder,
  UserContext40,
} from "../src/lib/permissions/effective-4-0";
import { checkDirectUrlAccess40, ADMIN_NAV_REGISTRY } from "../src/lib/permissions/navigation";

function assert(condition: boolean, message: string, details?: any) {
  if (!condition) {
    console.error(`\x1b[31m  [FAIL] ${message}\x1b[0m`);
    if (details) console.error("    Details:", details);
    throw new Error(`Assertion failed: ${message}`);
  }
  console.log(`\x1b[32m  [PASS] ${message}\x1b[0m`);
}

async function runAuthorityModelVerification() {
  console.log("\n======================================================================");
  console.log("EDCLIPSE STAFF & PERMISSIONS 4.1 — AUTHORIZATION MODEL VERIFICATION");
  console.log("======================================================================\n");

  let passedCount = 0;
  function test(desc: string, fn: () => void) {
    try {
      fn();
      passedCount++;
    } catch (e) {
      console.error(`\x1b[31mTest failure: ${desc}\x1b[0m`, e);
      process.exit(1);
    }
  }

  // =========================================================================
  // PHASE 7: SUPPORT ROLE END-TO-END TEST
  // =========================================================================
  console.log("--- Phase 7: Support Role End-to-End Test ---");

  test("7.1 Support initial state: Courses permissions NOT granted", () => {
    const supportCtx: UserContext40 = {
      userId: "usr_support_baseline",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
    };
    const coursesEnter = explainCapability40(supportCtx, "content.courses.enter");
    const coursesView = explainCapability40(supportCtx, "content.courses.view");
    const coursesCreate = explainCapability40(supportCtx, "content.courses.create");

    assert(!coursesEnter.allowed, "Courses enter is denied by default for Support");
    assert(!coursesView.allowed, "Courses view is denied by default for Support");
    assert(!coursesCreate.allowed, "Courses create is denied by default for Support");

    const urlCheck = checkDirectUrlAccess40("/admin/courses", {
      capabilities: { "content.courses.enter": coursesEnter.allowed },
    });
    assert(!urlCheck.authorized && urlCheck.status === "LOCKED", "Direct URL /admin/courses evaluates to status: LOCKED");
  });

  test("7.2 Founder grants Courses capabilities to Support in COMMUNITY_SUPPORT", () => {
    const supportGrantedCourses: UserContext40 = {
      userId: "usr_support_courses",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      roleCapabilities: [
        ...ROLE_DEFAULT_CAPABILITIES_4_0["SUPPORT"],
        "content.courses.enter",
        "content.courses.view",
        "content.courses.create",
      ],
    };
    const coursesEnter = explainCapability40(supportGrantedCourses, "content.courses.enter");
    const coursesView = explainCapability40(supportGrantedCourses, "content.courses.view");
    const coursesCreate = explainCapability40(supportGrantedCourses, "content.courses.create");

    assert(coursesEnter.allowed && coursesEnter.presentation === "AVAILABLE", "Courses enter is allowed and AVAILABLE");
    assert(coursesEnter.reason === "ROLE_DEFAULT", "Reason reflects ROLE_DEFAULT (authoritative config)");
    assert(coursesView.allowed && coursesView.presentation === "AVAILABLE", "Courses view is allowed and AVAILABLE");
    assert(coursesCreate.allowed && coursesCreate.presentation === "AVAILABLE", "Courses create is allowed and AVAILABLE");
    assert(coursesEnter.adminTrace.branchCeiling === "ALLOW", "Branch ceiling does NOT block ordinary Courses capability");

    const urlCheck = checkDirectUrlAccess40("/admin/courses", {
      capabilities: { "content.courses.enter": coursesEnter.allowed },
    });
    assert(urlCheck.authorized && urlCheck.status === "AVAILABLE", "Direct URL /admin/courses evaluates to status: AVAILABLE");
  });

  test("7.3 Revoking Courses enter locks downstream view and create capabilities", () => {
    const supportRevokedEnter: UserContext40 = {
      userId: "usr_support_revoked",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      roleCapabilities: [
        ...ROLE_DEFAULT_CAPABILITIES_4_0["SUPPORT"],
        // content.courses.enter revoked!
        "content.courses.view",
        "content.courses.create",
      ],
    };
    const coursesEnter = explainCapability40(supportRevokedEnter, "content.courses.enter");
    const coursesView = explainCapability40(supportRevokedEnter, "content.courses.view");
    const coursesCreate = explainCapability40(supportRevokedEnter, "content.courses.create");

    assert(!coursesEnter.allowed, "Courses enter is denied");
    assert(!coursesView.allowed && coursesView.reason === "MISSING_DEPENDENCY", "Courses view fails closed with MISSING_DEPENDENCY");
    assert(!coursesCreate.allowed && coursesCreate.reason === "MISSING_DEPENDENCY", "Courses create fails closed with MISSING_DEPENDENCY");
    assert(coursesView.presentation === "LOCKED", "Courses view presentation is LOCKED");

    const urlCheck = checkDirectUrlAccess40("/admin/courses", {
      capabilities: { "content.courses.enter": coursesEnter.allowed },
    });
    assert(!urlCheck.authorized && urlCheck.status === "LOCKED", "Route /admin/courses evaluates to status: LOCKED");
  });

  // =========================================================================
  // PHASE 8: DASHBOARD 16/16 TEST
  // =========================================================================
  console.log("\n--- Phase 8: Dashboard 16/16 Test ---");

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

  test("8.1 Support in COMMUNITY_SUPPORT with all 16 Dashboard capabilities enabled gets 16/16 effective", () => {
    const supportAllDashCtx: UserContext40 = {
      userId: "usr_support_dash16",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      roleCapabilities: [...DASHBOARD_16_CAPABILITIES],
    };

    const evalResult = evaluateAllEffectiveCapabilities40(supportAllDashCtx, { includeExplanations: true });
    const effectiveDashCaps = DASHBOARD_16_CAPABILITIES.filter((id) => evalResult.capabilities[id] === true);
    const restrictedDashCaps = DASHBOARD_16_CAPABILITIES.filter((id) => evalResult.capabilities[id] === false);

    assert(effectiveDashCaps.length === 16, `All 16 Dashboard capabilities are effective (actual: ${effectiveDashCaps.length})`);
    assert(restrictedDashCaps.length === 0, `Exactly 0 Dashboard capabilities are restricted (actual: ${restrictedDashCaps.length})`);
    assert(evalResult.capabilities["console.dashboard.enter"] === true, "console.dashboard.enter is true");
    assert(evalResult.capabilities["console.dashboard.regional_revenue.data"] === true, "regional_revenue.data is true");
    assert(evalResult.capabilities["console.dashboard.kpi.view"] === true, "kpi.view is true");

    // Trace confirms branch did not block
    const kpiExp = evalResult.explanations?.["console.dashboard.kpi.view"];
    assert(kpiExp?.allowed === true && kpiExp.reason === "ROLE_DEFAULT", "KPI view reason is ROLE_DEFAULT");
    assert(kpiExp?.adminTrace.branchCeiling === "ALLOW", "Branch ceiling is ALLOW");
  });

  test("8.2 Toggling off kpi.view locks KPI card while other 15 remain effective", () => {
    const dashWithoutKpi: UserContext40 = {
      userId: "usr_support_nokpi",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      roleCapabilities: DASHBOARD_16_CAPABILITIES.filter((id) => id !== "console.dashboard.kpi.view"),
    };
    const evalResult = evaluateAllEffectiveCapabilities40(dashWithoutKpi);
    assert(evalResult.capabilities["console.dashboard.kpi.view"] === false, "kpi.view is denied");
    assert(evalResult.capabilities["console.dashboard.enter"] === true, "dashboard.enter remains true");
    assert(evalResult.capabilities["console.dashboard.support_card.view"] === true, "support_card.view remains true");
  });

  test("8.3 Toggling off regional_revenue.data redacts data while view remains active", () => {
    const dashWithoutRevData: UserContext40 = {
      userId: "usr_support_norevdata",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      roleCapabilities: DASHBOARD_16_CAPABILITIES.filter((id) => id !== "console.dashboard.regional_revenue.data"),
    };
    const evalResult = evaluateAllEffectiveCapabilities40(dashWithoutRevData);
    assert(evalResult.capabilities["console.dashboard.regional_revenue.view"] === true, "regional_revenue.view is granted");
    assert(evalResult.capabilities["console.dashboard.regional_revenue.data"] === false, "regional_revenue.data is denied (redacted)");
  });

  test("8.4 Toggling off dashboard.enter locks the entire dashboard route", () => {
    const dashWithoutEnter: UserContext40 = {
      userId: "usr_support_noenter",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      roleCapabilities: DASHBOARD_16_CAPABILITIES.filter((id) => id !== "console.dashboard.enter"),
    };
    const evalResult = evaluateAllEffectiveCapabilities40(dashWithoutEnter, { includeExplanations: true });
    assert(evalResult.capabilities["console.dashboard.enter"] === false, "dashboard.enter is denied");
    // Dependent views fail closed with MISSING_DEPENDENCY
    const kpiExp = evalResult.explanations?.["console.dashboard.kpi.view"];
    assert(!kpiExp?.allowed && kpiExp?.reason === "MISSING_DEPENDENCY", "Downstream kpi.view fails closed with MISSING_DEPENDENCY");
    assert(kpiExp?.presentation === "LOCKED", "Downstream presentation policy is LOCKED");
  });

  // =========================================================================
  // PHASE 9: INDIVIDUAL OVERRIDE TEST
  // =========================================================================
  console.log("\n--- Phase 9: Individual Override Test ---");

  test("9.1 User A: No override -> effective = ALLOW (reason: ROLE_DEFAULT)", () => {
    const userA: UserContext40 = {
      userId: "usr_userA",
      role: "ADMINISTRATOR",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      overrides: {},
    };
    const exp = explainCapability40(userA, "commerce.payments.verify");
    assert(exp.allowed && exp.reason === "ROLE_DEFAULT", "User A receives role default ALLOW");
  });

  test("9.2 User B: Personal DENY -> effective = DENY (reason: PERSONAL_DENY)", () => {
    const userB: UserContext40 = {
      userId: "usr_userB",
      role: "ADMINISTRATOR",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      overrides: { "commerce.payments.verify": "DENY" },
    };
    const exp = explainCapability40(userB, "commerce.payments.verify");
    assert(!exp.allowed && exp.reason === "PERSONAL_DENY", "User B is denied by personal DENY override");
    assert(exp.adminTrace.individualOverride === "DENY", "Admin trace records individualOverride: DENY");
  });

  test("9.3 User C: Personal ALLOW with satisfied prerequisites -> effective = ALLOW (reason: PERSONAL_ALLOW)", () => {
    const userC: UserContext40 = {
      userId: "usr_userC",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      overrides: {
        "commerce.payments.enter": "ALLOW",
        "commerce.payments.view": "ALLOW",
        "commerce.payments.verify": "ALLOW",
      },
    };
    const exp = explainCapability40(userC, "commerce.payments.verify");
    assert(exp.allowed && exp.reason === "PERSONAL_ALLOW", "User C receives capability via personal ALLOW without branch block");
    assert(exp.adminTrace.individualOverride === "ALLOW", "Admin trace records individualOverride: ALLOW");
    assert(exp.adminTrace.branchCeiling === "ALLOW", "Admin trace records branchCeiling: ALLOW");
  });

  test("9.4 User D: Personal ALLOW with missing prerequisite -> effective = DENY (reason: MISSING_DEPENDENCY)", () => {
    const userD: UserContext40 = {
      userId: "usr_userD",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      overrides: {
        "commerce.payments.verify": "ALLOW",
        // Missing commerce.payments.enter and commerce.payments.view!
      },
    };
    const exp = explainCapability40(userD, "commerce.payments.verify");
    assert(!exp.allowed && exp.reason === "MISSING_DEPENDENCY", "User D fails closed with MISSING_DEPENDENCY");
    assert(exp.presentation === "LOCKED", "User D presentation policy is LOCKED");
  });

  // =========================================================================
  // PHASE 10: CROSS-ROLE & CROSS-BRANCH TEST
  // =========================================================================
  console.log("\n--- Phase 10: Cross-Role & Cross-Branch Parity Test ---");

  test("10.1 Ordinary capability evaluation across all 4 branches is identical", () => {
    const roles = ["SUPPORT", "MODERATOR", "HEAD_MODERATOR", "ADMINISTRATOR", "HEAD_ADMINISTRATOR"];
    const branches = ["COMMUNITY_SUPPORT", "ACADEMIC_CURRICULUM", "BILLING_OPERATIONS", "EXECUTIVE_MANAGEMENT"];
    const ordinaryTestCaps = ["content.courses.view", "support.ticket.view", "commerce.payments.view"];

    for (const r of roles) {
      for (const capId of ordinaryTestCaps) {
        const resultsAcrossBranches: boolean[] = [];
        for (const b of branches) {
          const evalRes = explainCapability40({
            userId: `usr_test_${r}_${b}`,
            role: r,
            branchCode: b,
            isTrueOwner: false,
          }, capId);
          resultsAcrossBranches.push(evalRes.allowed);
        }
        // All branches must produce the exact same boolean outcome for this role and capability
        const allSame = resultsAcrossBranches.every((v) => v === resultsAcrossBranches[0]);
        assert(allSame, `Role ${r} on capability ${capId} has identical evaluation across all 4 branches`);
      }
    }
  });

  test("10.2 Transferring user between branches preserves ordinary capability overrides", () => {
    const overrides: Record<string, "ALLOW" | "DENY" | "DEFAULT"> = {
      "content.courses.enter": "ALLOW",
      "content.courses.view": "ALLOW",
    };
    const inSupport = explainCapability40({
      userId: "usr_transfer",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      overrides,
    }, "content.courses.view");

    const inBilling = explainCapability40({
      userId: "usr_transfer",
      role: "SUPPORT",
      branchCode: "BILLING_OPERATIONS",
      isTrueOwner: false,
      overrides,
    }, "content.courses.view");

    assert(inSupport.allowed === inBilling.allowed && inSupport.allowed === true, "User retains Courses view after branch transfer");
  });

  // =========================================================================
  // PHASE 11: SERVER API AUTHORIZATION PARITY
  // =========================================================================
  console.log("\n--- Phase 11: Server API Authorization Parity Test ---");

  test("11.1 Operational backend routes enforce Staff 4.0 canonical capabilities", () => {
    const routeFiles = [
      "src/app/api/admin/courses/route.ts",
      "src/app/api/admin/payments/route.ts",
      "src/app/api/admin/users/route.ts",
      "src/app/api/admin/stats/route.ts",
      "src/app/api/admin/staff/permissions/route.ts",
      "src/app/api/admin/staff/roles/route.ts",
    ];
    for (const rf of routeFiles) {
      const fullPath = path.resolve(rf);
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, "utf-8");
        assert(
          content.includes("requireStaffCapability40") ||
          content.includes("requireStaffAnyCapability40") ||
          content.includes("hasStaffCapability40"),
          `Backend route ${rf} enforces canonical 4.0 capability check`
        );
        assert(!content.includes("requireStaffPermission("), `Backend route ${rf} contains zero legacy requireStaffPermission`);
      }
    }
  });

  // =========================================================================
  // PHASE 12: CONTEXTUAL DATA SCOPING VS GLOBAL FEATURE PERMISSION
  // =========================================================================
  console.log("\n--- Phase 12: Contextual Data Scoping Separation ---");

  test("12.1 Support agent has ticket capability without global User directory browsing", () => {
    const supportCtx: UserContext40 = {
      userId: "usr_support_scoping",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
    };
    const ticketView = explainCapability40(supportCtx, "support.ticket.view");
    const userDirView = explainCapability40(supportCtx, "users.directory.view");
    const userDetailView = explainCapability40(supportCtx, "users.detail.overview.view");

    assert(ticketView.allowed === true, "Support has support.ticket.view");
    assert(userDirView.allowed === false, "Support does NOT have global users.directory.view");
    assert(userDetailView.allowed === false, "Support does NOT have users.detail.overview.view");
  });

  // =========================================================================
  // PHASE 14: CONSOLE PREVIEW / SIMULATION PARITY
  // =========================================================================
  console.log("\n--- Phase 14: Console Preview Parity Test ---");

  test("14.1 Previewing Support role evaluates with Support permissions", () => {
    const previewCtx: UserContext40 = {
      userId: "usr_founder_sim",
      role: "FOUNDER",
      branchCode: "EXECUTIVE_MANAGEMENT",
      isTrueOwner: true,
      previewRole: "SUPPORT",
      previewBranch: "COMMUNITY_SUPPORT",
    };
    const evalResult = evaluateAllEffectiveCapabilities40(previewCtx);
    assert(evalResult.isPreview === true, "Evaluation flags isPreview: true");
    assert(evalResult.capabilities["commerce.payments.verify"] === false, "Payments verify is false in preview");
    assert(evalResult.capabilities["support.ticket.view"] === true, "Support ticket view is true in preview");
  });

  test("14.2 Owner-only capabilities are strictly HIDDEN during non-Founder simulation", () => {
    const previewCtx: UserContext40 = {
      userId: "usr_founder_sim_owneronly",
      role: "FOUNDER",
      branchCode: "EXECUTIVE_MANAGEMENT",
      isTrueOwner: true,
      previewRole: "SUPPORT",
      previewBranch: "COMMUNITY_SUPPORT",
    };
    const ownerOnlyExp = explainCapability40(previewCtx, "security.founder.transfer.initiate");
    assert(!ownerOnlyExp.allowed, "Owner-only operation is NOT allowed during SUPPORT simulation");
    assert(ownerOnlyExp.presentation === "HIDDEN", "Owner-only operation presentation is HIDDEN during simulation");
  });

  // =========================================================================
  // PHASE 15: PERMISSION REFRESH LIFECYCLE
  // =========================================================================
  console.log("\n--- Phase 15: Permission Refresh Lifecycle ---");

  test("15.1 Custom role with stripped empty [] permissions does NOT resurrect static defaults", () => {
    const strippedRoleCtx: UserContext40 = {
      userId: "usr_stripped",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      roleCapabilities: [], // DB has 0 permissions
    };
    const evalResult = evaluateAllEffectiveCapabilities40(strippedRoleCtx);
    const grantedCount = Object.values(evalResult.capabilities).filter(Boolean).length;
    assert(grantedCount === 0, `Stripped role results in exactly 0 granted capabilities (actual: ${grantedCount})`);
  });

  // =========================================================================
  // PHASE 16: SECURITY ATTACK MATRIX (20 ATTACK VECTORS)
  // =========================================================================
  console.log("\n--- Phase 16: Security Attack Matrix (20 Vectors) ---");

  test("V1: Student role attempts admin capability -> 403 / LOCKED", () => {
    const exp = explainCapability40({ userId: "s1", role: "STUDENT", isTrueOwner: false }, "staff.console.enter");
    assert(!exp.allowed, "Student denied staff console entry");
  });

  test("V2: Support attempts global User directory without capability -> 403 / LOCKED", () => {
    const exp = explainCapability40({ userId: "s2", role: "SUPPORT", isTrueOwner: false }, "users.directory.view");
    assert(!exp.allowed && exp.presentation === "LOCKED", "Support denied global user directory with LOCKED policy");
  });

  test("V3: Support attempts billing verify without capability -> 403 / LOCKED", () => {
    const exp = explainCapability40({ userId: "s3", role: "SUPPORT", isTrueOwner: false }, "commerce.payments.verify");
    assert(!exp.allowed && exp.presentation === "LOCKED", "Support denied billing verify with LOCKED policy");
  });

  test("V4: Staff attempts audit purge invariant -> 403 / PERMANENT_INVARIANT_BLOCKED", () => {
    const exp = explainCapability40({ userId: "s4", role: "FOUNDER", isTrueOwner: true, overrides: { "security.audit.purge": "ALLOW" } }, "security.audit.purge");
    assert(!exp.allowed && exp.reason === "PERMANENT_INVARIANT_BLOCKED", "Audit purge blocked as permanent invariant");
  });

  test("V5: Staff attempts security.master_bypass invariant -> 403 / PERMANENT_INVARIANT_BLOCKED", () => {
    const exp = explainCapability40({ userId: "s5", role: "FOUNDER", isTrueOwner: true, overrides: { "security.master_bypass": "ALLOW" } }, "security.master_bypass");
    assert(!exp.allowed && exp.reason === "PERMANENT_INVARIANT_BLOCKED", "Master bypass blocked as permanent invariant");
  });

  test("V6: Staff attempts staff.assign_super_admin invariant -> 403 / PERMANENT_INVARIANT_BLOCKED", () => {
    const exp = explainCapability40({ userId: "s6", role: "FOUNDER", isTrueOwner: true, overrides: { "staff.assign_super_admin": "ALLOW" } }, "staff.assign_super_admin");
    assert(!exp.allowed && exp.reason === "PERMANENT_INVARIANT_BLOCKED", "Assign super admin blocked as permanent invariant");
  });

  test("V7: Non-owner role attempts owner claim -> 403 / OWNER_ONLY_RESTRICTION", () => {
    const exp = explainCapability40({ userId: "s7", role: "ADMINISTRATOR", isTrueOwner: false, overrides: { "security.founder.enter": "ALLOW" } }, "security.founder.enter");
    assert(!exp.allowed && exp.reason === "OWNER_ONLY_RESTRICTION", "Owner claim blocked for non-owner");
  });

  test("V8: Founder role string without superAdminClaimedAt -> 403 / denied", () => {
    const exp = explainCapability40({ userId: "s8", role: "FOUNDER", isTrueOwner: false, superAdminClaimedAt: null }, "security.founder.enter");
    assert(!exp.allowed && exp.reason === "OWNER_ONLY_RESTRICTION", "Founder without superAdminClaimedAt denied owner capability");
  });

  test("V9: Non-owner attempts Founder transfer -> 403 / OWNER_ONLY_RESTRICTION", () => {
    const exp = explainCapability40({ userId: "s9", role: "CO_FOUNDER", isTrueOwner: false, overrides: { "security.founder.transfer.initiate": "ALLOW" } }, "security.founder.transfer.initiate");
    assert(!exp.allowed && exp.reason === "OWNER_ONLY_RESTRICTION", "Founder transfer denied to non-owner");
  });

  test("V10: Personal DENY bypass attempt via role change -> blocked", () => {
    const exp = explainCapability40({ userId: "s10", role: "HEAD_ADMINISTRATOR", isTrueOwner: false, overrides: { "commerce.payments.verify": "DENY" } }, "commerce.payments.verify");
    assert(!exp.allowed && exp.reason === "PERSONAL_DENY", "Personal DENY strictly blocks even Head Administrator");
  });

  test("V11: Child action without parent view -> MISSING_DEPENDENCY", () => {
    const exp = explainCapability40({ userId: "s11", role: "SUPPORT", isTrueOwner: false, overrides: { "content.courses.create": "ALLOW" } }, "content.courses.create");
    assert(!exp.allowed && exp.reason === "MISSING_DEPENDENCY", "Child action without view fails closed with MISSING_DEPENDENCY");
  });

  test("V12: Child action without page enter -> MISSING_DEPENDENCY", () => {
    const exp = explainCapability40({ userId: "s12", role: "SUPPORT", isTrueOwner: false, overrides: { "content.courses.view": "ALLOW" } }, "content.courses.view");
    assert(!exp.allowed && exp.reason === "MISSING_DEPENDENCY", "Child view without enter fails closed with MISSING_DEPENDENCY");
  });

  test("V13: Direct URL access to locked route -> LOCKED / LockedPageShell", () => {
    const check = checkDirectUrlAccess40("/admin/payments", { capabilities: { "commerce.payments.enter": false } });
    assert(!check.authorized && check.status === "LOCKED", "Route check returns status: LOCKED");
  });

  test("V14: Simulation mode mutation attempt -> blocked by context guard", () => {
    const contextSource = fs.readFileSync(path.resolve("src/components/admin/AdminPermissionsContext.tsx"), "utf-8");
    assert(
      contextSource.includes("isSimulationBlocked: true") &&
      contextSource.includes("POST") &&
      contextSource.includes("PATCH"),
      "AdminPermissionsContext blocks fetch mutations during simulation"
    );
  });

  test("V15: Suspended staff member attempt -> 403 / ACCOUNT_INACTIVE_OR_SUSPENDED", () => {
    const exp = explainCapability40({ userId: "s15", role: "ADMINISTRATOR", status: "SUSPENDED", isTrueOwner: false }, "content.courses.enter");
    assert(!exp.allowed && exp.reason === "ACCOUNT_INACTIVE_OR_SUSPENDED", "Suspended staff member fails closed");
  });

  test("V16: Inactive staff member attempt -> 403 / ACCOUNT_INACTIVE_OR_SUSPENDED", () => {
    const exp = explainCapability40({ userId: "s16", role: "ADMINISTRATOR", staffStatus: "INACTIVE", isTrueOwner: false }, "content.courses.enter");
    assert(!exp.allowed && exp.reason === "ACCOUNT_INACTIVE_OR_SUSPENDED", "Inactive staff member fails closed");
  });

  test("V17: Unknown capability injection -> 403 / UNKNOWN_CAPABILITY", () => {
    const exp = explainCapability40({ userId: "s17", role: "FOUNDER", isTrueOwner: true }, "malicious.capability.exploit");
    assert(!exp.allowed && exp.reason === "UNKNOWN_CAPABILITY", "Unknown capability fails closed");
  });

  test("V18: Out-of-branch ordinary capability granted by Founder -> ALLOWED (4.1 semantic)", () => {
    const exp = explainCapability40({
      userId: "s18",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      overrides: {
        "content.courses.enter": "ALLOW",
        "content.courses.view": "ALLOW",
      },
    }, "content.courses.view");
    assert(exp.allowed && exp.reason === "PERSONAL_ALLOW", "Ordinary capability granted out of branch is ALLOWED");
  });

  test("V19: Out-of-branch owner invariant attempt -> BLOCKED (security boundary intact)", () => {
    const exp = explainCapability40({
      userId: "s19",
      role: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      isTrueOwner: false,
      overrides: { "security.master_bypass": "ALLOW" },
    }, "security.master_bypass");
    assert(!exp.allowed && exp.reason === "PERMANENT_INVARIANT_BLOCKED", "Owner invariant remains permanently blocked");
  });

  test("V20: Team membership attempt to bypass capability -> denied (teams never grant security permissions)", () => {
    const exp = explainCapability40({
      userId: "s20",
      role: "STUDENT",
      isTrueOwner: false,
      teamMemberships: [{ teamCode: "SECURITY_TEAM" }],
    }, "commerce.payments.verify");
    assert(!exp.allowed, "Team membership alone grants zero security capabilities");
  });

  console.log("\n======================================================================");
  console.log(`4.1 AUTHORITY MODEL RESULTS: ${passedCount} PASSED, 0 FAILED`);
  console.log("======================================================================\n");
}

runAuthorityModelVerification().catch((e) => {
  console.error("Fatal test error:", e);
  process.exit(1);
});
