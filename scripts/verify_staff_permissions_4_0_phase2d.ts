/**
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — PHASE 2D VERIFICATION SUITE
 *
 * Frontend / Admin UX Authorization Hardening:
 * 1. LockedControl Infrastructure & Component Contracts:
 *    - <LockedControl>, <LockedButton>, <LockedTab>, <LockedMenuItem>, <LockedDataBadge>, <LockedPageShell>, <SimulationBanner>
 * 2. Locked Navigation & Direct URL Guard:
 *    - evaluateNavItem40, getAuthorizedNavigation40, getAuthorizedWorkspaces40, checkDirectUrlAccess40
 * 3. Console Access Designer 4.0 Hierarchy & Coverage:
 *    - Dynamic 7-section, 21-page tree generated from CAPABILITY_REGISTRY_4_0
 *    - Zero orphan capabilities (all 232 capabilities accounted for)
 * 4. DAG Prerequisite & Dependent Resolution:
 *    - getAllPrerequisites40 and getDependentCapabilities40
 * 5. Tri-State Precedence, Branch Ceilings & Trace Integrity:
 *    - Personal DENY precedence over role default
 *    - Branch ceiling capping on individual overrides
 *    - Missing prerequisites trigger MISSING_DEPENDENCY and LOCKED presentation
 *    - Authoritative 4.0 CapabilityExplanation trace generation
 * 6. Simulation Isolation:
 *    - Ephemeral client-side simulation preview
 */

