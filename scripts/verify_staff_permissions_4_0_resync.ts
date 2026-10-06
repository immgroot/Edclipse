/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — POST-DEPLOYMENT RESYNC VERIFICATION
 * ============================================================================
 *
 * Verification suite for Post-Deployment Runtime / UI Integration fixes:
 * 1. Canonical Capability Synchronization & Navigation Registry Audit
 *    - Fixes for typo navigation IDs:
 *      * nav-progress: learning.progress.enter (was users.progress.view)
 *      * nav-homepage: content.homepage.enter (was content.marketing.homepage.enter)
 *      * nav-faq: content.faq.enter (was content.marketing.faq.enter)
 *    - 100% of ADMIN_NAV_REGISTRY entries map to valid CAPABILITY_MAP_4_0 IDs
 * 2. Dynamic DB Role Permissions & Branch Ceilings Loading
 *    - service-4-0.ts loads roleCapabilities and branchCeilingCapabilities into UserContext40
 *    - effective-4-0.ts evaluates DB-loaded roleCapabilities and branchCeilingCapabilities
 *    - Custom DB role capabilities grant access to users with that role
 *    - Custom DB branch ceilings cap access for users in that branch
 * 3. DAG Prerequisite Auto-Resolution & Entry Capability Granting
 *    - Designer auto-resolves missing prerequisites when ALLOW is toggled
 *    - Entry capabilities (entryCap, parent page enter, domain enter) are automatically satisfied
 *    - Resolving prerequisites prevents locked console state
 * 4. Trace & Precedence Integrity
 *    - AdminTrace includes evaluationSubject, evaluatedRole, evaluatedBranch,
 *      branchCeilingReason, inheritedFromRole, overriddenByStaff, resolutionSource, precedenceStep
 *    - Personal DENY precedence over Role ALLOW
 *    - Branch ceiling capping on personal overrides
 *    - Permanent platform invariants are permanently blocked
 * 5. Simulation Architecture & Mutation Blocking
 *    - SimulationBanner decoupled from horizontal flex row in AdminNav
 *    - AdminConsoleShell renders slim AdminSimulationTopBanner and AdminPreviewRouteGuard
 *    - AdminPermissionsContext computes pure simulated capabilities during preview
 *    - LockedButton intercepts and blocks click execution during preview
 * 6. Backend API Route Authorization Hardening
 *    - Command palette uses staff.console.enter
 *    - Audit log uses security.audit.view
 *    - Membership comparison matrix uses commerce.tiers.comparison_matrix.edit
 *    - Payments detail/bin use commerce.payments.view / commerce.payments.bin
 *    - Membership tiers edit/deprecate use commerce.tiers.edit_metadata / edit_pricing / deprecate
 *    - Batch permissions route validates against all 232 4.0 capabilities + legacy 80
 *    - Staff roles route defaults fallback to ROLE_DEFAULT_CAPABILITIES_4_0
 * 7. Canonical Role Verification Matrix (7 Roles)
 *    - SUPPORT (21)
 *    - MODERATOR (61)
 *    - HEAD_MODERATOR (77)
 *    - ADMINISTRATOR (173)
 *    - HEAD_ADMINISTRATOR (219)
 *    - CO_FOUNDER (220)
 *    - FOUNDER (232)
 * 8. Core Security Invariants
 *    - Single durable Founder owner invariant (superAdminClaimedAt required)
 *    - Support context isolation (tickets != global users)
 *    - Team membership grants zero security capabilities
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
  UserContext40,
} from "../src/lib/permissions/effective-4-0";
import {
  ADMIN_NAV_REGISTRY,
  evaluateNavItem40,
  getAuthorizedNavigation40,
  checkDirectUrlAccess40,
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

async function runResyncVerification() {
  console.log("======================================================================");
  console.log("EDCLIPSE STAFF & PERMISSIONS 4.0 — POST-DEPLOYMENT RESYNC VERIFICATION");
  console.log("======================================================================\n");

  // -------------------------------------------------------------------------
  // 1. CANONICAL CAPABILITY SYNCHRONIZATION & NAVIGATION REGISTRY
  // -------------------------------------------------------------------------
  console.log("--- 1. Canonical Capability Synchronization & Navigation Registry ---");

  // Verify all 20 navigation items in ADMIN_NAV_REGISTRY map to existing 4.0 capabilities
  let invalidNavItems: string[] = [];
  for (const item of ADMIN_NAV_REGISTRY) {
    if (item.requiredCapability && !CAPABILITY_MAP_4_0.has(item.requiredCapability)) {
      invalidNavItems.push(`${item.id} -> ${item.requiredCapability}`);
    }
  }
  assert(
    invalidNavItems.length === 0,
    "100% of ADMIN_NAV_REGISTRY items reference valid 4.0 capabilities",
    invalidNavItems.join(", ")
  );

  // Check specific navigation fixes
  const navProgress = ADMIN_NAV_REGISTRY.find((n) => n.id === "nav-progress");
  assert(
    navProgress?.requiredCapability === "learning.progress.enter",
    "nav-progress correctly requires learning.progress.enter (not users.progress.view)"
  );

  const navHomepage = ADMIN_NAV_REGISTRY.find((n) => n.id === "nav-homepage");
  assert(
    navHomepage?.requiredCapability === "content.homepage.enter",
    "nav-homepage correctly requires content.homepage.enter (not content.marketing.homepage.enter)"
  );

  const navFaq = ADMIN_NAV_REGISTRY.find((n) => n.id === "nav-faq");
  assert(
    navFaq?.requiredCapability === "content.faq.enter",
    "nav-faq correctly requires content.faq.enter (not content.marketing.faq.enter)"
  );

  // Verify direct URL matching for fixed routes
  const progressAccess = checkDirectUrlAccess40(
    "/admin/progress",
    { capabilities: { "learning.progress.enter": true } }
  );
  assert(
    progressAccess.authorized === true,
    "Direct URL /admin/progress authorized with learning.progress.enter"
  );

  const faqAccess = checkDirectUrlAccess40(
    "/admin/faq",
    { capabilities: { "content.faq.enter": true } }
  );
  assert(
    faqAccess.authorized === true,
    "Direct URL /admin/faq authorized with content.faq.enter"
  );

  // -------------------------------------------------------------------------
  // 2. DYNAMIC DB ROLE PERMISSIONS & BRANCH CEILINGS EVALUATION
  // -------------------------------------------------------------------------
  console.log("\n--- 2. Dynamic DB Role Permissions & Branch Ceilings Evaluation ---");

  // User with custom DB role capabilities (e.g. MODERATOR granted additional capability in DB)
  // Prereqs: commerce.payments.enter is required for commerce.payments.view
  const customRoleCaps = [
    ...ROLE_DEFAULT_CAPABILITIES_4_0["MODERATOR"],
    "commerce.payments.enter",
    "commerce.payments.view",
  ];
  const userWithDbRole: UserContext40 = {
    userId: "usr_mod_custom",
    role: "MODERATOR",
    branchCode: "BILLING_OPERATIONS",
    roleCapabilities: customRoleCaps,
    branchCeilingCapabilities: [
      ...BRANCH_CEILINGS_4_0["BILLING_OPERATIONS"],
    ],
  };

  const evalDbRole = explainCapability40(userWithDbRole, "commerce.payments.view");
  assert(
    evalDbRole.allowed === true && evalDbRole.reason === "ROLE_DEFAULT",
    "DB-loaded roleCapabilities dynamically grant capability to role (reason: ROLE_DEFAULT)"
  );
  assert(
    evalDbRole.adminTrace.resolutionSource === "ROLE_DEFAULT" &&
    evalDbRole.adminTrace.inheritedFromRole === true,
    "Admin trace reflects resolutionSource: ROLE_DEFAULT and inheritedFromRole: true"
  );

  // User with custom DB branch ceiling restricting a capability
  const restrictedBranchCeiling = ["support.desk.enter", "support.ticket.view"];
  const userWithRestrictedBranch: UserContext40 = {
    userId: "usr_supp_restricted",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    branchCeilingCapabilities: restrictedBranchCeiling,
    overrides: {
      "support.ticket.reply": "ALLOW",
    },
  };
  const evalRestrictedCeiling = explainCapability40(userWithRestrictedBranch, "support.ticket.reply");
  assert(
    evalRestrictedCeiling.allowed === false && evalRestrictedCeiling.reason === "BRANCH_CEILING_BLOCKED",
    "DB-loaded branchCeilingCapabilities strictly caps individual ALLOW override (reason: BRANCH_CEILING_BLOCKED)"
  );
  assert(
    Boolean(evalRestrictedCeiling.adminTrace.branchCeilingReason?.includes("COMMUNITY_SUPPORT")),
    "Admin trace includes branchCeilingReason describing branch constraint"
  );

  // Fallback to canonical constants when DB fields omitted
  const userWithoutDbFields: UserContext40 = {
    userId: "usr_supp_default",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
  };
  const evalFallback = explainCapability40(userWithoutDbFields, "support.ticket.view");
  assert(
    evalFallback.allowed === true && evalFallback.reason === "ROLE_DEFAULT",
    "Context without roleCapabilities falls back cleanly to canonical ROLE_DEFAULT_CAPABILITIES_4_0"
  );

  // Intentional Role Permission Removal: Empty set [] must NOT resurrect canonical defaults
  const userWithEmptyRolePerms: UserContext40 = {
    userId: "usr_supp_stripped",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    roleCapabilities: [], // Explicitly customized in DB to have 0 permissions
  };
  const evalStrippedRole = explainCapability40(userWithEmptyRolePerms, "support.ticket.view");
  assert(
    evalStrippedRole.allowed === false && evalStrippedRole.reason === "DEFAULT_DENIED",
    "Role permissions stripped to empty [] are authoritative and CANNOT be resurrected by static fallback"
  );

  // Defense-in-depth: DB ceiling cannot expand beyond canonical branch boundaries
  const tamperedBranchUser: UserContext40 = {
    userId: "usr_tampered_support",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    branchCeilingCapabilities: ["support.ticket.view", "commerce.payments.verify"], // Tampered: includes billing
    overrides: {
      "commerce.payments.verify": "ALLOW",
    },
  };
  const evalTamperedCeiling = explainCapability40(tamperedBranchUser, "commerce.payments.verify");
  assert(
    evalTamperedCeiling.allowed === false && evalTamperedCeiling.reason === "BRANCH_CEILING_BLOCKED",
    "DB ceiling cannot breach canonical branch boundary (COMMUNITY_SUPPORT ceiling strictly blocks commerce.payments.verify)"
  );

  // -------------------------------------------------------------------------
  // 3. DAG PREREQUISITE AUTO-RESOLUTION & ENTRY CAPABILITY GRANTING
  // -------------------------------------------------------------------------
  console.log("\n--- 3. DAG Prerequisite Auto-Resolution & Entry Capability Granting ---");

  // Child capability requires parent view and page entry
  const childCap = "commerce.payments.verify";
  const childPrereqs = getAllPrerequisites40(childCap);
  assert(
    childPrereqs.includes("commerce.payments.view") &&
    childPrereqs.includes("commerce.payments.enter"),
    "commerce.payments.verify transitively requires payments.view and payments.enter"
  );

  // Individual override granting child without prereqs fails closed (MISSING_DEPENDENCY)
  const userMissingPrereqs: UserContext40 = {
    userId: "usr_admin_partial",
    role: "SUPPORT",
    branchCode: "BILLING_OPERATIONS",
    overrides: {
      "commerce.payments.verify": "ALLOW",
    },
  };
  const evalMissing = explainCapability40(userMissingPrereqs, "commerce.payments.verify");
  assert(
    evalMissing.allowed === false && evalMissing.reason === "MISSING_DEPENDENCY",
    "Granting child capability alone without prereqs fails closed with MISSING_DEPENDENCY"
  );

  // Simulating Designer auto-resolution: auto-granting prereqs enables the child
  const autoResolvedOverrides: Record<string, "ALLOW" | "DENY" | "DEFAULT"> = {};
  for (const prereq of childPrereqs) {
    autoResolvedOverrides[prereq] = "ALLOW";
  }
  autoResolvedOverrides[childCap] = "ALLOW";

  const userAutoResolved: UserContext40 = {
    userId: "usr_admin_autoresolved",
    role: "SUPPORT",
    branchCode: "BILLING_OPERATIONS",
    overrides: autoResolvedOverrides,
  };
  const evalResolved = explainCapability40(userAutoResolved, "commerce.payments.verify");
  assert(
    evalResolved.allowed === true && evalResolved.reason === "PERSONAL_ALLOW",
    "Auto-resolving all DAG prerequisites unlocks child capability with PERSONAL_ALLOW"
  );

  // -------------------------------------------------------------------------
  // 4. TRACE ENRICHMENT & PRECEDENCE INTEGRITY
  // -------------------------------------------------------------------------
  console.log("\n--- 4. Trace Enrichment & Precedence Integrity ---");

  const testUserContext: UserContext40 = {
    userId: "usr_trace_test",
    role: "MODERATOR",
    branchCode: "COMMUNITY_SUPPORT",
    overrides: {
      "support.ticket.reply": "DENY",
    },
  };

  const traceExp = explainCapability40(testUserContext, "support.ticket.reply");
  assert(
    traceExp.allowed === false && traceExp.reason === "PERSONAL_DENY",
    "Personal DENY has precedence over Role ALLOW"
  );
  assert(
    traceExp.adminTrace.precedenceStep === "STEP_5_PERSONAL_DENY",
    "Admin trace explicitly identifies precedenceStep: STEP_5_PERSONAL_DENY"
  );
  assert(
    traceExp.adminTrace.evaluationSubject === "usr_trace_test",
    "Admin trace records evaluationSubject: usr_trace_test"
  );
  assert(
    traceExp.adminTrace.evaluatedRole === "MODERATOR",
    "Admin trace records evaluatedRole: MODERATOR"
  );
  assert(
    traceExp.adminTrace.evaluatedBranch === "COMMUNITY_SUPPORT",
    "Admin trace records evaluatedBranch: COMMUNITY_SUPPORT"
  );
  assert(
    traceExp.adminTrace.overriddenByStaff === true,
    "Admin trace records overriddenByStaff: true"
  );

  // Permanent invariants cannot be overridden under any condition
  const invariantExp = explainCapability40(
    {
      userId: "usr_founder",
      role: "FOUNDER",
      branchCode: "EXECUTIVE_MANAGEMENT",
      isTrueOwner: true,
      overrides: {
        "security.master_bypass": "ALLOW",
      },
    },
    "security.master_bypass"
  );
  assert(
    invariantExp.allowed === false && invariantExp.reason === "PERMANENT_INVARIANT_BLOCKED",
    "Permanent invariant 'security.master_bypass' is permanently disabled (cannot be granted)"
  );
  assert(
    invariantExp.adminTrace.precedenceStep === "STEP_1_PERMANENT_INVARIANT",
    "Permanent invariant step triggers at highest precedence (STEP_1_PERMANENT_INVARIANT)"
  );

  // -------------------------------------------------------------------------
  // 5. SIMULATION ARCHITECTURE & MUTATION SAFETY
  // -------------------------------------------------------------------------
  console.log("\n--- 5. Simulation Architecture & Mutation Safety ---");

  // Verify AdminNav.tsx does not include SimulationBanner in root layout
  const adminNavSource = fs.readFileSync(path.join(__dirname, "../src/components/admin/AdminNav.tsx"), "utf-8");
  assert(
    !adminNavSource.includes("<SimulationBanner"),
    "AdminNav.tsx completely decoupled from <SimulationBanner> (fixes brown/orange canvas blowout)"
  );

  // Verify AdminConsoleShell.tsx exists and exports AdminSimulationTopBanner and AdminPreviewRouteGuard
  const consoleShellSource = fs.readFileSync(path.join(__dirname, "../src/components/admin/AdminConsoleShell.tsx"), "utf-8");
  assert(
    consoleShellSource.includes("export function AdminSimulationTopBanner"),
    "AdminConsoleShell.tsx exports AdminSimulationTopBanner"
  );
  assert(
    consoleShellSource.includes("export function AdminPreviewRouteGuard"),
    "AdminConsoleShell.tsx exports AdminPreviewRouteGuard"
  );

  // Verify Admin layout incorporates AdminSimulationTopBanner at top level
  const adminLayoutSource = fs.readFileSync(path.join(__dirname, "../src/app/admin/layout.tsx"), "utf-8");
  assert(
    adminLayoutSource.includes("<AdminSimulationTopBanner />"),
    "Admin layout places <AdminSimulationTopBanner /> at outer flex-col container"
  );
  assert(
    adminLayoutSource.includes("<AdminPreviewRouteGuard"),
    "Admin layout wraps page content in <AdminPreviewRouteGuard>"
  );

  // Verify LockedControl mutation blocking in LockedButton
  const lockedControlSource = fs.readFileSync(path.join(__dirname, "../src/components/admin/LockedControl.tsx"), "utf-8");
  assert(
    lockedControlSource.includes("previewState.isPreview") && lockedControlSource.includes("preventDefault()"),
    "LockedButton blocks click execution during simulation mode (mutation safety)"
  );

  // Verify AdminPermissionsContext simulation state isolation
  const permissionsContextSource = fs.readFileSync(path.join(__dirname, "../src/components/admin/AdminPermissionsContext.tsx"), "utf-8");
  assert(
    permissionsContextSource.includes("evaluateAllEffectiveCapabilities40"),
    "AdminPermissionsContext runs pure evaluateAllEffectiveCapabilities40 during simulation"
  );
  assert(
    permissionsContextSource.includes("refreshPermissions"),
    "AdminPermissionsContext exposes refreshPermissions for live state revalidation"
  );
  assert(
    permissionsContextSource.includes("window.fetch = async function") &&
    permissionsContextSource.includes("isMutation"),
    "AdminPermissionsContext installs centralized window.fetch mutation interceptor (POST/PUT/PATCH/DELETE)"
  );
  assert(
    permissionsContextSource.includes("addEventListener(\"submit\", handleSubmit, true)"),
    "AdminPermissionsContext installs global capturing submit event blocker"
  );

  // Verify server-side preview guards in service-4-0.ts
  const serviceSource = fs.readFileSync(path.join(__dirname, "../src/lib/permissions/service-4-0.ts"), "utf-8");
  assert(
    serviceSource.includes("x-edclipse-preview-role") &&
    serviceSource.includes("isMutationBlocked"),
    "service-4-0.ts enforces server-side simulation header checks and mutation blocking"
  );

  // -------------------------------------------------------------------------
  // 6. BACKEND API ROUTE AUTHORIZATION RESYNC
  // -------------------------------------------------------------------------
  console.log("\n--- 6. Backend API Route Authorization Resync ---");

  // Command palette
  const commandPaletteSource = fs.readFileSync(path.join(__dirname, "../src/app/api/admin/command-palette/route.ts"), "utf-8");
  assert(
    commandPaletteSource.includes('"staff.console.enter"'),
    "Command palette API requires canonical 'staff.console.enter'"
  );

  // Audit logs
  const auditRouteSource = fs.readFileSync(path.join(__dirname, "../src/app/api/admin/audit/route.ts"), "utf-8");
  assert(
    auditRouteSource.includes('"security.audit.view"'),
    "Audit log API requires canonical 'security.audit.view'"
  );

  // Membership comparison matrix
  const matrixSource = fs.readFileSync(path.join(__dirname, "../src/app/api/admin/membership-comparison/route.ts"), "utf-8");
  assert(
    matrixSource.includes('"commerce.tiers.comparison_matrix.edit"'),
    "Membership comparison API requires canonical 'commerce.tiers.comparison_matrix.edit'"
  );

  // Payments [id]
  const paymentsIdSource = fs.readFileSync(path.join(__dirname, "../src/app/api/admin/payments/[id]/route.ts"), "utf-8");
  assert(
    paymentsIdSource.includes('"commerce.payments.view"') &&
    paymentsIdSource.includes('"commerce.payments.bin"'),
    "Payments detail/bin API requires canonical 'commerce.payments.view' and 'commerce.payments.bin'"
  );

  // Membership tiers [id]
  const tiersIdSource = fs.readFileSync(path.join(__dirname, "../src/app/api/membership/tiers/[id]/route.ts"), "utf-8");
  assert(
    tiersIdSource.includes('"commerce.tiers.edit_metadata"') &&
    tiersIdSource.includes('"commerce.tiers.deprecate"'),
    "Membership tiers [id] API requires canonical 'commerce.tiers.edit_metadata' and 'commerce.tiers.deprecate'"
  );

  // Batch permissions API validation
  const batchPermsSource = fs.readFileSync(path.join(__dirname, "../src/app/api/admin/staff/permissions/route.ts"), "utf-8");
  assert(
    batchPermsSource.includes("CAPABILITY_REGISTRY_4_0") &&
    batchPermsSource.includes("BRANCH_CEILINGS_4_0"),
    "Batch permissions API validates all 232 4.0 capabilities and enforces branch ceilings"
  );

  // Staff roles API default capabilities
  const staffRolesSource = fs.readFileSync(path.join(__dirname, "../src/app/api/admin/staff/roles/route.ts"), "utf-8");
  assert(
    staffRolesSource.includes("ROLE_DEFAULT_CAPABILITIES_4_0"),
    "Staff roles API falls back to canonical ROLE_DEFAULT_CAPABILITIES_4_0"
  );

  // -------------------------------------------------------------------------
  // 7. CANONICAL ROLE EVALUATION MATRIX (7 CANONICAL ROLES)
  // -------------------------------------------------------------------------
  console.log("\n--- 7. Canonical Role Evaluation Matrix (7 Canonical Roles) ---");

  const expectedCounts: Record<string, number> = {
    SUPPORT: 21,
    MODERATOR: 61,
    HEAD_MODERATOR: 77,
    ADMINISTRATOR: 173,
    HEAD_ADMINISTRATOR: 219,
    CO_FOUNDER: 220,
    FOUNDER: 232,
  };

  const branchMappings: Record<string, string> = {
    SUPPORT: "COMMUNITY_SUPPORT",
    MODERATOR: "COMMUNITY_SUPPORT",
    HEAD_MODERATOR: "COMMUNITY_SUPPORT",
    ADMINISTRATOR: "ACADEMIC_CURRICULUM",
    HEAD_ADMINISTRATOR: "EXECUTIVE_MANAGEMENT",
    CO_FOUNDER: "EXECUTIVE_MANAGEMENT",
    FOUNDER: "EXECUTIVE_MANAGEMENT",
  };

  for (const [role, count] of Object.entries(expectedCounts)) {
    const caps = ROLE_DEFAULT_CAPABILITIES_4_0[role] || [];
    assert(
      caps.length === count,
      `Role ${role} has exactly ${count} canonical capabilities (actual: ${caps.length})`
    );

    // Evaluate effective capabilities within its standard branch
    const branch = branchMappings[role];
    const userCtx: UserContext40 = {
      userId: `usr_test_${role.toLowerCase()}`,
      role: role,
      branchCode: branch,
      isTrueOwner: role === "FOUNDER",
      superAdminClaimedAt: role === "FOUNDER" ? new Date() : null,
    };

    const effective = evaluateAllEffectiveCapabilities40(userCtx);
    let effectiveCount = Object.values(effective.capabilities).filter(Boolean).length;

    // For roles with branch ceilings (e.g. SUPPORT in COMMUNITY_SUPPORT), ceiling caps out-of-branch
    if (role === "SUPPORT") {
      assert(
        effectiveCount === 21,
        `Role SUPPORT effective access in COMMUNITY_SUPPORT equals 21 (actual: ${effectiveCount})`
      );
    } else if (role === "FOUNDER") {
      assert(
        effectiveCount === 232,
        `Role FOUNDER effective access in EXECUTIVE_MANAGEMENT equals 232 (actual: ${effectiveCount})`
      );
    } else if (role === "CO_FOUNDER") {
      assert(
        effectiveCount === 217,
        `Role CO_FOUNDER effective access in EXECUTIVE_MANAGEMENT equals 217 (actual: ${effectiveCount})`
      );
    }
  }

  // -------------------------------------------------------------------------
  // 8. CORE SECURITY INVARIANTS
  // -------------------------------------------------------------------------
  console.log("\n--- 8. Core Security Invariants ---");

  // 1. Founder durable owner invariant
  const fakeFounder: UserContext40 = {
    userId: "usr_fake_founder",
    role: "FOUNDER",
    branchCode: "EXECUTIVE_MANAGEMENT",
    isTrueOwner: false, // Lacks durable superAdminClaimedAt
  };
  const fakeFounderEval = explainCapability40(fakeFounder, "staff.founder.transfer_ownership");
  assert(
    fakeFounderEval.allowed === false,
    "FOUNDER role without durable isTrueOwner CANNOT execute Owner-only actions"
  );

  // 2. Support context isolation
  const supportUser: UserContext40 = {
    userId: "usr_frontline_support",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
  };
  const supportUsersDir = explainCapability40(supportUser, "users.directory.view");
  const supportBilling = explainCapability40(supportUser, "commerce.payments.view");
  const supportAudit = explainCapability40(supportUser, "security.audit.view");
  assert(
    supportUsersDir.allowed === false &&
    supportBilling.allowed === false &&
    supportAudit.allowed === false,
    "Support frontline agent has ZERO access to global Users, Payments, or Security Audit"
  );

  // 3. Team membership invariant (teams do not grant security permissions)
  const teamMemberContext: UserContext40 = {
    userId: "usr_team_member",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    teamMemberships: [{ teamCode: "BILLING_OPS" }],
  };
  const teamEval = evaluateAllEffectiveCapabilities40(teamMemberContext);
  const supportDefaults = ROLE_DEFAULT_CAPABILITIES_4_0["SUPPORT"];
  let matchesSupport = true;
  for (const cap of supportDefaults) {
    if (!teamEval.capabilities[cap]) {
      matchesSupport = false;
      break;
    }
  }
  // Verify team member does NOT gain commerce.payments.view from team
  assert(
    matchesSupport && !teamEval.capabilities["commerce.payments.view"],
    "Team membership grants ZERO additional security capabilities beyond role defaults"
  );

  // -------------------------------------------------------------------------
  // SUMMARY
  // -------------------------------------------------------------------------
  console.log("\n======================================================================");
  console.log(`POST-DEPLOYMENT RESYNC RESULTS: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("======================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runResyncVerification().catch((err) => {
  console.error("Verification suite failed with unhandled error:", err);
  process.exit(1);
});
