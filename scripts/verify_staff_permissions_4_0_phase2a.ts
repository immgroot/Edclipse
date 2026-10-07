/**
 * ============================================================================
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — PHASE 2A COMPREHENSIVE VERIFICATION SUITE
 * ============================================================================
 * 
 * Verifies all 30 Phase 2A architectural, security, engine, and invariant
 * requirements without requiring live database network connections.
 */

import {
  CAPABILITY_REGISTRY_4_0,
  CAPABILITY_MAP_4_0,
  ROLE_DEFAULT_CAPABILITIES_4_0,
  BRANCH_CEILINGS_4_0,
  PERMANENT_INVARIANTS,
  CapabilityDefinition,
} from "../src/lib/permissions/capability-registry-4-0";
import {
  explainCapability40,
  evaluateAllEffectiveCapabilities40,
  isPlatformFounder,
  UserContext40,
  EvaluationReasonCode,
} from "../src/lib/permissions/effective-4-0";
import {
  LEGACY_PERMISSION_MAPPINGS_4_0,
  CAPABILITY_TO_LEGACY_MAP_4_0,
  translateLegacyOverridesTo40,
} from "../src/lib/permissions/legacy-mapping-4-0";
import { compare34Vs40Decisions } from "../src/lib/permissions/shadow-evaluator-4-0";
import { DEFAULT_ROLE_PERMISSIONS_3_0, STAFF_ROLES_3_0 } from "../src/lib/permissions/registry";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passedCount++;
  } else {
    console.error(`  [FAIL] ${testName} - ${detail || "Assertion failed"}`);
    failedCount++;
  }
}

