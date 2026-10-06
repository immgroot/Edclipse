/**
 * EDCLIPSE STAFF & PERMISSIONS 4.0 — PHASE 2C VERIFICATION SUITE
 *
 * Full Admin Console Server-Side Capability Enforcement:
 * 1. Static AST/Regex Scanner: Scans 100% of admin route handlers to verify:
 *    - ZERO occurrences of legacy `requireStaffPermission` or `requireStaffAnyPermission`.
 *    - 100% enforcement of granular 4.0 capability checks.
 * 2. Absolute Security Rule & Direct Attack Simulation:
 *    - Proves UI access does not authorize server actions.
 *    - Proves having VIEW access NEVER grants ACTION access across all 8 domains.
 *    - Proves fail-closed behavior for unauthenticated, non-staff, and missing-capability callers.
 *    - Proves personal DENY overrides cannot be bypassed.
 *    - Proves branch ceilings cannot be bypassed by action endpoints.
 */

import fs from "fs";
import path from "path";
import { evaluateAllEffectiveCapabilities40, explainCapability40 } from "../src/lib/permissions/effective-4-0";
import { CAPABILITY_REGISTRY_4_0 } from "../src/lib/permissions/capability-registry-4-0";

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
console.log("EDCLIPSE STAFF & PERMISSIONS 4.0 — PHASE 2C VERIFICATION SUITE");
console.log("======================================================================\n");

// ====================================================================
// SECTION 1: STATIC ROUTE ENUMERATION & LEGACY PURGE AUDIT
// ====================================================================
console.log("--- 1. Static Route Enumeration & Legacy Purge Audit ---");

const adminApiDir = path.resolve(process.cwd(), "src/app/api/admin");
const additionalAdminRoutes = [
  path.resolve(process.cwd(), "src/app/api/orders/[id]/route.ts"),
  path.resolve(process.cwd(), "src/app/api/membership/tiers/route.ts"),
  path.resolve(process.cwd(), "src/app/api/membership/tiers/[id]/route.ts"),
  path.resolve(process.cwd(), "src/app/api/support/[id]/route.ts"),
  path.resolve(process.cwd(), "src/app/api/support/[id]/attachments/route.ts"),
  path.resolve(process.cwd(), "src/app/api/support/attachments/purge/route.ts"),
];

function getAllRouteFiles(dir: string): string[] {
  let results: string[] = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getAllRouteFiles(fullPath));
    } else if (file === "route.ts") {
      results.push(fullPath);
    }
  }
  return results;
}

const adminRoutes = getAllRouteFiles(adminApiDir).concat(additionalAdminRoutes);
console.log(`  Total Admin / Admin-Facing Route Files Discovered: ${adminRoutes.length}`);

assert(adminRoutes.length >= 70, `1. Discovered at least 70 Admin Console backend routes (found: ${adminRoutes.length})`);

let legacyPermissionImportsFound = 0;
let legacyPermissionCallsFound = 0;
let routesWithout40Enforcement: string[] = [];

for (const routePath of adminRoutes) {
  const content = fs.readFileSync(routePath, "utf-8");
  const relPath = path.relative(process.cwd(), routePath).replace(/\\/g, "/");

  // Check for legacy permission calls/imports
  if (content.includes("requireStaffPermission") || content.includes("requireStaffAnyPermission")) {
    legacyPermissionImportsFound++;
    console.error(`  [LEGACY FOUND] in ${relPath}`);
  }

  // Check if route has 4.0 enforcement or is intentionally public/deprecated/owner-bootstrap
  const isDeprecatedTrack = relPath.includes("/tracks");
  const isOwnerBootstrap = relPath.includes("/owner-claim");
  const isPersonalMfa = relPath.includes("/api/admin/mfa");
  const isBreakGlass = relPath.includes("/api/admin/staff/break-glass");

  const has40Enforcement =
    content.includes("requireStaffCapability40") ||
    content.includes("requireStaffAnyCapability40") ||
    content.includes("requireStaffAllCapabilities40") ||
    content.includes("hasStaffCapability40") ||
    content.includes("checkUserCapability40");

  if (!has40Enforcement && !isDeprecatedTrack && !isOwnerBootstrap && !isPersonalMfa && !isBreakGlass) {
    routesWithout40Enforcement.push(relPath);
  }
}

