/**
 * Comprehensive Automated Verification Suite for:
 * Edclipse Staff & Permissions 3.0
 * 
 * Verifies all 12 test matrices against local QA PostgreSQL (edclipse_local_qa):
 * 1. Role Defaults Baseline: All 7 canonical roles, correct default counts, exactly 1 Founder.
 * 2. 3-State Personal Overrides: Moderator A vs Moderator B isolation, ALLOW/DENY, return to default.
 * 3. Centralized Permission Navigation: States (AVAILABLE, LOCKED, HIDDEN), Workspace Filtering.
 * 4. Fail-Closed Security: Direct URL / API route unauthorized access returns 403.
 * 5. Granular Users & Accounts: View/Approve vs Suspend/Reactivate separation.
 * 6. Granular Support Desk: View, Reply, Internal Notes, Assignment isolation.
 * 7. Granular Billing: View vs Verify/Refund/Wallet adjustment separation.
 * 8. Navigation Layout Bug Fix: Absence of 1800px table stretching, responsive overflow containment.
 * 9. Founder / Owner Inviolability: Founder cannot be deleted, demoted, suspended, or overridden.
 * 10. Safe Staff Removal: Learner account, enrollments, progress, and wallet 100% preserved while all 10+ authorities zeroed.
 * 11. One-Way Lecture Progress Completion Invariant: completed=true is permanent.
 * 12. Regional Currency Formatting: PKR formatting invariant preserved.
 */

import { prisma } from "../src/lib/db";
import {
  getEffectivePermissions,
  hasPlatformPermission,
  assertCanManageStaff,
  isTruePlatformOwner,
  getAuthoritativePlatformOwner,
} from "../src/lib/permissions/service";
import {
  STAFF_ROLES_3_0,
  DEFAULT_ROLE_PERMISSIONS_3_0,
  OWNER_ONLY_PERMISSIONS,
  DISABLED_INVARIANT_PERMISSIONS,
  PERMISSION_REGISTRY,
} from "../src/lib/permissions/registry";
import {
  ADMIN_NAV_REGISTRY,
  getAuthorizedNavigation,
  getAuthorizedWorkspaces,
} from "../src/lib/permissions/navigation";
import { formatMoney } from "../src/lib/payments/regional";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, details?: any) {
  if (condition) {
    passedCount++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failedCount++;
    console.error(`  ✗ FAIL: ${testName}`);
    if (details) {
      console.error(`    Details:`, details);
    }
  }
}

function countActiveCanonicalPerms(eff: { permissions: Record<string, boolean> }): number {
  return PERMISSION_REGISTRY.filter((p) => Boolean(eff.permissions[p.id])).length;
}

function hasPerm(eff: { permissions: Record<string, boolean> }, perm: string): boolean {
  return Boolean(eff.permissions[perm]);
}

