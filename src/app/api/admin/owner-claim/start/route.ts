import { NextResponse } from "next/server";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { sendOwnerClaimCodeEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`owner-claim-start:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a moment before trying again." },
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
      return NextResponse.json(
        { error: "Platform owner has already been claimed and initialized." },
        { status: 400 }
      );
    }

    // 2. Parse and validate requested owner email
    const body = await req.json().catch(() => ({}));
    const { email } = body;
    if (!email || typeof email !== "string" || !email.includes("@")) {
      return NextResponse.json(
        { error: "A valid email address is required." },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    // 3. Find the candidate admin account to upgrade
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

    // 4. Generate 6-digit numeric verification code
    const code = crypto.randomInt(100000, 999999).toString();
    const tokenHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000); // 15 minutes

    // 5. Store pending claim state on the admin record
    await prisma.user.update({
      where: { id: adminUser.id },
      data: {
        ownerClaimPendingEmail: normalizedEmail,
        ownerClaimTokenHash: tokenHash,
        ownerClaimExpiresAt: expiresAt,
      },
    });

    // 6. Send verification email
    await sendOwnerClaimCodeEmail({
      email: normalizedEmail,
      code,
    });

    return NextResponse.json({
      success: true,
      message: `A 6-digit verification code has been dispatched to ${normalizedEmail}.`,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error: any) {
    console.error("[Owner Claim Start Error]:", error);
    return NextResponse.json(
      { error: "Failed to initiate owner claim. Please check server logs." },
      { status: 500 }
    );
  }
}