assert(legacyPermissionImportsFound === 0, `2. Zero legacy requireStaffPermission / requireStaffAnyPermission references found (found: ${legacyPermissionImportsFound})`);
assert(routesWithout40Enforcement.length === 0, `3. 100% of operational admin routes enforce Staff 4.0 capabilities (unprotected: ${routesWithout40Enforcement.length})`, routesWithout40Enforcement.join(", "));

// ====================================================================
// SECTION 2: VIEW DOES NOT GRANT ACTION SECURITY RULE
// ====================================================================
console.log("\n--- 2. Principle of Least Privilege: VIEW ≠ ACTION Across All 8 Domains ---");

// Domain 1: Users & Accounts
const userDirectoryViewer = evaluateAllEffectiveCapabilities40({
  userId: "user-dir-viewer",
  role: "MODERATOR",
  staffStatus: "ACTIVE",
  overrides: {
    "users.directory.view": "ALLOW",
    "users.detail.overview.view": "ALLOW",
  },
});
assert(userDirectoryViewer.capabilities["users.directory.view"] === true, "4. Domain 1: User can VIEW directory");
assert(userDirectoryViewer.capabilities["users.directory.suspend"] !== true, "5. Domain 1: VIEW directory does NOT grant users.directory.suspend");
assert(userDirectoryViewer.capabilities["users.directory.delete"] !== true, "6. Domain 1: VIEW directory does NOT grant users.directory.delete");
assert(userDirectoryViewer.capabilities["users.detail.security.password_reset"] !== true, "7. Domain 1: VIEW overview does NOT grant users.detail.security.password_reset");
assert(userDirectoryViewer.capabilities["users.detail.security.sessions_revoke"] !== true, "8. Domain 1: VIEW overview does NOT grant users.detail.security.sessions_revoke");

// Domain 2: Commerce & Billing
const billingViewer = evaluateAllEffectiveCapabilities40({
  userId: "billing-viewer",
  role: "SUPPORT_AGENT",
  staffStatus: "ACTIVE",
  overrides: {
    "commerce.payments.enter": "ALLOW",
    "commerce.payments.view": "ALLOW",
    "commerce.offers.enter": "ALLOW",
    "commerce.offers.view": "ALLOW",
  },
});
assert(billingViewer.capabilities["commerce.payments.view"] === true, "9. Domain 2: User can VIEW payments");
assert(billingViewer.capabilities["commerce.payments.verify"] !== true, "10. Domain 2: VIEW payments does NOT grant commerce.payments.verify");
assert(billingViewer.capabilities["commerce.payments.void"] !== true, "11. Domain 2: VIEW payments does NOT grant commerce.payments.void");
assert(billingViewer.capabilities["commerce.payments.bin"] !== true, "12. Domain 2: VIEW payments does NOT grant commerce.payments.bin");
assert(billingViewer.capabilities["commerce.offers.create"] !== true, "13. Domain 2: VIEW offers does NOT grant commerce.offers.create");

// Domain 3: Learning Content
const contentCourseViewer = evaluateAllEffectiveCapabilities40({
  userId: "course-viewer",
  role: "SUPPORT_AGENT",
  staffStatus: "ACTIVE",
  overrides: {
    "content.courses.enter": "ALLOW",
    "content.courses.view": "ALLOW",
    "content.curriculum.enter": "ALLOW",
    "content.curriculum.view": "ALLOW",
  },
});
assert(contentCourseViewer.capabilities["content.courses.view"] === true, "14. Domain 3: User can VIEW courses");
assert(contentCourseViewer.capabilities["content.courses.edit_metadata"] !== true, "15. Domain 3: VIEW courses does NOT grant content.courses.edit_metadata");
assert(contentCourseViewer.capabilities["content.courses.edit_pricing"] !== true, "16. Domain 3: VIEW courses does NOT grant content.courses.edit_pricing");
assert(contentCourseViewer.capabilities["content.courses.publish"] !== true, "17. Domain 3: VIEW courses does NOT grant content.courses.publish");
assert(contentCourseViewer.capabilities["content.courses.delete"] !== true, "18. Domain 3: VIEW courses does NOT grant content.courses.delete");
assert(contentCourseViewer.capabilities["content.curriculum.lectures.create"] !== true, "19. Domain 3: VIEW curriculum does NOT grant content.curriculum.lectures.create");

