import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { createVerificationToken } from "@/lib/tokens";
import { sendVerificationEmail } from "@/lib/email";
import { getVerificationUrl } from "@/lib/app-url";
import { detectPricingRegionFromHeaders } from "@/lib/geoip";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    // 1. Rate limiting
    const ip = getClientIp(req);
    const rl = await rateLimit(`register:${ip}`, RATE_LIMIT_CONFIGS.register);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many registration attempts. Please wait a few minutes before trying again." },
        { status: 429 }
      );
    }

    const body = await req.json();
    const { name, email, password, confirmPassword } = body;

    // 2. Validation
    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Full name is required." }, { status: 400 });
    }

    if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json({ error: "Please enter a valid email address." }, { status: 400 });
    }

    if (!password || typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters long." },
        { status: 400 }
      );
    }

    if (password !== confirmPassword) {
      return NextResponse.json({ error: "Passwords do not match." }, { status: 400 });
    }

    const normalizedEmail = email.toLowerCase().trim();

    // 3. Check existing user
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      return NextResponse.json(
        { error: "An account with this email address already exists." },
        { status: 400 }
      );
    }

    // 4. Hash password and generate unique referral code
    const passwordHash = await hashPassword(password);
    const incomingRef = (body.referralCode || body.ref)?.toString().trim().toUpperCase();

    let referrerUser = null;
    if (incomingRef) {
      referrerUser = await prisma.user.findUnique({
        where: { referralCode: incomingRef },
      });
    }

    const prefix = name.trim().replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 6) || "ED";
    const suffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    const myReferralCode = `${prefix}-${suffix}`;

    // Detect pricing region from registration request headers (strictly PK, IN, or GLOBAL)
    const { detectedCountry, pricingRegion } = detectPricingRegionFromHeaders(req.headers);

    const user = await prisma.user.create({
      data: {
        name: name.trim(),
        email: normalizedEmail,
        passwordHash,
        role: "STUDENT",
        status: "UNVERIFIED",
        sessionVersion: 1,
        freeCourseAllowance: 0,
        isUnlimitedFreeCourses: false,
        membershipType: "NONE",
        membershipStartedAt: null,
        membershipExpiresAt: null,
        referralCode: myReferralCode,
        referredByCode: referrerUser ? referrerUser.referralCode : null,
        pricingRegion,
        detectedRegistrationCountry: detectedCountry,
        walletCurrency: pricingRegion === "PK" ? "PKR" : pricingRegion === "IN" ? "INR" : "USD",
      },
    });

    // Anti-Abuse: Create PENDING referral. 0 points are awarded until student activates eligible subscription/purchase!
    if (referrerUser && referrerUser.referralCode) {
      await prisma.referral.create({
        data: {
          referrerId: referrerUser.id,
          referredUserId: user.id,
          referralCode: referrerUser.referralCode,
          status: "PENDING",
        },
      });
    }

    // 5. Generate 256-bit cryptographic verification token
    const { rawToken } = await createVerificationToken(user.id);

    // 6. Send verification email
    const verificationUrl = getVerificationUrl(rawToken);

    await sendVerificationEmail({
      email: user.email || normalizedEmail,
      name: user.name || name.trim(),
      verificationUrl,
    });

    // 7. Audit log & AccountAction
    await createAuditLog({
      action: "USER_REGISTERED",
      userId: user.id,
      metadata: { email: normalizedEmail, name: user.name },
    });

    await prisma.accountAction.create({
      data: {
        userId: user.id,
        action: "REGISTERED",
        reason: "Account registration submitted, verification token issued",
      },
    });

    const { signStatusToken, maskEmail } = await import("@/lib/tokens");
    const statusToken = await signStatusToken(user.id, user.email || normalizedEmail);
    const masked = maskEmail(user.email || normalizedEmail);

    const response = NextResponse.json(
      {
        success: true,
        requiresEmailVerification: true,
        message:
          "Account created! We've sent a verification link to your email address. Please click the link to verify your email.",
        status: "UNVERIFIED",
        maskedEmail: masked,
        email: masked,
        redirectTo: "/account-status",
      },
      { status: 201 }
    );

    response.cookies.set("edclipse_account_status_token", statusToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60,
    });

    return response;
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "An error occurred while creating your account. Please try again." },
      { status: 500 }
    );
  }
}