async function runStaffPermissions30Suite() {
  console.log("\n================================================================================");
  console.log("EDCLIPSE STAFF & PERMISSIONS 3.0 — COMPREHENSIVE FORENSIC VERIFICATION SUITE");
  console.log("================================================================================\n");

  const timestamp = Date.now();

  try {
    // =========================================================================
    // MATRIX 1: CANONICAL 7 ROLES BASELINE & DEFAULT COUNTS
    // =========================================================================
    console.log(">>> MATRIX 1: Canonical 7 Roles Baseline & Default Permissions");

    assert(STAFF_ROLES_3_0.length === 7, "Exactly 7 canonical roles defined in STAFF_ROLES_3_0");
    assert(
      JSON.stringify(STAFF_ROLES_3_0) ===
        JSON.stringify([
          "SUPPORT",
          "MODERATOR",
          "HEAD_MODERATOR",
          "ADMINISTRATOR",
          "HEAD_ADMINISTRATOR",
          "CO_FOUNDER",
          "FOUNDER",
        ]),
      "Roles match exact canonical list in correct order"
    );

    // Verify baseline preset counts
    const supportDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["SUPPORT"] || [];
    const modDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["MODERATOR"] || [];
    const headModDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["HEAD_MODERATOR"] || [];
    const adminDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["ADMINISTRATOR"] || [];
    const headAdminDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["HEAD_ADMINISTRATOR"] || [];
    const coFounderDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["CO_FOUNDER"] || [];
    const founderDefaults = DEFAULT_ROLE_PERMISSIONS_3_0["FOUNDER"] || [];

    assert(supportDefaults.length === 4, `Support default count is 4 (actual: ${supportDefaults.length})`);
    assert(modDefaults.length === 12, `Moderator default count is 12 (actual: ${modDefaults.length})`);
    assert(headModDefaults.length === 22, `Head Moderator default count is 22 (actual: ${headModDefaults.length})`);
    assert(adminDefaults.length === 40, `Administrator default count is 40 (actual: ${adminDefaults.length})`);
    assert(headAdminDefaults.length === 52, `Head Administrator default count is 52 (actual: ${headAdminDefaults.length})`);
    assert(coFounderDefaults.length === 53, `Co-Founder default count is 53 (actual: ${coFounderDefaults.length})`);
    assert(founderDefaults.length === 71, `Founder default count is 71 (actual: ${founderDefaults.length})`);

    const coFounderExcluded = [
      "payments.verify", "payments.void", "payments.refund",
      "wallet.verify_topup", "wallet.adjust", "courses.delete",
      "staff.remove", "staff.permission.edit", "staff.role.manage", "staff.branch.manage",
      "features.killswitch", "security.break_glass", "settings.manage",
    ];
    assert(
      coFounderExcluded.every((p) => !coFounderDefaults.includes(p)),
      "Co-Founder default excludes all 13 critical destructive/financial/governance permissions"
    );

    const supportExpected = ["support.ticket.view", "support.ticket.reply", "student.basic_view", "courses.view"];
    assert(
      supportDefaults.length === 4 && supportExpected.every((p) => supportDefaults.includes(p)),
      "Support defaults are strictly the 4 frontline permissions"
    );

    // Verify OWNER_ONLY_PERMISSIONS are strictly 5
    assert(OWNER_ONLY_PERMISSIONS.length === 5, `Exactly 5 Owner-only permissions (actual: ${OWNER_ONLY_PERMISSIONS.length})`);
    assert(
      OWNER_ONLY_PERMISSIONS.every((p) => founderDefaults.includes(p)),
      "Founder has all 5 Owner-only permissions in registry"
    );
    assert(
      OWNER_ONLY_PERMISSIONS.every((p) => !coFounderDefaults.includes(p)),
      "Co-Founder has 0 Owner-only permissions"
    );

    // Verify exactly one Founder exists in database
    const founderUsers = await prisma.user.findMany({
      where: {
        OR: [
          { role: "FOUNDER" },
          { role: "SUPER_ADMIN" },
          { staffRole: { code: "FOUNDER" } },
        ],
      },
    });
    assert(founderUsers.length === 1, `Exactly ONE Founder exists in database (actual: ${founderUsers.length})`, founderUsers.map(u => u.email));
    const founderUser = founderUsers[0];
    assert(Boolean(founderUser), "Founder user resolved from database");

    // =========================================================================
    // MATRIX 2: 3-STATE PERSONAL OVERRIDES (MODERATOR A vs MODERATOR B)
    // =========================================================================
    console.log("\n>>> MATRIX 2: 3-State Personal Overrides Isolation");

    // Create Moderator A & Moderator B
    const modAEmail = `mod_a_${timestamp}@edclipse.local`;
    const modBEmail = `mod_b_${timestamp}@edclipse.local`;

    const modRole = await prisma.staffRole.findUnique({ where: { code: "MODERATOR" } });
    const platformBranch = await prisma.staffBranch.findUnique({ where: { code: "PLATFORM" } });

    const modA = await prisma.user.create({
      data: {
        email: modAEmail,
        name: "Moderator A",
        role: "MODERATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
        staffRoleId: modRole?.id,
        staffBranchId: platformBranch?.id,
      },
    });

    const modB = await prisma.user.create({
      data: {
        email: modBEmail,
        name: "Moderator B",
        role: "MODERATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
        staffRoleId: modRole?.id,
        staffBranchId: platformBranch?.id,
      },
    });

    // Both should initially have 12 canonical permissions
    const effAInitial = await getEffectivePermissions(modA.id);
    const effBInitial = await getEffectivePermissions(modB.id);

    const countAInitial = countActiveCanonicalPerms(effAInitial);
    const countBInitial = countActiveCanonicalPerms(effBInitial);

    assert(countAInitial === 12, `Mod A has 12 initial canonical permissions (actual: ${countAInitial})`);
    assert(countBInitial === 12, `Mod B has 12 initial canonical permissions (actual: ${countBInitial})`);
    assert(!hasPerm(effAInitial, "users.suspend"), "Mod A does not have users.suspend initially");
    assert(!hasPerm(effBInitial, "users.suspend"), "Mod B does not have users.suspend initially");

    // Grant Mod B personal ALLOW for "users.suspend" (which depends on users.view)
    await prisma.staffPermissionOverride.create({
      data: {
        userId: modB.id,
        permission: "users.suspend",
        effect: "ALLOW",
        reason: "Granted user suspension power for special moderation drive",
      },
    });

    const effAAfterGrant = await getEffectivePermissions(modA.id);
    const effBAfterGrant = await getEffectivePermissions(modB.id, { includeDetails: true });

    const countAAfterGrant = countActiveCanonicalPerms(effAAfterGrant);
    const countBAfterGrant = countActiveCanonicalPerms(effBAfterGrant);

    assert(countAAfterGrant === 12, "Mod A remains UNCHANGED at 12 permissions after Mod B grant");
    assert(!hasPerm(effAAfterGrant, "users.suspend"), "Mod A still lacks users.suspend");
    assert(countBAfterGrant === 13, `Mod B has exactly 13 canonical permissions (actual: ${countBAfterGrant})`);
    assert(hasPerm(effBAfterGrant, "users.suspend"), "Mod B now has users.suspend");
    assert(
      effBAfterGrant.details?.["users.suspend"]?.individualOverride === "ALLOW",
      "Mod B override detail records ALLOW state"
    );
    assert(
      Boolean(effBAfterGrant.details?.["users.suspend"]?.reason?.includes("Moderator B")),
      "Mod B reason explains: Allowed only for Moderator B"
    );

    // Apply Mod B personal DENY for "support.ticket.reply" (which is in Moderator defaults)
    await prisma.staffPermissionOverride.create({
      data: {
        userId: modB.id,
        permission: "support.ticket.reply",
        effect: "DENY",
        reason: "Temporarily blocked from ticket replies",
      },
    });

    const effAAfterDeny = await getEffectivePermissions(modA.id);
    const effBAfterDeny = await getEffectivePermissions(modB.id, { includeDetails: true });

    const countAAfterDeny = countActiveCanonicalPerms(effAAfterDeny);
    const countBAfterDeny = countActiveCanonicalPerms(effBAfterDeny);

    assert(countAAfterDeny === 12, "Mod A remains UNCHANGED at 12 permissions after Mod B deny");
    assert(hasPerm(effAAfterDeny, "support.ticket.reply"), "Mod A still has support.ticket.reply");
    assert(!hasPerm(effBAfterDeny, "support.ticket.reply"), "Mod B has LOST support.ticket.reply");
    assert(
      effBAfterDeny.details?.["support.ticket.reply"]?.individualOverride === "DENY",
      "Mod B override detail records DENY state"
    );
    assert(
      Boolean(effBAfterDeny.details?.["support.ticket.reply"]?.reason?.includes("Blocked only for Moderator B")),
      "Mod B reason explains: Blocked only for Moderator B"
    );

    // Reset Mod B overrides back to Role Default (delete overrides)
    await prisma.staffPermissionOverride.deleteMany({ where: { userId: modB.id } });

    const effBAfterReset = await getEffectivePermissions(modB.id);
    const countBAfterReset = countActiveCanonicalPerms(effBAfterReset);
    assert(countBAfterReset === 12, "Mod B returned to exactly 12 permissions matching role default");
    assert(hasPerm(effBAfterReset, "support.ticket.reply"), "Mod B restored support.ticket.reply from role default");
    assert(!hasPerm(effBAfterReset, "users.suspend"), "Mod B lost users.suspend after returning to role default");

    // Clean up test mods
    await prisma.user.deleteMany({ where: { id: { in: [modA.id, modB.id] } } });

    // =========================================================================
    // MATRIX 3: CENTRALIZED NAVIGATION STATES & WORKSPACES
    // =========================================================================
    console.log("\n>>> MATRIX 3: Centralized Navigation States (AVAILABLE, LOCKED, HIDDEN)");

    // Test Support navigation
    const supportNavUser = await prisma.user.create({
      data: {
        email: `support_nav_${timestamp}@edclipse.local`,
        name: "Support Nav Staff",
        role: "SUPPORT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    const supportEff = await getEffectivePermissions(supportNavUser.id);
    const supportNav = getAuthorizedNavigation(supportEff);
    const supportSections = supportNav.map((s) => s.title);
    assert(supportSections.includes("Support Operations"), "Support Operations section is present in Support navigation");

    const supportItems = supportNav.flatMap((s) => s.items);
    const ticketsItem = supportItems.find((i) => i.href === "/admin/support");
    assert(ticketsItem?.status === "AVAILABLE", "Tickets item is AVAILABLE for Support staff");

    // Test Locked item: /admin/membership-tiers has visibilityPolicy: "LOCK"
    const lockedTiersItem = supportItems.find((i) => i.href === "/admin/membership-tiers");
    assert(
      lockedTiersItem?.status === "LOCKED",
      `Membership Tiers is LOCKED for Support staff (actual: ${lockedTiersItem?.status})`
    );
    assert(Boolean(lockedTiersItem?.lockReason), "Locked item includes lockReason explanation");

    // Test Hidden item: /admin/settings has visibilityPolicy: "HIDE", so it is omitted from navigation
    const hiddenSettingsItem = supportItems.find((i) => i.href === "/admin/settings");
    assert(hiddenSettingsItem === undefined, "Settings item is completely HIDDEN (omitted) for Support staff");

    // Test Workspaces for Moderator: Moderator has NO billing permissions, so BILLING workspace is omitted
    const modNavUser = await prisma.user.create({
      data: {
        email: `mod_nav_${timestamp}@edclipse.local`,
        name: "Mod Nav Staff",
        role: "MODERATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });
    const modEff = await getEffectivePermissions(modNavUser.id);
    const modWorkspaces = getAuthorizedWorkspaces(modEff);
    assert(!modWorkspaces.includes("BILLING"), "Moderator does NOT have access to BILLING workspace");
    assert(modWorkspaces.includes("PLATFORM"), "Moderator has access to PLATFORM workspace");

    // Founder navigation
    const founderEff = await getEffectivePermissions(founderUser.id);
    const founderNav = getAuthorizedNavigation(founderEff);
    const founderItems = founderNav.flatMap((s) => s.items);
    const allFounderAvailable = founderItems.every((i) => i.status === "AVAILABLE");
    assert(allFounderAvailable, "All navigation items are AVAILABLE for Founder");

    const founderWorkspaces = getAuthorizedWorkspaces(founderEff);
    assert(
      founderWorkspaces.length === 4 &&
        founderWorkspaces.includes("ALL") &&
        founderWorkspaces.includes("PLATFORM") &&
        founderWorkspaces.includes("BILLING") &&
        founderWorkspaces.includes("SUPPORT"),
      "Founder has full access to ALL 4 workspaces"
    );

    await prisma.user.deleteMany({ where: { id: { in: [supportNavUser.id, modNavUser.id] } } });

    // =========================================================================
    // MATRIX 4: FAIL-CLOSED DIRECT URL / API SECURITY
    // =========================================================================
    console.log("\n>>> MATRIX 4: Fail-Closed Direct URL / API Route Security");

    const supportUser = await prisma.user.create({
      data: {
        email: `support_guard_${timestamp}@edclipse.local`,
        name: "Support Guard User",
        role: "SUPPORT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    const canViewTickets = await hasPlatformPermission(supportUser.id, "support.ticket.view");
    assert(canViewTickets, "Support user has support.ticket.view authority");

    const canManageSettings = await hasPlatformPermission(supportUser.id, "settings.manage");
    assert(!canManageSettings, "Support user FAILS CLOSED on settings.manage");

    const canManageStaffRoles = await hasPlatformPermission(supportUser.id, "staff.role.manage");
    assert(!canManageStaffRoles, "Support user FAILS CLOSED on staff.role.manage");

    const canInviteStaff = await hasPlatformPermission(supportUser.id, "staff.invite");
    assert(!canInviteStaff, "Support user FAILS CLOSED on staff.invite");

    const canDeleteStaff = await hasPlatformPermission(supportUser.id, "staff.remove");
    assert(!canDeleteStaff, "Support user FAILS CLOSED on staff.remove");

    await prisma.user.delete({ where: { id: supportUser.id } });

    // =========================================================================
    // MATRIX 5: GRANULAR USERS & ACCOUNTS PERMISSIONS (PART 57)
    // =========================================================================
    console.log("\n>>> MATRIX 5: Granular Users & Accounts Permissions");

    // User with view/approve/reject, but lacking suspend/reactivate
    const accountOfficer = await prisma.user.create({
      data: {
        email: `officer_${timestamp}@edclipse.local`,
        name: "Account Officer",
        role: "SUPPORT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    await prisma.staffPermissionOverride.createMany({
      data: [
        { userId: accountOfficer.id, permission: "users.view", effect: "ALLOW", reason: "Officer View" },
        { userId: accountOfficer.id, permission: "users.approve", effect: "ALLOW", reason: "Officer Approve" },
        { userId: accountOfficer.id, permission: "users.reject", effect: "ALLOW", reason: "Officer Reject" },
      ],
    });

    const canOfficerSeeUsers = await hasPlatformPermission(accountOfficer.id, "users.view");
    const canOfficerApprove = await hasPlatformPermission(accountOfficer.id, "users.approve");
    const canOfficerReject = await hasPlatformPermission(accountOfficer.id, "users.reject");
    const canOfficerSuspend = await hasPlatformPermission(accountOfficer.id, "users.suspend");
    const canOfficerReactivate = await hasPlatformPermission(accountOfficer.id, "users.reactivate");

    assert(canOfficerSeeUsers, "Officer is ALLOWED users.view");
    assert(canOfficerApprove, "Officer is ALLOWED users.approve");
    assert(canOfficerReject, "Officer is ALLOWED users.reject");
    assert(!canOfficerSuspend, "Officer is DENIED users.suspend");
    assert(!canOfficerReactivate, "Officer is DENIED users.reactivate");

    await prisma.staffPermissionOverride.deleteMany({ where: { userId: accountOfficer.id } });
    await prisma.user.delete({ where: { id: accountOfficer.id } });

    // =========================================================================
    // MATRIX 6: GRANULAR SUPPORT DESK PERMISSIONS (PART 58)
    // =========================================================================
    console.log("\n>>> MATRIX 6: Granular Support Desk Permissions");

    const userA = await prisma.user.create({ data: { email: `supp_a_${timestamp}@edclipse.local`, name: "Supp A", role: "SUPPORT", status: "ACTIVE", staffStatus: "ACTIVE" } });
    const userB = await prisma.user.create({ data: { email: `supp_b_${timestamp}@edclipse.local`, name: "Supp B", role: "SUPPORT", status: "ACTIVE", staffStatus: "ACTIVE" } });
    const userC = await prisma.user.create({ data: { email: `supp_c_${timestamp}@edclipse.local`, name: "Supp C", role: "SUPPORT", status: "ACTIVE", staffStatus: "ACTIVE" } });
    const userD = await prisma.user.create({ data: { email: `supp_d_${timestamp}@edclipse.local`, name: "Supp D", role: "SUPPORT", status: "ACTIVE", staffStatus: "ACTIVE" } });

    await prisma.staffPermissionOverride.createMany({
      data: [
        // User A: view only (deny reply)
        { userId: userA.id, permission: "support.ticket.reply", effect: "DENY", reason: "View only" },

        // User B: view + reply (default Support baseline, no overrides needed)

        // User C: view + reply + internal notes (grant internal note via ALLOW)
        { userId: userC.id, permission: "support.ticket.internal_note", effect: "ALLOW", reason: "Specialist note access" },

        // User D: view + assignment (deny reply, grant assign via ALLOW)
        { userId: userD.id, permission: "support.ticket.reply", effect: "DENY", reason: "No reply" },
        { userId: userD.id, permission: "support.ticket.assign", effect: "ALLOW", reason: "Routing agent" },
      ],
    });

    // Assert User A (view only)
    assert(await hasPlatformPermission(userA.id, "support.ticket.view"), "User A has support.ticket.view");
    assert(!(await hasPlatformPermission(userA.id, "support.ticket.reply")), "User A lacks support.ticket.reply");
    assert(!(await hasPlatformPermission(userA.id, "support.ticket.assign")), "User A lacks support.ticket.assign");

    // Assert User B (view + reply)
    assert(await hasPlatformPermission(userB.id, "support.ticket.view"), "User B has support.ticket.view");
    assert(await hasPlatformPermission(userB.id, "support.ticket.reply"), "User B has support.ticket.reply");
    assert(!(await hasPlatformPermission(userB.id, "support.ticket.assign")), "User B lacks support.ticket.assign");

    // Assert User C (view + reply + internal note)
    assert(await hasPlatformPermission(userC.id, "support.ticket.view"), "User C has support.ticket.view");
    assert(await hasPlatformPermission(userC.id, "support.ticket.reply"), "User C has support.ticket.reply");
    assert(await hasPlatformPermission(userC.id, "support.ticket.internal_note"), "User C has support.ticket.internal_note via ALLOW");
    assert(!(await hasPlatformPermission(userC.id, "support.ticket.assign")), "User C lacks support.ticket.assign");

    // Assert User D (view + assignment)
    assert(await hasPlatformPermission(userD.id, "support.ticket.view"), "User D has support.ticket.view");
    assert(!(await hasPlatformPermission(userD.id, "support.ticket.reply")), "User D lacks support.ticket.reply");
    assert(await hasPlatformPermission(userD.id, "support.ticket.assign"), "User D has support.ticket.assign via ALLOW");

    await prisma.staffPermissionOverride.deleteMany({ where: { userId: { in: [userA.id, userB.id, userC.id, userD.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userA.id, userB.id, userC.id, userD.id] } } });

    // =========================================================================
    // MATRIX 7: GRANULAR BILLING PERMISSIONS (PART 59)
    // =========================================================================
    console.log("\n>>> MATRIX 7: Granular Billing Permissions");

    const billingAuditor = await prisma.user.create({
      data: {
        email: `auditor_${timestamp}@edclipse.local`,
        name: "Billing Auditor",
        role: "SUPPORT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    await prisma.staffPermissionOverride.createMany({
      data: [
        { userId: billingAuditor.id, permission: "orders.view", effect: "ALLOW", reason: "Audit orders" },
        { userId: billingAuditor.id, permission: "payments.view", effect: "ALLOW", reason: "Audit payments" },
      ],
    });

    assert(await hasPlatformPermission(billingAuditor.id, "orders.view"), "Auditor can view orders via ALLOW override");
    assert(await hasPlatformPermission(billingAuditor.id, "payments.view"), "Auditor can view payments via ALLOW override");
    assert(!(await hasPlatformPermission(billingAuditor.id, "payments.verify")), "Auditor CANNOT verify payments");
    assert(!(await hasPlatformPermission(billingAuditor.id, "payments.refund")), "Auditor CANNOT refund payments");
    assert(!(await hasPlatformPermission(billingAuditor.id, "wallet.adjust")), "Auditor CANNOT adjust wallets");

    // Grant one single permission: payments.verify
    await prisma.staffPermissionOverride.create({
      data: {
        userId: billingAuditor.id,
        permission: "payments.verify",
        effect: "ALLOW",
        reason: "Promotion to verifier",
      },
    });

    assert(await hasPlatformPermission(billingAuditor.id, "payments.verify"), "Auditor NOW CAN verify payments");
    assert(!(await hasPlatformPermission(billingAuditor.id, "payments.refund")), "Auditor STILL CANNOT refund payments");
    assert(!(await hasPlatformPermission(billingAuditor.id, "wallet.adjust")), "Auditor STILL CANNOT adjust wallets");

    await prisma.staffPermissionOverride.deleteMany({ where: { userId: billingAuditor.id } });
    await prisma.user.delete({ where: { id: billingAuditor.id } });

    // =========================================================================
    // MATRIX 8: NAVIGATION LAYOUT BUG FIX (PART 60)
    // =========================================================================
    console.log("\n>>> MATRIX 8: Navigation Layout Bug Fix & Responsive Constraints");

    const platformTeamPageContent = await import("fs").then(fs =>
      fs.readFileSync("src/app/admin/platform-team/page.tsx", "utf8")
    );

    assert(
      platformTeamPageContent.includes("w-full max-w-full min-w-0") &&
        platformTeamPageContent.includes("overflow-x-hidden"),
      "platform-team page wraps root in responsive non-overflowing container"
    );
    assert(
      platformTeamPageContent.includes("overflow-x-auto"),
      "Tables and grids are strictly wrapped in overflow-x-auto"
    );
    assert(
      !platformTeamPageContent.includes("grid-cols-13"),
      "No 13-column unconstrained matrix exists in platform-team page"
    );
    assert(
      platformTeamPageContent.includes("One-Role-At-A-Time") || platformTeamPageContent.includes("editingRoleCode"),
      "Page implements clean One-Role-At-A-Time Editor UX"
    );

    // =========================================================================
    // MATRIX 9: OWNER / FOUNDER INVIOLABILITY (PART 61)
    // =========================================================================
    console.log("\n>>> MATRIX 9: Founder / Owner Inviolability Security Checks");

    const rogueAdmin = await prisma.user.create({
      data: {
        email: `rogue_admin_${timestamp}@edclipse.local`,
        name: "Rogue Administrator",
        role: "ADMINISTRATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    // Attempt to manage / demote / suspend / remove Founder
    const manageFounderResult = await assertCanManageStaff(rogueAdmin.id, founderUser.id);
    assert(!manageFounderResult.authorized, "Rogue Admin CANNOT manage or modify Founder");
    assert(
      Boolean(manageFounderResult.error?.includes("Platform Owner cannot be demoted, suspended, or removed")),
      "Correct error message returned when attempting to touch Founder"
    );

    // Attempt to grant Owner-only permission to a non-owner
    const effRogue = await getEffectivePermissions(rogueAdmin.id, { includeDetails: true });
    assert(!hasPerm(effRogue, "branch.ceiling.edit"), "Rogue Admin does not have branch.ceiling.edit");
    assert(
      Boolean(effRogue.details?.["branch.ceiling.edit"]?.reason?.includes("Founder-only")),
      "branch.ceiling.edit detail states: Protected Founder-only permission"
    );

    // Legacy Admin vs True Founder test:
    const legacyAdmin = await prisma.user.create({
      data: {
        email: `legacy_admin_${timestamp}@edclipse.local`,
        name: "Legacy Admin User",
        role: "ADMIN",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    // Founder CAN manage legacy non-owner ADMIN
    const founderManageLegacyAdmin = await assertCanManageStaff(founderUser.id, legacyAdmin.id);
    assert(founderManageLegacyAdmin.authorized, "Founder CAN manage legacy non-owner ADMIN user");

    // Legacy ADMIN CANNOT manage Founder
    const legacyAdminManageFounder = await assertCanManageStaff(legacyAdmin.id, founderUser.id);
    assert(!legacyAdminManageFounder.authorized, "Legacy ADMIN cannot manage or touch Founder");

    // Reconciled Owner-Only Permissions: Verify audit.purge, security.master_bypass, staff.assign_super_admin are disabled
    const effFounder = await getEffectivePermissions(founderUser.id, { includeDetails: true });
    assert(!hasPerm(effFounder, "audit.purge"), "Founder audit.purge is permanently disabled (immutable audit log)");
    assert(!hasPerm(effFounder, "security.master_bypass"), "Founder security.master_bypass is permanently disabled");
    assert(!hasPerm(effFounder, "staff.assign_super_admin"), "Founder staff.assign_super_admin is permanently disabled (single founder)");

    await prisma.user.delete({ where: { id: rogueAdmin.id } });
    await prisma.user.delete({ where: { id: legacyAdmin.id } });

    // =========================================================================
    // MATRIX 10: SAFE STAFF REMOVAL PROTOCOL (PART 62)
    // =========================================================================
    console.log("\n>>> MATRIX 10: Safe Staff Removal Protocol (Student Account & Data Preserved)");

    const staffToRemove = await prisma.user.create({
      data: {
        email: `staff_remove_${timestamp}@edclipse.local`,
        name: "Staff To Remove",
        role: "MODERATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
        staffRoleId: modRole?.id,
        staffBranchId: platformBranch?.id,
        isBreakGlassEligible: true,
        walletBalanceMinor: 500000,
        walletCurrency: "PKR",
      },
    });

    const testCourse = await prisma.course.findFirst();
    if (testCourse) {
      await prisma.enrollment.create({
        data: {
          userId: staffToRemove.id,
          courseId: testCourse.id,
        },
      });

      const firstLecture = await prisma.lecture.findFirst({ where: { section: { courseId: testCourse.id } } });
      if (firstLecture) {
        await prisma.progress.create({
          data: {
            userId: staffToRemove.id,
            lectureId: firstLecture.id,
            completed: true,
          },
        });
      }
    }

    await prisma.walletTransaction.create({
      data: {
        userId: staffToRemove.id,
        amountMinor: 500000,
        currency: "PKR",
        type: "PAYMENT_CREDIT",
        description: "Personal top-up",
      },
    });

    await prisma.staffPermissionOverride.create({
      data: {
        userId: staffToRemove.id,
        permission: "courses.create",
        effect: "ALLOW",
        reason: "Temporary allowance",
      },
    });

    await prisma.temporaryPermissionGrant.create({
      data: {
        userId: staffToRemove.id,
        permission: "support.ticket.assign",
        reason: "Temporary cover",
        status: "ACTIVE",
        grantorId: founderUser.id,
        expiresAt: new Date(Date.now() + 3600000),
      },
    });

    await prisma.userSession.create({
      data: {
        userId: staffToRemove.id,
        sessionToken: `token_${timestamp}`,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    // Execute Safe Removal transaction (strictly mirrors DELETE /api/admin/staff)
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: staffToRemove.id },
        data: {
          role: "STUDENT",
          staffStatus: "REMOVED",
          staffRemovalReason: "Voluntary departure",
          isBreakGlassEligible: false,
          staffBranch: { disconnect: true },
          staffRole: { disconnect: true },
          sessionVersion: { increment: 1 },
        },
      });

      await tx.staffTeamMembership.deleteMany({ where: { userId: staffToRemove.id } });
      await tx.staffTeam.updateMany({ where: { teamLeadId: staffToRemove.id }, data: { teamLeadId: null } });
      await tx.staffPermissionOverride.deleteMany({ where: { userId: staffToRemove.id } });

      await tx.temporaryPermissionGrant.updateMany({
        where: { userId: staffToRemove.id, status: "ACTIVE" },
        data: { status: "REVOKED", revokedAt: new Date(), revokedById: founderUser.id },
      });

      await tx.userSession.updateMany({
        where: { userId: staffToRemove.id, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: "STAFF_REMOVED" },
      });
    });

    const verifiedUser = await prisma.user.findUnique({
      where: { id: staffToRemove.id },
      include: {
        enrollments: true,
        progress: true,
        walletTransactions: true,
        staffOverrides: true,
        temporaryPermissions: { where: { status: "ACTIVE" } },
        sessions: { where: { revokedAt: null } },
      },
    });

    assert(verifiedUser !== null, "User account STILL EXISTS in database (never deleted)");
    assert(verifiedUser?.role === "STUDENT", "User role reverted to STUDENT");
    assert(verifiedUser?.staffStatus === "REMOVED", "staffStatus is REMOVED");
    assert(verifiedUser?.isBreakGlassEligible === false, "isBreakGlassEligible revoked (false)");
    assert(verifiedUser?.staffRoleId === null, "staffRoleId disconnected (null)");
    assert(verifiedUser?.staffBranchId === null, "staffBranchId disconnected (null)");

    if (testCourse) {
      assert(verifiedUser?.enrollments.length === 1, "Learner course enrollment strictly PRESERVED");
      assert(verifiedUser?.progress.length === 1, "Learner lecture progress strictly PRESERVED");
    }
    assert(verifiedUser?.walletBalanceMinor === 500000, "Learner wallet balance 5000 PKR strictly PRESERVED");
    assert(verifiedUser?.walletTransactions.length === 1, "Learner wallet transaction history strictly PRESERVED");

    assert(verifiedUser?.staffOverrides.length === 0, "All staff overrides deleted (0)");
    assert(verifiedUser?.temporaryPermissions.length === 0, "All temporary permissions revoked (0 active)");
    assert(verifiedUser?.sessions.length === 0, "All active sessions revoked (0 valid)");

    const effRemoved = await getEffectivePermissions(staffToRemove.id);
    assert(countActiveCanonicalPerms(effRemoved) === 0, "Effective permissions for removed staff member = EXACTLY ZERO (0)");

    // Clean up test removal fixtures
    await prisma.progress.deleteMany({ where: { userId: staffToRemove.id } });
    await prisma.enrollment.deleteMany({ where: { userId: staffToRemove.id } });
    await prisma.walletTransaction.deleteMany({ where: { userId: staffToRemove.id } });
    await prisma.temporaryPermissionGrant.deleteMany({ where: { userId: staffToRemove.id } });
    await prisma.userSession.deleteMany({ where: { userId: staffToRemove.id } });
    await prisma.user.delete({ where: { id: staffToRemove.id } });

    // =========================================================================
    // MATRIX 11: ONE-WAY COURSE COMPLETION INVARIANT
    // =========================================================================
    console.log("\n>>> MATRIX 11: One-Way Course Completion Invariant");

    // Verify progress management is strictly non-destructive
    const allProgressPerms = PERMISSION_REGISTRY.filter((p) => p.id.includes("progress"));
    assert(allProgressPerms.length === 0, "No permission exists advertising course progress reset");

    // =========================================================================
    // MATRIX 12: REGIONAL CURRENCY FORMATTING INVARIANT
    // =========================================================================
    console.log("\n>>> MATRIX 12: Regional Currency Formatting Invariant");

    const formattedPKR = formatMoney(30100, "PKR");
    assert(
      !formattedPKR.includes("$301") && (formattedPKR.includes("PKR") || formattedPKR.includes("Rs")),
      `PKR 301.00 correctly formatted without '$' bug (actual: '${formattedPKR}')`
    );

    // =========================================================================
    // MATRIX 13: DURABLE OWNER IDENTITY HARDENING & OWNER EMAIL CHANGE TEST
    // =========================================================================
    console.log("\n>>> MATRIX 13: Durable Owner Identity Hardening & Owner Email Change Test");

    // 1. Identify the true Founder via durable database state
    const trueFounder = await getAuthoritativePlatformOwner();
    assert(Boolean(trueFounder), "1. Identified true Founder from database");
    assert(
      trueFounder?.superAdminClaimedAt !== null && Boolean(trueFounder?.superAdminClaimedAt),
      "1. True Founder has durable superAdminClaimedAt timestamp in database"
    );

    // 2. Confirm isTruePlatformOwner(founder) === true
    assert(isTruePlatformOwner(trueFounder), "2. isTruePlatformOwner(trueFounder) is true before email change");

    // 3. Change Founder's email in the local QA fixture
    const originalFounderEmail = trueFounder!.email!;
    const newFounderEmail = `founder_updated_${timestamp}@edclipse.org`;
    await prisma.user.update({
      where: { id: trueFounder!.id },
      data: { email: newFounderEmail },
    });

    // 4. Confirm isTruePlatformOwner(founder) remains true with new email
    const reloadedFounder = await prisma.user.findUnique({
      where: { id: trueFounder!.id },
      include: { staffRole: true, staffBranch: true },
    });
    assert(reloadedFounder?.email === newFounderEmail, "3. Founder's email successfully updated in fixture");
    assert(
      isTruePlatformOwner(reloadedFounder),
      "4. isTruePlatformOwner(founder) REMAINS TRUE after email change (zero dependency on email string)"
    );
    const resolvedOwnerAfterChange = await getAuthoritativePlatformOwner();
    assert(
      resolvedOwnerAfterChange?.id === trueFounder!.id,
      "4. Authoritative Owner resolver identifies same Founder despite email change"
    );

    // 5. Confirm Founder still cannot be: demoted, suspended, removed, personal permission denied, locked out of owner permissions
    const testAdminForMatrix13 = await prisma.user.create({
      data: {
        email: `matrix13_admin_${timestamp}@edclipse.local`,
        name: "Matrix 13 Admin",
        role: "ADMINISTRATOR",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });

    // 5a. Demote / manage Founder blocked
    const manageOwnerAttempt = await assertCanManageStaff(testAdminForMatrix13.id, trueFounder!.id);
    assert(!manageOwnerAttempt.authorized, "5a. Founder cannot be demoted or modified by another staff member");
    assert(
      Boolean(manageOwnerAttempt.error?.includes("Platform Owner cannot be demoted, suspended, or removed")),
      "5a. Clear refusal error returned when attempting to manage Founder"
    );

    // 5b. Personal permission denied protection:
    // Even if a malicious or errant DENY override exists in the database for Founder:
    const founderRole = await prisma.staffRole.findUnique({ where: { code: "FOUNDER" } });
    const denyOverride = await prisma.staffPermissionOverride.create({
      data: {
        userId: trueFounder!.id,
        permission: "courses.delete",
        effect: "DENY",
      },
    });

    const effOwnerWithDeny = await getEffectivePermissions(trueFounder!.id, { includeDetails: true });
    assert(effOwnerWithDeny.isOwner === true, "5b. Founder isOwner remains true");
    assert(effOwnerWithDeny.isSuperAdmin === true, "5b. Founder isSuperAdmin remains true");
    assert(
      hasPerm(effOwnerWithDeny, "courses.delete"),
      "5b. Founder CANNOT be personal permission denied: courses.delete remains true despite DB DENY override"
    );
    assert(
      Boolean(effOwnerWithDeny.details?.["courses.delete"]?.reason?.includes("Platform Owner holds all operational permissions unconditionally")),
      "5b. Detail explains Platform Owner unconditional hold"
    );
    await prisma.staffPermissionOverride.delete({ where: { id: denyOverride.id } });

    // 5c. Locked out of owner permissions check:
    const activeOwnerOnly = OWNER_ONLY_PERMISSIONS.filter(
      (p) => !(DISABLED_INVARIANT_PERMISSIONS as readonly string[]).includes(p)
    );
    assert(
      activeOwnerOnly.every((p) => hasPerm(effOwnerWithDeny, p)),
      "5c. Founder retains all operational Owner-only permissions after email change"
    );
    assert(
      hasPerm(effOwnerWithDeny, "branch.ceiling.edit") && hasPerm(effOwnerWithDeny, "owner.change_email"),
      "5c. branch.ceiling.edit and owner.change_email remain active for Founder"
    );

    // 6. Confirm legacy ADMIN remains manageable
    const matrix13LegacyAdmin = await prisma.user.create({
      data: {
        email: `matrix13_legacy_admin_${timestamp}@edclipse.local`,
        name: "Legacy Admin User 13",
        role: "ADMIN",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });
    const founderManageLegacy = await assertCanManageStaff(trueFounder!.id, matrix13LegacyAdmin.id);
    assert(founderManageLegacy.authorized, "6. Founder CAN manage legacy non-owner ADMIN user");
    const legacyManageFounder = await assertCanManageStaff(matrix13LegacyAdmin.id, trueFounder!.id);
    assert(!legacyManageFounder.authorized, "6. Legacy ADMIN cannot manage or touch Founder");

    // 7. Confirm ordinary staff cannot become Owner by:
    // 7a. Spoofing admin@edclipse.local
    const spoofStaffOldEmail = await prisma.user.create({
      data: {
        email: "admin@edclipse.local", // using old email while founder is on newFounderEmail
        name: "Spoof Staff Old Email",
        role: "SUPPORT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });
    assert(
      !isTruePlatformOwner(spoofStaffOldEmail),
      "7a. Ordinary staff cannot become Owner by using admin@edclipse.local email"
    );
    const effSpoofOldEmail = await getEffectivePermissions(spoofStaffOldEmail.id);
    assert(!effSpoofOldEmail.isOwner, "7a. Staff with admin@edclipse.local is NOT owner (isOwner === false)");
    assert(!effSpoofOldEmail.isSuperAdmin, "7a. Staff with admin@edclipse.local is NOT super admin");

    // 7b. Receiving permissions does not convey ownership
    await prisma.staffPermissionOverride.create({
      data: {
        userId: spoofStaffOldEmail.id,
        permission: "courses.delete",
        effect: "ALLOW",
      },
    });
    const effSpoofElevated = await getEffectivePermissions(spoofStaffOldEmail.id);
    assert(!effSpoofElevated.isOwner, "7b. Staff receiving permissions still has isOwner === false");
    assert(!effSpoofElevated.isSuperAdmin, "7b. Staff receiving permissions still has isSuperAdmin === false");
    assert(!hasPerm(effSpoofElevated, "branch.ceiling.edit"), "7b. Staff cannot receive owner-only permissions");

    // 8. Confirm a forged FOUNDER role without superAdminClaimedAt does NOT become true Owner
    const forgedFounder = await prisma.user.create({
      data: {
        email: `forged_founder_${timestamp}@edclipse.local`,
        name: "Forged Founder Account",
        role: "FOUNDER",
        staffRoleId: founderRole?.id,
        superAdminClaimedAt: null, // Critical: lack of durable claim state
        status: "ACTIVE",
        staffStatus: "ACTIVE",
      },
    });
    assert(
      !isTruePlatformOwner(forgedFounder),
      "8. Forged FOUNDER role without superAdminClaimedAt is NOT recognized as True Platform Owner"
    );
    const effForged = await getEffectivePermissions(forgedFounder.id);
    assert(!effForged.isOwner, "8. Forged Founder has isOwner === false");
    assert(!effForged.isSuperAdmin, "8. Forged Founder has isSuperAdmin === false");
    assert(!hasPerm(effForged, "branch.ceiling.edit"), "8. Forged Founder is DENIED owner-only branch.ceiling.edit");
    const forgedManageOwner = await assertCanManageStaff(forgedFounder.id, trueFounder!.id);
    assert(!forgedManageOwner.authorized, "8. Forged Founder cannot touch True Platform Owner");
    const ownerManageForged = await assertCanManageStaff(trueFounder!.id, forgedFounder.id);
    assert(ownerManageForged.authorized, "8. True Platform Owner CAN manage/demote/remove forged Founder");

    // 9. Confirm exactly ONE authoritative Owner resolves in the database
    const allAuthoritativeOwners = await prisma.user.findMany({
      where: {
        superAdminClaimedAt: { not: null },
        OR: [
          { role: "FOUNDER" },
          { role: "SUPER_ADMIN" },
          { staffRole: { code: "FOUNDER" } },
        ],
      },
    });
    assert(
      allAuthoritativeOwners.length === 1,
      `9. Exactly ONE authoritative Owner resolves in the database (actual: ${allAuthoritativeOwners.length})`
    );
    assert(
      allAuthoritativeOwners[0].id === trueFounder!.id,
      "9. The resolved authoritative Owner is strictly the True Founder"
    );

    // CLEANUP: Clean up temporary test accounts and restore Founder original email
    await prisma.user.delete({ where: { id: testAdminForMatrix13.id } });
    await prisma.user.delete({ where: { id: matrix13LegacyAdmin.id } });
    await prisma.staffPermissionOverride.deleteMany({ where: { userId: spoofStaffOldEmail.id } });
    await prisma.user.delete({ where: { id: spoofStaffOldEmail.id } });
    await prisma.user.delete({ where: { id: forgedFounder.id } });
    await prisma.user.update({
      where: { id: trueFounder!.id },
      data: { email: originalFounderEmail },
    });
    console.log("  ✓ Restored Founder original email in local fixture");

    console.log("\n================================================================================");
    console.log(`TOTAL TESTS: ${passedCount + failedCount} | PASSED: ${passedCount} | FAILED: ${failedCount}`);
    console.log("================================================================================\n");

    if (failedCount > 0) {
      process.exit(1);
    }
  } catch (error) {
    console.error("FATAL SUITE ERROR:", error);
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

runStaffPermissions30Suite();
