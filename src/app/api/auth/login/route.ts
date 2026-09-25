import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  verifyPassword,
  setSessionCookie,
  verifyPasscode,
  getOrCreateUserForPasscode,
} from "@/lib/auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { verifyTotpToken } from "@/lib/mfa";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`login:${ip}`, RATE_LIMIT_CONFIGS.login);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many login attempts. Please wait a minute before trying again." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { email, password, passcode, totpCode } = body;

    // 1. Standard Email + Password Authentication
    if (email && password) {
      const normalizedEmail = String(email).toLowerCase().trim();

      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (!user || !user.passwordHash) {
        return NextResponse.json(
          { error: "Invalid email or password." },
          { status: 401 }
        );
      }

      const isValidPassword = await verifyPassword(String(password), user.passwordHash);
      if (!isValidPassword) {
        return NextResponse.json(
          { error: "Invalid email or password." },
          { status: 401 }
        );
      }

      // 2. Account Status Verification
      // A. UNVERIFIED
      if (user.status === "UNVERIFIED") {
        return NextResponse.json(
          {
            error:
              "Please verify your email address before logging in. Check your inbox or click 'Resend Verification' below.",
            status: "UNVERIFIED",
            email: user.email,
          },
          { status: 403 }
        );
      }

      // B. PENDING
      if (user.status === "PENDING") {
        return NextResponse.json(
          {
            error:
              "Your email is verified. Your account is currently awaiting administrator review.",
            status: "PENDING",
          },
          { status: 403 }
        );
      }

      // C. SUSPENDED
      if (user.status === "SUSPENDED") {
        const message = user.suspensionReason
          ? `Your account has been suspended: ${user.suspensionReason}`
          : "Your account has been suspended by an administrator.";
        return NextResponse.json(
          {
            error: message,
            status: "SUSPENDED",
            suspensionReason: user.suspensionReason,
          },
          { status: 403 }
        );
      }

      // D. REJECTED
      if (user.status === "REJECTED") {
        const message = user.rejectionReason
          ? `Application not approved: ${user.rejectionReason}`
          : "Your account application was reviewed and rejected by an administrator.";
        return NextResponse.json(
          {
            error: message,
            status: "REJECTED",
            rejectionReason: user.rejectionReason,
          },
          { status: 403 }
        );
      }

      // 3. Multi-Factor Authentication (MFA) check if enabled
      if (user.mfaEnabled && user.mfaSecret) {
        if (!totpCode || typeof totpCode !== "string") {
          return NextResponse.json(
            {
              requiresMfa: true,
              message: "Two-factor authentication code is required.",
            },
            { status: 200 }
          );
        }

        const isValidMfa = verifyTotpToken(user.mfaSecret, totpCode);
        if (!isValidMfa) {
          return NextResponse.json(
            { error: "Invalid two-factor authentication code. Please check your authenticator app." },
            { status: 401 }
          );
        }
      }

      // 4. Single Active Session Enforcement:
      // Increment sessionVersion so any previous active session becomes invalid immediately
      const updatedUser = await prisma.user.update({
        where: { id: user.id },
        data: {
          sessionVersion: { increment: 1 },
          lastLoginAt: new Date(),
        },
      });

      // Record login action in history
      await prisma.accountAction.create({
        data: {
          userId: updatedUser.id,
          action: "LOGIN",
          reason: "User authenticated successfully",
        },
      });

      // 5. Set secure HTTP-only cookie with new sessionVersion
      await setSessionCookie({
        userId: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role as any,
        name: updatedUser.name || (updatedUser.role === "ADMIN" ? "Administrator" : "Student"),
        status: updatedUser.status as any,
        sessionVersion: updatedUser.sessionVersion,
      });

      const redirectTo = updatedUser.role === "ADMIN" ? "/admin" : "/";

      return NextResponse.json({
        success: true,
        role: updatedUser.role,
        redirectTo,
        userName: updatedUser.name,
        mustChangePassword: updatedUser.mustChangePassword,
      });
    }

    // 6. Legacy Passcode Fallback (for admin bootstrap or legacy test access)
    if (passcode && typeof passcode === "string") {
      const verification = await verifyPasscode(passcode);
      if (!verification) {
        return NextResponse.json(
          { error: "Incorrect email/password or passcode." },
          { status: 401 }
        );
      }

      const user = await getOrCreateUserForPasscode(verification);

      if (user.status === "PENDING" && verification.role !== "ADMIN") {
        return NextResponse.json(
          { error: "Your account is waiting for administrator approval.", status: "PENDING" },
          { status: 403 }
        );
      }

      if (user.status === "SUSPENDED") {
        return NextResponse.json(
          { error: "Your account has been suspended.", status: "SUSPENDED" },
          { status: 403 }
        );
      }

      const updatedUser = await prisma.user.update({
        where: { id: user.id },
        data: {
          sessionVersion: { increment: 1 },
          lastLoginAt: new Date(),
        },
      });

      await setSessionCookie({
        userId: updatedUser.id,
        email: updatedUser.email,
        role: verification.role,
        name: updatedUser.name || (verification.role === "ADMIN" ? "Administrator" : "Student"),
        status: updatedUser.status as any,
        sessionVersion: updatedUser.sessionVersion,
      });

      const redirectTo = verification.role === "ADMIN" ? "/admin" : "/";

      return NextResponse.json({
        success: true,
        role: verification.role,
        redirectTo,
        userName: updatedUser.name,
      });
    }

    return NextResponse.json(
      { error: "Please enter your email and password." },
      { status: 400 }
    );
  } catch (error) {
    console.error("Login error:", error);
    return NextResponse.json(
      { error: "An unexpected error occurred during login. Please try again." },
      { status: 500 }
    );
  }
}
