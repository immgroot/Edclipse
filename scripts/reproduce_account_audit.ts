import { PrismaClient } from "@prisma/client";
import { getUserSubscriptionAndAllowance, getUserCourseEntitlements, checkMembershipActive } from "../src/lib/auth-server";

const prisma = new PrismaClient();

async function traceUser(userEmail: string) {
  console.log(`\n======================================================`);
  console.log(`TRACING ACCOUNT FLOW FOR: ${userEmail}`);
  console.log(`======================================================`);

  const user = await prisma.user.findUnique({
    where: { email: userEmail },
  });

  if (!user) {
    console.error(`User ${userEmail} not found!`);
    return;
  }

  console.log(`User found: ID=${user.id}, Role=${user.role}, Status=${user.status}`);

  // 1. /api/auth/me
  const subData = await getUserSubscriptionAndAllowance(user.id);
  const entitlements = await getUserCourseEntitlements(user.id);
  const enrolledCoursesCount = entitlements.filter((e) => e.hasAccess).length;

  const meData = {
    authenticated: true,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      status: user.status,
      referralCode: user.referralCode,
      referredByCode: user.referredByCode,
      loyaltyPoints: user.loyaltyPoints || 0,
      walletBalanceMinor: user.walletBalanceMinor || 0,
      mfaEnabled: Boolean((user as any).mfaEnabled),
      devicePolicy: (user as any).devicePolicy || "SINGLE_DEVICE",
      membershipType: user.membershipType,
      membershipStartedAt: user.membershipStartedAt,
      membershipExpiresAt: user.membershipExpiresAt,
      hasActiveMembership: subData?.membership.isActive,
      daysRemaining: subData?.membership.daysRemaining,
      isUnlimited: subData?.membership.isUnlimited,
      trial: {
        used: Boolean(user.trialUsed),
        courseId: user.trialCourseId || null,
        startedAt: user.trialStartedAt || null,
        expiresAt: user.trialExpiresAt || null,
        isActive: Boolean(user.trialExpiresAt && new Date(user.trialExpiresAt) > new Date()),
      },
      membership: {
        type: user.membershipType,
        isActive: subData?.membership.isActive,
        isUnlimited: subData?.membership.isUnlimited,
        startedAt: user.membershipStartedAt,
        expiresAt: user.membershipExpiresAt,
        daysRemaining: subData?.membership.daysRemaining,
      },
      activeSubscription: subData?.activeSubscription ? { id: subData.activeSubscription.id } : null,
      freeCourseAllowance: subData?.allowance,
      enrolledCoursesCount,
      mustChangePassword: user.mustChangePassword,
    },
  };

  console.log("meData generated successfully. Keys in user:", Object.keys(meData.user));

  // 2. /api/courses
  const courses = await getUserCourseEntitlements(user.id);
  const enrolled = (courses || []).filter((c: any) => c.isEnrolled);
  console.log(`Enrolled courses count: ${enrolled.length}`);

  // 3. /api/wallet
  const walletActive = checkMembershipActive(user);
  const walletData = {
    walletBalanceMinor: user.walletBalanceMinor || 0,
    walletBalanceFormatted: `$${((user.walletBalanceMinor || 0) / 100).toFixed(2)}`,
    hasActiveMembership: walletActive.isActive,
    daysRemaining: walletActive.daysRemaining === Infinity ? 9999 : walletActive.daysRemaining,
    membershipType: user.membershipType,
    membershipExpiresAt: user.membershipExpiresAt,
  };
  console.log("walletData:", walletData);

  // 4. /api/loyalty
  const loyaltyData = {
    loyaltyPoints: user.loyaltyPoints || 0,
    stats: { totalReferrals: 0 },
  };

  // 5. /api/auth/sessions
  const sessions = await prisma.userSession.findMany({
    where: { userId: user.id },
  });
  console.log(`Sessions count: ${sessions.length}`);

  // Now, simulate the exact render logic of AccountOverviewPage
  console.log("\nSimulating AccountOverviewPage render logic...");
  try {
    const u = meData.user;
    const isMfaEnabled = Boolean(u?.mfaEnabled);
    const devicePolicy = u?.devicePolicy || "SINGLE_DEVICE";

    const now = new Date();
    const membershipType = u?.membership?.type || u?.membershipType || "NONE";
    const membershipExpiresAt = u?.membership?.expiresAt || u?.membershipExpiresAt;

    const hasActiveMembership =
      u?.membership?.isActive ??
      u?.hasActiveMembership ??
      (membershipType === "UNLIMITED" ||
        Boolean(membershipExpiresAt && new Date(membershipExpiresAt) > now));

    let membershipDaysRemaining =
      u?.membership?.daysRemaining ??
      u?.daysRemaining ??
      0;

    if (!membershipDaysRemaining && membershipExpiresAt && new Date(membershipExpiresAt) > now) {
      membershipDaysRemaining = Math.ceil(
        (new Date(membershipExpiresAt).getTime() - now.getTime()) /
          (1000 * 60 * 60 * 24)
      );
    }

    const freeCourseAllowance = u?.freeCourseAllowance ?? 0;

    // Check header card
    const initial = u?.name ? u.name[0].toUpperCase() : "U";
    console.log(`Header: name=${u?.name}, initial=${initial}, role=${u?.role}, status=${u?.status}`);

    // Check 4 summary cards
    console.log(`Card 1 (Membership): type=${membershipType}, hasActive=${hasActiveMembership}, days=${membershipDaysRemaining}`);
    console.log(`Card 2 (Wallet): balance=${walletData.walletBalanceFormatted}`);
    console.log(`Card 3 (Security): 2FA=${isMfaEnabled}, sessions=${sessions.length}`);
    console.log(`Card 4 (Rewards): points=${loyaltyData.loyaltyPoints}, code=${u?.referralCode}`);

    // Check enrolled courses rendering
    for (const c of enrolled) {
      const enrollmentType = c.enrollmentType || (c as any).entitlement?.enrollmentType || "ENROLLED";
      const isUnlimited = c.isUnlimited ?? (c as any).entitlement?.isUnlimited ?? false;
      const expiresAt = c.expiresAt || (c as any).entitlement?.expiresAt;
      const grantedAt = c.grantedAt;
      const status = c.accessStatus || (c.hasAccess ? "ACTIVE" : "EXPIRED");

      const enrollmentTypeDisplay = enrollmentType.replace(/_/g, " ");
      const grantedAtDisplay = grantedAt ? new Date(grantedAt).toLocaleDateString() : "Active";
      const expiresAtDisplay = isUnlimited
        ? "Unlimited"
        : expiresAt
        ? new Date(expiresAt).toLocaleDateString()
        : "No expiry";

      const styleWidth = `${Math.min(100, Math.max(0, c.progressPercentage))}%`;
      const lectureLink = c.lastWatchedLecture?.id
        ? `/learn/${c.slug}/${c.lastWatchedLecture.id}`
        : `/courses/${c.slug}`;

      console.log(`  Course: "${c.title}" -> enrollmentType="${enrollmentTypeDisplay}", granted="${grantedAtDisplay}", expires="${expiresAtDisplay}", width="${styleWidth}", link="${lectureLink}"`);
    }

    console.log("AccountOverviewPage render simulation PASSED without error.");
  } catch (err) {
    console.error("CRASH IN AccountOverviewPage render simulation:", err);
  }
}

async function main() {
  const users = await prisma.user.findMany({
    select: { email: true, role: true },
  });
  for (const u of users) {
    if (u.email) await traceUser(u.email);
  }
}

main().finally(async () => {
  await prisma.$disconnect();
});