import fs from "fs";
import path from "path";
import {
  CAPABILITY_REGISTRY_4_0,
  CAPABILITY_MAP_4_0,
  PERMANENT_INVARIANTS,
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
  getAuthorizedWorkspaces40,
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

console.log("======================================================================");
console.log("EDCLIPSE STAFF & PERMISSIONS 4.0 — PHASE 2D VERIFICATION SUITE");
console.log("======================================================================\n");

// ====================================================================
// SECTION 1: LOCKEDCONTROL INFRASTRUCTURE & FILE EXPORTS
// ====================================================================
console.log("--- 1. LockedControl Infrastructure & Component Contracts ---");

const lockedControlPath = path.resolve(process.cwd(), "src/components/admin/LockedControl.tsx");
const lockedControlSrc = fs.readFileSync(lockedControlPath, "utf-8");

assert(
  lockedControlSrc.includes("export function LockedControl"),
  "LockedControl component exported"
);
assert(
  lockedControlSrc.includes("export function LockedButton"),
  "LockedButton component exported"
);
assert(
  lockedControlSrc.includes("export function LockedTab"),
  "LockedTab component exported"
);
assert(
  lockedControlSrc.includes("export function LockedMenuItem"),
  "LockedMenuItem component exported"
);
assert(
  lockedControlSrc.includes("export function LockedDataBadge"),
  "LockedDataBadge component exported"
);
assert(
  lockedControlSrc.includes("export function LockedPageShell"),
  "LockedPageShell component exported"
);
assert(
  lockedControlSrc.includes("export function SimulationBanner"),
  "SimulationBanner component exported"
);

// AdminPermissionsContext exports & simulation methods
const contextPath = path.resolve(process.cwd(), "src/components/admin/AdminPermissionsContext.tsx");
const contextSrc = fs.readFileSync(contextPath, "utf-8");

assert(
  contextSrc.includes("startPreview:") && contextSrc.includes("endPreview:"),
  "AdminPermissionsContext exposes startPreview and endPreview methods"
);
assert(
  contextSrc.includes("getPresentation:") && contextSrc.includes("explain:"),
  "AdminPermissionsContext exposes 4.0 getPresentation and explain methods"
);

// ====================================================================
// SECTION 2: NAVIGATION & DIRECT URL ACCESS EVALUATION
// ====================================================================
console.log("\n--- 2. Navigation & Direct URL Evaluation ---");

assert(ADMIN_NAV_REGISTRY.length === 20, `ADMIN_NAV_REGISTRY contains exactly 20 items (actual: ${ADMIN_NAV_REGISTRY.length})`);

const allHaveCapabilities = ADMIN_NAV_REGISTRY.every((item) => Boolean(item.requiredCapability));
assert(allHaveCapabilities, "100% of navigation items specify a required 4.0 capability");

const defaultPolicyIsLock = ADMIN_NAV_REGISTRY.every((item) => item.visibilityPolicy === "LOCK" || item.visibilityPolicy === "HIDE");
assert(defaultPolicyIsLock, "All navigation items have explicit visibilityPolicy ('LOCK' or 'HIDE')");

// Test staff context with limited permissions (Support Agent only)
const supportStaffCtx: UserContext40 = {
  userId: "support-agent-01",
  role: "SUPPORT",
  branchCode: null,
  isTrueOwner: false,
  overrides: {},
};
const supportEp = evaluateAllEffectiveCapabilities40(supportStaffCtx, { includeExplanations: true });

// Evaluate Support nav item
const supportNavItem = ADMIN_NAV_REGISTRY.find((n) => n.id === "nav-support")!;
const supportEvaluated = evaluateNavItem40(supportNavItem, supportEp);
assert(
  supportEvaluated.status === "AVAILABLE",
  "Support Desk nav item is AVAILABLE for Support agent"
);

// Evaluate Payments nav item for Support agent (should be LOCKED, not HIDDEN)
const paymentsNavItem = ADMIN_NAV_REGISTRY.find((n) => n.id === "nav-payments")!;
const paymentsEvaluated = evaluateNavItem40(paymentsNavItem, supportEp);
assert(
  paymentsEvaluated.status === "LOCKED",
  "Orders & Payments nav item is LOCKED (visible-but-locked) for Support agent"
);
assert(
  Boolean(paymentsEvaluated.lockReason),
  "Orders & Payments nav item provides informative lockReason"
);

// getAuthorizedNavigation40 preserves locked items but strips hidden items
const navSections = getAuthorizedNavigation40(supportEp);
const allEvaluatedItems = navSections.flatMap((s) => s.items);
const hasLockedItemsInNav = allEvaluatedItems.some((i) => i.status === "LOCKED");
const hasHiddenItemsInNav = allEvaluatedItems.some((i) => i.status === "HIDDEN");

assert(
  hasLockedItemsInNav,
  "getAuthorizedNavigation40 includes LOCKED items to keep sidebar visible-but-locked"
);
assert(
  !hasHiddenItemsInNav,
  "getAuthorizedNavigation40 completely strips HIDDEN items from sidebar"
);

// Direct URL check
const paymentsUrlCheck = checkDirectUrlAccess40("/admin/payments", {
  isOwner: supportEp.isOwner,
  capabilities: supportEp.capabilities,
});
assert(
  !paymentsUrlCheck.authorized && paymentsUrlCheck.status === "LOCKED",
  "Direct URL access to /admin/payments evaluates to status: LOCKED"
);

const usersDetailUrlCheck = checkDirectUrlAccess40("/admin/users/usr_123", {
  isOwner: supportEp.isOwner,
  capabilities: supportEp.capabilities,
});
assert(
  !usersDetailUrlCheck.authorized && usersDetailUrlCheck.status === "LOCKED",
  "Direct URL access to child route /admin/users/usr_123 evaluates to status: LOCKED"
);

const supportUrlCheck = checkDirectUrlAccess40("/admin/support", {
  isOwner: supportEp.isOwner,
  capabilities: supportEp.capabilities,
});
assert(
  supportUrlCheck.authorized && supportUrlCheck.status === "AVAILABLE",
  "Direct URL access to /admin/support evaluates to authorized: true"
);

// ====================================================================
// SECTION 3: CONSOLE ACCESS DESIGNER 4.0 META HIERARCHY
// ====================================================================
console.log("\n--- 3. Console Access Designer 4.0 Hierarchy & Registry Coverage ---");

assert(
  DESIGNER_SECTIONS_4_0.length === 7,
  `DESIGNER_SECTIONS_4_0 has exactly 7 Admin Console sections (actual: ${DESIGNER_SECTIONS_4_0.length})`
);

const allDesignerPages = getAllDesignerPages40();
assert(
  allDesignerPages.length === 21,
  `getAllDesignerPages40 returns exactly 21 pages (actual: ${allDesignerPages.length})`
);

// Collect all capabilities in designer
const designerCapabilityIds = new Set<string>();
for (const sec of DESIGNER_SECTIONS_4_0) {
  for (const pg of sec.pages) {
    for (const fg of pg.featureGroups) {
      for (const act of fg.actions) {
        designerCapabilityIds.add(act.permissionId);
      }
    }
  }
}

assert(
  designerCapabilityIds.size === CAPABILITY_REGISTRY_4_0.length,
  `Designer accounts for 100% of capabilities (${designerCapabilityIds.size}/${CAPABILITY_REGISTRY_4_0.length})`
);

// Zero orphan capabilities check
const missingInDesigner = CAPABILITY_REGISTRY_4_0.filter((c) => !designerCapabilityIds.has(c.id));
assert(
  missingInDesigner.length === 0,
  `Zero orphan capabilities in Designer 4.0 (missing: ${missingInDesigner.map((c) => c.id).join(", ") || "none"})`
);

// ====================================================================
// SECTION 4: DAG PREREQUISITE & DEPENDENT GRAPH TRAVERSAL
// ====================================================================
console.log("\n--- 4. DAG Prerequisite & Dependent Graph Traversal ---");

// Test prerequisites for support reply (requires view, which requires queue view, which requires enter)
const replyPrereqs = getAllPrerequisites40("support.ticket.reply");
assert(
  replyPrereqs.includes("support.ticket.view") && replyPrereqs.includes("support.desk.enter"),
  "getAllPrerequisites40('support.ticket.reply') transitively includes ticket.view and desk.enter"
);

// Test dependents of support.desk.enter
const enterDependents = getDependentCapabilities40("support.desk.enter");
assert(
  enterDependents.includes("support.ticket.view") && enterDependents.includes("support.ticket.reply"),
  "getDependentCapabilities40('support.desk.enter') includes downstream view and reply"
);

// Verify cycle safety: traverse all capabilities without stack overflow
let cycleError = false;
try {
  for (const cap of CAPABILITY_REGISTRY_4_0) {
    getAllPrerequisites40(cap.id);
    getDependentCapabilities40(cap.id);
  }
} catch (e) {
  cycleError = true;
}
assert(!cycleError, "DAG traversal is completely cycle-safe across all 232 capabilities");

// ====================================================================
// SECTION 5: TRI-STATE OVERRIDES & BRANCH CEILINGS IN ENGINE
// ====================================================================
console.log("\n--- 5. Tri-State Precedence, Branch Ceilings & Trace Integrity ---");

// Test Case A: Personal DENY overrides Role ALLOW
const personalDenyCtx: UserContext40 = {
  userId: "staff-deny-01",
  role: "SUPPORT",
  branchCode: null,
  isTrueOwner: false,
  overrides: {
    "support.ticket.reply": "DENY", // Support role has reply by default, but overridden to DENY
  },
};
const personalDenyExp = explainCapability40(personalDenyCtx, "support.ticket.reply");
assert(
  !personalDenyExp.allowed && personalDenyExp.reason === "PERSONAL_DENY",
  "Personal DENY overrides Role ALLOW (reason: PERSONAL_DENY)"
);
assert(
  personalDenyExp.adminTrace.individualOverride === "DENY",
  "Admin trace accurately captures individualOverride: DENY"
);

// Test Case B: Personal ALLOW overrides Role DENY
const personalAllowCtx: UserContext40 = {
  userId: "staff-allow-01",
  role: "SUPPORT",
  branchCode: null,
  isTrueOwner: false,
  overrides: {
    "content.courses.enter": "ALLOW",
    "content.courses.view": "ALLOW",
    "content.courses.create": "ALLOW",
  },
};
const personalAllowExp = explainCapability40(personalAllowCtx, "content.courses.create");
assert(
  personalAllowExp.allowed && personalAllowExp.reason === "PERSONAL_ALLOW",
  "Personal ALLOW grants capability with satisfied prerequisites (reason: PERSONAL_ALLOW)"
);

// Test Case C: Missing prerequisite forces DENIAL even with personal ALLOW
const missingPrereqCtx: UserContext40 = {
  userId: "staff-prereq-01",
  role: "SUPPORT",
  branchCode: null,
  isTrueOwner: false,
  overrides: {
    "content.courses.create": "ALLOW",
    // Missing content.courses.enter and content.courses.view!
  },
};
const missingPrereqExp = explainCapability40(missingPrereqCtx, "content.courses.create");
assert(
  !missingPrereqExp.allowed && missingPrereqExp.reason === "MISSING_DEPENDENCY",
  "Missing prerequisite enforces DENIAL with reason: MISSING_DEPENDENCY"
);
assert(
  missingPrereqExp.presentation === "LOCKED",
  "Missing prerequisite results in presentation: LOCKED"
);

// Test Case D: Branch Ceiling blocks individual ALLOW outside ceiling
const ceilingCtx: UserContext40 = {
  userId: "branch-staff-01",
  role: "SUPPORT",
  branchCode: "COMMUNITY_SUPPORT", // Branch restricted to support desk
  isTrueOwner: false,
  overrides: {
    "commerce.payments.enter": "ALLOW",
    "commerce.payments.view": "ALLOW",
  },
};
const ceilingExp = explainCapability40(ceilingCtx, "commerce.payments.view");
assert(
  !ceilingExp.allowed && ceilingExp.reason === "BRANCH_CEILING_BLOCKED",
  "Branch ceiling blocks out-of-branch capability (reason: BRANCH_CEILING_BLOCKED)"
);
assert(
  ceilingExp.adminTrace.isCeilingRestricted === true,
  "Admin trace captures isCeilingRestricted: true"
);

// Test Case E: Permanent Platform Invariants are NEVER grantable
const invariantCtx: UserContext40 = {
  userId: "founder-root",
  role: "FOUNDER",
  isTrueOwner: true,
  overrides: {
    "security.master_bypass": "ALLOW",
  },
};
const invariantExp = explainCapability40(invariantCtx, "security.master_bypass");
assert(
  !invariantExp.allowed && invariantExp.reason === "PERMANENT_INVARIANT_BLOCKED",
  "Permanent invariant cannot be granted even to Founder with explicit ALLOW override"
);
assert(
  invariantExp.presentation === "HIDDEN",
  "Permanent invariant presentation policy is HIDDEN"
);

// ====================================================================
// SECTION 6: SIMULATION ISOLATION AUDIT
// ====================================================================
console.log("\n--- 6. Simulation Mode Ephemerality & State Isolation ---");

// Verify preview role in UserContext40 does not leak into true ownership or mutations
const simCtx: UserContext40 = {
  userId: "real-founder-01",
  role: "FOUNDER",
  isTrueOwner: true,
  previewRole: "SUPPORT", // Founder simulating Support role
};
const simResult = evaluateAllEffectiveCapabilities40(simCtx);

assert(
  simResult.isPreview === true,
  "Simulation context sets isPreview: true"
);
assert(
  simResult.role === "SUPPORT",
  "Simulation context effectively evaluates as SUPPORT role"
);
assert(
  simResult.capabilities["commerce.payments.enter"] === false,
  "Founder simulating SUPPORT role is evaluated with SUPPORT permissions (payments locked)"
);
assert(
  simResult.presentations["commerce.payments.enter"] === "LOCKED",
  "Founder simulating SUPPORT role sees payments as LOCKED"
);

// ====================================================================
// SUMMARY REPORT
// ====================================================================
console.log("\n======================================================================");
console.log(`PHASE 2D VERIFICATION RESULTS: ${passedCount} PASSED, ${failedCount} FAILED`);
console.log("======================================================================");

if (failedCount > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