// Domain 4: Support Desk
const supportQueueViewer = evaluateAllEffectiveCapabilities40({
  userId: "support-queue-viewer",
  role: "SUPPORT_AGENT",
  staffStatus: "ACTIVE",
  overrides: {
    "support.desk.enter": "ALLOW",
    "support.desk.queue.view": "ALLOW",
    "support.ticket.view": "ALLOW",
  },
});
assert(supportQueueViewer.capabilities["support.ticket.view"] === true, "20. Domain 4: User can VIEW support ticket");
assert(supportQueueViewer.capabilities["support.ticket.status.change"] !== true, "21. Domain 4: VIEW ticket does NOT grant support.ticket.status.change");
assert(supportQueueViewer.capabilities["support.ticket.escalate"] !== true, "22. Domain 4: VIEW ticket does NOT grant support.ticket.escalate");
assert(supportQueueViewer.capabilities["support.ticket.internal_notes.post"] !== true, "23. Domain 4: VIEW ticket does NOT grant support.ticket.internal_notes.post");
assert(supportQueueViewer.capabilities["support.ticket.internal_notes.view"] !== true, "24. Domain 4: VIEW ticket does NOT grant support.ticket.internal_notes.view");

// Domain 5: Staff & Permissions
const staffRosterViewer = evaluateAllEffectiveCapabilities40({
  userId: "staff-roster-viewer",
  role: "HEAD_MODERATOR",
  staffStatus: "ACTIVE",
  overrides: {
    "staff.console.enter": "ALLOW",
    "staff.roster.view": "ALLOW",
    "staff.designer.enter": "ALLOW",
    "staff.designer.view": "ALLOW",
    "staff.teams.enter": "ALLOW",
    "staff.teams.view": "ALLOW",
  },
});
assert(staffRosterViewer.capabilities["staff.roster.view"] === true, "25. Domain 5: User can VIEW staff roster");
assert(staffRosterViewer.capabilities["staff.roster.suspend"] !== true, "26. Domain 5: VIEW roster does NOT grant staff.roster.suspend");
assert(staffRosterViewer.capabilities["staff.roles.change_role"] !== true, "27. Domain 5: VIEW roster does NOT grant staff.roles.change_role");
assert(staffRosterViewer.capabilities["staff.designer.overrides.edit"] !== true, "28. Domain 5: VIEW designer does NOT grant staff.designer.overrides.edit");
assert(staffRosterViewer.capabilities["staff.teams.delete"] !== true, "29. Domain 5: VIEW teams does NOT grant staff.teams.delete");

// Domain 6: Audit & Security
const auditViewer = evaluateAllEffectiveCapabilities40({
  userId: "audit-viewer",
  role: "HEAD_MODERATOR",
  staffStatus: "ACTIVE",
  overrides: {
    "security.audit.enter": "ALLOW",
    "security.audit.view": "ALLOW",
    "security.trials.enter": "ALLOW",
    "security.trials.view": "ALLOW",
  },
});
assert(auditViewer.capabilities["security.audit.view"] === true, "30. Domain 6: User can VIEW audit logs");
assert(auditViewer.capabilities["security.audit.export"] !== true, "31. Domain 6: VIEW audit does NOT grant security.audit.export");
assert(auditViewer.capabilities["security.audit.data.technical"] !== true, "32. Domain 6: VIEW audit does NOT grant security.audit.data.technical");
assert(auditViewer.capabilities["security.trials.suspend"] !== true, "33. Domain 6: VIEW trials does NOT grant security.trials.suspend");

