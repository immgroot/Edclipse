import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { generateMfaSecret, getMfaOtpAuthUrl, generateMfaQrCode } from "@/lib/mfa";
import { requireStaffCapability40 } from "@/lib/permissions/service-4-0";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`owner-claim-mfa:${ip}`, RATE_LIMIT_CONFIGS.mfa);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many requests. Please try again shortly." },
        { status: 429 }
      );
    }

    // 1. Check if Super Admin or Founder has already been claimed or seeded
    const existingSuperAdmin = await prisma.user.findFirst({
      where: {
        OR: [
          { superAdminClaimedAt: { not: null } },
          { role: "SUPER_ADMIN" },
          { role: "FOUNDER" },
          { role: "CO_FOUNDER" },
          { staffRole: { code: "FOUNDER" } },
        ],
      },
    });

    if (existingSuperAdmin) {
      const auth = await requireStaffCapability40("security.founder.transfer.verify_mfa");
      if (!auth.authorized) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
      }
      return NextResponse.json(
        { error: "Platform owner has already been claimed and initialized." },
        { status: 400 }
      );
    }

    const adminUser = await prisma.user.findFirst({
      where: {
        role: { in: ["ADMIN", "SUPER_ADMIN", "FOUNDER"] },
      },
      orderBy: { createdAt: "asc" },
    });

    if (!adminUser) {
      return NextResponse.json(
        { error: "No administrator account found to claim." },
        { status: 404 }
      );
    }

    const accountEmail = adminUser.ownerClaimPendingEmail || adminUser.email || "superadmin@edclipse";
    const secret = generateMfaSecret();
    const otpAuthUrl = getMfaOtpAuthUrl({
      secret,
      accountName: accountEmail,
      issuer: "Edclipse Super Admin",
    });

    const qr = generateMfaQrCode(otpAuthUrl);

    return NextResponse.json({
      success: true,
      secret,
      otpAuthUrl,
      qrSvg: qr.svg,
      qrDataUrl: qr.dataUrl,
      accountEmail,
    });
  } catch (error: any) {
    console.error("[Owner Claim MFA Init Error]:", error);
    return NextResponse.json(
      { error: "Failed to initialize MFA for owner claim." },
      { status: 500 }
    );
  }
}
