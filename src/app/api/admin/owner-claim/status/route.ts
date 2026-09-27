import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const superAdmin = await prisma.user.findFirst({
      where: {
        role: "SUPER_ADMIN",
        superAdminClaimedAt: { not: null },
      },
      select: {
        id: true,
        email: true,
        superAdminClaimedAt: true,
      },
    });

    if (superAdmin) {
      return NextResponse.json({
        claimed: true,
        claimedAt: superAdmin.superAdminClaimedAt,
        superAdminEmail: superAdmin.email ? `${superAdmin.email.slice(0, 3)}***@${superAdmin.email.split("@")[1] || ""}` : null,
      });
    }

    const pendingAdmin = await prisma.user.findFirst({
      where: {
        role: { in: ["ADMIN", "SUPER_ADMIN"] },
      },
      select: {
        id: true,
        email: true,
        ownerClaimPendingEmail: true,
        ownerClaimExpiresAt: true,
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json({
      claimed: false,
      hasPendingClaim: !!(pendingAdmin?.ownerClaimPendingEmail && pendingAdmin?.ownerClaimExpiresAt && new Date() < pendingAdmin.ownerClaimExpiresAt),
      pendingEmail: pendingAdmin?.ownerClaimPendingEmail || null,
      currentAdminEmail: pendingAdmin?.email || null,
    });
  } catch (error: any) {
    console.error("[Owner Claim Status Error]:", error);
    return NextResponse.json(
      { error: "Failed to query owner claim status." },
      { status: 500 }
    );
  }
}