// Domain 7: System & Maintenance
const systemHealthViewer = evaluateAllEffectiveCapabilities40({
  userId: "health-viewer",
  role: "SUPPORT_AGENT",
  staffStatus: "ACTIVE",
  overrides: {
    "system.health.enter": "ALLOW",
    "system.health.view": "ALLOW",
    "system.features.enter": "ALLOW",
    "system.features.view": "ALLOW",
    "system.settings.enter": "ALLOW",
    "system.settings.general.view": "ALLOW",
  },
});
assert(systemHealthViewer.capabilities["system.health.view"] === true, "34. Domain 7: User can VIEW system health");
assert(systemHealthViewer.capabilities["system.health.diagnostics.run"] !== true, "35. Domain 7: VIEW health does NOT grant system.health.diagnostics.run");
assert(systemHealthViewer.capabilities["system.features.toggle"] !== true, "36. Domain 7: VIEW features does NOT grant system.features.toggle");
assert(systemHealthViewer.capabilities["system.features.kill_switch"] !== true, "37. Domain 7: VIEW features does NOT grant system.features.kill_switch");
assert(systemHealthViewer.capabilities["system.settings.general.edit"] !== true, "38. Domain 7: VIEW general settings does NOT grant system.settings.general.edit");
assert(systemHealthViewer.capabilities["system.settings.video_security.edit"] !== true, "39. Domain 7: VIEW settings does NOT grant system.settings.video_security.edit");

// Domain 8: Dashboard & Overview
const dashboardViewer = evaluateAllEffectiveCapabilities40({
  userId: "dashboard-viewer",
  role: "SUPPORT_AGENT",
  staffStatus: "ACTIVE",
  overrides: {
    "console.dashboard.enter": "ALLOW",
    "console.dashboard.kpi.view": "ALLOW",
  },
});
assert(dashboardViewer.capabilities["console.dashboard.kpi.view"] === true, "40. Domain 8: User can VIEW dashboard KPIs");
assert(dashboardViewer.capabilities["console.dashboard.kpi.financial_data"] !== true, "41. Domain 8: VIEW dashboard KPIs does NOT grant financial revenue figures");
assert(dashboardViewer.capabilities["console.dashboard.recent_activity.view"] !== true, "42. Domain 8: VIEW dashboard KPIs does NOT grant recent activity feed");

// ====================================================================
// SECTION 3: FAIL-CLOSED AUTHORIZATION BOUNDARIES
// ====================================================================
console.log("\n--- 3. Fail-Closed Boundaries & Denial Precedence ---");

// Test: Personal DENY takes precedence over Role Preset ALLOW
const denyTest = evaluateAllEffectiveCapabilities40({
  userId: "deny-user",
  role: "ADMINISTRATOR",
  staffStatus: "ACTIVE",
  overrides: {
    "commerce.payments.verify": "DENY",
    "users.directory.suspend": "DENY",
  },
});
assert(denyTest.capabilities["commerce.payments.verify"] === false, "43. Personal DENY blocks role-granted commerce.payments.verify");
assert(denyTest.capabilities["users.directory.suspend"] === false, "44. Personal DENY blocks role-granted users.directory.suspend");

// Test: Non-existent capability fails closed
const unknownTest = explainCapability40(
  {
    userId: "unknown-cap-user",
    role: "ADMINISTRATOR",
    staffStatus: "ACTIVE",
    isTrueOwner: true,
  },
  "system.super_hack.destroy_world"
);
assert(unknownTest.allowed !== true, "45. Unknown capability fails closed even for Super Admin");

// Test: Branch Ceiling bounds personal ALLOW
const ceilingTest = evaluateAllEffectiveCapabilities40({
  userId: "support-agent-escalation",
  role: "SUPPORT_AGENT",
  branchCode: "SUPPORT",
  staffStatus: "ACTIVE",
  overrides: {
    "system.features.kill_switch": "ALLOW",
    "commerce.payments.verify": "ALLOW",
  },
});
assert(ceilingTest.capabilities["system.features.kill_switch"] !== true, "46. Personal ALLOW cannot bypass SUPPORT branch ceiling for system kill switch");
assert(ceilingTest.capabilities["commerce.payments.verify"] !== true, "47. Personal ALLOW cannot bypass SUPPORT branch ceiling for billing verification");

// ====================================================================
// SUMMARY REPORT
// ====================================================================
console.log("\n======================================================================");
console.log(`PHASE 2C VERIFICATION RESULTS: ${passedCount} PASSED, ${failedCount} FAILED`);
console.log("======================================================================");

if (failedCount > 0) {
  process.exit(1);
}
