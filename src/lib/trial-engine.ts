import { prisma } from "@/lib/db";
import { resolveCourseAccess } from "@/lib/course-access-resolver";

export interface TrialClientMeta {
  ipAddress?: string | null;
  userAgent?: string | null;
  deviceTokenHash?: string | null;
}

export interface AbuseRiskResult {
  riskScore: number; // 0 - 100
  riskLevel: "LOW" | "MEDIUM" | "HIGH";
  flags: string[];
  requiresReview: boolean;
}

export interface TrialActivationResult {
  success: boolean;
  status: "ACTIVE" | "REVIEW_REQUIRED" | "INELIGIBLE" | "ERROR";
  message: string;
  expiresAt?: Date | null;
  riskScore?: number;
  flags?: string[];
}

/**
 * Calculates privacy-conscious abuse risk score for dynamic free trial requests.
 * Evaluates device token reuse, session fingerprint overlap, subnet clustering, and exact IP matches.
 * CRITICAL INVARIANT: Shared public IP alone NEVER denies access (only adds +10 pts).
 */
export async function calculateTrialAbuseRisk(
  userId: string,
  meta: TrialClientMeta = {}
): Promise<AbuseRiskResult> {
  let riskScore = 0;
  const flags: string[] = [];

  const { ipAddress, userAgent, deviceTokenHash } = meta;

  // 1. Device Token Overlap (+40 pts)
  if (deviceTokenHash) {
    const existingTokens = await prisma.trustedDevice.findMany({
      where: {
        tokenHash: deviceTokenHash,
        userId: { not: userId },
      },
      select: { userId: true },
      take: 2,
    });

    if (existingTokens.length > 0) {
      riskScore += 40;
      flags.push("DEVICE_TOKEN_OVERLAP");
    }
  }

  // 2. User Agent / Fingerprint Overlap (+30 pts)
  if (userAgent && ipAddress) {
    const sessionMatches = await prisma.userSession.findMany({
      where: {
        userAgent,
        ipAddress,
        userId: { not: userId },
      },
      select: { userId: true },
      take: 3,
    });

    if (sessionMatches.length > 0) {
      riskScore += 30;
      flags.push("SESSION_FINGERPRINT_OVERLAP");
    }
  }

  // 3. Subnet Clustering (/24 subnet has >= 3 accounts created in last 48 hours) (+20 pts)
  if (ipAddress && ipAddress.includes(".")) {
    const ipParts = ipAddress.split(".");
    if (ipParts.length === 4) {
      const subnetPrefix = `${ipParts[0]}.${ipParts[1]}.${ipParts[2]}.`;
      const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);

      const subnetSessions = await prisma.userSession.findMany({
        where: {
          ipAddress: { startsWith: subnetPrefix },
          userId: { not: userId },
          createdAt: { gte: twoDaysAgo },
        },
        select: { userId: true },
        distinct: ["userId"],
        take: 5,
      });

      if (subnetSessions.length >= 3) {
        riskScore += 20;
        flags.push("SUBNET_CLUSTERING_DETECTED");
      }
    }
  }

  // 4. Exact IP Match Only (+10 pts)
  // Low weight, never triggers review by itself
  if (ipAddress) {
    const ipUsers = await prisma.userSession.findMany({
      where: {
        ipAddress,
        userId: { not: userId },
      },
      select: { userId: true },
      distinct: ["userId"],
      take: 2,
    });

    if (ipUsers.length > 0) {
      riskScore += 10;
      flags.push("SHARED_IP_MATCH");
    }
  }

  // Risk Level Determination
  let riskLevel: "LOW" | "MEDIUM" | "HIGH" = "LOW";
  let requiresReview = false;

  if (riskScore >= 70) {
    riskLevel = "HIGH";
    requiresReview = true;
  } else if (riskScore >= 40) {
    riskLevel = "MEDIUM";
  }

  return {
    riskScore: Math.min(100, riskScore),
    riskLevel,
    flags,
    requiresReview,
  };
}

/**
 * Authoritative Dynamic Free Trial Activation Engine (Architecture Lock 2.0).
 * Snapshots trial course limit and duration, evaluates abuse risk, updates state machine,
 * and provisions trial enrollment atomically.
 */
