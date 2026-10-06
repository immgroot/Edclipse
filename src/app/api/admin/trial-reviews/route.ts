import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import { requireStaffCapability40, hasStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/trial-reviews
 * Fetches users pending security verification for trial access.
 */
export async function GET() {
  const auth = await requireStaffCapability40("security.trials.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const canViewSignals = await hasStaffCapability40(auth.user.id, "security.trials.signals.view");
    const reviewUsers = await prisma.user.findMany({
      where: {
        OR: [
          { trialStatus: "REVIEW_REQUIRED" },
          { trialAbuseScore: { gte: 40 } },
        ],
      },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        trialStatus: true,
        trialUsed: true,
        trialCourseId: true,
        trialStartedAt: true,
        trialExpiresAt: true,
        trialAbuseScore: true,
        trialAbuseFlags: true,
        pricingRegion: true,
        createdAt: true,
        sessions: {
          select: {
            ipAddress: true,
            browserFamily: true,
            osFamily: true,
            countryName: true,
            lastSeenAt: true,
          },
          orderBy: { lastSeenAt: "desc" },
          take: 3,
        },
        trustedDevices: {
          select: {
            deviceLabel: true,
            browser: true,
            operatingSystem: true,
            lastUsedAt: true,
          },
          take: 3,
        },
      },
      orderBy: [
        { trialAbuseScore: "desc" },
        { createdAt: "desc" },
      ],
      take: 50,
    });

    return NextResponse.json({
      success: true,
      users: canViewSignals
        ? reviewUsers
        : reviewUsers.map((u) => ({
            ...u,
            sessions: [],
            trustedDevices: [],
          })),
    });
  } catch (err: any) {
    console.error("GET /api/admin/trial-reviews error:", err);
    return NextResponse.json({ error: "Failed to load trial review queue" }, { status: 500 });
  }
}

/**
 * POST /api/admin/trial-reviews
 * Resolves a trial review decision: APPROVE, BLOCK, or RESET.
 */
export async function POST(req: Request) {
  try {
    const { userId, action, reason } = await req.json();

    if (!userId || !action) {
      return NextResponse.json({ error: "userId and action are required." }, { status: 400 });
    }

    const requiredCap = action === "APPROVE" ? "security.trials.approve" : "security.trials.suspend";
    const auth = await requireStaffCapability40(requiredCap);
    if (!auth.authorized) {
      return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, trialStatus: true, trialCourseId: true },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const now = new Date();

    if (action === "APPROVE") {
      // Clear review lock, grant trial eligibility
      await prisma.user.update({
        where: { id: userId },
        data: {
          trialStatus: "ELIGIBLE",
          trialAbuseScore: 0,
        },
      });

      await createAuditLog({
        action: "TRIAL_REVIEW_APPROVED",
        adminId: auth.user.id,
        userId,
        metadata: { reason: reason || "Manual admin approval" },
      });

      return NextResponse.json({
        success: true,
        message: `Trial review approved for ${targetUser.email}. User can now activate their trial.`,
      });
    }

    if (action === "BLOCK") {
      await prisma.user.update({
        where: { id: userId },
        data: {
          trialStatus: "ADMIN_BLOCKED",
        },
      });

      await createAuditLog({
        action: "TRIAL_REVIEW_BLOCKED",
        adminId: auth.user.id,
        userId,
        metadata: { reason: reason || "Confirmed duplicate / abusive trial account" },
      });

      return NextResponse.json({
        success: true,
        message: `Trial access blocked for ${targetUser.email}. Paid purchases remain enabled.`,
      });
    }

    if (action === "RESET") {
      await prisma.user.update({
        where: { id: userId },
        data: {
          trialStatus: "ELIGIBLE",
          trialUsed: false,
          trialCourseId: null,
          trialStartedAt: null,
          trialExpiresAt: null,
          trialAbuseScore: 0,
          trialAbuseFlags: null,
        },
      });

      await createAuditLog({
        action: "TRIAL_RESET",
        adminId: auth.user.id,
        userId,
        metadata: { reason: reason || "Admin reset user trial quota" },
      });

      return NextResponse.json({
        success: true,
        message: `Trial status completely reset for ${targetUser.email}.`,
      });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err: any) {
    console.error("POST /api/admin/trial-reviews error:", err);
    return NextResponse.json({ error: "Failed to process review decision" }, { status: 500 });
  }
}
