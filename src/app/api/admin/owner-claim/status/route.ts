import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const superAdmin = await prisma.user.findFirst({
      where: {
        superAdminClaimedAt: { not: null },
        OR: [
          { role: "SUPER_ADMIN" },
          { role: "FOUNDER" },
          { staffRole: { code: "FOUNDER" } },
        ],
      },
      select: {
        id: true,
        email: true,
        superAdminClaimedAt: true,
      },
    });

    if (superAdmin) {
      const auth = await requireStaffCapability40("security.founder.status.view");
      if (!auth.authorized) {
        return NextResponse.json(
          { claimed: true, error: auth.error },
          { status: auth.status }
        );
      }

      return NextResponse.json({
        claimed: true,
        claimedAt: superAdmin.superAdminClaimedAt,
        superAdminEmail: superAdmin.email ? `${superAdmin.email.slice(0, 3)}***@${superAdmin.email.split("@")[1] || ""}` : null,
      });
    }

    const pendingAdmin = await prisma.user.findFirst({
      where: {
        role: { in: ["ADMIN", "SUPER_ADMIN", "FOUNDER"] },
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