export async function activateTrial(
  userId: string,
  courseId: string,
  meta: TrialClientMeta = {}
): Promise<TrialActivationResult> {
  const now = new Date();

  // 1. Fetch Course and User Record
  const [course, user, siteSettings] = await Promise.all([
    prisma.course.findUnique({
      where: { id: courseId },
      select: { id: true, title: true, slug: true, status: true, priceMinor: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        status: true,
        trialStatus: true,
        trialUsed: true,
        trialCourseId: true,
        trialCourseLimitOverride: true,
        trialDurationDaysOverride: true,
        trialDurationValueOverride: true,
        trialDurationUnitOverride: true,
      },
    }),
    prisma.siteSetting.findFirst(),
  ]);

  if (!course || course.status === "ARCHIVED") {
    return {
      success: false,
      status: "INELIGIBLE",
      message: "Course not found or no longer available.",
    };
  }

  if (!user || user.status !== "ACTIVE") {
    return {
      success: false,
      status: "INELIGIBLE",
      message: "Your account is not active or eligible for a trial.",
    };
  }

  // 2. Check Trial State Machine Invariants
  if (user.trialStatus === "ADMIN_BLOCKED") {
    return {
      success: false,
      status: "INELIGIBLE",
      message: "Free trial is unavailable for this account. You may purchase courses or subscribe directly.",
    };
  }

  if (user.trialStatus === "REVIEW_REQUIRED") {
    return {
      success: false,
      status: "REVIEW_REQUIRED",
      message: "Your trial request is currently under review by our support team.",
    };
  }

  if (user.trialUsed || user.trialStatus === "USED" || user.trialStatus === "EXPIRED") {
    return {
      success: false,
      status: "INELIGIBLE",
      message: "You have already used your complimentary free trial.",
    };
  }

  // 3. Resolve Authoritative Course Access
  const access = await resolveCourseAccess(user.id, course.id, user.role);

  if (access.hasAccess) {
    return {
      success: false,
      status: "INELIGIBLE",
      message: "You already have active access to this course.",
    };
  }

  if (!access.canStartTrial) {
    return {
      success: false,
      status: "INELIGIBLE",
      message: "Free trial is not eligible for this course or your account.",
    };
  }

  // 4. Calculate Risk Score
  const abuseAssessment = await calculateTrialAbuseRisk(user.id, meta);

  // If high risk, transition state to REVIEW_REQUIRED and alert admin queue
  if (abuseAssessment.requiresReview) {
    await prisma.user.update({
      where: { id: user.id },
      data: {
        trialStatus: "REVIEW_REQUIRED",
        trialAbuseScore: abuseAssessment.riskScore,
        trialAbuseFlags: JSON.stringify(abuseAssessment.flags),
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "TRIAL_REVIEW_TRIGGERED",
        userId: user.id,
        courseId: course.id,
        metadata: JSON.stringify({
          riskScore: abuseAssessment.riskScore,
          flags: abuseAssessment.flags,
          ipAddress: meta.ipAddress,
          courseTitle: course.title,
        }),
      },
    });

    return {
      success: false,
      status: "REVIEW_REQUIRED",
      message: "Your trial request has been submitted for rapid security verification. Preview lectures remain unlocked below.",
      riskScore: abuseAssessment.riskScore,
      flags: abuseAssessment.flags,
    };
  }

  // 5. Calculate Duration & Snapshots
  let durationValue = access.trialDurationValue || siteSettings?.trialDurationValue || siteSettings?.trialDurationDays || 3;
  let durationUnit: "HOURS" | "DAYS" = access.trialDurationUnit || (siteSettings?.trialDurationUnit === "HOURS" ? "HOURS" : "DAYS");

  if (user.trialDurationValueOverride && user.trialDurationValueOverride > 0) {
    durationValue = user.trialDurationValueOverride;
    durationUnit = user.trialDurationUnitOverride === "HOURS" ? "HOURS" : "DAYS";
  } else if (user.trialDurationDaysOverride && user.trialDurationDaysOverride > 0) {
    durationValue = user.trialDurationDaysOverride;
    durationUnit = "DAYS";
  }

  const trialDurationMs =
    durationUnit === "HOURS"
      ? durationValue * 60 * 60 * 1000
      : durationValue * 24 * 60 * 60 * 1000;
  const expiresAt = new Date(now.getTime() + trialDurationMs);
  const durationLabel = `${durationValue} ${
    durationUnit === "HOURS"
      ? durationValue === 1 ? "hour" : "hours"
      : durationValue === 1 ? "day" : "days"
  }`;

  // 6. Atomically Provision Trial State with pessimistic row-level locking
  let provisionResult: any;
  try {
    provisionResult = await prisma.$transaction(async (tx) => {
      // Explicit pessimistic row-level lock on User
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;

      // Re-read user's trial state under lock
      const lockedUser = await tx.user.findUnique({
        where: { id: user.id },
        select: {
          trialStatus: true,
          trialUsed: true,
          trialCourseId: true,
          trialExpiresAt: true,
        },
      });

      if (lockedUser) {
        if (lockedUser.trialStatus === "ACTIVE") {
          if (lockedUser.trialCourseId === course.id) {
            // Idempotent: return existing active trial with its authoritative single expiry
            return {
              alreadyActive: true,
              expiresAt: lockedUser.trialExpiresAt,
            };
          } else {
            throw new Error("TRIAL_ALREADY_ACTIVE_OTHER_COURSE");
          }
        }

        if (lockedUser.trialUsed || lockedUser.trialStatus === "USED" || lockedUser.trialStatus === "EXPIRED") {
          throw new Error("TRIAL_ALREADY_USED");
        }

        if (lockedUser.trialStatus === "REVIEW_REQUIRED") {
          throw new Error("TRIAL_REVIEW_REQUIRED");
        }
      }

      // A. Update User State Machine & Snapshots
      await tx.user.update({
        where: { id: user.id },
        data: {
          trialStatus: "ACTIVE",
          trialUsed: true,
          trialCourseId: course.id,
          trialStartedAt: now,
          trialExpiresAt: expiresAt,
          trialDurationValueSnapshot: durationValue,
          trialDurationUnitSnapshot: durationUnit,
          trialCourseLimitSnapshot: user.trialCourseLimitOverride || (siteSettings as any)?.trialAllowance || 1,
          trialAbuseScore: abuseAssessment.riskScore,
          trialAbuseFlags: abuseAssessment.flags.length > 0 ? JSON.stringify(abuseAssessment.flags) : null,
        },
      });

      // B. Create / Update Course Enrollment
      await tx.enrollment.upsert({
        where: {
          userId_courseId: {
            userId: user.id,
            courseId: course.id,
          },
        },
        update: {
          enrollmentType: "FREE_TRIAL",
          isTrialEnrollment: true,
          status: "ACTIVE",
          grantedAt: now,
          expiresAt,
          isUnlimited: false,
          consumesFreeSlot: false,
        },
        create: {
          userId: user.id,
          courseId: course.id,
          enrollmentType: "FREE_TRIAL",
          isTrialEnrollment: true,
          status: "ACTIVE",
          grantedAt: now,
          expiresAt,
          isUnlimited: false,
          consumesFreeSlot: false,
        },
      });

      // C. Record Audit Log
      await tx.auditLog.create({
        data: {
          action: "TRIAL_ACTIVATED",
          userId: user.id,
          courseId: course.id,
          metadata: JSON.stringify({
            courseTitle: course.title,
            durationValue,
            durationUnit,
            durationLabel,
            expiresAt: expiresAt.toISOString(),
            riskScore: abuseAssessment.riskScore,
            flags: abuseAssessment.flags,
          }),
        },
      });

      return {
        alreadyActive: false,
        expiresAt,
      };
    });
  } catch (txErr: any) {
    if (txErr.message === "TRIAL_ALREADY_ACTIVE_OTHER_COURSE") {
      return {
        success: false,
        status: "INELIGIBLE",
        message: "You already have an active trial for another course.",
      };
    }
    if (txErr.message === "TRIAL_ALREADY_USED") {
      return {
        success: false,
        status: "INELIGIBLE",
        message: "You have already used your complimentary free trial.",
      };
    }
    if (txErr.message === "TRIAL_REVIEW_REQUIRED") {
      return {
        success: false,
        status: "REVIEW_REQUIRED",
        message: "Your trial request is currently under review by our support team.",
      };
    }
    throw txErr;
  }

  if (provisionResult?.alreadyActive) {
    return {
      success: true,
      status: "ACTIVE",
      message: `Your free trial for "${course.title}" is already active!`,
      expiresAt: provisionResult.expiresAt || expiresAt,
      riskScore: abuseAssessment.riskScore,
    };
  }

  return {
    success: true,
    status: "ACTIVE",
    message: `Your ${durationLabel} free trial for "${course.title}" is now active!`,
    expiresAt,
    riskScore: abuseAssessment.riskScore,
  };
}
