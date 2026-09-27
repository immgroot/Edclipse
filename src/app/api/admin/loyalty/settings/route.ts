import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    let setting = await prisma.loyaltySetting.findUnique({
      where: { id: "default" },
    });

    if (!setting) {
      setting = await prisma.loyaltySetting.create({
        data: {
          id: "default",
          referralProgramEnabled: true,
          referralQualificationRule: "SUBSCRIPTION_PURCHASE",
          pointsPerQualifiedReferral: 50,
        },
      });
    }

    return NextResponse.json({ setting });
  } catch (err) {
    console.error("Admin loyalty settings get error:", err);
    return NextResponse.json({ error: "Failed to fetch loyalty settings" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { referralProgramEnabled, pointsPerQualifiedReferral } = body;

    const updated = await prisma.loyaltySetting.upsert({
      where: { id: "default" },
      update: {
        referralProgramEnabled:
          typeof referralProgramEnabled === "boolean" ? referralProgramEnabled : undefined,
        pointsPerQualifiedReferral:
          typeof pointsPerQualifiedReferral === "number" && pointsPerQualifiedReferral >= 0
            ? pointsPerQualifiedReferral
            : undefined,
      },
      create: {
        id: "default",
        referralProgramEnabled:
          typeof referralProgramEnabled === "boolean" ? referralProgramEnabled : true,
        referralQualificationRule: "SUBSCRIPTION_PURCHASE",
        pointsPerQualifiedReferral:
          typeof pointsPerQualifiedReferral === "number" && pointsPerQualifiedReferral >= 0
            ? pointsPerQualifiedReferral
            : 50,
      },
    });

    await createAuditLog({
      action: "ADMIN_UPDATE_LOYALTY_SETTINGS",
      userId: session.userId,
      metadata: {
        referralProgramEnabled: updated.referralProgramEnabled,
        pointsPerQualifiedReferral: updated.pointsPerQualifiedReferral,
      },
    });

    return NextResponse.json({ success: true, setting: updated });
  } catch (err) {
    console.error("Admin loyalty settings update error:", err);
    return NextResponse.json({ error: "Failed to update loyalty settings" }, { status: 500 });
  }
}
