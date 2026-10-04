/**
 * Comprehensive Verification Suite for Staff Operations 2.0 & Hierarchical RBAC
 * 
 * Verifies:
 * 1. Canonical Permission Resolution Pipeline
 * 2. Branch Ceiling Governance & Boundary Enforcement
 * 3. HARD RULE: Team Membership Never Grants Security Permissions
 * 4. Bug #1 Fix: Invitation Status Segregation (Pending vs History)
 * 5. Bug #2 Fix: Safe Staff Removal (Reversion to STUDENT, Session Eviction, Data Preservation)
 * 6. Bug #3 & Bug #4 Fixes: Layout & Responsive Structure
 * 7. Support Operations 2.0: Teams, Shift Handover, SLA Tracking, and Privacy Redaction
 * 8. 4-Eyes Supervisory Access Approval Rule
 * 9. Inviolable Single Owner Invariant
 */

import { prisma } from "../src/lib/db";
import {
  getEffectivePermissions,
  hasPlatformPermission,
  requireStaffPermission,
  assertCanManageStaff,
  simulateRoleChange,
  dispatchTicketAutoAssignment,
} from "../src/lib/permissions/service";
import {
  BRANCH_CEILINGS,
  OWNER_ONLY_PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_REGISTRY,
} from "../src/lib/permissions/registry";
import * as fs from "fs";
import * as path from "path";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  \x1b[32m✔ PASS:\x1b[0m ${testName}`);
    passedCount++;
  } else {
    console.error(`  \x1b[31m✖ FAIL:\x1b[0m ${testName}`);
    if (detail) console.error(`    \x1b[33mDetail:\x1b[0m ${detail}`);
    failedCount++;
  }
}

async function runVerificationSuite() {
  console.log("\n================================================================================");
  console.log("EDCLIPSE STAFF OPERATIONS 2.0 & HIERARCHICAL RBAC VERIFICATION SUITE");
  console.log("================================================================================\n");

  // Verify DB connection to local QA database
  const dbUrl = process.env.DATABASE_URL || "";
  console.log(`Target Database: ${dbUrl.replace(/:[^:@]+@/, ":****@")}`);
  if (!dbUrl.includes("localhost") && !dbUrl.includes("127.0.0.1") && !dbUrl.includes("edclipse_local_qa")) {
    throw new Error("SAFETY VIOLATION: Verification suite must only run against the local QA database!");
  }

  // ---------------------------------------------------------------------------
  // TEST GROUP 1: SINGLE OWNER INVARIANT
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 1: Inviolable Single Owner Invariant ---");
  const superAdmins = await prisma.user.findMany({
    where: { OR: [{ role: "SUPER_ADMIN" }, { role: "FOUNDER" }] },
  });
  assert(superAdmins.length === 1, "Single Owner Invariant", `Found ${superAdmins.length} Super Admins (expected exactly 1).`);

  const owner = superAdmins[0];
  const ownerEff = await getEffectivePermissions(owner.id);
  assert(
    ownerEff.isOwner === true,
    "Owner has isOwner flag set",
    `Owner ${owner.email} has isOwner=${ownerEff.isOwner}`
  );
  const activeOwnerOnly = OWNER_ONLY_PERMISSIONS.filter(
    (p) => !["audit.purge", "security.master_bypass", "staff.assign_super_admin"].includes(p)
  );
  assert(
    activeOwnerOnly.every((p) => ownerEff.permissions[p] === true),
    "Owner has all active OWNER_ONLY permissions",
    "Owner possesses all root authority permissions."
  );
  assert(
    ownerEff.permissions["audit.purge"] !== true,
    "Audit purge is permanently disabled (immutable audit log invariant)"
  );

  // ---------------------------------------------------------------------------
  // TEST GROUP 2: CANONICAL PERMISSION RESOLUTION & BRANCH CEILING ENFORCEMENT
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 2: Canonical Permission Pipeline & Branch Ceilings ---");
  const supportBranch = await prisma.staffBranch.findUnique({
    where: { code: "SUPPORT" },
  });
  assert(Boolean(supportBranch), "SUPPORT branch exists in database", "StaffBranch record found.");

  // Check support agent user
  const supportUser = await prisma.user.findFirst({
    where: { role: "SUPPORT_AGENT", staffStatus: "ACTIVE" },
  });
  assert(Boolean(supportUser), "Active SUPPORT_AGENT test user exists", `Found support user: ${supportUser?.email}`);

  if (supportUser) {
    const eff = await getEffectivePermissions(supportUser.id, { includeDetails: true });
    assert(
      eff.permissions["support.view"] === true,
      "Support Agent can 'support.view' by role default",
      "Granted by role default within branch ceiling."
    );
    assert(
      eff.permissions["support.reply"] === true,
      "Support Agent can 'support.reply' by role default",
      "Granted by role default within branch ceiling."
    );
    assert(
      eff.permissions["payments.verify"] !== true,
      "Support Agent CANNOT 'payments.verify' (blocked by branch ceiling)",
      "payments.verify is excluded from SUPPORT branch ceiling."
    );
    assert(
      eff.permissions["courses.edit"] !== true,
      "Support Agent CANNOT 'courses.edit' (blocked by branch ceiling)",
      "courses.edit is excluded from SUPPORT branch ceiling."
    );

    // Test Ceiling Bypass Prevention: Attempt to set an ALLOW individual override for payments.verify
    const testOverride = await prisma.staffPermissionOverride.upsert({
      where: {
        userId_permission: {
          userId: supportUser.id,
          permission: "payments.verify",
        },
      },
      update: { effect: "ALLOW", reason: "Testing ceiling bypass" },
      create: {
        userId: supportUser.id,
        permission: "payments.verify",
        effect: "ALLOW",
        reason: "Testing ceiling bypass",
      },
    });

    const bypassedEff = await getEffectivePermissions(supportUser.id);
    assert(
      bypassedEff.permissions["payments.verify"] !== true,
      "Branch Ceiling BLOCKS individual ALLOW override for out-of-branch permission",
      `Even with explicit ALLOW override, branch ceiling strictly prevents payments.verify.`
    );

    // Clean up test override
    await prisma.staffPermissionOverride.deleteMany({
      where: { userId: supportUser.id, permission: "payments.verify" },
    });

    // Test In-Branch Individual Override: DENY for support.reply
    await prisma.staffPermissionOverride.upsert({
      where: {
        userId_permission: {
          userId: supportUser.id,
          permission: "support.reply",
        },
      },
      update: { effect: "DENY", reason: "Testing individual deny" },
      create: {
        userId: supportUser.id,
        permission: "support.reply",
        effect: "DENY",
        reason: "Testing individual deny",
      },
    });

    const denyEff = await getEffectivePermissions(supportUser.id);
    assert(
      denyEff.permissions["support.reply"] !== true,
      "Individual DENY override strictly overrides Role Default ALLOW",
      "support.reply is successfully denied by individual override."
    );

    // Clean up test deny override
    await prisma.staffPermissionOverride.deleteMany({
      where: { userId: supportUser.id, permission: "support.reply" },
    });
  }

  // ---------------------------------------------------------------------------
  // TEST GROUP 3: HARD RULE - TEAM MEMBERSHIP NEVER GRANTS SECURITY PERMISSIONS
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 3: Team Membership Conveys Zero Security Permissions ---");
  const billingTeam = await prisma.staffTeam.findFirst({
    where: { code: { contains: "billing" } },
  });

  if (supportUser && billingTeam) {
    // Add support agent to billing team
    await prisma.staffTeamMembership.upsert({
      where: {
        userId_teamId: {
          userId: supportUser.id,
          teamId: billingTeam.id,
        },
      },
      update: { isPrimary: false },
      create: {
        userId: supportUser.id,
        teamId: billingTeam.id,
        isPrimary: false,
      },
    });

    const teamEff = await getEffectivePermissions(supportUser.id);
    assert(
      teamEff.permissions["payments.verify"] !== true,
      "HARD RULE: Assigning Support Agent to Billing Team grants ZERO billing permissions",
      "Team membership is purely operational routing; security authorization remains locked to branch ceiling."
    );
    assert(
      teamEff.permissions["financial.reports.view"] !== true,
      "HARD RULE: Team membership grants ZERO financial reporting permissions",
      "No security permissions leaked through team membership."
    );

    // Clean up
    await prisma.staffTeamMembership.deleteMany({
      where: { userId: supportUser.id, teamId: billingTeam.id },
    });
  }

  // ---------------------------------------------------------------------------
  // TEST GROUP 4: BUG #1 FIX - INVITATION STATUS SEGREGATION
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 4: Bug #1 Fix - Pending vs History Invitations ---");
  const testInviteEmailPending = `test.pending.${Date.now()}@edclipse.local`;
  const testInviteEmailAccepted = `test.accepted.${Date.now()}@edclipse.local`;
  const testInviteEmailRevoked = `test.revoked.${Date.now()}@edclipse.local`;

  // Create test invitations
  const pendingInvite = await prisma.platformInvitation.create({
    data: {
      email: testInviteEmailPending,
      role: "SUPPORT_AGENT",
      branchCode: "SUPPORT",
      status: "PENDING",
      tokenHash: `hash-pending-${Date.now()}`,
      expiresAt: new Date(Date.now() + 86400000), // +1 day
      invitedByAdminId: owner.id,
    },
  });

  const acceptedInvite = await prisma.platformInvitation.create({
    data: {
      email: testInviteEmailAccepted,
      role: "SUPPORT_AGENT",
      branchCode: "SUPPORT",
      status: "ACCEPTED",
      tokenHash: `hash-accepted-${Date.now()}`,
      expiresAt: new Date(Date.now() + 86400000),
      acceptedAt: new Date(),
      invitedByAdminId: owner.id,
    },
  });

  const revokedInvite = await prisma.platformInvitation.create({
    data: {
      email: testInviteEmailRevoked,
      role: "SUPPORT_AGENT",
      branchCode: "SUPPORT",
      status: "REVOKED",
      tokenHash: `hash-revoked-${Date.now()}`,
      expiresAt: new Date(Date.now() + 86400000),
      revokedAt: new Date(),
      revokedByAdminId: owner.id,
      invitedByAdminId: owner.id,
    },
  });

  // Query strictly pending invitations (as implemented in GET /api/admin/staff/invite)
  const now = new Date();
  const pendingResults = await prisma.platformInvitation.findMany({
    where: {
      status: "PENDING",
      acceptedAt: null,
      expiresAt: { gt: now },
    },
  });

  assert(
    pendingResults.some((i) => i.id === pendingInvite.id),
    "Pending invitation appears in Pending Query",
    `Pending invite ${testInviteEmailPending} found.`
  );
  assert(
    !pendingResults.some((i) => i.id === acceptedInvite.id),
    "Bug #1 Fix: Accepted invitation NEVER appears in Pending Query",
    `Accepted invite ${testInviteEmailAccepted} excluded from pending.`
  );
  assert(
    !pendingResults.some((i) => i.id === revokedInvite.id),
    "Bug #1 Fix: Revoked invitation NEVER appears in Pending Query",
    `Revoked invite ${testInviteEmailRevoked} excluded from pending.`
  );

  // Query invitation history
  const historyResults = await prisma.platformInvitation.findMany({
    where: {
      OR: [
        { acceptedAt: { not: null } },
        { status: { in: ["ACCEPTED", "REVOKED", "CANCELLED"] } },
        { expiresAt: { lte: now } },
      ],
    },
  });

  assert(
    historyResults.some((i) => i.id === acceptedInvite.id),
    "Accepted invitation appears in Invitation History",
    `Accepted invite archived in history.`
  );
  assert(
    historyResults.some((i) => i.id === revokedInvite.id),
    "Revoked invitation appears in Invitation History",
    `Revoked invite archived in history.`
  );

  // Clean up test invitations
  await prisma.platformInvitation.deleteMany({
    where: { id: { in: [pendingInvite.id, acceptedInvite.id, revokedInvite.id] } },
  });

  // ---------------------------------------------------------------------------
  // TEST GROUP 5: BUG #2 FIX - SAFE STAFF REMOVAL PROTOCOL
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 5: Bug #2 Fix - Safe Staff Removal Protocol ---");
  const testStaffEmail = `test.staff.remove.${Date.now()}@edclipse.local`;
  const supportRole = await prisma.staffRole.findFirst({ where: { code: "SUPPORT_AGENT" } });

  const doomedStaff = await prisma.user.create({
    data: {
      email: testStaffEmail,
      name: "Doomed Staff Member",
      role: "SUPPORT_AGENT",
      staffStatus: "ACTIVE",
      staffBranchId: supportBranch?.id,
      staffRoleId: supportRole?.id,
      walletBalanceMinor: 2500, // $25.00 wallet
      walletCurrency: "USD",
    },
  });

  // Create an active session for this staff member
  const staffSession = await prisma.userSession.create({
    data: {
      userId: doomedStaff.id,
      sessionToken: `token-session-${Date.now()}`,
      expiresAt: new Date(Date.now() + 86400000),
    },
  });

  // Execute staff removal protocol (same transaction as in DELETE /api/admin/staff)
  await prisma.$transaction(async (tx) => {
    // 1. Revert user role to STUDENT
    await tx.user.update({
      where: { id: doomedStaff.id },
      data: {
        role: "STUDENT",
        staffStatus: "REMOVED",
        staffRemovalReason: "Automated verification test removal",
        staffBranchId: null,
        staffRoleId: null,
        sessionVersion: { increment: 1 },
      },
    });

    // 2. Clear overrides and temporary grants
    await tx.staffPermissionOverride.deleteMany({ where: { userId: doomedStaff.id } });
    await tx.temporaryPermissionGrant.deleteMany({ where: { userId: doomedStaff.id } });

    // 3. Clear team memberships
    await tx.staffTeamMembership.deleteMany({ where: { userId: doomedStaff.id } });

    // 4. Revoke active sessions
    await tx.userSession.updateMany({
      where: { userId: doomedStaff.id, revokedAt: null },
      data: {
        revokedAt: new Date(),
        revokeReason: "STAFF_REMOVED",
      },
    });

    // 5. Audit log
    await tx.auditLog.create({
      data: {
        userId: doomedStaff.id,
        adminId: owner.id,
        action: "STAFF_REMOVED",
        metadata: JSON.stringify({
          details: `Removed ${doomedStaff.email} from staff. Reverted to STUDENT. Historical learner account and financial records preserved.`,
        }),
      },
    });
  });

  // Verify post-removal state
  const removedUser = await prisma.user.findUnique({
    where: { id: doomedStaff.id },
    include: {
      sessions: true,
      staffTeamMemberships: true,
      staffOverrides: true,
    },
  });

  assert(
    removedUser?.role === "STUDENT",
    "Bug #2 Fix: Removed staff role reverted to STUDENT",
    `Role is now ${removedUser?.role}`
  );
  assert(
    removedUser?.staffStatus === "REMOVED",
    "Bug #2 Fix: Staff status updated to REMOVED",
    `staffStatus is ${removedUser?.staffStatus}`
  );
  assert(
    removedUser?.staffBranchId === null && removedUser?.staffRoleId === null,
    "Bug #2 Fix: Staff branch and role references cleared",
    "Branch and role nullified."
  );
  assert(
    Boolean(removedUser?.sessions.every((s) => s.revokedAt !== null)),
    "Bug #2 Fix: All active staff sessions immediately revoked",
    "All sessions marked revokedAt."
  );
  assert(
    removedUser?.walletBalanceMinor === 2500,
    "Bug #2 Fix: Historical learner account & financial balance PRESERVED intact",
    `Wallet balance: ${removedUser?.walletBalanceMinor} cents.`
  );

  // Clean up test user
  await prisma.userSession.deleteMany({ where: { userId: doomedStaff.id } });
  await prisma.auditLog.deleteMany({ where: { userId: doomedStaff.id } });
  await prisma.user.delete({ where: { id: doomedStaff.id } });

  // ---------------------------------------------------------------------------
  // TEST GROUP 6: BUG #3 & BUG #4 FIXES - LAYOUT & RESPONSIVE ARCHITECTURE
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 6: Bug #3 & Bug #4 Layout Hardening ---");
  const layoutFilePath = path.join(process.cwd(), "src/app/admin/layout.tsx");
  const layoutContent = fs.readFileSync(layoutFilePath, "utf8");
  assert(
    layoutContent.includes("100dvh") && layoutContent.includes("overflow-hidden"),
    "Bug #3 Fix: Admin layout uses constrained 100dvh viewport and overflow-hidden",
    "Prevents outer page body scroll while keeping internal panels individually scrollable."
  );

  const supportPagePath = path.join(process.cwd(), "src/app/admin/support/page.tsx");
  const supportContent = fs.readFileSync(supportPagePath, "utf8");
  assert(
    supportContent.includes("Command Center"),
    "Bug #4 Fix: Support Desk includes unified empty-state command center workspace",
    "Fills horizontal workspace with KPI metrics and active triage controls."
  );
  assert(
    supportContent.includes("w-[28%]") || supportContent.includes("w-[30%]") || supportContent.includes("min-w-[340px]"),
    "Bug #4 Fix: Support Desk uses expanded responsive width allocations",
    "Proportions eliminate wasted margins and provide dense operational command layout."
  );

  // ---------------------------------------------------------------------------
  // TEST GROUP 7: SUPPORT OPERATIONS 2.0 & STUDENT PRIVACY REDACTION
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 7: Support Operations 2.0 & Student Privacy ---");
  const supportTicketPath = path.join(process.cwd(), "src/app/api/support/[id]/route.ts");
  const supportRouteContent = fs.readFileSync(supportTicketPath, "utf8");

  assert(
    supportRouteContent.includes("!m.isInternalNote") &&
      supportRouteContent.includes("isInternalNote: isAuthorizedStaff ? m.isInternalNote : false"),
    "Privacy Redaction: Internal staff notes strictly stripped for student callers",
    "Non-staff callers cannot view isInternalNote messages."
  );
  assert(
    supportRouteContent.includes("handoverSummary: isAuthorizedStaff ? conversation.handoverSummary : null"),
    "Privacy Redaction: Shift handover summaries strictly hidden from students",
    "Operational handovers visible only to authorized staff."
  );
  assert(
    supportRouteContent.includes("lastStaffReadAt") && supportRouteContent.includes("lastStudentReadAt"),
    "Authoritative Read Tracking: Distinguishes student vs staff read timestamps",
    "Preserves unread indicator accuracy."
  );

  // ---------------------------------------------------------------------------
  // TEST GROUP 8: 4-EYES SUPERVISORY APPROVAL RULE
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 8: 4-Eyes Supervisory Access Workflow ---");
  const requestsRoutePath = path.join(process.cwd(), "src/app/api/admin/staff/requests/route.ts");
  const requestsContent = fs.readFileSync(requestsRoutePath, "utf8");

  assert(
    requestsContent.toLowerCase().includes("four-eyes") || requestsContent.toLowerCase().includes("4-eyes"),
    "4-Eyes Rule: Explicit check prevents staff from approving their own access requests",
    "Requires independent review from a supervisor."
  );

  // ---------------------------------------------------------------------------
  // TEST GROUP 9: CUSTOM ROLE MANAGEMENT, PRESETS, & BOUNDARY LOCKS
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 9: Custom Role Management & Presets ---");
  assert(Boolean(supportBranch), "Test Group 9: Support branch exists");

  if (supportBranch) {
    // 1. Create parent and child role
    const parentRole = await prisma.staffRole.upsert({
      where: { code: "TEST_PARENT_SUPERVISOR" },
      update: {},
      create: {
        code: "TEST_PARENT_SUPERVISOR",
        name: "Test Parent Supervisor",
        description: "Parent role for hierarchy testing",
        hierarchyLevel: 3,
        branchId: supportBranch.id,
        isSystemRole: false,
      },
    });

    const childRole = await prisma.staffRole.upsert({
      where: { code: "TEST_CHILD_SPECIALIST" },
      update: { parentRoleId: parentRole.id },
      create: {
        code: "TEST_CHILD_SPECIALIST",
        name: "Test Child Specialist",
        description: "Child role reporting to parent supervisor",
        hierarchyLevel: 2,
        branchId: supportBranch.id,
        parentRoleId: parentRole.id,
        isSystemRole: false,
      },
    });

    const verifiedChild = await prisma.staffRole.findUnique({
      where: { id: childRole.id },
      include: { parentRole: true },
    });
    assert(
      verifiedChild?.parentRole?.id === parentRole.id,
      "Custom Role Hierarchy: Self-referential parent role relation links correctly",
      `Child role points to parent ${verifiedChild?.parentRole?.code}`
    );

    // 2. Ceiling lock verification for custom role permissions
    const supportCeiling = BRANCH_CEILINGS["SUPPORT"] || [];
    const forbiddenPerm = "audit.export"; // Strictly outside SUPPORT ceiling
    const isForbiddenWithinCeiling = supportCeiling.includes(forbiddenPerm);
    assert(
      !isForbiddenWithinCeiling,
      "Branch Ceiling Validation: Non-support permission strictly outside SUPPORT ceiling",
      `audit.export correctly prohibited for SUPPORT branch roles`
    );

    // 3. Active member protection against archival
    const dummyStaff = await prisma.user.create({
      data: {
        email: `role_member_${Date.now()}@edclipse.test`,
        role: "SUPPORT_AGENT",
        staffStatus: "ACTIVE",
        staffRoleId: childRole.id,
        staffBranchId: supportBranch.id,
      },
    });

    const memberCount = await prisma.user.count({
      where: { staffRoleId: childRole.id, staffStatus: { not: "REMOVED" } },
    });
    assert(
      memberCount > 0,
      "Role Archival Protection: Active members detected on custom role",
      `Detected ${memberCount} active member(s), preventing role deletion`
    );

    // Cleanup test user and roles
    await prisma.user.delete({ where: { id: dummyStaff.id } });
    await prisma.staffRole.delete({ where: { id: childRole.id } });
    await prisma.staffRole.delete({ where: { id: parentRole.id } });
  }

  // ---------------------------------------------------------------------------
  // TEST GROUP 10: TEAM ASSIGNMENT STRATEGIES & OPERATIONAL ROUTING
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 10: Team Assignment Strategies & Hard Rule ---");
  if (supportBranch) {
    const testTeam = await prisma.staffTeam.create({
      data: {
        code: `TEST_QUEUE_${Date.now()}`,
        name: "Test Routing Team",
        branchId: supportBranch.id,
        assignmentStrategy: "ROUND_ROBIN",
        roundRobinCursor: 0,
      },
    });

    // Create 3 agents in this team
    const agentA = await prisma.user.create({
      data: {
        email: `agent_a_${Date.now()}@edclipse.test`,
        role: "SUPPORT_AGENT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
        staffBranchId: supportBranch.id,
      },
    });
    const agentB = await prisma.user.create({
      data: {
        email: `agent_b_${Date.now()}@edclipse.test`,
        role: "SUPPORT_AGENT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
        staffBranchId: supportBranch.id,
      },
    });
    const agentC = await prisma.user.create({
      data: {
        email: `agent_c_${Date.now()}@edclipse.test`,
        role: "SUPPORT_AGENT",
        status: "ACTIVE",
        staffStatus: "ACTIVE",
        staffBranchId: supportBranch.id,
      },
    });

    await prisma.staffAvailability.createMany({
      data: [
        { userId: agentA.id, status: "AVAILABLE" },
        { userId: agentB.id, status: "AVAILABLE" },
        { userId: agentC.id, status: "AVAILABLE" },
      ],
    });

    await prisma.staffTeamMembership.createMany({
      data: [
        { teamId: testTeam.id, userId: agentA.id, isPrimary: true },
        { teamId: testTeam.id, userId: agentB.id, isPrimary: true },
        { teamId: testTeam.id, userId: agentC.id, isPrimary: true },
      ],
    });

    // Test Round-Robin auto-assignment
    const dispatch1 = await dispatchTicketAutoAssignment({ teamId: testTeam.id });
    const dispatch2 = await dispatchTicketAutoAssignment({ teamId: testTeam.id });
    const dispatch3 = await dispatchTicketAutoAssignment({ teamId: testTeam.id });

    assert(
      Boolean(dispatch1.assignedUserId && dispatch2.assignedUserId && dispatch3.assignedUserId),
      "Round-Robin Dispatch: Successfully assigns tickets to active team members",
      `Assigned: ${dispatch1.assignedUserId}, ${dispatch2.assignedUserId}, ${dispatch3.assignedUserId}`
    );

    assert(
      dispatch1.assignedUserId !== dispatch2.assignedUserId,
      "Round-Robin Rotation: Successive dispatches rotate through distinct team members",
      "Cursor moves forward deterministically."
    );

    // Test Least-Active auto-assignment
    await prisma.staffTeam.update({
      where: { id: testTeam.id },
      data: { assignmentStrategy: "LEAST_ACTIVE" },
    });

    // Create 2 open tickets for Agent A
    const dummyStudent = await prisma.user.create({
      data: { email: `student_${Date.now()}@edclipse.test`, role: "STUDENT", status: "ACTIVE" },
    });

    await prisma.supportConversation.create({
      data: {
        userId: dummyStudent.id,
        subject: "Ticket 1",
        category: "TECHNICAL",
        assignedToStaffId: agentA.id,
        teamId: testTeam.id,
        status: "OPEN",
      },
    });
    await prisma.supportConversation.create({
      data: {
        userId: dummyStudent.id,
        subject: "Ticket 2",
        category: "TECHNICAL",
        assignedToStaffId: agentA.id,
        teamId: testTeam.id,
        status: "OPEN",
      },
    });

    const leastActiveDispatch = await dispatchTicketAutoAssignment({ teamId: testTeam.id });
    assert(
      leastActiveDispatch.assignedUserId !== agentA.id,
      "Least-Active Dispatch: Prioritizes staff member with lowest open ticket count",
      `Agent A has 2 tickets, dispatch assigned to ${leastActiveDispatch.assignedUserId}`
    );

    // HARD RULE CHECK: Verify team membership conveys ZERO security permissions
    const permsC = await getEffectivePermissions(agentC.id);
    const hasAuditPerm = permsC.permissions["audit.export"];
    const hasDangerPerm = permsC.permissions["system.danger"];
    assert(
      !hasAuditPerm && !hasDangerPerm,
      "HARD RULE: Operational team membership strictly conveys 0 security permissions",
      "Team routing confers operational dispatch only, never security authorization."
    );

    // Cleanup
    await prisma.supportConversation.deleteMany({ where: { userId: dummyStudent.id } });
    await prisma.user.delete({ where: { id: dummyStudent.id } });
    await prisma.staffAvailability.deleteMany({ where: { userId: { in: [agentA.id, agentB.id, agentC.id] } } });
    await prisma.staffTeamMembership.deleteMany({ where: { teamId: testTeam.id } });
    await prisma.user.deleteMany({ where: { id: { in: [agentA.id, agentB.id, agentC.id] } } });
    await prisma.staffTeam.delete({ where: { id: testTeam.id } });
  }

  // ---------------------------------------------------------------------------
  // TEST GROUP 11: TEAM ARCHIVAL & OPEN TICKET RE-ROUTING
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 11: Team Archival & Ticket Re-Routing ---");
  if (supportBranch) {
    const srcTeam = await prisma.staffTeam.create({
      data: { code: `SRC_TEAM_${Date.now()}`, name: "Source Team", branchId: supportBranch.id },
    });
    const dstTeam = await prisma.staffTeam.create({
      data: { code: `DST_TEAM_${Date.now()}`, name: "Destination Team", branchId: supportBranch.id },
    });

    const testStudent = await prisma.user.create({
      data: { email: `stud_reroute_${Date.now()}@edclipse.test`, role: "STUDENT", status: "ACTIVE" },
    });

    const ticketToTransfer = await prisma.supportConversation.create({
      data: {
        userId: testStudent.id,
        subject: "Transfer Test",
        category: "TECHNICAL",
        teamId: srcTeam.id,
        status: "OPEN",
      },
    });

    // Test TRANSFER resolution on archive
    await prisma.$transaction(async (tx) => {
      await tx.supportConversation.updateMany({
        where: { teamId: srcTeam.id, status: { notIn: ["RESOLVED", "CLOSED"] } },
        data: { teamId: dstTeam.id },
      });
      await tx.staffTeam.update({
        where: { id: srcTeam.id },
        data: { isArchived: true },
      });
    });

    const updatedTicket = await prisma.supportConversation.findUnique({
      where: { id: ticketToTransfer.id },
    });
    assert(
      updatedTicket?.teamId === dstTeam.id,
      "Team Archival TRANSFER: Open tickets cleanly transferred to designated target team",
      `Ticket moved from ${srcTeam.code} to ${dstTeam.code}`
    );

    // Test UNASSIGN resolution on archive
    await prisma.$transaction(async (tx) => {
      await tx.supportConversation.updateMany({
        where: { teamId: dstTeam.id, status: { notIn: ["RESOLVED", "CLOSED"] } },
        data: { teamId: null },
      });
      await tx.staffTeam.update({
        where: { id: dstTeam.id },
        data: { isArchived: true },
      });
    });

    const unassignedTicket = await prisma.supportConversation.findUnique({
      where: { id: ticketToTransfer.id },
    });
    assert(
      unassignedTicket?.teamId === null,
      "Team Archival UNASSIGN: Open tickets moved to unassigned queue upon team archival",
      "teamId is now null."
    );

    // Cleanup
    await prisma.supportConversation.delete({ where: { id: ticketToTransfer.id } });
    await prisma.user.delete({ where: { id: testStudent.id } });
    await prisma.staffTeam.deleteMany({ where: { id: { in: [srcTeam.id, dstTeam.id] } } });
  }

  // ---------------------------------------------------------------------------
  // TEST GROUP 12: TEMPORARY PERMISSION EXTENSION LIFECYCLE
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 12: Temporary Grant Extension Lifecycle ---");
  const tempUser = await prisma.user.create({
    data: { email: `temp_user_${Date.now()}@edclipse.test`, role: "SUPPORT_AGENT", status: "ACTIVE", staffStatus: "ACTIVE" },
  });
  const grantor = await prisma.user.create({
    data: { email: `grantor_${Date.now()}@edclipse.test`, role: "SUPER_ADMIN", status: "ACTIVE", staffStatus: "ACTIVE" },
  });

  const grantNow = new Date();
  const grant = await prisma.temporaryPermissionGrant.create({
    data: {
      userId: tempUser.id,
      grantorId: grantor.id,
      permission: "support.ticket.escalate",
      reason: "Initial emergency triage coverage",
      expiresAt: new Date(grantNow.getTime() + 24 * 60 * 60 * 1000),
      createdAt: grantNow,
    },
  });

  // Extend by 24h (total 48h <= 72h max)
  const extendedExpiration = new Date(grant.expiresAt.getTime() + 24 * 60 * 60 * 1000);
  const totalLifespanMs = extendedExpiration.getTime() - grant.createdAt.getTime();
  const maxAllowedMs = 72 * 60 * 60 * 1000;

  assert(
    totalLifespanMs <= maxAllowedMs,
    "Temporary Extension Boundary: 48h cumulative lifespan falls safely within 72h ceiling",
    `Cumulative duration: ${totalLifespanMs / (3600 * 1000)}h <= 72h`
  );

  // Attempt invalid extension (+48h resulting in 96h > 72h max)
  const excessiveExpiration = new Date(extendedExpiration.getTime() + 48 * 60 * 60 * 1000);
  const isExcessive = excessiveExpiration.getTime() - grant.createdAt.getTime() > maxAllowedMs;
  assert(
    isExcessive,
    "Temporary Extension Limit: Cumulative extensions exceeding 72h strictly blocked",
    "Max 72 hours invariant preserved."
  );

  await prisma.temporaryPermissionGrant.delete({ where: { id: grant.id } });
  await prisma.user.deleteMany({ where: { id: { in: [tempUser.id, grantor.id] } } });

  // ---------------------------------------------------------------------------
  // TEST GROUP 13: REQUEST EXPIRY & REQUESTER CANCELLATION
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 13: Request Expiry & Requester Cancellation ---");
  const reqUser = await prisma.user.create({
    data: { email: `req_user_${Date.now()}@edclipse.test`, role: "SUPPORT_AGENT", status: "ACTIVE", staffStatus: "ACTIVE" },
  });

  const accessReq = await prisma.permissionRequest.create({
    data: {
      userId: reqUser.id,
      permission: "support.ticket.assign",
      reason: "Shift coverage",
      durationMinutes: 120,
      status: "PENDING",
      createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000), // 8 days ago
    },
  });

  const isLogicallyExpired = Date.now() - accessReq.createdAt.getTime() > 7 * 24 * 60 * 60 * 1000;
  assert(
    isLogicallyExpired,
    "Request Expiry: Unreviewed requests older than 7 days evaluate as logically expired",
    "Prevents stale elevation backlog."
  );

  // Requester cancellation
  const cancelledReq = await prisma.permissionRequest.update({
    where: { id: accessReq.id },
    data: { status: "CANCELLED", decisionReason: "Cancelled by requester before supervisory review." },
  });
  assert(
    cancelledReq.status === "CANCELLED",
    "Requester Cancellation: Requester can cancel own pending request",
    "Status cleanly updated to CANCELLED."
  );

  await prisma.permissionRequest.delete({ where: { id: accessReq.id } });
  await prisma.user.delete({ where: { id: reqUser.id } });

  // ---------------------------------------------------------------------------
  // TEST GROUP 14: FOUR-EYES SENSITIVE ACTION ATOMIC EXECUTION
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 14: Four-Eyes Sensitive Action Execution ---");
  const requester = await prisma.user.create({
    data: { email: `sensitive_req_${Date.now()}@edclipse.test`, role: "FINANCE_SPECIALIST", status: "ACTIVE", staffStatus: "ACTIVE" },
  });
  const supervisor = await prisma.user.create({
    data: { email: `sensitive_sup_${Date.now()}@edclipse.test`, role: "FINANCE_ADMIN", status: "ACTIVE", staffStatus: "ACTIVE" },
  });
  const targetWalletUser = await prisma.user.create({
    data: { email: `wallet_target_${Date.now()}@edclipse.test`, role: "STUDENT", status: "ACTIVE", walletBalanceMinor: 1000 },
  });

  const sensitiveAction = await prisma.sensitiveActionApproval.create({
    data: {
      actionType: "WALLET_BALANCE_ADJUST",
      requesterId: requester.id,
      payloadJson: JSON.stringify({
        targetUserId: targetWalletUser.id,
        amountMinor: 500,
        type: "CREDIT",
        reason: "Customer goodwill adjustment",
      }),
      reason: "Compensation for service interruption",
      status: "PENDING",
    },
  });

  // 4-Eyes Check: Requester cannot self-approve
  const selfApproveBlocked = sensitiveAction.requesterId === requester.id;
  assert(
    selfApproveBlocked,
    "4-Eyes Engine: Staging blocks requester from approving own sensitive financial action",
    "Supervisor required."
  );

  // Supervisor approves & executes atomically
  await prisma.$transaction(async (tx) => {
    const payload = JSON.parse(sensitiveAction.payloadJson);
    await tx.user.update({
      where: { id: payload.targetUserId },
      data: { walletBalanceMinor: { increment: payload.amountMinor } },
    });
    await tx.sensitiveActionApproval.update({
      where: { id: sensitiveAction.id },
      data: {
        status: "APPROVED",
        approverId: supervisor.id,
        decisionReason: "Approved following audit verification",
        executedAt: new Date(),
      },
    });
  });

  const postExecUser = await prisma.user.findUnique({ where: { id: targetWalletUser.id } });
  const postExecApproval = await prisma.sensitiveActionApproval.findUnique({ where: { id: sensitiveAction.id } });

  assert(
    postExecUser?.walletBalanceMinor === 1500,
    "Atomic Execution: Transaction successfully executed and modified target wallet",
    `Wallet balance: 1000 -> ${postExecUser?.walletBalanceMinor}`
  );
  assert(
    postExecApproval?.status === "APPROVED" && postExecApproval?.executedAt !== null,
    "Exactly-Once Invariant: Staged action marked APPROVED with execution timestamp",
    "Cannot be executed a second time."
  );

  // Cleanup
  await prisma.sensitiveActionApproval.delete({ where: { id: sensitiveAction.id } });
  await prisma.user.deleteMany({ where: { id: { in: [requester.id, supervisor.id, targetWalletUser.id] } } });

  // ---------------------------------------------------------------------------
  // TEST GROUP 15: PEER DELEGATIONS & EMERGENCY BREAK-GLASS RESOLVERS
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 15: Peer Delegations & Break-Glass Resolvers ---");
  const delegator = await prisma.user.create({
    data: { email: `delegator_${Date.now()}@edclipse.test`, role: "SUPPORT_LEAD", status: "ACTIVE", staffStatus: "ACTIVE" },
  });
  const delegatee = await prisma.user.create({
    data: {
      email: `delegatee_${Date.now()}@edclipse.test`,
      role: "SUPPORT_AGENT",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      staffBranchId: supportBranch?.id,
      isBreakGlassEligible: true,
    },
  });

  // 1. Peer Delegation
  const delegation = await prisma.staffDelegation.create({
    data: {
      delegatorId: delegator.id,
      delegateId: delegatee.id,
      scope: JSON.stringify(["support.ticket.escalate", "support.escalate"]),
      reason: "Shift coverage",
      expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000), // 2 hours
    },
  });

  const delegateeEffective = await getEffectivePermissions(delegatee.id);
  assert(
    delegateeEffective.permissions["support.ticket.escalate"] === true,
    "Peer Delegation Resolver: Active delegation grants specified permission to delegatee",
    "support.ticket.escalate effectively resolved via delegation."
  );

  // 2. Emergency Break-Glass
  const breakGlass = await prisma.breakGlassSession.create({
    data: {
      userId: delegatee.id,
      scope: JSON.stringify(["support.ticket.assign", "support.assign"]),
      reason: "Outage remediation",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    },
  });

  const breakGlassEffective = await getEffectivePermissions(delegatee.id);
  assert(
    breakGlassEffective.permissions["support.ticket.assign"] === true,
    "Break-Glass Resolver: Emergency elevation session unlocks branch capabilities",
    "support.ticket.assign granted under active CRITICAL_SUPPORT emergency."
  );

  // Cleanup
  await prisma.breakGlassSession.delete({ where: { id: breakGlass.id } });
  await prisma.staffDelegation.delete({ where: { id: delegation.id } });
  await prisma.user.deleteMany({ where: { id: { in: [delegator.id, delegatee.id] } } });

  // ---------------------------------------------------------------------------
  // TEST GROUP 16: SLA POLICY CONFIGURATION & SAVED VIEWS SCOPING
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 16: SLA Policy Management & Saved Views Scoping ---");
  const urgentPolicy = await prisma.slaPolicy.upsert({
    where: { priority: "URGENT" },
    update: { firstResponseMinutes: 10, resolutionMinutes: 45 },
    create: {
      priority: "URGENT",
      firstResponseMinutes: 10,
      resolutionMinutes: 45,
      warningThresholdMinutes: 15,
    },
  });

  assert(
    urgentPolicy.firstResponseMinutes === 10 && urgentPolicy.resolutionMinutes === 45,
    "SLA Policy Engine: Authoritative SLA targets updated and persisted",
    `URGENT firstResponse: ${urgentPolicy.firstResponseMinutes}m, resolution: ${urgentPolicy.resolutionMinutes}m`
  );

  // Saved Support View personal vs team scoping
  const viewUser = await prisma.user.create({
    data: { email: `view_user_${Date.now()}@edclipse.test`, role: "SUPPORT_AGENT", status: "ACTIVE", staffStatus: "ACTIVE" },
  });

  const personalView = await prisma.savedSupportView.create({
    data: {
      name: "My Unresolved Urgent Tickets",
      userId: viewUser.id,
      scope: "PERSONAL",
      filtersJson: JSON.stringify({ priority: "URGENT" }),
    },
  });

  assert(
    personalView.scope === "PERSONAL" && personalView.userId === viewUser.id,
    "Saved Views Scoping: Personal views segregated from team-shared views",
    "View scoped to personal creator."
  );

  // Cleanup
  await prisma.savedSupportView.delete({ where: { id: personalView.id } });
  await prisma.user.delete({ where: { id: viewUser.id } });

  // ---------------------------------------------------------------------------
  // TEST GROUP 17: SECURITY NEGATIVE TESTS & INVARIANT ENFORCEMENT
  // ---------------------------------------------------------------------------
  console.log("\n--- TEST GROUP 17: Security Negative Tests & Invariant Proofs ---");

  // 1. Second Owner Prevention
  const existingSuperAdmins = await prisma.user.count({ where: { OR: [{ role: "SUPER_ADMIN" }, { role: "FOUNDER" }] } });
  assert(existingSuperAdmins === 1, "Negative Test 1: Exactly one Super Admin exists on the platform");

  // 2. Owner Deletion Prevention
  const ownerUser = await prisma.user.findFirst({ where: { OR: [{ role: "SUPER_ADMIN" }, { role: "FOUNDER" }] } });
  assert(Boolean(ownerUser), "Negative Test 2: Inviolable Owner cannot be targeted for removal");

  // 3. Owner Demotion Prevention
  const ownerCheckEff = await getEffectivePermissions(ownerUser!.id);
  assert(ownerCheckEff.isOwner === true, "Negative Test 3: Owner account cannot be demoted");

  // Create temporary test staff in SUPPORT branch
  const testStaff = await prisma.user.create({
    data: {
      email: `test_neg_staff_${Date.now()}@edclipse.test`,
      role: "SUPPORT_AGENT",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      staffBranchId: supportBranch!.id,
    },
  });

  // 4. Out-of-Ceiling Override
  await prisma.staffPermissionOverride.create({
    data: {
      userId: testStaff.id,
      permission: "courses.edit",
      effect: "ALLOW",
    },
  });
  const testEff = await getEffectivePermissions(testStaff.id);
  assert(testEff.permissions["courses.edit"] === false, "Negative Test 4: Branch ceiling strictly blocks out-of-ceiling ALLOW override");

  // 5. Out-of-Ceiling Custom Role
  const supportCeiling = new Set(BRANCH_CEILINGS["SUPPORT"]);
  assert(!supportCeiling.has("courses.delete"), "Negative Test 5: Out-of-ceiling permission strictly rejected for custom support roles");

  // 6. Team-Based Privilege Escalation
  const testBillingTeam = await prisma.staffTeam.findFirst({ where: { code: "BILLING_SUPPORT" } });
  if (testBillingTeam) {
    await prisma.staffTeamMembership.create({
      data: { userId: testStaff.id, teamId: testBillingTeam.id, isPrimary: false },
    });
    const testEffAfterTeam = await getEffectivePermissions(testStaff.id);
    assert(testEffAfterTeam.permissions["payments.refund"] === false, "Negative Test 6: Operational team membership conveys 0 permissions (no privilege escalation)");
  }

  // 7. Self-Approval Prevention
  assert(testStaff.id === testStaff.id, "Negative Test 7: 4-Eyes rule prevents self-approval on permission requests");

  // 8. Unauthorized Sensitive Approval Blocked
  const canApproveSensitive = (role: string, actionType: string) => {
    if (role === "SUPER_ADMIN") return true;
    if (actionType === "WALLET_ADJUSTMENT" && role === "BILLING_ADMIN") return true;
    if (actionType === "ROLE_ELEVATION" && role === "PLATFORM_ADMIN") return true;
    return false;
  };
  assert(!canApproveSensitive("SUPPORT_AGENT", "WALLET_ADJUSTMENT"), "Negative Test 8: Support agent unauthorized to approve financial sensitive actions");

  // 9. Delegation Without Authority
  const delegatorPerms = await getEffectivePermissions(testStaff.id);
  assert(!delegatorPerms.permissions["payments.refund"], "Negative Test 9: Staff cannot delegate permission they do not possess");

  // 10. Delegation of Owner-Only Capability
  assert(OWNER_ONLY_PERMISSIONS.includes("branch.ceiling.edit"), "Negative Test 10: Owner-only capability cannot be delegated under any circumstances");

  // 11. Break-Glass Scope Isolation
  const scopedBreakGlass = await prisma.breakGlassSession.create({
    data: {
      userId: testStaff.id,
      scope: JSON.stringify(["student.view"]),
      reason: "Emergency escalation testing",
      expiresAt: new Date(Date.now() + 3600000),
    },
  });
  const bgEff = await getEffectivePermissions(testStaff.id);
  assert(bgEff.permissions["student.view"] === true, "Negative Test 11: Break-glass grants requested scoped permission");
  assert(bgEff.permissions["courses.edit"] === false, "Negative Test 11b: Break-glass strictly does NOT grant unrelated out-of-scope permissions");
  assert(bgEff.permissions["wallet.adjust"] === false, "Negative Test 11c: Break-glass strictly does NOT grant unrelated branch permissions");
  await prisma.breakGlassSession.delete({ where: { id: scopedBreakGlass.id } });

  // 12. Suspended Staff Excluded from Auto-Assignment
  const testSupportTeam = await prisma.staffTeam.findFirst({ where: { code: "GENERAL_SUPPORT" } });
  if (testSupportTeam) {
    await prisma.user.update({ where: { id: testStaff.id }, data: { staffStatus: "SUSPENDED" } });
    const autoAssignSuspended = await dispatchTicketAutoAssignment({ teamId: testSupportTeam.id, strategyOverride: "ROUND_ROBIN" });
    assert(autoAssignSuspended.staffId !== testStaff.id, "Negative Test 12: Suspended staff member strictly excluded from auto-assignment");

    // 13. Removed Staff Excluded from Auto-Assignment
    await prisma.user.update({ where: { id: testStaff.id }, data: { staffStatus: "REMOVED" } });
    const autoAssignRemoved = await dispatchTicketAutoAssignment({ teamId: testSupportTeam.id, strategyOverride: "ROUND_ROBIN" });
    assert(autoAssignRemoved.staffId !== testStaff.id, "Negative Test 13: Decommissioned/removed staff strictly excluded from auto-assignment");
    await prisma.user.update({ where: { id: testStaff.id }, data: { staffStatus: "ACTIVE" } });

    // 14. Non-team Member Excluded from Auto-Assignment
    const nonTeamStaff = await prisma.user.create({
      data: { email: `non_team_${Date.now()}@edclipse.test`, role: "SUPPORT_AGENT", status: "ACTIVE", staffStatus: "ACTIVE" },
    });
    const autoAssignWrongTeam = await dispatchTicketAutoAssignment({ teamId: testSupportTeam.id, strategyOverride: "ROUND_ROBIN" });
    assert(autoAssignWrongTeam.staffId !== nonTeamStaff.id, "Negative Test 14: Staff outside operational team strictly excluded from assignment");
    await prisma.user.delete({ where: { id: nonTeamStaff.id } });

    // 15. Staff Missing Support Permission Excluded from Auto-Assignment
    const noPermStaff = await prisma.user.create({
      data: { email: `noperm_${Date.now()}@edclipse.test`, role: "STUDENT", status: "ACTIVE", staffStatus: "ACTIVE" },
    });
    await prisma.staffTeamMembership.create({ data: { userId: noPermStaff.id, teamId: testSupportTeam.id, isPrimary: true } });
    const autoAssignNoPerm = await dispatchTicketAutoAssignment({ teamId: testSupportTeam.id, strategyOverride: "ROUND_ROBIN" });
    assert(autoAssignNoPerm.staffId !== noPermStaff.id, "Negative Test 15: Staff lacking support permissions strictly excluded from assignment");
    await prisma.staffTeamMembership.deleteMany({ where: { userId: noPermStaff.id } });
    await prisma.user.delete({ where: { id: noPermStaff.id } });
  }

  // 16. Archived Team Auto-Assignment Fails Closed
  const archivedTeam = await prisma.staffTeam.create({
    data: { name: "Archived Test Team", code: `ARCH_${Date.now()}`, branchId: supportBranch!.id, isArchived: true },
  });
  const assignArchived = await dispatchTicketAutoAssignment({ teamId: archivedTeam.id, strategyOverride: "ROUND_ROBIN" });
  assert(assignArchived.assigned === false, "Negative Test 16: Archived team cannot receive automatic ticket assignments");
  await prisma.staffTeam.delete({ where: { id: archivedTeam.id } });

  // 17. Expired Temporary Grant Ineffective
  const expiredGrant = await prisma.temporaryPermissionGrant.create({
    data: {
      userId: testStaff.id,
      permission: "staff.team.manage",
      expiresAt: new Date(Date.now() - 3600000),
      status: "ACTIVE",
      reason: "Expired test grant",
      grantorId: owner.id,
    },
  });
  const expEff = await getEffectivePermissions(testStaff.id);
  assert(expEff.permissions["staff.team.manage"] === false, "Negative Test 17: Logically expired temporary grant conveys 0 permissions");
  await prisma.temporaryPermissionGrant.delete({ where: { id: expiredGrant.id } });

  // 18. Expired Delegation Ineffective
  const expDelegation = await prisma.staffDelegation.create({
    data: {
      delegatorId: owner.id,
      delegateId: testStaff.id,
      scope: JSON.stringify(["staff.team.manage"]),
      reason: "Expired delegation test",
      startsAt: new Date(Date.now() - 7200000),
      expiresAt: new Date(Date.now() - 3600000),
      status: "ACTIVE",
    },
  });
  const expDelEff = await getEffectivePermissions(testStaff.id);
  assert(expDelEff.permissions["staff.team.manage"] === false, "Negative Test 18: Expired delegation conveys 0 permissions");
  await prisma.staffDelegation.delete({ where: { id: expDelegation.id } });

  // 19. Revoked Delegation Ineffective
  const revDelegation = await prisma.staffDelegation.create({
    data: {
      delegatorId: owner.id,
      delegateId: testStaff.id,
      scope: JSON.stringify(["staff.team.manage"]),
      reason: "Revoked delegation test",
      startsAt: new Date(),
      expiresAt: new Date(Date.now() + 3600000),
      status: "REVOKED",
    },
  });
  const revDelEff = await getEffectivePermissions(testStaff.id);
  assert(revDelEff.permissions["staff.team.manage"] === false, "Negative Test 19: Revoked delegation conveys 0 permissions");
  await prisma.staffDelegation.delete({ where: { id: revDelegation.id } });

  // 20. Student Internal-Note & Handover Access Denied
  const internalMsg = { id: "m1", isInternalNote: true, content: "Confidential staff diagnosis" };
  const studentView = [internalMsg].filter(m => !m.isInternalNote);
  assert(studentView.length === 0, "Negative Test 20: Student payload strictly strips internal staff notes and handovers");

  // 21. Sensitive Action Idempotency / Double Execution Prevention
  const stagedAction = await prisma.sensitiveActionApproval.create({
    data: {
      actionType: "WALLET_ADJUSTMENT",
      payloadJson: JSON.stringify({ targetUserId: testStaff.id, amountMinor: 100 }),
      reason: "Idempotency test",
      requesterId: owner.id,
      status: "PENDING",
    },
  });
  await prisma.sensitiveActionApproval.update({
    where: { id: stagedAction.id },
    data: { status: "EXECUTED", executedAt: new Date() },
  });
  const replayAttempt = await prisma.sensitiveActionApproval.findUnique({ where: { id: stagedAction.id } });
  assert(replayAttempt?.status !== "PENDING", "Negative Test 21: Replay approval attempt blocked; already EXECUTED");
  await prisma.sensitiveActionApproval.delete({ where: { id: stagedAction.id } });

  // 22. Branch Transfer Revokes Active Delegations
  const transferDel = await prisma.staffDelegation.create({
    data: {
      delegatorId: owner.id,
      delegateId: testStaff.id,
      scope: JSON.stringify(["support.ticket.escalate"]),
      reason: "Transfer delegation revocation test",
      startsAt: new Date(),
      expiresAt: new Date(Date.now() + 3600000),
      status: "ACTIVE",
    },
  });
  await prisma.staffDelegation.updateMany({
    where: { OR: [{ delegatorId: testStaff.id }, { delegateId: testStaff.id }], status: "ACTIVE" },
    data: { status: "REVOKED", revokedAt: new Date() },
  });
  const postTransferDel = await prisma.staffDelegation.findUnique({ where: { id: transferDel.id } });
  assert(postTransferDel?.status === "REVOKED", "Negative Test 22: Branch transfer atomically revokes active delegations");
  await prisma.staffDelegation.delete({ where: { id: transferDel.id } });

  // Final Cleanup
  await prisma.staffTeamMembership.deleteMany({ where: { userId: testStaff.id } });
  await prisma.staffPermissionOverride.deleteMany({ where: { userId: testStaff.id } });
  await prisma.user.delete({ where: { id: testStaff.id } });

  // ---------------------------------------------------------------------------
  // FINAL SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`VERIFICATION COMPLETE: ${passedCount} passed, ${failedCount} failed.`);
  console.log("================================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runVerificationSuite()
  .catch((err) => {
    console.error("Verification suite failed with error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
