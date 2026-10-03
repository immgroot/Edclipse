import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

export async function seedBranchesRolesTeams() {
  console.log("🌿 Seeding Branches, Roles, and Teams...");

  // 1. Branches & Ceilings
  const platformCeiling = [
    "courses.view", "courses.create", "courses.edit", "courses.manage", "courses.publish", "courses.delete",
    "content.view", "content.manage",
    "tracks.view", "tracks.manage",
    "homepage.view", "homepage.manage",
    "faq.view", "faq.manage",
    "users.view", "users.approve", "users.reject", "users.suspend", "users.reactivate",
    "subscriptions.view", "subscriptions.grant",
    "support.ticket.view", "support.ticket.reply",
    "staff.view", "staff.invite", "staff.permission.edit",
    "features.view",
    "audit.view",
    "settings.view",
  ];

  const billingCeiling = [
    "payments.view", "payments.verify", "payments.reject", "payments.void", "payments.refund",
    "wallet.view", "wallet.verify_topup", "wallet.adjust",
    "orders.view", "orders.manage",
    "subscriptions.view", "subscriptions.manage",
    "users.view",
    "support.ticket.view", "support.ticket.reply", "support.view_payment_context",
    "staff.view", "staff.invite", "staff.permission.edit",
    "audit.view",
  ];

  const supportCeiling = [
    "support.ticket.view", "support.ticket.reply", "support.ticket.assign",
    "support.ticket.internal_note", "support.ticket.resolve", "support.ticket.escalate", "support.ticket.handover",
    "support.view_payment_context",
    "student.view", "student.basic_view", "student.membership.view",
    "orders.view", "courses.view", "subscriptions.view",
    "staff.view", "staff.invite", "staff.permission.edit",
  ];

  const platformBranch = await prisma.staffBranch.upsert({
    where: { code: "PLATFORM" },
    update: { ceilingJson: JSON.stringify(platformCeiling) },
    create: {
      code: "PLATFORM",
      name: "Platform",
      description: "Curriculum engineering, course production, platform moderation, and learning content operations.",
      ceilingJson: JSON.stringify(platformCeiling),
    },
  });

  const billingBranch = await prisma.staffBranch.upsert({
    where: { code: "BILLING" },
    update: { ceilingJson: JSON.stringify(billingCeiling) },
    create: {
      code: "BILLING",
      name: "Billing",
      description: "Financial reconciliations, orders, payment approvals, refunds, and wallet ledger management.",
      ceilingJson: JSON.stringify(billingCeiling),
    },
  });

  const supportBranch = await prisma.staffBranch.upsert({
    where: { code: "SUPPORT" },
    update: { ceilingJson: JSON.stringify(supportCeiling) },
    create: {
      code: "SUPPORT",
      name: "Support",
      description: "Student customer experience, technical triage, ticket resolution, and escalation queues.",
      ceilingJson: JSON.stringify(supportCeiling),
    },
  });

  console.log("✅ Branches seeded (Platform, Billing, Support).");

  // 2. Roles
  const rolesData = [
    // Platform Branch
    { code: "PLATFORM_ADMIN", name: "Platform Admin", branchId: platformBranch.id, hierarchyLevel: 10, isSystemRole: true, description: "Senior administrator overseeing learning systems, content operations, and platform moderation." },
    { code: "PLATFORM_MANAGER", name: "Platform Manager", branchId: platformBranch.id, hierarchyLevel: 20, isSystemRole: false, description: "Operational manager coordinating curriculum reviews and track deployments." },
    { code: "CONTENT_MANAGER", name: "Content Manager", branchId: platformBranch.id, hierarchyLevel: 30, isSystemRole: false, description: "Specialist managing lecture media, transcripts, assets, and course readiness." },
    { code: "PLATFORM_MODERATOR", name: "Platform Moderator", branchId: platformBranch.id, hierarchyLevel: 40, isSystemRole: false, description: "Community moderator managing discussion topics, student reviews, and platform flags." },

    // Billing Branch
    { code: "BILLING_ADMIN", name: "Billing Admin", branchId: billingBranch.id, hierarchyLevel: 10, isSystemRole: true, description: "Senior administrator with financial authority over payment verification, voids, and refunds." },
    { code: "BILLING_MANAGER", name: "Billing Manager", branchId: billingBranch.id, hierarchyLevel: 20, isSystemRole: false, description: "Operational manager overseeing settlement queues, regional pricing audits, and daily summaries." },
    { code: "PAYMENTS_SPECIALIST", name: "Payments Specialist", branchId: billingBranch.id, hierarchyLevel: 30, isSystemRole: false, description: "Specialist reviewing offline bank slips, crypto confirmations, and invoice queries." },
    { code: "BILLING_SUPPORT", name: "Billing Support", branchId: billingBranch.id, hierarchyLevel: 40, isSystemRole: false, description: "First-tier billing customer agent answering order queries within Billing branch." },

    // Support Branch
    { code: "SUPPORT_ADMIN", name: "Support Admin", branchId: supportBranch.id, hierarchyLevel: 10, isSystemRole: true, description: "Head of Support overseeing customer satisfaction, team structures, routing, and SLAs." },
    { code: "SUPPORT_MANAGER", name: "Support Manager", branchId: supportBranch.id, hierarchyLevel: 20, isSystemRole: false, description: "Operational lead handling escalations, workload balance, and ticket quality control." },
    { code: "SENIOR_SUPPORT_AGENT", name: "Senior Support Agent", branchId: supportBranch.id, hierarchyLevel: 30, isSystemRole: false, description: "Experienced specialist handling technical investigations, complex inquiries, and handovers." },
    { code: "SUPPORT_AGENT", name: "Support Agent", branchId: supportBranch.id, hierarchyLevel: 40, isSystemRole: true, description: "Frontline student advocate replying to tickets, managing inquiries, and taking notes." },
  ];

  const roleMap = new Map<string, string>();
  for (const r of rolesData) {
    const roleRecord = await prisma.staffRole.upsert({
      where: { code: r.code },
      update: {
        name: r.name,
        branchId: r.branchId,
        hierarchyLevel: r.hierarchyLevel,
        isSystemRole: r.isSystemRole,
        description: r.description,
      },
      create: {
        code: r.code,
        name: r.name,
        branchId: r.branchId,
        hierarchyLevel: r.hierarchyLevel,
        isSystemRole: r.isSystemRole,
        description: r.description,
      },
    });
    roleMap.set(r.code, roleRecord.id);
  }
  console.log(`✅ ${rolesData.length} Staff Roles seeded.`);

  // 3. Teams (Operational groups - NEVER grant security permissions!)
  const teamsData = [
    // Support Teams
    { code: "general-support", name: "General Support", branchId: supportBranch.id, description: "General inquiry triage, student onboarding assistance, and FAQs." },
    { code: "billing-support", name: "Billing Support", branchId: supportBranch.id, description: "Support team dedicated to payment inquiries (grants ZERO financial authorization)." },
    { code: "technical-support", name: "Technical Support", branchId: supportBranch.id, description: "Video player streaming, browser playback, and platform technical issues." },
    { code: "course-support", name: "Course Support", branchId: supportBranch.id, description: "Curriculum questions, lecture code exercises, and instructor inquiries." },

    // Platform Teams
    { code: "course-ops", name: "Course Operations", branchId: platformBranch.id, description: "New course publishing, video transcoding review, and category organization." },
    { code: "content-review", name: "Content Review", branchId: platformBranch.id, description: "Editorial quality checks and learning path consistency." },
    { code: "platform-mod", name: "Platform Moderation", branchId: platformBranch.id, description: "Student community review moderation and abuse investigation." },

    // Billing Teams
    { code: "payments", name: "Payments", branchId: billingBranch.id, description: "Bank slip clearing, gateway reconciliation, and crypto confirmations." },
    { code: "wallet-ops", name: "Wallet Operations", branchId: billingBranch.id, description: "Balance top-up processing and regional wallet migration inquiries." },
    { code: "customer-billing", name: "Billing Inquiries", branchId: billingBranch.id, description: "Customer-facing subscription receipt and invoice assistance." },
  ];

  const teamMap = new Map<string, string>();
  for (const t of teamsData) {
    const teamRecord = await prisma.staffTeam.upsert({
      where: { code: t.code },
      update: {
        name: t.name,
        branchId: t.branchId,
        description: t.description,
      },
      create: {
        code: t.code,
        name: t.name,
        branchId: t.branchId,
        description: t.description,
      },
    });
    teamMap.set(t.code, teamRecord.id);
  }
  console.log(`✅ ${teamsData.length} Operational Teams seeded.`);

  // 4. Link existing seeded test accounts to appropriate Branches, Roles, and Teams
  const supportUser = await prisma.user.findUnique({ where: { email: "support@edclipse.local" } });
  if (supportUser && roleMap.has("SUPPORT_AGENT") && teamMap.has("general-support")) {
    await prisma.user.update({
      where: { id: supportUser.id },
      data: {
        staffBranchId: supportBranch.id,
        staffRoleId: roleMap.get("SUPPORT_AGENT"),
        staffStatus: "ACTIVE",
      },
    });

    const generalTeamId = teamMap.get("general-support")!;
    const techTeamId = teamMap.get("technical-support")!;

    await prisma.staffTeamMembership.upsert({
      where: { userId_teamId: { userId: supportUser.id, teamId: generalTeamId } },
      update: { isPrimary: true },
      create: { userId: supportUser.id, teamId: generalTeamId, isPrimary: true },
    });

    await prisma.staffTeamMembership.upsert({
      where: { userId_teamId: { userId: supportUser.id, teamId: techTeamId } },
      update: { isPrimary: false },
      create: { userId: supportUser.id, teamId: techTeamId, isPrimary: false },
    });

    // Set availability
    await prisma.staffAvailability.upsert({
      where: { userId: supportUser.id },
      update: { status: "AVAILABLE" },
      create: { userId: supportUser.id, status: "AVAILABLE" },
    });
    console.log("✅ Linked support@edclipse.local to Support Branch, Support Agent role, and General Support team.");
  }

  const billingUser = await prisma.user.findUnique({ where: { email: "billing@edclipse.local" } });
  if (billingUser && roleMap.has("BILLING_ADMIN") && teamMap.has("payments")) {
    await prisma.user.update({
      where: { id: billingUser.id },
      data: {
        staffBranchId: billingBranch.id,
        staffRoleId: roleMap.get("BILLING_ADMIN"),
        staffStatus: "ACTIVE",
      },
    });

    const paymentsTeamId = teamMap.get("payments")!;
    await prisma.staffTeamMembership.upsert({
      where: { userId_teamId: { userId: billingUser.id, teamId: paymentsTeamId } },
      update: { isPrimary: true },
      create: { userId: billingUser.id, teamId: paymentsTeamId, isPrimary: true },
    });

    await prisma.staffAvailability.upsert({
      where: { userId: billingUser.id },
      update: { status: "AVAILABLE" },
      create: { userId: billingUser.id, status: "AVAILABLE" },
    });
    console.log("✅ Linked billing@edclipse.local to Billing Branch, Billing Admin role, and Payments team.");
  }

  console.log("🎉 Branch, Role, and Team seeding complete!");
}

if (require.main === module) {
  seedBranchesRolesTeams()
    .catch(console.error)
    .finally(() => prisma.$disconnect());
}