async function runTestSuite() {
  console.log("======================================================================");
  console.log("EDCLIPSE STAFF & PERMISSIONS 4.0 — PHASE 2A VERIFICATION SUITE");
  console.log("======================================================================\n");

  // -------------------------------------------------------------------------
  // 1. REGISTRY INTEGRITY & STRUCTURE
  // -------------------------------------------------------------------------
  console.log("--- 1. Registry Integrity & Metadata Verification ---");
  
  // Test 1: Every capability ID unique
  const idSet = new Set<string>();
  const duplicates: string[] = [];
  for (const c of CAPABILITY_REGISTRY_4_0) {
    if (idSet.has(c.id)) duplicates.push(c.id);
    idSet.add(c.id);
  }
  assert(duplicates.length === 0 && idSet.size === CAPABILITY_REGISTRY_4_0.length,
    "1. Every capability ID unique",
    `Duplicates found: ${duplicates.join(", ")}`);

  // Test 2: Every parent reference valid
  const invalidParents = CAPABILITY_REGISTRY_4_0.filter((c) => c.parent !== null && !idSet.has(c.parent));
  assert(invalidParents.length === 0,
    "2. Every parent reference valid",
    `Invalid parents: ${invalidParents.map((c) => `${c.id} -> ${c.parent}`).join(", ")}`);

  // Test 3: Every dependency valid
  const invalidDeps: string[] = [];
  for (const c of CAPABILITY_REGISTRY_4_0) {
    for (const d of c.dependencies) {
      if (!idSet.has(d)) invalidDeps.push(`${c.id} -> ${d}`);
    }
  }
  assert(invalidDeps.length === 0,
    "3. Every dependency valid",
    `Invalid dependencies: ${invalidDeps.join(", ")}`);

  // Test 4: No dependency cycles
  function checkCycle(startId: string): boolean {
    const visited = new Set<string>();
    const stack = [startId];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur)) {
        if (cur === startId) return true;
        continue;
      }
      visited.add(cur);
      const def = CAPABILITY_MAP_4_0.get(cur);
      if (def) {
        for (const dep of def.dependencies) {
          if (dep === startId) return true;
          stack.push(dep);
        }
      }
    }
    return false;
  }
  const cyclic = CAPABILITY_REGISTRY_4_0.filter((c) => checkCycle(c.id));
  assert(cyclic.length === 0,
    "4. No dependency cycles (Strict DAG)",
    `Cyclic capabilities: ${cyclic.map((c) => c.id).join(", ")}`);

  // Test 5: Every capability has valid type
  const validTypes = new Set(["ENTRY", "VIEW", "DATA", "ACTION"]);
  const invalidTypes = CAPABILITY_REGISTRY_4_0.filter((c) => !validTypes.has(c.type));
  assert(invalidTypes.length === 0,
    "5. Every capability has valid type (ENTRY | VIEW | DATA | ACTION)",
    `Invalid types: ${invalidTypes.map((c) => c.id).join(", ")}`);

  // Test 6: Every capability has valid sensitivity/risk
  const validSens = new Set(["STANDARD", "SENSITIVE", "HIGH_RISK", "OWNER_ONLY"]);
  const invalidSens = CAPABILITY_REGISTRY_4_0.filter((c) => !validSens.has(c.sensitivity));
  assert(invalidSens.length === 0,
    "6. Every capability has valid sensitivity/risk",
    `Invalid sensitivities: ${invalidSens.map((c) => c.id).join(", ")}`);

  // Test 7: Every capability has valid presentation policy
  const validPolicies = new Set(["AVAILABLE", "LOCKED", "HIDDEN"]);
  const invalidPolicies = CAPABILITY_REGISTRY_4_0.filter((c) => !validPolicies.has(c.presentationPolicy));
  assert(invalidPolicies.length === 0,
    "7. Every capability has valid presentation policy (AVAILABLE | LOCKED | HIDDEN)",
    `Invalid policies: ${invalidPolicies.map((c) => c.id).join(", ")}`);

  // -------------------------------------------------------------------------
  // 2. ROLES, TEAMS & CEILINGS
  // -------------------------------------------------------------------------
  console.log("\n--- 2. Roles, Ceilings & Security Boundaries ---");

  // Test 8: Every canonical role preset references valid capabilities
  const invalidRoleCaps: string[] = [];
  for (const [role, list] of Object.entries(ROLE_DEFAULT_CAPABILITIES_4_0)) {
    for (const cap of list) {
      if (!idSet.has(cap)) invalidRoleCaps.push(`${role} -> ${cap}`);
    }
  }
  assert(invalidRoleCaps.length === 0,
    "8. Every canonical role preset references valid capabilities",
    `Invalid role caps: ${invalidRoleCaps.join(", ")}`);

  // Test 9: Exactly seven canonical roles
  const canonicalRoles = ["SUPPORT", "MODERATOR", "HEAD_MODERATOR", "ADMINISTRATOR", "HEAD_ADMINISTRATOR", "CO_FOUNDER", "FOUNDER"];
  const currentRoles = Object.keys(ROLE_DEFAULT_CAPABILITIES_4_0);
  const rolesMatch = canonicalRoles.length === currentRoles.length &&
                     canonicalRoles.every((r) => currentRoles.includes(r));
  assert(rolesMatch,
    "9. Exactly seven canonical roles configured in 4.0",
    `Roles: ${currentRoles.join(", ")}`);

  // Test 10: Team membership grants ZERO security capabilities
  const teamUserCtx: UserContext40 = {
    userId: "team-test-user",
    role: "STUDENT",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    teamMemberships: [{ teamCode: "BILLING_TEAM" }, { teamCode: "SECURITY_TEAM" }],
  };
  const teamResult = evaluateAllEffectiveCapabilities40(teamUserCtx);
  const teamGrantedCount = Object.values(teamResult.capabilities).filter(Boolean).length;
  assert(teamGrantedCount === 0,
    "10. Team membership grants ZERO security capabilities",
    `Granted ${teamGrantedCount} capabilities to non-staff user with team membership!`);

  // Test 11: Personal DENY overrides role ALLOW
  const denyUserCtx: UserContext40 = {
    userId: "deny-test-user",
    role: "ADMINISTRATOR",
    branchCode: "EXECUTIVE_MANAGEMENT",
    overrides: { "commerce.payments.verify": "DENY" },
  };
  const denyExp = explainCapability40(denyUserCtx, "commerce.payments.verify");
  assert(!denyExp.allowed && denyExp.reason === "PERSONAL_DENY",
    "11. Personal DENY overrides role ALLOW",
    `Expected DENY, got allowed=${denyExp.allowed}, reason=${denyExp.reason}`);

  // Test 12: Personal ALLOW operates authoritatively without branch ceiling blocks
  const allowBypassCtx: UserContext40 = {
    userId: "bypass-test-user",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    overrides: { "commerce.payments.verify": "ALLOW" },
  };
  const bypassExp = explainCapability40(allowBypassCtx, "commerce.payments.verify");
  assert(!bypassExp.allowed && bypassExp.reason === "MISSING_DEPENDENCY",
    "12a. Personal ALLOW without prerequisites fails closed with MISSING_DEPENDENCY",
    `Expected MISSING_DEPENDENCY, got allowed=${bypassExp.allowed}, reason=${bypassExp.reason}`);

  const allowWithPrereqsCtx: UserContext40 = {
    userId: "bypass-test-user",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    overrides: {
      "commerce.payments.enter": "ALLOW",
      "commerce.payments.view": "ALLOW",
      "commerce.payments.verify": "ALLOW",
    },
  };
  const allowWithPrereqsExp = explainCapability40(allowWithPrereqsCtx, "commerce.payments.verify");
  assert(allowWithPrereqsExp.allowed && allowWithPrereqsExp.reason === "PERSONAL_ALLOW",
    "12b. Personal ALLOW with satisfied prerequisites succeeds (Branch does not block ordinary capabilities)",
    `Expected PERSONAL_ALLOW, got allowed=${allowWithPrereqsExp.allowed}, reason=${allowWithPrereqsExp.reason}`);

  // Test 13: Role defaults are NOT capped by branch (Branch is purely organizational)
  const roleCeilingCtx: UserContext40 = {
    userId: "role-ceiling-user",
    role: "ADMINISTRATOR",
    branchCode: "COMMUNITY_SUPPORT", // Administrator assigned to restricted support branch
  };
  const roleCeilingExp = explainCapability40(roleCeilingCtx, "commerce.payments.verify");
  assert(roleCeilingExp.allowed && roleCeilingExp.reason === "ROLE_DEFAULT",
    "13. Branch does NOT cap role defaults for ordinary capabilities",
    `Expected ROLE_DEFAULT allowed, got allowed=${roleCeilingExp.allowed}, reason=${roleCeilingExp.reason}`);

  // Test 14: Co-Founder cannot receive Owner-only invariants
  const coFounderCtx: UserContext40 = {
    userId: "co-founder-user",
    role: "CO_FOUNDER",
    branchCode: "EXECUTIVE_MANAGEMENT",
  };
  const coFounderExp = explainCapability40(coFounderCtx, "security.founder.transfer.initiate");
  assert(!coFounderExp.allowed && coFounderExp.presentation === "HIDDEN",
    "14. Co-Founder cannot receive Owner-only invariants (presentation: HIDDEN)",
    `Expected HIDDEN & not allowed, got allowed=${coFounderExp.allowed}, presentation=${coFounderExp.presentation}`);

  // Test 15: Founder invariant remains protected
  const validFounderCtx: UserContext40 = {
    userId: "founder-user",
    role: "FOUNDER",
    superAdminClaimedAt: new Date("2026-01-01"),
  };
  const fakeFounderCtx: UserContext40 = {
    userId: "fake-founder-user",
    role: "FOUNDER",
    superAdminClaimedAt: null, // Unclaimed forged role
  };
  assert(isPlatformFounder(validFounderCtx) === true && isPlatformFounder(fakeFounderCtx) === false,
    "15. Founder invariant remains protected (superAdminClaimedAt required)",
    "Fake founder was recognized as founder!");

  // -------------------------------------------------------------------------
  // 3. ENGINE ACCURACY & FAIL-CLOSED GUARDS
  // -------------------------------------------------------------------------
  console.log("\n--- 3. Engine Accuracy & Fail-Closed Guards ---");

  // Test 16: Unknown capabilities fail closed
  const unknownExp = explainCapability40(validFounderCtx, "totally.fake.capability.id");
  assert(!unknownExp.allowed && unknownExp.reason === "UNKNOWN_CAPABILITY",
    "16. Unknown capabilities fail closed",
    `Expected UNKNOWN_CAPABILITY, got ${unknownExp.reason}`);

  // Test 17: Legacy 3.4 aliases resolve only where explicitly mapped
  const legacyMapCount = Object.keys(LEGACY_PERMISSION_MAPPINGS_4_0).length;
  assert(legacyMapCount === 80,
    "17. Legacy 3.4 permissions resolve strictly (all 80 permissions mapped)",
    `Expected 80 mapped permissions, found ${legacyMapCount}`);

  // Test 18: SPLIT legacy permissions do not accidentally overgrant dangerous child capabilities
  const translated = translateLegacyOverridesTo40({
    "student.membership.edit": "ALLOW",
    "courses.manage": "ALLOW",
  });
  const hasLifetime = Boolean(translated["users.detail.membership.grant_lifetime"]);
  const hasCourseDelete = Boolean(translated["content.courses.delete"]);
  const hasAssign = Boolean(translated["users.detail.membership.assign"]);
  assert(!hasLifetime && !hasCourseDelete && hasAssign,
    "18. SPLIT legacy permissions do not overgrant dangerous capabilities",
    `Overgranted lifetime=${hasLifetime}, courseDelete=${hasCourseDelete}`);

  // Test 19: Support-context capabilities do not imply global Users & Accounts capabilities
  const supportCtx: UserContext40 = {
    userId: "support-agent",
    role: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
  };
  const supportInContext = explainCapability40(supportCtx, "support.context.student.identity_view");
  const supportGlobalDir = explainCapability40(supportCtx, "users.directory.view");
  const supportGlobalEnter = explainCapability40(supportCtx, "users.directory.enter");
  assert(supportInContext.allowed && !supportGlobalDir.allowed && !supportGlobalEnter.allowed,
    "19. Support-context capabilities do not imply global Users & Accounts capabilities",
    `Support has global users access: dir=${supportGlobalDir.allowed}, enter=${supportGlobalEnter.allowed}`);

  // Test 20: Global Users & Accounts capabilities do not imply Support ticket actions
  const directoryOnlyCtx: UserContext40 = {
    userId: "dir-agent",
    role: "STUDENT",
    overrides: { "users.directory.view": "ALLOW" },
  };
  const dirReplyExp = explainCapability40(directoryOnlyCtx, "support.ticket.reply");
  assert(!dirReplyExp.allowed,
    "20. Global Users & Accounts capabilities do not imply Support ticket actions",
    "Directory user was allowed to reply to support tickets!");

  // Test 21: Dashboard card VIEW does not automatically imply DATA
  const dashCardViewCtx: UserContext40 = {
    userId: "dash-agent",
    role: "STUDENT",
    overrides: { "console.dashboard.orders_card.view": "ALLOW" },
  };
  const dashDataExp = explainCapability40(dashCardViewCtx, "console.dashboard.orders_card.financial_data");
  assert(!dashDataExp.allowed,
    "21. Dashboard card VIEW does not automatically imply DATA",
    "Card view automatically granted financial data!");

  // Test 22: Dashboard VIEW does not automatically imply OPEN
  const dashOpenExp = explainCapability40(dashCardViewCtx, "console.dashboard.orders_card.open");
  assert(!dashOpenExp.allowed,
    "22. Dashboard VIEW does not automatically imply OPEN",
    "Card view automatically granted open action!");

  // Test 23: ENTRY does not automatically imply every VIEW/ACTION below it
  const coursesEntryCtx: UserContext40 = {
    userId: "courses-guest",
    role: "STUDENT",
    overrides: { "content.courses.enter": "ALLOW" },
  };
  const deleteCourseExp = explainCapability40(coursesEntryCtx, "content.courses.delete");
  const pricingCourseExp = explainCapability40(coursesEntryCtx, "content.courses.edit_pricing");
  assert(!deleteCourseExp.allowed && !pricingCourseExp.allowed,
    "23. ENTRY does not automatically imply every VIEW/ACTION below it",
    "Course entry granted deletion or pricing!");

  // Test 24: VIEW does not automatically imply ACTION
  const coursesViewCtx: UserContext40 = {
    userId: "courses-viewer",
    role: "STUDENT",
    overrides: { "content.courses.enter": "ALLOW", "content.courses.view": "ALLOW" },
  };
  const deleteActionExp = explainCapability40(coursesViewCtx, "content.courses.delete");
  assert(!deleteActionExp.allowed,
    "24. VIEW does not automatically imply ACTION",
    "View capability automatically granted delete action!");

  // Test 25: DATA capability is independently enforceable
  const user360OverviewCtx: UserContext40 = {
    userId: "user360-viewer",
    role: "STUDENT",
    overrides: {
      "users.detail.enter": "ALLOW",
      "users.detail.overview.view": "ALLOW",
    },
  };
  const walletDataExp = explainCapability40(user360OverviewCtx, "users.detail.wallet.view");
  assert(!walletDataExp.allowed,
    "25. DATA capability is independently enforceable (User 360 wallet unlinked from overview)",
    "Overview view granted wallet ledger data!");

  // Test 26: Effective-access explanation returns deterministic reasons
  const expReasons: EvaluationReasonCode[] = [
    explainCapability40(validFounderCtx, "content.courses.view").reason,
    explainCapability40(denyUserCtx, "commerce.payments.verify").reason,
    explainCapability40(allowBypassCtx, "commerce.payments.verify").reason,
    explainCapability40(validFounderCtx, "fake.cap").reason,
  ];
  assert(expReasons.includes("FOUNDER_ABSOLUTE_AUTHORITY") &&
         expReasons.includes("PERSONAL_DENY") &&
         expReasons.includes("MISSING_DEPENDENCY") &&
         expReasons.includes("UNKNOWN_CAPABILITY"),
    "26. Effective-access explanation returns deterministic reasons",
    `Reasons: ${expReasons.join(", ")}`);

  // Test 27: Shadow evaluator identifies 3.4/4.0 differences correctly
  const shadowSupport = compare34Vs40Decisions("SUPPORT", "COMMUNITY_SUPPORT");
  const shadowAdmin = compare34Vs40Decisions("ADMINISTRATOR", "EXECUTIVE_MANAGEMENT");
  assert(shadowSupport.isClean && shadowAdmin.isClean && shadowSupport.unexpectedMismatchCount === 0,
    "27. Shadow evaluator identifies differences correctly (0 unexpected mismatches)",
    `Unexpected mismatches: Support=${shadowSupport.unexpectedMismatchCount}, Admin=${shadowAdmin.unexpectedMismatchCount}`);

  // Test 28: Permanently disabled invariants cannot be granted through ANY mechanism
  const invariantAttackCtx: UserContext40 = {
    userId: "attacker-user",
    role: "FOUNDER",
    superAdminClaimedAt: new Date("2026-01-01"),
    overrides: {
      "security.master_bypass": "ALLOW",
      "staff.assign_super_admin": "ALLOW",
      "security.audit.purge": "ALLOW",
    },
    temporaryGrants: [
      { capabilityId: "security.audit.purge", expiresAt: new Date("2099-01-01") },
    ],
  };
  const inv1 = explainCapability40(invariantAttackCtx, "security.master_bypass");
  const inv2 = explainCapability40(invariantAttackCtx, "staff.assign_super_admin");
  const inv3 = explainCapability40(invariantAttackCtx, "security.audit.purge");
  assert(!inv1.allowed && !inv2.allowed && !inv3.allowed &&
         inv1.reason === "PERMANENT_INVARIANT_BLOCKED" &&
         inv2.reason === "PERMANENT_INVARIANT_BLOCKED" &&
         inv3.reason === "PERMANENT_INVARIANT_BLOCKED",
    "28. Permanently disabled invariants cannot be granted through ANY mechanism",
    `Invariants breached: inv1=${inv1.allowed}, inv2=${inv2.allowed}, inv3=${inv3.allowed}`);

  // Test 29: Founder operational authority works without making immutable invariants grantable
  const founderVerifyExp = explainCapability40(validFounderCtx, "commerce.payments.verify");
  const founderPurgeExp = explainCapability40(validFounderCtx, "security.audit.purge");
  assert(founderVerifyExp.allowed && !founderPurgeExp.allowed,
    "29. Founder operational authority works without making immutable invariants grantable",
    `Founder authority mismatch: verify=${founderVerifyExp.allowed}, purge=${founderPurgeExp.allowed}`);

  // Test 30: Dependency recursion fails closed
  // Create mock child that requires parent, but parent is missing
  const missingPrereqCtx: UserContext40 = {
    userId: "prereq-user",
    role: "STUDENT",
    overrides: {
      "content.courses.enter": "ALLOW",
      // content.courses.view is NOT granted!
      "content.courses.edit_metadata": "ALLOW",
    },
  };
  const childExp = explainCapability40(missingPrereqCtx, "content.courses.edit_metadata");
  assert(!childExp.allowed && childExp.reason === "MISSING_DEPENDENCY",
    "30. Dependency recursion fails closed when prerequisite is missing",
    `Expected MISSING_DEPENDENCY, got allowed=${childExp.allowed}, reason=${childExp.reason}`);

  // -------------------------------------------------------------------------
  // SUMMARY
  // -------------------------------------------------------------------------
  console.log("\n======================================================================");
  console.log(`PHASE 2A VERIFICATION RESULTS: ${passedCount} PASSED, ${failedCount} FAILED`);
  console.log("======================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("Fatal error in test suite:", err);
  process.exit(1);
});
