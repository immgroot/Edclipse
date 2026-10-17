import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  createAuditLog,
  hashPassword,
  checkMembershipActive,
  getUserCourseEntitlements,
  getUserSubscriptionAndAllowance,
} from "@/lib/auth-server";
import {
  sendAccountApprovedEmail,
  sendAccountRejectedEmail,
  sendAccountSuspendedEmail,
} from "@/lib/email";
import { getLoginUrl } from "@/lib/app-url";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { formatMoney } from "@/lib/payments/regional";
import {
  isTruePlatformOwner,
} from "@/lib/permissions/service";
import { checkUserCapability40, requireStaffCapability40, requireStaffAnyCapability40, maskEmail } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAnyCapability40(["users.detail.overview.view", "users.detail.enter", "users.directory.view"]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const admin = auth.user;

  const { id } = await params;

  const targetUser = await prisma.user.findUnique({
    where: { id },
    include: {
      enrollments: {
        include: {
          course: {
            select: {
              id: true,
              title: true,
              slug: true,
              thumbnailUrl: true,
              priceMinor: true,
            },
          },
        },
        orderBy: { grantedAt: "desc" },
      },
      payments: {
        orderBy: { createdAt: "desc" },
      },
      accountActions: {
        orderBy: { createdAt: "desc" },
      },
      subscriptionPeriods: {
        include: { offer: true },
        orderBy: { createdAt: "desc" },
      },
      loyaltyTransactions: {
        orderBy: { createdAt: "desc" },
      },
      walletTransactions: {
        orderBy: { createdAt: "desc" },
        take: 50,
      },
      walletEras: {
        orderBy: { eraNumber: "desc" },
      },
      sessions: {
        orderBy: { lastSeenAt: "desc" },
        take: 20,
      },
      _count: {
        select: {
          progress: true,
          notes: true,
          bookmarks: true,
        },
      },
    },
  });

  if (!targetUser) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  // Strip sensitive credentials before returning
  delete (targetUser as any).passwordHash;
  delete (targetUser as any).mfaSecret;
  delete (targetUser as any).mfaPendingSecret;

  const canViewReceipts = (await checkUserCapability40(admin.id, "users.detail.financial.receipts.view")).allowed;
  if (!canViewReceipts && targetUser.payments) {
    targetUser.payments = targetUser.payments.map((p: any) => ({
      ...p,
      paymentProofUrl: null,
      proofStoragePath: null,
      transferReference: null,
    }));
  }
  delete (targetUser as any).mfaRecoveryCodes;

  // 4.0 Capability-Aware Server-Side Sensitive Data Redaction
  const [
    canViewWallet,
    canViewFinancial,
    canViewSecurity,
    canViewLoyalty,
    canViewPii,
    canViewCourses,
    canViewMembership,
    canViewRegionCap,
  ] = await Promise.all([
    checkUserCapability40(admin.id, "users.detail.wallet.view"),
    checkUserCapability40(admin.id, "users.detail.financial.view"),
    checkUserCapability40(admin.id, "users.detail.security.view"),
    checkUserCapability40(admin.id, "users.detail.loyalty.view"),
    checkUserCapability40(admin.id, "users.directory.data.pii"),
    checkUserCapability40(admin.id, "users.detail.courses.view"),
    checkUserCapability40(admin.id, "users.detail.membership.view"),
    checkUserCapability40(admin.id, "users.detail.region.view"),
  ]);

  if (!canViewPii.allowed) {
    targetUser.email = maskEmail(targetUser.email) as any;
  }

  const sanitizedWalletTransactions = canViewWallet.allowed ? targetUser.walletTransactions : [];
  const sanitizedWalletEras = canViewWallet.allowed ? targetUser.walletEras : [];
  const sanitizedWalletBalanceMinor = canViewWallet.allowed ? targetUser.walletBalanceMinor : null;
  const sanitizedWalletCurrency = canViewWallet.allowed ? targetUser.walletCurrency : null;

  const sanitizedPayments = canViewFinancial.allowed ? targetUser.payments : [];
  const sanitizedLoyaltyTransactions = canViewLoyalty.allowed ? targetUser.loyaltyTransactions : [];

  // Field-level capability gating for security/session metadata
  const canViewSessions = (await checkUserCapability40(admin.id, "users.detail.security.view")).allowed;
  const canManageSecurity = (await checkUserCapability40(admin.id, "users.detail.security.sessions_revoke")).allowed;

  const sanitizedSessions = canViewSecurity.allowed && canViewSessions
    ? targetUser.sessions.map((s) => ({
        id: s.id,
        browserFamily: s.browserFamily,
        osFamily: s.osFamily,
        lastSeenAt: s.lastSeenAt,
        createdAt: s.createdAt,
        revokedAt: s.revokedAt,
        ipAddress: canManageSecurity ? s.ipAddress : null,
      }))
    : [];

  const canViewRegion = canViewRegionCap.allowed;

  if (!canViewRegion) {
    targetUser.pricingRegion = undefined as any;
  }

  // Get authoritative computed entitlements with progress
  const [entitlements, subData] = await Promise.all([
    getUserCourseEntitlements(targetUser.id, {
      includeAllCoursesForAdmin: true,
    }),
    getUserSubscriptionAndAllowance(targetUser.id),
  ]);

  const entitlementMap = new Map<string, (typeof entitlements)[0]>();
  for (const ent of entitlements) {
    entitlementMap.set(ent.courseId, ent);
  }

  // Enrich enrollments with authoritative progress and computed status
  const enrichedEnrollments = targetUser.enrollments.map((enr) => {
    const ent = entitlementMap.get(enr.courseId);
    return {
      ...enr,
      progressPercentage: ent ? ent.progressPercentage : 0,
      completedLectures: ent ? ent.completedLectures : 0,
      totalLectures: ent ? ent.totalLectures : 0,
      authoritativeAccessStatus: ent ? ent.accessStatus : enr.status,
    };
  });

  const totalAllowance = subData ? subData.allowance.total : targetUser.freeCourseAllowance;
  const freeUsed = subData ? subData.allowance.used : enrichedEnrollments.filter(
    (e) => e.consumesFreeSlot && e.status === "ACTIVE"
  ).length;
  const freeRemaining = subData ? subData.allowance.remaining : (
    targetUser.isUnlimitedFreeCourses ? Infinity : Math.max(0, totalAllowance - freeUsed)
  );

  const membership = subData ? subData.membership : checkMembershipActive(targetUser);

  const now = new Date();
  let trialCourse = null;
  if (targetUser.trialCourseId) {
    trialCourse = await prisma.course.findUnique({
      where: { id: targetUser.trialCourseId },
      select: { id: true, title: true, slug: true, thumbnailUrl: true },
    });
  }

  const hasActiveMembership =
    targetUser.membershipType === "UNLIMITED" ||
    Boolean(targetUser.membershipExpiresAt && targetUser.membershipExpiresAt > now);

  const accessTier =
    targetUser.membershipType === "UNLIMITED"
      ? "UNLIMITED"
      : hasActiveMembership
      ? "PAID_MEMBERSHIP"
      : "FREE_TIER";

  const isTrialActive = Boolean(targetUser.trialUsed && targetUser.trialExpiresAt && targetUser.trialExpiresAt > now);
  const isTrialExpired = Boolean(targetUser.trialUsed && targetUser.trialExpiresAt && targetUser.trialExpiresAt <= now);
  const trialStatus = !targetUser.trialUsed
    ? "AVAILABLE"
    : isTrialActive
    ? "ACTIVE"
    : "EXPIRED";

  let trialTimeRemainingFormatted: string | null = null;
  if (isTrialActive && targetUser.trialExpiresAt) {
    const diffMs = targetUser.trialExpiresAt.getTime() - now.getTime();
    const hours = Math.floor(diffMs / (1000 * 60 * 60));
    const minutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
    trialTimeRemainingFormatted = `${hours}h ${minutes}m`;
  } else if (isTrialExpired) {
    trialTimeRemainingFormatted = "Expired";
  }

  const trialData = {
    status: trialStatus,
    used: targetUser.trialUsed,
    allowanceUsed: targetUser.trialUsed ? 1 : 0,
    allowanceTotal: 1,
    allowanceFormatted: targetUser.trialUsed ? "1 / 1 used" : "0 / 1 used",
    courseId: targetUser.trialCourseId,
    courseTitle: trialCourse?.title || (targetUser.trialUsed ? "Course Not Found" : "Not Selected"),
    courseSlug: trialCourse?.slug || null,
    startedAt: targetUser.trialStartedAt,
    expiresAt: targetUser.trialExpiresAt,
    isTrialActive,
    isTrialExpired,
    timeRemainingFormatted: trialTimeRemainingFormatted,
  };

  const planName = subData?.activeSubscription
    ? (subData.activeSubscription.offerNameSnapshot || "Membership")
    : targetUser.membershipType === "UNLIMITED"
    ? "Unlimited Access"
    : hasActiveMembership
    ? "Standard Membership"
    : "None (Free Tier)";

  return NextResponse.json({
    user: {
      ...targetUser,
      walletBalanceMinor: sanitizedWalletBalanceMinor,
      walletCurrency: sanitizedWalletCurrency,
      walletTransactions: sanitizedWalletTransactions,
      walletEras: sanitizedWalletEras,
      payments: sanitizedPayments,
      loyaltyTransactions: sanitizedLoyaltyTransactions,
      sessions: sanitizedSessions,
      accessTier,
      hasActiveMembership,
      trial: trialData,
      planName,
      enrollments: canViewCourses.allowed ? enrichedEnrollments : [],
      subscriptionPeriods: canViewMembership.allowed ? targetUser.subscriptionPeriods : [],
      activeSubscription: canViewMembership.allowed ? (subData?.activeSubscription || null) : null,
      freeCourseAllowance: totalAllowance,
      freeCoursesUsed: freeUsed,
      freeCoursesRemaining: freeRemaining,
      membership: {
        ...membership,
        planName,
        isFreeTier: accessTier === "FREE_TIER",
      },
      membershipDetails: membership,
    },
  });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAnyCapability40([
    "users.detail.overview.edit_bio",
    "users.directory.approve",
    "users.directory.suspend",
    "users.directory.reactivate",
    "users.detail.security.sessions_revoke",
    "users.detail.security.password_reset",
    "users.detail.security.mfa_reset",
    "users.detail.overview.notes.manage",
    "users.detail.courses.reset_progress",
    "users.detail.region.manage",
    "users.detail.courses.grant_manual",
    "security.trials.approve",
  ]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }
  const admin = auth.user;

  const { id } = await params;
  const body = await req.json();

  // Reject staff role and privilege escalation modifications: Staff roles and attributes are managed exclusively via Staff & Permissions
  if (
    body.role !== undefined ||
    body.staffRoleId !== undefined ||
    body.staffBranchId !== undefined ||
    body.staffStatus !== undefined
  ) {
    return NextResponse.json(
      { error: "Staff roles and attributes must be managed exclusively via Staff & Permissions (/admin/platform-team)." },
      { status: 400 }
    );
  }

  const {
    status,
    reason,
    forceLogout,
    freeCourseAllowance,
    isUnlimitedFreeCourses,
    mustChangePassword,
    resetPassword,
    pricingRegion,
    supportTicketId,
    supportTicketRef,
  } = body;

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) {
    return NextResponse.json({ error: "User not found" }, { status: 404 });
  }

  const updateData: any = {};
  const actionsTaken: string[] = [];

  // 1. Status Update (APPROVE, REJECT, SUSPEND, REACTIVATE)
  if (status && ["PENDING", "ACTIVE", "SUSPENDED", "REJECTED"].includes(status)) {
    if ((status === "SUSPENDED" || status === "REJECTED") && (isTruePlatformOwner(user) || user.role === "SUPER_ADMIN" || user.role === "FOUNDER")) {
      return NextResponse.json(
        { error: "Platform invariant: The platform owner cannot be suspended or rejected." },
        { status: 403 }
      );
    }

    if (status === "ACTIVE" && (user.status === "PENDING" || user.status === "UNVERIFIED")) {
      const canApprove = (await checkUserCapability40(admin.id, "users.directory.approve")).allowed;
      if (!canApprove) {
        return NextResponse.json(
          { error: "Access denied. You lack required capability: users.directory.approve." },
          { status: 403 }
        );
      }
    } else if (status === "ACTIVE" && (user.status === "SUSPENDED" || user.status === "REJECTED")) {
      const canReactivate = (await checkUserCapability40(admin.id, "users.directory.reactivate")).allowed;
      if (!canReactivate) {
        return NextResponse.json(
          { error: "Access denied. You lack required capability: users.directory.reactivate." },
          { status: 403 }
        );
      }
    } else if (status === "SUSPENDED") {
      const canSuspend = (await checkUserCapability40(admin.id, "users.directory.suspend")).allowed || (await checkUserCapability40(admin.id, "users.detail.security.suspend")).allowed;
      if (!canSuspend) {
        return NextResponse.json(
          { error: "Access denied. You lack required capability: users.directory.suspend." },
          { status: 403 }
        );
      }
    } else if (status === "REJECTED") {
      const canReject = (await checkUserCapability40(admin.id, "users.directory.suspend")).allowed || (await checkUserCapability40(admin.id, "users.directory.approve")).allowed;
      if (!canReject) {
        return NextResponse.json(
          { error: "Access denied. You lack required capability to reject account." },
          { status: 403 }
        );
      }
    }

    updateData.status = status;
    actionsTaken.push(`STATUS_${status}`);

    const now = new Date();

    if (status === "ACTIVE") {
      // Re-approving or newly approving
      if (user.status === "REJECTED" || user.status === "PENDING" || user.status === "UNVERIFIED") {
        // Product Model Correction: Account approval is NOT a paid subscription!
        // A newly approved student is Free Tier (membershipType: "NONE", no 45-day membership, 0 allowance).
        // If user already had a paid subscription record, keep it; otherwise maintain Free Tier.
        if (!user.membershipStartedAt && (!user.membershipExpiresAt || user.membershipExpiresAt <= now)) {
          updateData.membershipType = user.membershipType === "UNLIMITED" ? "UNLIMITED" : "NONE";
          updateData.membershipStartedAt = null;
          updateData.membershipExpiresAt = null;
        }

        // Clear rejection fields
        updateData.rejectionReason = null;
        updateData.rejectedAt = null;
        updateData.rejectedByAdminId = null;

        await prisma.accountAction.create({
          data: {
            userId: id,
            action: "APPROVED",
            reason: reason || (user.status === "REJECTED" ? "Account re-approved" : "Account approved"),
            performedByAdminId: admin.id,
          },
        });

        // Send approval notification email
        if (user.email) {
          await sendAccountApprovedEmail({
            email: user.email,
            name: user.name || "Student",
            loginUrl: getLoginUrl(),
          });
        }
      } else if (user.status === "SUSPENDED") {
        // Unsuspending
        updateData.suspensionReason = null;
        updateData.suspendedAt = null;
        updateData.suspendedByAdminId = null;

        await prisma.accountAction.create({
          data: {
            userId: id,
            action: "UNSUSPENDED",
            reason: reason || "Account suspension lifted",
            performedByAdminId: admin.id,
          },
        });
      }
    } else if (status === "REJECTED") {
      const rejReason = reason?.trim() || "Application did not meet admission requirements";
      updateData.rejectionReason = rejReason;
      updateData.rejectedAt = now;
      updateData.rejectedByAdminId = admin.id;
      updateData.sessionVersion = { increment: 1 }; // Force logout

      await prisma.accountAction.create({
        data: {
          userId: id,
          action: "REJECTED",
          reason: rejReason,
          performedByAdminId: admin.id,
        },
      });

      if (user.email) {
        await sendAccountRejectedEmail({
          email: user.email,
          name: user.name || "Applicant",
          reason: rejReason,
        });
      }
    } else if (status === "SUSPENDED") {
      const suspReason = reason?.trim() || "Account temporarily suspended by administrator";
      updateData.suspensionReason = suspReason;
      updateData.suspendedAt = now;
      updateData.suspendedByAdminId = admin.id;
      updateData.sessionVersion = { increment: 1 }; // Force logout

      await prisma.accountAction.create({
        data: {
          userId: id,
          action: "SUSPENDED",
          reason: suspReason,
          performedByAdminId: admin.id,
        },
      });

      if (user.email) {
        await sendAccountSuspendedEmail({
          email: user.email,
          name: user.name || "Student",
          reason: suspReason,
        });
      }
    }
  }

  // 2. Session Revocation / Force Logout
  if (forceLogout || body.revokeSessionId) {
    const canRevokeSessions = (await checkUserCapability40(admin.id, "users.detail.security.sessions_revoke")).allowed;
    if (!canRevokeSessions) {
      return NextResponse.json(
        { error: "Access denied. You lack required capability: users.detail.security.sessions_revoke." },
        { status: 403 }
      );
    }
  }

  // Force Logout (invalidates active session by incrementing sessionVersion)
  if (forceLogout) {
    updateData.sessionVersion = { increment: 1 };
    await prisma.userSession.updateMany({
      where: { userId: id, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: "ADMIN_FORCE_LOGOUT" },
    });
    try {
      if ((prisma as any).desktopDevice?.updateMany) {
        await (prisma as any).desktopDevice.updateMany({
          where: { userId: id, status: "ACTIVE" },
          data: {
            status: "REVOKED",
            refreshTokenHash: null,
            revokedAt: new Date(),
            revokedReason: "ADMIN_FORCE_LOGOUT",
          },
        });
      }
    } catch {}
    actionsTaken.push("FORCE_LOGOUT");

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "FORCE_LOGOUT",
        reason: reason || "Administrator forced session termination",
        performedByAdminId: admin.id,
      },
    });
  }

  // Revoke specific session
  if (body.revokeSessionId) {
    await prisma.userSession.updateMany({
      where: { id: body.revokeSessionId, userId: id },
      data: { revokedAt: new Date(), revokeReason: "ADMIN_REVOKED" },
    });
    actionsTaken.push("SESSION_REVOKED");
  }

  // Password Reset Permission Check
  if (resetPassword) {
    const canReset = (await checkUserCapability40(admin.id, "users.detail.security.password_reset")).allowed;
    if (!canReset) {
      return NextResponse.json(
        { error: "Access denied. You lack required capability: users.detail.security.password_reset." },
        { status: 403 }
      );
    }
  }

  // 3. Free course allowance overrides
  if (typeof freeCourseAllowance === "number") {
    updateData.freeCourseAllowance = Math.max(0, freeCourseAllowance);
    actionsTaken.push(`SET_ALLOWANCE_${freeCourseAllowance}`);

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "ALLOWANCE_UPDATED",
        reason: `Allowance changed to ${freeCourseAllowance}`,
        performedByAdminId: admin.id,
      },
    });
  }

  if (typeof isUnlimitedFreeCourses === "boolean") {
    updateData.isUnlimitedFreeCourses = isUnlimitedFreeCourses;
    actionsTaken.push(`UNLIMITED_FREE_COURSES_${isUnlimitedFreeCourses}`);
  }

  if (typeof mustChangePassword === "boolean") {
    updateData.mustChangePassword = mustChangePassword;
  }

  // 4. Admin Reset Password
  if (resetPassword && typeof resetPassword === "string" && resetPassword.length >= 6) {
    updateData.passwordHash = await hashPassword(resetPassword);
    updateData.sessionVersion = { increment: 1 }; // Log them out of old sessions
    actionsTaken.push("RESET_PASSWORD");

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "PASSWORD_RESET",
        reason: "Administrator initiated password reset",
        performedByAdminId: admin.id,
      },
    });
  }

  // 5. Dynamic Free Trial Administration
  if (body.trialStatus && ["ELIGIBLE", "ACTIVE", "EXPIRED", "ADMIN_BLOCKED", "REVIEW_REQUIRED"].includes(body.trialStatus)) {
    updateData.trialStatus = body.trialStatus;
    actionsTaken.push(`TRIAL_STATUS_${body.trialStatus}`);

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "TRIAL_STATUS_CHANGED",
        reason: `Trial status set to ${body.trialStatus}. ${reason || ""}`.trim(),
        performedByAdminId: admin.id,
      },
    });
  }

  if (typeof body.trialDurationValueOverride === "number") {
    updateData.trialDurationValueOverride = Math.max(1, body.trialDurationValueOverride);
    const unit = String(body.trialDurationUnitOverride || "DAYS").toUpperCase() === "HOURS" ? "HOURS" : "DAYS";
    updateData.trialDurationUnitOverride = unit;
    updateData.trialDurationDaysOverride = unit === "HOURS" ? Math.max(1, Math.ceil(body.trialDurationValueOverride / 24)) : body.trialDurationValueOverride;
    actionsTaken.push(`TRIAL_DURATION_OVERRIDE_${body.trialDurationValueOverride}_${unit}`);
  } else if (body.trialDurationValueOverride === null) {
    updateData.trialDurationValueOverride = null;
    updateData.trialDurationUnitOverride = null;
    updateData.trialDurationDaysOverride = null;
    actionsTaken.push("TRIAL_DURATION_OVERRIDE_CLEARED");
  } else if (typeof body.trialDurationDaysOverride === "number") {
    updateData.trialDurationDaysOverride = Math.max(1, body.trialDurationDaysOverride);
    updateData.trialDurationValueOverride = Math.max(1, body.trialDurationDaysOverride);
    updateData.trialDurationUnitOverride = "DAYS";
    actionsTaken.push(`TRIAL_DAYS_OVERRIDE_${body.trialDurationDaysOverride}`);
  } else if (body.trialDurationDaysOverride === null) {
    updateData.trialDurationDaysOverride = null;
    updateData.trialDurationValueOverride = null;
    updateData.trialDurationUnitOverride = null;
    actionsTaken.push("TRIAL_DAYS_OVERRIDE_CLEARED");
  }

  if (typeof body.trialCourseLimitOverride === "number") {
    updateData.trialCourseLimitOverride = Math.max(1, body.trialCourseLimitOverride);
    actionsTaken.push(`TRIAL_LIMIT_OVERRIDE_${body.trialCourseLimitOverride}`);
  } else if (body.trialCourseLimitOverride === null) {
    updateData.trialCourseLimitOverride = null;
    actionsTaken.push("TRIAL_LIMIT_OVERRIDE_CLEARED");
  }

  if (body.extendTrialHours && typeof body.extendTrialHours === "number" && body.extendTrialHours > 0) {
    const currentExpiry = user.trialExpiresAt && user.trialExpiresAt > new Date() ? user.trialExpiresAt : new Date();
    const newExpiry = new Date(currentExpiry.getTime() + body.extendTrialHours * 60 * 60 * 1000);
    updateData.trialExpiresAt = newExpiry;
    updateData.trialStatus = "ACTIVE";
    actionsTaken.push(`TRIAL_EXTENDED_${body.extendTrialHours}_HOURS`);

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "TRIAL_EXTENDED",
        reason: `Trial extended by ${body.extendTrialHours} hours until ${newExpiry.toISOString()}`,
        performedByAdminId: admin.id,
      },
    });
  } else if (body.extendTrialDays && typeof body.extendTrialDays === "number" && body.extendTrialDays > 0) {
    const currentExpiry = user.trialExpiresAt && user.trialExpiresAt > new Date() ? user.trialExpiresAt : new Date();
    const newExpiry = new Date(currentExpiry.getTime() + body.extendTrialDays * 24 * 60 * 60 * 1000);
    updateData.trialExpiresAt = newExpiry;
    updateData.trialStatus = "ACTIVE";
    actionsTaken.push(`TRIAL_EXTENDED_${body.extendTrialDays}_DAYS`);

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "TRIAL_EXTENDED",
        reason: `Trial extended by ${body.extendTrialDays} days until ${newExpiry.toISOString()}`,
        performedByAdminId: admin.id,
      },
    });
  }

  if (body.endTrialNow === true) {
    updateData.trialExpiresAt = new Date();
    updateData.trialStatus = "EXPIRED";
    actionsTaken.push("TRIAL_ENDED_EARLY");

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "TRIAL_ENDED",
        reason: "Administrator ended free trial immediately",
        performedByAdminId: admin.id,
      },
    });
  }

  if (body.resetTrialEligibility === true) {
    updateData.trialUsed = false;
    updateData.trialStatus = "ELIGIBLE";
    updateData.trialCourseId = null;
    updateData.trialStartedAt = null;
    updateData.trialExpiresAt = null;
    updateData.trialDurationValueSnapshot = null;
    updateData.trialDurationUnitSnapshot = null;
    updateData.trialCourseLimitSnapshot = null;
    updateData.trialAbuseScore = 0;
    updateData.trialAbuseFlags = null;
    actionsTaken.push("TRIAL_ELIGIBILITY_RESET");

    await prisma.accountAction.create({
      data: {
        userId: id,
        action: "TRIAL_RESET",
        reason: "Administrator reset trial usage and restored full trial eligibility",
        performedByAdminId: admin.id,
      },
    });
  }

  // 6. Pricing Region Update (strictly PK, IN, or GLOBAL)
  if (pricingRegion !== undefined) {
    const canManageRegion = (await checkUserCapability40(admin.id, "users.detail.region.manage")).allowed;
    if (!canManageRegion) {
      return NextResponse.json(
        { error: "Access denied. You lack required capability: users.detail.region.manage." },
        { status: 403 }
      );
    }

    const normalized = ["PK", "IN", "GLOBAL"].includes(String(pricingRegion).toUpperCase())
      ? String(pricingRegion).toUpperCase()
      : "GLOBAL";
    if (normalized !== user.pricingRegion) {
      if (!reason || typeof reason !== "string" || !reason.trim()) {
        return NextResponse.json(
          { error: "A specific reason is required when modifying a user's pricing region." },
          { status: 400 }
        );
      }

      const trimmedReason = reason.trim();
      const ticketRef = (supportTicketId || supportTicketRef || "").toString().trim() || null;
      const oldRegion = user.pricingRegion || "GLOBAL";
      const oldCurrency = user.walletCurrency || (oldRegion === "PK" ? "PKR" : oldRegion === "IN" ? "INR" : "USD");
      const newCurrency = normalized === "PK" ? "PKR" : normalized === "IN" ? "INR" : "USD";

      // Financial eligibility pre-check: Authoritative Zero Wallet Balance
      if (user.walletBalanceMinor !== 0) {
        const formattedBal = formatMoney({
          amountMinor: user.walletBalanceMinor,
          currency: user.walletCurrency || "USD",
          context: "detailed",
        });
        return NextResponse.json(
          {
            error: `Region change blocked: Student wallet balance must equal exactly zero (current balance: ${formattedBal}). Zero automatic currency conversions are permitted.`,
            code: "NON_ZERO_WALLET_BALANCE",
            currentBalance: formattedBal,
          },
          { status: 400 }
        );
      }

      // Execute entire regional transition inside an atomic database transaction
      try {
        await prisma.$transaction(async (tx) => {
          // 1. Explicit PostgreSQL pessimistic row-level lock on the target User row
          // Serializes region change against concurrent top-ups, credit requests, and purchases
          await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${id} FOR UPDATE`;

          // Re-fetch fresh user state inside transaction lock to prevent race conditions
          const freshUser = await tx.user.findUnique({
            where: { id },
            select: { id: true, pricingRegion: true, walletCurrency: true, walletBalanceMinor: true, email: true, createdAt: true },
          });

          if (!freshUser) {
            throw new Error("USER_NOT_FOUND");
          }

          // Financial eligibility check 1: Authoritative Zero Wallet Balance
          // Zero means EXACTLY 0. 0.01 or -0.01 is blocked!
          if (freshUser.walletBalanceMinor !== 0) {
            const formattedBal = formatMoney({
              amountMinor: freshUser.walletBalanceMinor,
              currency: freshUser.walletCurrency || "USD",
              context: "detailed",
            });
            const err: any = new Error(
              `Region change blocked: Student wallet balance must equal exactly zero (current balance: ${formattedBal}). Zero automatic currency conversions are permitted.`
            );
            err.code = "NON_ZERO_WALLET_BALANCE";
            err.currentBalance = formattedBal;
            throw err;
          }

          // Financial eligibility check 2: No Pending Top-up or Direct Payments (WALLET_TOP_UP, WALLET_CREDIT, etc.)
          const pendingPayment = await tx.payment.findFirst({
            where: {
              userId: id,
              status: { in: ["PENDING", "AWAITING_PAYMENT", "SUBMITTED", "UNDER_REVIEW"] },
              purpose: { in: ["WALLET_TOP_UP", "WALLET_CREDIT", "COURSE_PURCHASE", "MEMBERSHIP"] },
            },
          });
          if (pendingPayment) {
            const err: any = new Error(
              `Region change blocked: Student has an active or pending transaction (${pendingPayment.orderNumber || pendingPayment.id}) that must be settled or cancelled before changing billing regions.`
            );
            err.code = "PENDING_TOPUP_EXISTS";
            err.pendingOrderNumber = pendingPayment.orderNumber;
            throw err;
          }

          // Era Lifecycle Transition inside tx
          const activeEra = await tx.walletEra.findFirst({
            where: { userId: id, closedAt: null },
            orderBy: { eraNumber: "desc" },
          });

          let nextEraNumber = 1;
          if (activeEra) {
            await tx.walletEra.update({
              where: { id: activeEra.id },
              data: {
                closedAt: new Date(),
                closingBalanceMinor: 0,
              },
            });
            nextEraNumber = activeEra.eraNumber + 1;
          } else {
            const priorCount = await tx.walletTransaction.count({ where: { userId: id } });
            if (priorCount > 0) {
              const era1 = await tx.walletEra.create({
                data: {
                  userId: id,
                  eraNumber: 1,
                  region: oldRegion,
                  currency: oldCurrency,
                  openedAt: freshUser.createdAt,
                  closedAt: new Date(),
                  closingBalanceMinor: 0,
                  reason: "Historical era preceding regional migration",
                  adminId: admin.id,
                },
              });
              await tx.walletTransaction.updateMany({
                where: { userId: id, walletEraId: null },
                data: { walletEraId: era1.id },
              });
              await tx.payment.updateMany({
                where: { userId: id, walletEraId: null },
                data: { walletEraId: era1.id },
              });
              nextEraNumber = 2;
            }
          }

          const newEra = await tx.walletEra.create({
            data: {
              userId: id,
              eraNumber: nextEraNumber,
              region: normalized,
              currency: newCurrency,
              openedAt: new Date(),
              closingBalanceMinor: 0,
              reason: trimmedReason,
              adminId: admin.id,
            },
          });

          // Atomically update user pricingRegion, walletCurrency, and walletBalanceMinor
          await tx.user.update({
            where: { id },
            data: {
              pricingRegion: normalized,
              walletCurrency: newCurrency,
              walletBalanceMinor: 0,
            },
          });

          // 1. Record user-visible AccountAction
          await tx.accountAction.create({
            data: {
              userId: id,
              action: "PRICING_REGION_UPDATED",
              reason: trimmedReason,
              performedByAdminId: admin.id,
            },
          });

          // 2. Record immutable compliance AuditLog
          await tx.auditLog.create({
            data: {
              action: "PRICING_REGION_UPDATED",
              userId: id,
              adminId: admin.id,
              metadata: JSON.stringify({
                targetUserId: id,
                targetUserEmail: freshUser.email,
                actingAdminId: admin.id,
                actingAdminEmail: admin.email,
                oldRegion,
                newRegion: normalized,
                oldCurrency,
                newCurrency,
                newEraId: newEra.id,
                eraNumber: nextEraNumber,
                reason: trimmedReason,
                supportTicketId: ticketRef,
                timestamp: new Date().toISOString(),
              }),
            },
          });

          // 3. Link to support conversation timeline if ticketRef provided
          if (ticketRef) {
            const ticket = await tx.supportConversation.findFirst({
              where: {
                OR: [
                  { id: ticketRef },
                  { id: { endsWith: ticketRef.toLowerCase() } },
                  { id: { endsWith: ticketRef } },
                ],
              },
            });
            if (ticket) {
              await tx.supportMessage.create({
                data: {
                  conversationId: ticket.id,
                  senderId: admin.id,
                  senderType: "STAFF",
                  isInternalNote: true,
                  body: `[REGION CHANGE COMPLETED]\nChanged region from ${oldRegion} (${oldCurrency}) to ${normalized} (${newCurrency}).\nReason: ${trimmedReason}`,
                },
              });
            }
          }
        });

        actionsTaken.push(`REGION_CHANGED_${normalized}`);
      } catch (txErr: any) {
        if (txErr.code === "NON_ZERO_WALLET_BALANCE") {
          return NextResponse.json(
            {
              error: txErr.message,
              code: txErr.code,
              currentBalance: txErr.currentBalance,
            },
            { status: 400 }
          );
        }
        if (txErr.code === "PENDING_TOPUP_EXISTS") {
          return NextResponse.json(
            {
              error: txErr.message,
              code: txErr.code,
              pendingOrderNumber: txErr.pendingOrderNumber,
            },
            { status: 400 }
          );
        }
        console.error("[Region Change Transaction Error]:", txErr);
        return NextResponse.json(
          { error: txErr.message || "Failed to update pricing region transactionally." },
          { status: 500 }
        );
      }
    }
  }

  const updatedUser = await prisma.user.update({
    where: { id },
    data: updateData,
  });

  // Record audit trail
  for (const action of actionsTaken) {
    await createAuditLog({
      action,
      userId: id,
      adminId: admin.id,
      metadata: { ...body, reason },
    });
  }

  const membership = checkMembershipActive(updatedUser);

  return NextResponse.json({
    success: true,
    user: {
      ...updatedUser,
      membership,
      membershipDetails: membership,
    },
  });
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // 1. Authenticate admin with users.directory.delete or users.detail.security.delete_account capability
    const auth = await requireStaffAnyCapability40(["users.directory.delete", "users.detail.security.delete_account"]);
    if (!auth.authorized) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }
    const admin = auth.user;

    // 2. Rate limit
    const ip = getClientIp(req);
    const rl = await rateLimit(`admin_delete:${ip}`, RATE_LIMIT_CONFIGS.adminMutation);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please wait a few moments." },
        { status: 429 }
      );
    }

    const { id } = await params;

    // 3. Prevent self-deletion
    if (admin.id === id) {
      return NextResponse.json(
        { error: "You cannot delete your own administrator account." },
        { status: 400 }
      );
    }

    // 4. Check user exists
    const targetUser = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        superAdminClaimedAt: true,
        staffRole: { select: { code: true } },
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "User not found." }, { status: 404 });
    }

    // Protection: Platform Owner / FOUNDER / SUPER_ADMIN can never be deleted
    if (isTruePlatformOwner(targetUser) || targetUser.role === "SUPER_ADMIN" || targetUser.role === "FOUNDER") {
      return NextResponse.json(
        { error: "Platform invariant: The platform owner cannot be deleted." },
        { status: 403 }
      );
    }

    // 5. Validate strict two-field confirmation (Email match + exact keyword "DELETE")
    const body = await req.json().catch(() => ({}));
    const confirmationEmail = (body.confirmationEmail || "").trim().toLowerCase();
    const confirmationToken = (body.confirmation || "").trim();

    if (!targetUser.email || confirmationEmail !== targetUser.email.toLowerCase()) {
      return NextResponse.json(
        { error: "Confirmation failed. Email address does not match target user email." },
        { status: 400 }
      );
    }

    if (confirmationToken !== "DELETE") {
      return NextResponse.json(
        { error: "Confirmation failed. You must type 'DELETE' exactly to confirm permanent deletion." },
        { status: 400 }
      );
    }

    // 6. Record immutable permanent audit log
    await prisma.auditLog.create({
      data: {
        action: "USER_DELETED_PERMANENTLY",
        adminId: admin.id,
        userId: null,
        metadata: JSON.stringify({
          deletedUserId: targetUser.id,
          deletedUserEmail: targetUser.email,
          deletedUserName: targetUser.name,
          deletedUserRole: targetUser.role,
          deletedByAdminEmail: admin.email,
          deletedByAdminId: admin.id,
          timestamp: new Date().toISOString(),
        }),
      },
    });

    // 7. Atomic transaction: anonymize financial payments & remove user-owned records
    await prisma.$transaction(
      async (tx) => {
        // Retain payments with anonymized notes & null userId (financial integrity preserved, PII stripped)
        await tx.payment.updateMany({
          where: { userId: targetUser.id },
          data: {
            userId: null,
            notes: "[Account Deleted - Anonymized Financial Record]",
          },
        });

        // Delete user-owned learning data and tokens
        await tx.progress.deleteMany({ where: { userId: targetUser.id } });
        await tx.note.deleteMany({ where: { userId: targetUser.id } });
        await tx.bookmark.deleteMany({ where: { userId: targetUser.id } });
        await tx.enrollment.deleteMany({ where: { userId: targetUser.id } });
        await tx.emailVerificationToken.deleteMany({ where: { userId: targetUser.id } });
        await tx.accountAction.deleteMany({ where: { userId: targetUser.id } });

        // Permanently remove the user account row
        await tx.user.delete({ where: { id: targetUser.id } });
      },
      { maxWait: 10000, timeout: 20000 }
    );

    return NextResponse.json({
      success: true,
      message: `User account (${targetUser.email || targetUser.name || "Student"}) and all associated learning records have been permanently deleted.`,
    });
  } catch (err: any) {
    console.error("Permanent deletion error:", err);
    return NextResponse.json(
      { error: "An error occurred while deleting the user account." },
      { status: 500 }
    );
  }
}
