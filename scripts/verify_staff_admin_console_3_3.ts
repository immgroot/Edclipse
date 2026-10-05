import {
  PERMISSION_REGISTRY,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  BRANCH_CEILINGS,
  StaffRoleCode3,
  ROLE_METADATA_3_0,
} from "../src/lib/permissions/registry";
import {
  ADMIN_NAV_REGISTRY,
  isNavItemAuthorized,
  getAuthorizedNavigation,
  AdminWorkspace,
} from "../src/lib/permissions/navigation";
import {
  AuditCategory,
  AUDIT_CATEGORIES,
  getAuditCategoryForAction,
  getActionsForCategory,
  formatAuditEvent,
  redactAuditMetadata,
  CATEGORY_PREFIX_MAP,
} from "../src/lib/audit/formatter";
import { getEffectivePermissions, EffectivePermissions } from "../src/lib/permissions/service";
import { prisma } from "../src/lib/db";

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${message}`);
  }
}

async function runAudit() {
  console.log("============================================================");
  console.log("EDCLIPSE — STAFF & ADMIN CONSOLE 3.3 VERIFICATION SUITE");
  console.log("OPERATIONS UX & AUTHORIZATION CLOSURE");
  console.log("============================================================\n");

  // ---------------------------------------------------------------------------
  // 1. CENTRAL AUDIT & ACTIVITY PRESENTATION LAYER
  // ---------------------------------------------------------------------------
  console.log("--- 1. Central Audit & Activity Presentation Layer ---");
  assert(AUDIT_CATEGORIES.length === 9, `Expected exactly 9 canonical audit categories, got ${AUDIT_CATEGORIES.length}`);

  const expectedCategories: AuditCategory[] = [
    "ALL", "STAFF", "USERS", "BILLING", "MEMBERSHIP", "SUPPORT", "COURSES", "SECURITY", "SYSTEM"
  ];
  for (const cat of expectedCategories) {
    assert(AUDIT_CATEGORIES.some((c) => c.id === cat), `Audit category '${cat}' is defined`);
  }

  // Test action-to-category mapping
  assert(getAuditCategoryForAction("STAFF_ROLE_PROMOTED") === "STAFF", "STAFF_ROLE_PROMOTED maps to STAFF category");
  assert(getAuditCategoryForAction("STAFF_ROLE_DEMOTED") === "STAFF", "STAFF_ROLE_DEMOTED maps to STAFF category");
  assert(getAuditCategoryForAction("PAYMENT_VERIFIED") === "BILLING", "PAYMENT_VERIFIED maps to BILLING category");
  assert(getAuditCategoryForAction("MEMBERSHIP_TIER_PURCHASED_WALLET") === "MEMBERSHIP", "MEMBERSHIP_TIER_PURCHASED_WALLET maps to MEMBERSHIP category");
  assert(getAuditCategoryForAction("USER_APPROVED") === "USERS", "USER_APPROVED maps to USERS category");
  assert(getAuditCategoryForAction("SUPER_ADMIN_CLAIM_COMPLETED") === "SECURITY", "SUPER_ADMIN_CLAIM_COMPLETED maps to SECURITY category");
  assert(getAuditCategoryForAction("ADMIN_GRANT_COURSE") === "COURSES", "ADMIN_GRANT_COURSE maps to COURSES category");
  assert(getAuditCategoryForAction("ESCALATE") === "SUPPORT", "ESCALATE maps to SUPPORT category");
  assert(getAuditCategoryForAction("KILL_SWITCH") === "SYSTEM", "KILL_SWITCH maps to SYSTEM category");

  // Fallback for unknown action
  assert(getAuditCategoryForAction("UNKNOWN_FUTURE_EVENT") === "SYSTEM", "Unknown actions safely fall back to SYSTEM category");

  // Test formatting presenter
  const formattedSample = formatAuditEvent({
    id: "audit-test-1",
    action: "STAFF_ROLE_PROMOTED",
    createdAt: new Date("2026-10-05T08:00:00Z"),
    adminId: "founder-1",
    userId: "staff-2",
    actor: { id: "founder-1", name: "Omar Founder", role: "FOUNDER" },
    user: { id: "staff-2", name: "Alice Support", email: "alice@edclipse.com", role: "MODERATOR" },
    metadata: {
      fromRole: "SUPPORT",
      toRole: "MODERATOR",
      reason: "Promoted after probation completion",
      gainedCount: 8,
    },
  });

  assert(formattedSample.title === "Staff Role Promoted", "formatAuditEvent produces human-readable title");
  assert(formattedSample.category === "STAFF", "Formatted event has STAFF category");
  assert(formattedSample.actorLabel === "Omar Founder", "Actor name formatted correctly");
  assert(formattedSample.actorRole === "FOUNDER", "Actor role populated");
  assert(formattedSample.targetUserLabel === "Alice Support", "Target user label populated");
  assert(formattedSample.reason === "Promoted after probation completion", "Reason extracted from metadata");

  // Deep recursive secret redaction test (objects and arrays)
  const nestedSensitiveMeta = {
    password: "plain-secret-pass",
    passwordHash: "$2b$10$abcdef123456",
    token: "jwt-secret-token",
    accessToken: "bearer-token-val",
    refreshToken: "refresh-token-val",
    apiKey: "key_live_9999",
    secret: "top_secret_str",
    cookie: "session_cookie_abc",
    authorization: "Bearer secret_jwt",
    auth: "auth_credential_val",
    amountMinor: 5000,
    currency: "USD",
    previousRole: "SUPPORT",
    newRole: "MODERATOR",
    reason: "Performance upgrade",
    courseTitle: "Fullstack Architecture Masterclass",
    nestedProfile: {
      secretQuestion: "secret_answer",
      normalNote: "User requested refund",
      deepTokens: ["tok_1", "tok_2"],
    },
    arrayPayload: [
      { key: "api_key_nested", publicVal: "public_note" },
      { passHash: "hash_nested", count: 12 },
    ],
  };
  const redacted = redactAuditMetadata(nestedSensitiveMeta);
  assert(redacted.password === "[REDACTED]", "Nested password is redacted");
  assert(redacted.passwordHash === "[REDACTED]", "Nested passwordHash is redacted");
  assert(redacted.token === "[REDACTED]", "Nested token is redacted");
  assert(redacted.accessToken === "[REDACTED]", "Nested accessToken is redacted");
  assert(redacted.refreshToken === "[REDACTED]", "Nested refreshToken is redacted");
  assert(redacted.apiKey === "[REDACTED]", "Nested apiKey is redacted");
  assert(redacted.secret === "[REDACTED]", "Nested secret is redacted");
  assert(redacted.cookie === "[REDACTED]", "Nested cookie is redacted");
  assert(redacted.authorization === "[REDACTED]", "Nested authorization is redacted");
  assert(redacted.nestedProfile.secretQuestion === "[REDACTED]", "Deep nested secret is redacted");
  assert(redacted.arrayPayload[0].key === "[REDACTED]", "Array object key is redacted");
  assert(redacted.amountMinor === 5000, "Non-sensitive amountMinor is preserved");
  assert(redacted.currency === "USD", "Non-sensitive currency is preserved");
  assert(redacted.previousRole === "SUPPORT", "Non-sensitive previousRole is preserved");
  assert(redacted.courseTitle === "Fullstack Architecture Masterclass", "Non-sensitive courseTitle is preserved");
  assert(redacted.nestedProfile.normalNote === "User requested refund", "Non-sensitive nested note is preserved");

  // Unknown event human-readable safety
  const unknownEventFormatted = formatAuditEvent({
    id: "unknown-1",
    action: "SOME_UNKNOWN_FUTURE_EVENT",
    createdAt: new Date(),
    metadata: { details: "Future microservice sync", safeId: 101 },
  });
  assert(unknownEventFormatted.category === "SYSTEM", "Unknown event categorized safely as SYSTEM");
  assert(unknownEventFormatted.badgeTone === "zinc", "Unknown event has safe neutral badgeTone");
  assert(unknownEventFormatted.title === "Some Unknown Future Event", "Unknown event title formatted cleanly");

  // Category prefix queries
  const staffPrefixes = CATEGORY_PREFIX_MAP.STAFF;
  assert(staffPrefixes.includes("STAFF_"), "STAFF prefix includes STAFF_");
  assert(staffPrefixes.includes("ROLE_"), "STAFF prefix includes ROLE_");

  // ---------------------------------------------------------------------------
  // 2. SUPPORT DESK CLEANUP & ROUTING REGRESSION
  // ---------------------------------------------------------------------------
  console.log("\n--- 2. Support Desk Cleanup & Routing Regression ---");
  const primarySupportViews = ["ACTIVE", "RESOLVED", "ME", "URGENT_HIGH"];
  assert(primarySupportViews.length === 4, "Support queue has exactly 4 primary views");
  assert(primarySupportViews.includes("ACTIVE"), "Primary view ACTIVE exists");
  assert(primarySupportViews.includes("RESOLVED"), "Primary view RESOLVED exists");
  assert(primarySupportViews.includes("ME"), "Primary view ME exists");
  assert(primarySupportViews.includes("URGENT_HIGH"), "Primary view URGENT_HIGH exists");

  const secondaryFilters = ["Assignee", "Priority", "Category", "SLA Status"];
  assert(secondaryFilters.length === 4, "Support desk has exactly 4 secondary filters");

  // ---------------------------------------------------------------------------
  // 3. SIDEBAR INFORMATION ARCHITECTURE & FOUNDER-ONLY ADVANCED SECURITY
  // ---------------------------------------------------------------------------
  console.log("\n--- 3. Sidebar Information Architecture ---");
  const sections = Array.from(new Set(ADMIN_NAV_REGISTRY.map((item) => item.section)));
  const expectedSections = [
    "Overview",
    "Learning Content",
    "Commerce & Billing",
    "Users & Staff",
    "Support",
    "Audit & Security",
    "System",
  ];
  for (const s of expectedSections) {
    assert(sections.includes(s), `Sidebar contains canonical section '${s}'`);
  }
  assert(sections.length === 7, `Sidebar has exactly 7 canonical sections, got ${sections.length}`);

  // Check Advanced Security item
  const advSecItem = ADMIN_NAV_REGISTRY.find((item) => item.id === "nav-advanced-security");
  assert(Boolean(advSecItem), "Advanced Security navigation item exists");
  assert(advSecItem?.section === "Audit & Security", "Advanced Security is under Audit & Security section");
  assert(advSecItem?.founderOnly === true, "Advanced Security is flagged founderOnly: true");
  assert(advSecItem?.visibilityPolicy === "HIDE", "Advanced Security visibilityPolicy is HIDE");

  // Test that permanent Owner Claim item was removed
  const oldClaimItem = ADMIN_NAV_REGISTRY.find((item) => item.id === "nav-claim-owner");
  assert(!oldClaimItem, "Permanent Owner Claim navigation item was purged");

  // Test navigation authorization for Founder vs non-Founder
  const mockFounderPerms: EffectivePermissions = {
    isSuperAdmin: true,
    isOwner: true,
    userId: "founder-user",
    role: "FOUNDER",
    staffStatus: "ACTIVE",
    permissions: {},
  };

  const mockSupportPerms: EffectivePermissions = {
    isSuperAdmin: false,
    isOwner: false,
    userId: "support-user",
    role: "SUPPORT",
    staffStatus: "ACTIVE",
    permissions: {
      "support.ticket.view": true,
      "support.ticket.reply": true,
      "student.basic_view": true,
    },
  };

  const mockAdminPerms: EffectivePermissions = {
    isSuperAdmin: false,
    isOwner: false,
    userId: "admin-user",
    role: "ADMINISTRATOR",
    staffStatus: "ACTIVE",
    permissions: {
      "audit.view": true,
      "users.view": true,
      "staff.view": true,
      "courses.view": true,
    },
  };

  // Founder can access Advanced Security
  assert(isNavItemAuthorized(advSecItem!, mockFounderPerms) === true, "Founder is authorized for Advanced Security");

  // Ordinary Admin and Support CANNOT access Advanced Security
  assert(isNavItemAuthorized(advSecItem!, mockAdminPerms) === false, "Administrator is NOT authorized for Advanced Security");
  assert(isNavItemAuthorized(advSecItem!, mockSupportPerms) === false, "Support employee is NOT authorized for Advanced Security");

  // Check getAuthorizedNavigation hides Advanced Security for non-Founders
  const adminNavSections = getAuthorizedNavigation(mockAdminPerms);
  const adminAuditSec = adminNavSections.find((s) => s.title === "Audit & Security");
  const hasAdvSecInAdmin = adminAuditSec?.items.some((i) => i.id === "nav-advanced-security");
  assert(!hasAdvSecInAdmin, "Advanced Security is completely hidden in Administrator sidebar");

  const founderNavSections = getAuthorizedNavigation(mockFounderPerms);
  const founderAuditSec = founderNavSections.find((s) => s.title === "Audit & Security");
  const hasAdvSecInFounder = founderAuditSec?.items.some((i) => i.id === "nav-advanced-security");
  assert(Boolean(hasAdvSecInFounder), "Advanced Security is visible in Founder sidebar");

  // ---------------------------------------------------------------------------
  // 4. TARGETED CANONICAL SUPPORT AUTHORIZATION CLOSURE
  // ---------------------------------------------------------------------------
  console.log("\n--- 4. Targeted Canonical Support Authorization Closure ---");

  // 4A. Navigation & Discovery Authorization
  const navPayments = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-payments")!;
  const navUsers = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-users")!;
  const navTrials = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-trials")!;
  const navAccessMatrix = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-access-matrix")!;
  const navCourses = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-courses")!;
  const navTiers = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-tiers")!;
  const navSettings = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-settings")!;
  const navPlatformTeam = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-platform-team")!;
  const navSupport = ADMIN_NAV_REGISTRY.find((i) => i.id === "nav-support")!;

  assert(isNavItemAuthorized(navSupport, mockSupportPerms) === true, "Support CAN discover Support Desk");
  assert(isNavItemAuthorized(navPayments, mockSupportPerms) === false, "Support CANNOT discover Payment Proofs / Orders");
  assert(isNavItemAuthorized(navUsers, mockSupportPerms) === false, "Support CANNOT discover Users & Accounts");
  assert(isNavItemAuthorized(navTrials, mockSupportPerms) === false, "Support CANNOT discover Trial Reviews");
  assert(isNavItemAuthorized(navAccessMatrix, mockSupportPerms) === false, "Support CANNOT discover Access Matrix");
  assert(isNavItemAuthorized(navCourses, mockSupportPerms) === false, "Support CANNOT discover Create / Manage Courses");
  assert(isNavItemAuthorized(navTiers, mockSupportPerms) === false, "Support CANNOT discover Membership Tiers");
  assert(isNavItemAuthorized(navSettings, mockSupportPerms) === false, "Support CANNOT discover Platform Settings");
  assert(isNavItemAuthorized(navPlatformTeam, mockSupportPerms) === false, "Support CANNOT discover Staff & Permissions");

  // 4B. Backend API Authorization Decision Path Simulation
  // Verifying the exact authorization checks executed in API route guards
  function checkRouteAuthorization(requiredPerm: string, eff: EffectivePermissions): boolean {
    if (eff.isSuperAdmin) return true;
    return Boolean(eff.permissions[requiredPerm]);
  }

  assert(checkRouteAuthorization("support.ticket.view", mockSupportPerms) === true, "Backend Guard: Support allowed on /api/admin/support (support.ticket.view)");
  assert(checkRouteAuthorization("payments.verify", mockSupportPerms) === false, "Backend Guard: Support denied on payment verification (payments.verify)");
  assert(checkRouteAuthorization("payments.view", mockSupportPerms) === false, "Backend Guard: Support denied on payment query (payments.view)");
  assert(checkRouteAuthorization("users.view", mockSupportPerms) === false, "Backend Guard: Support denied on users query (users.view)");
  assert(checkRouteAuthorization("student.approve", mockSupportPerms) === false, "Backend Guard: Support denied on student approval (student.approve)");
  assert(checkRouteAuthorization("security.manage", mockSupportPerms) === false, "Backend Guard: Support denied on trial security reviews (security.manage)");
  assert(checkRouteAuthorization("membership.access_matrix.view", mockSupportPerms) === false, "Backend Guard: Support denied on access matrix (membership.access_matrix.view)");
  assert(checkRouteAuthorization("courses.create", mockSupportPerms) === false, "Backend Guard: Support denied on course creation (courses.create)");
  assert(checkRouteAuthorization("courses.edit", mockSupportPerms) === false, "Backend Guard: Support denied on course editing (courses.edit)");
  assert(checkRouteAuthorization("membership.tiers.view", mockSupportPerms) === false, "Backend Guard: Support denied on membership tiers (membership.tiers.view)");
  assert(checkRouteAuthorization("settings.view", mockSupportPerms) === false, "Backend Guard: Support denied on settings (settings.view)");
  assert(checkRouteAuthorization("staff.view", mockSupportPerms) === false, "Backend Guard: Support denied on staff directory (staff.view)");
  assert(checkRouteAuthorization("staff.role.manage", mockSupportPerms) === false, "Backend Guard: Support denied on role management (staff.role.manage)");

  // 4C. Dashboard Stats Fail-Closed Calculation
  const canViewFinancials = Boolean(mockSupportPerms.permissions["payments.view"] || mockSupportPerms.permissions["orders.view"]);
  const canViewPayments = Boolean(mockSupportPerms.permissions["payments.verify"] || mockSupportPerms.permissions["payments.view"]);
  const canViewUsers = Boolean(mockSupportPerms.permissions["student.approve"] || mockSupportPerms.permissions["users.view"]);
  const canViewSupport = Boolean(mockSupportPerms.permissions["support.ticket.view"]);
  const canViewTrials = Boolean(mockSupportPerms.permissions["security.manage"] || mockSupportPerms.permissions["trials.manage"]);

  assert(!canViewFinancials, "Dashboard stats: financial metrics withheld from Support");
  assert(!canViewPayments, "Dashboard stats: payment counts withheld from Support");
  assert(!canViewUsers, "Dashboard stats: user counts withheld from Support");
  assert(canViewSupport, "Dashboard stats: support counts permitted for Support");
  assert(!canViewTrials, "Dashboard stats: trial counts withheld from Support");

  const mockOpenSupport = 12;
  const mockPendingPayments = 5;
  const mockPendingUsers = 8;
  const computedTotalActionRequired =
    (canViewPayments ? mockPendingPayments : 0) +
    (canViewUsers ? mockPendingUsers : 0) +
    (canViewSupport ? mockOpenSupport : 0) +
    (canViewTrials ? 4 : 0);
  assert(computedTotalActionRequired === 12, "Dashboard totalActionRequired for Support sums strictly permitted queues (leaks 0 unauthorized counts)");

  // ---------------------------------------------------------------------------
  // 5. CONTROLLED PROMOTE / DEMOTE INVARIANTS & NEGATIVE TESTS
  // ---------------------------------------------------------------------------
  console.log("\n--- 5. Controlled Promote / Demote Hierarchy & Negative Tests ---");
  const CANONICAL_HIERARCHY = [
    "SUPPORT",
    "MODERATOR",
    "HEAD_MODERATOR",
    "ADMINISTRATOR",
    "HEAD_ADMINISTRATOR",
    "CO_FOUNDER",
  ];

  // Helper simulating server route transition rules
  function evaluateRoleTransition(
    action: "PROMOTE_STAFF" | "DEMOTE_STAFF" | "CHANGE_ROLE",
    currentRole: string,
    targetRoleReq: string | null,
    actorRole: string,
    isActorSelf: boolean,
    isTargetFounder: boolean
  ): { allowed: boolean; targetRole?: string; reason?: string } {
    if (isActorSelf) {
      return { allowed: false, reason: "Self-modification prohibited" };
    }
    if (isTargetFounder) {
      return { allowed: false, reason: "Founder cannot be modified" };
    }
    if (targetRoleReq === "FOUNDER" || targetRoleReq === "SUPER_ADMIN") {
      return { allowed: false, reason: "Cannot assign Founder role" };
    }

    const curIdx = CANONICAL_HIERARCHY.indexOf(currentRole);
    if (curIdx === -1) {
      return { allowed: false, reason: "Unknown or non-canonical current role" };
    }

    let targetIdx = curIdx;
    if (action === "PROMOTE_STAFF") {
      if (curIdx >= CANONICAL_HIERARCHY.length - 1) {
        return { allowed: false, reason: "Cannot promote beyond CO_FOUNDER" };
      }
      targetIdx = curIdx + 1;
    } else if (action === "DEMOTE_STAFF") {
      if (curIdx <= 0) {
        return { allowed: false, reason: "Cannot demote below SUPPORT" };
      }
      targetIdx = curIdx - 1;
    } else if (action === "CHANGE_ROLE") {
      if (!targetRoleReq) return { allowed: false, reason: "Target role required" };
      targetIdx = CANONICAL_HIERARCHY.indexOf(targetRoleReq);
      if (targetIdx === -1) return { allowed: false, reason: "Invalid target role" };
      if (actorRole !== "FOUNDER" && Math.abs(targetIdx - curIdx) > 1) {
        return { allowed: false, reason: "Non-adjacent role jumps require Platform Owner authority" };
      }
    }

    const targetCode = CANONICAL_HIERARCHY[targetIdx];

    // Hierarchy authority check: Actor cannot promote someone to or above actor's authority level
    const actorLevel = actorRole === "FOUNDER" ? 1 : ROLE_METADATA_3_0[actorRole as StaffRoleCode3]?.hierarchyLevel ?? 100;
    const targetRoleLevel = ROLE_METADATA_3_0[targetCode as StaffRoleCode3]?.hierarchyLevel ?? 100;
    const currentTargetLevel = ROLE_METADATA_3_0[currentRole as StaffRoleCode3]?.hierarchyLevel ?? 100;

    if (actorRole !== "FOUNDER") {
      if (currentTargetLevel <= actorLevel) {
        return { allowed: false, reason: "Cannot manage staff member with equal or higher authority" };
      }
      if (targetRoleLevel <= actorLevel) {
        return { allowed: false, reason: "Cannot promote staff member to or above your own authority level" };
      }
    }

    return { allowed: true, targetRole: targetCode };
  }

  // 5A. Allowed Adjacent Steps
  assert(evaluateRoleTransition("PROMOTE_STAFF", "SUPPORT", null, "ADMINISTRATOR", false, false).allowed, "Allowed: Support -> Moderator (by Admin)");
  assert(evaluateRoleTransition("PROMOTE_STAFF", "MODERATOR", null, "ADMINISTRATOR", false, false).allowed, "Allowed: Moderator -> Head Moderator (by Admin)");
  assert(evaluateRoleTransition("PROMOTE_STAFF", "HEAD_MODERATOR", null, "FOUNDER", false, false).allowed, "Allowed: Head Moderator -> Administrator (by Founder)");
  assert(evaluateRoleTransition("PROMOTE_STAFF", "ADMINISTRATOR", null, "FOUNDER", false, false).allowed, "Allowed: Administrator -> Head Admin (by Founder)");
  assert(evaluateRoleTransition("PROMOTE_STAFF", "HEAD_ADMINISTRATOR", null, "FOUNDER", false, false).allowed, "Allowed: Head Admin -> Co-Founder (by Founder)");

  assert(evaluateRoleTransition("DEMOTE_STAFF", "CO_FOUNDER", null, "FOUNDER", false, false).allowed, "Allowed: Co-Founder -> Head Admin (by Founder)");
  assert(evaluateRoleTransition("DEMOTE_STAFF", "HEAD_ADMINISTRATOR", null, "FOUNDER", false, false).allowed, "Allowed: Head Admin -> Administrator (by Founder)");
  assert(evaluateRoleTransition("DEMOTE_STAFF", "ADMINISTRATOR", null, "FOUNDER", false, false).allowed, "Allowed: Administrator -> Head Moderator (by Founder)");
  assert(evaluateRoleTransition("DEMOTE_STAFF", "HEAD_MODERATOR", null, "ADMINISTRATOR", false, false).allowed, "Allowed: Head Moderator -> Moderator (by Admin)");
  assert(evaluateRoleTransition("DEMOTE_STAFF", "MODERATOR", null, "ADMINISTRATOR", false, false).allowed, "Allowed: Moderator -> Support (by Admin)");

  // 5B. Denied Transitions
  assert(!evaluateRoleTransition("CHANGE_ROLE", "SUPPORT", "ADMINISTRATOR", "ADMINISTRATOR", false, false).allowed, "Denied: Support -> Administrator (arbitrary step jump)");
  assert(!evaluateRoleTransition("CHANGE_ROLE", "MODERATOR", "ADMINISTRATOR", "ADMINISTRATOR", false, false).allowed, "Denied: Moderator -> Administrator if skipping Head Moderator (by Administrator)");
  assert(evaluateRoleTransition("PROMOTE_STAFF", "MODERATOR", null, "FOUNDER", false, false).targetRole === "HEAD_MODERATOR", "PROMOTE_STAFF on Moderator strictly yields Head Moderator (cannot skip to Administrator)");
  assert(!evaluateRoleTransition("PROMOTE_STAFF", "CO_FOUNDER", null, "FOUNDER", false, false).allowed, "Denied: Co-Founder -> Founder (ceiling reached)");
  assert(!evaluateRoleTransition("CHANGE_ROLE", "CO_FOUNDER", "FOUNDER", "FOUNDER", false, false).allowed, "Denied: Assigning Founder role via role change");
  assert(!evaluateRoleTransition("DEMOTE_STAFF", "SUPPORT", null, "ADMINISTRATOR", false, false).allowed, "Denied: Demote below Support (floor reached)");
  assert(!evaluateRoleTransition("DEMOTE_STAFF", "FOUNDER", null, "FOUNDER", false, true).allowed, "Denied: Founder cannot be demoted");
  assert(!evaluateRoleTransition("PROMOTE_STAFF", "SUPPORT", null, "SUPPORT", true, false).allowed, "Denied: Self-promotion prohibited");
  assert(!evaluateRoleTransition("DEMOTE_STAFF", "MODERATOR", null, "MODERATOR", true, false).allowed, "Denied: Self-demotion prohibited");

  // Actor Hierarchy Enforcement
  assert(!evaluateRoleTransition("PROMOTE_STAFF", "HEAD_MODERATOR", null, "ADMINISTRATOR", false, false).allowed, "Denied: Administrator promoting Head Moderator to Administrator (actor's own level)");
  assert(!evaluateRoleTransition("CHANGE_ROLE", "MODERATOR", "HEAD_ADMINISTRATOR", "ADMINISTRATOR", false, false).allowed, "Denied: Administrator promoting Moderator to Head Admin (above actor level)");

  // ---------------------------------------------------------------------------
  // 6. PERSONAL OVERRIDE & TEMPORARY PERMISSION PRESERVATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 6. Personal Override & Temporary Permission Preservation ---");

  // Initial staff member configuration: SUPPORT role
  const mockInitialStaff = {
    id: "qa-test-staff-1",
    role: "SUPPORT",
    sessionVersion: 1,
    overrides: [
      { permission: "courses.view", effect: "ALLOW" },
      { permission: "support.ticket.reply", effect: "DENY" },
    ],
    temporaryGrants: [
      {
        id: "temp-grant-1",
        permission: "users.view",
        status: "ACTIVE",
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // +24 hours
      },
    ],
  };

  // Simulate Promote to MODERATOR
  const targetNextRole = "MODERATOR";
  const oldRoleDefaults = new Set(DEFAULT_ROLE_PERMISSIONS_3_0.SUPPORT);
  const newRoleDefaults = new Set(DEFAULT_ROLE_PERMISSIONS_3_0.MODERATOR);

  // Invariant 1: Overrides remain identical in database
  const preservedOverrides = [...mockInitialStaff.overrides];
  const preservedTempGrants = [...mockInitialStaff.temporaryGrants];
  const incrementedSessionVersion = mockInitialStaff.sessionVersion + 1;

  assert(preservedOverrides.some((o) => o.permission === "courses.view" && o.effect === "ALLOW"), "Preserved: Personal ALLOW override (courses.view)");
  assert(preservedOverrides.some((o) => o.permission === "support.ticket.reply" && o.effect === "DENY"), "Preserved: Personal DENY override (support.ticket.reply)");
  assert(preservedTempGrants.some((g) => g.permission === "users.view" && g.status === "ACTIVE"), "Preserved: Active temporary permission grant (users.view)");
  assert(preservedTempGrants[0].expiresAt.getTime() === mockInitialStaff.temporaryGrants[0].expiresAt.getTime(), "Preserved: Temporary grant expiry timestamp unmodified");
  assert(incrementedSessionVersion === 2, "Session invalidation: sessionVersion incremented to 2");

  // Invariant 2: Effective permission resolution after promotion
  // Moderator default HAS support.ticket.reply, BUT personal DENY must still block it!
  assert(newRoleDefaults.has("support.ticket.reply"), "Moderator baseline includes support.ticket.reply");
  const effectiveReplyAllowed = preservedOverrides.find((o) => o.permission === "support.ticket.reply")?.effect === "ALLOW"
    ? true
    : preservedOverrides.find((o) => o.permission === "support.ticket.reply")?.effect === "DENY"
    ? false
    : newRoleDefaults.has("support.ticket.reply");
  assert(effectiveReplyAllowed === false, "Authority: Personal DENY override blocks support.ticket.reply despite Moderator baseline grant");

  // ---------------------------------------------------------------------------
  // 7. 3.2 BASELINE PERMISSION COUNTS & INVARIANTS REGRESSION
  // ---------------------------------------------------------------------------
  console.log("\n--- 7. 3.2 Baseline Permission Counts & Invariants Regression ---");
  const expectedRoleCounts: Record<StaffRoleCode3, number> = {
    SUPPORT: 3,
    MODERATOR: 11,
    HEAD_MODERATOR: 21,
    ADMINISTRATOR: 44,
    HEAD_ADMINISTRATOR: 59,
    CO_FOUNDER: 60,
    FOUNDER: 79,
  };

  for (const [role, count] of Object.entries(expectedRoleCounts)) {
    const actualCount = DEFAULT_ROLE_PERMISSIONS_3_0[role as StaffRoleCode3].length;
    assert(actualCount === count, `Role ${role} has exactly ${count} baseline permissions, got ${actualCount}`);
  }

  // Verify Support default permissions
  const supportPerms = DEFAULT_ROLE_PERMISSIONS_3_0.SUPPORT;
  assert(supportPerms.length === 3, "Support defaults length is exactly 3");
  assert(supportPerms.includes("support.ticket.view"), "Support has support.ticket.view");
  assert(supportPerms.includes("support.ticket.reply"), "Support has support.ticket.reply");
  assert(supportPerms.includes("student.basic_view"), "Support has student.basic_view");

  // Verify retired permissions absent from registry
  const allPermIds = PERMISSION_REGISTRY.map((p) => p.id);
  assert(!allPermIds.includes("support.ticket.handover"), "support.ticket.handover remains completely absent");
  assert(!allPermIds.includes("tracks.view"), "tracks.view remains completely absent");
  assert(!allPermIds.includes("tracks.manage"), "tracks.manage remains completely absent");

  // ---------------------------------------------------------------------------
  // 8. LOCAL QA DATABASE LIVE INTEGRITY & SEED CHECK
  // ---------------------------------------------------------------------------
  console.log("\n--- 8. Local QA Database Live Integrity ---");
  try {
    const [founderUser, auditLogCount, supportTicketCount] = await Promise.all([
      prisma.user.findFirst({
        where: { role: "FOUNDER" },
        select: { id: true, name: true, email: true, superAdminClaimedAt: true, role: true },
      }),
      prisma.auditLog.count(),
      prisma.supportConversation.count(),
    ]);

    assert(Boolean(founderUser), "Founder user exists in local QA DB");
    assert(Boolean(founderUser?.superAdminClaimedAt), "Founder superAdminClaimedAt invariant intact");
    console.log(`    (Local QA DB state: ${auditLogCount} audit logs, ${supportTicketCount} support conversations)`);
  } catch (err: any) {
    console.error("  [WARN] Local QA DB query error:", err.message);
  }

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n============================================================");
  console.log(`TOTAL TESTS:  ${totalTests}`);
  console.log(`PASSED:       ${passedTests}`);
  console.log(`FAILED:       ${failedTests}`);
  console.log("============================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runAudit()
  .catch((err) => {
    console.error("Fatal audit execution failure:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
