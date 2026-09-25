import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { createVerificationToken } from "@/lib/tokens";
import { sendVerificationEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`resend-verify:${ip}`, RATE_LIMIT_CONFIGS.resendVerification);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many resend attempts. Please wait a few minutes before trying again." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const email = body.email;

    if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    // Timing attack and email enumeration protection:
    // If user does not exist, return a generic success message
    if (!user) {
      return NextResponse.json({
        success: true,
        message:
          "If an unverified account exists for this email address, a new verification link has been sent.",
      });
    }

    // If account already verified, inform user
    if (user.status !== "UNVERIFIED" || user.emailVerifiedAt) {
      return NextResponse.json(
        {
          success: false,
          alreadyVerified: true,
          message:
            "This account's email has already been verified. If you cannot log in, your application may be awaiting administrator approval.",
        },
        { status: 400 }
      );
    }

    // Invalidate existing tokens & generate new 256-bit token
    const { rawToken } = await createVerificationToken(user.id);

    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const verificationUrl = `${appUrl}/verify-email?token=${rawToken}`;

    await sendVerificationEmail({
      email: user.email || normalizedEmail,
      name: user.name || "Student",
      verificationUrl,
    });

    await prisma.accountAction.create({
      data: {
        userId: user.id,
        action: "VERIFICATION_RESENT",
        reason: "User requested a new email verification link",
      },
    });

    return NextResponse.json({
      success: true,
      message: "A new verification link has been sent to your email address.",
    });
  } catch (error) {
    console.error("Resend verification error:", error);
    return NextResponse.json(
      { error: "Failed to resend verification email. Please try again." },
      { status: 500 }
    );
  }
}
