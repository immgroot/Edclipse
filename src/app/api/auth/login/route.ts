import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  verifyPassword,
  setSessionCookie,
} from "@/lib/auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { verifyTotpToken } from "@/lib/mfa";
import { verifyAndConsumeRecoveryCode } from "@/lib/mfa-recovery";
import { isPlatformStaffRole } from "@/lib/types";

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
    const { email, password, passcode, totpCode, recoveryCode, trustDevice } = body;

    // 1. Standard Email + Password Authentication
    if (email && password) {
      const normalizedEmail = String(email).toLowerCase().trim();

      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (!user) {
        // Timing attack mitigation: run constant-time comparison
        await verifyPassword(
          String(password),
          "$2a$10$wE9J77c7xsmk.H0u8O7V4OG7dG0rN5jVf3E2c6o0m0p1q2r3s4t5u"
        ).catch(() => false);

        return NextResponse.json(
          {
            error: "No account found with this email.",
            code: "ACCOUNT_NOT_FOUND",
          },
          { status: 401 }
        );
      }

      if (!user.passwordHash) {
        return NextResponse.json(
          {
            error: "Incorrect password.",
            code: "INVALID_PASSWORD",
          },
          { status: 401 }
        );
      }

      const isValidPassword = await verifyPassword(String(password), user.passwordHash);
      if (!isValidPassword) {
        return NextResponse.json(
          {
            error: "Incorrect password.",
            code: "INVALID_PASSWORD",
          },
          { status: 401 }
        );
      }

      // 2. Account Status Verification
      if (user.status !== "ACTIVE") {
        const { signStatusToken, maskEmail } = await import("@/lib/tokens");
        const statusToken = await signStatusToken(user.id, user.email || normalizedEmail);
        const masked = maskEmail(user.email);

        let errorMessage = "Access denied.";
        if (user.status === "UNVERIFIED") {
          errorMessage =
            "Verify your email. Your Edclipse account has been created, but your email address still needs to be verified.";
        } else if (user.status === "PENDING") {
          errorMessage =
            "Access pending. Your Edclipse access request is currently waiting for administrator approval.";
        } else if (user.status === "SUSPENDED") {
          errorMessage = user.suspensionReason
            ? `Account suspended: ${user.suspensionReason}`
            : "Your Edclipse account has been suspended by an administrator.";
        } else if (user.status === "REJECTED") {
          errorMessage = user.rejectionReason
            ? `Access request declined: ${user.rejectionReason}`
            : "Your Edclipse access request was not approved.";
        }

        const response = NextResponse.json(
          {
            success: false,
            error: errorMessage,
            status: user.status,
            maskedEmail: masked,
            email: masked,
            rawEmail: user.email,
            rejectionReason: user.rejectionReason,
            suspensionReason: user.suspensionReason,
            redirectTo: "/account-status",
          },
          { status: 403 }
        );

        response.cookies.set("edclipse_account_status_token", statusToken, {
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "lax",
          path: "/",
          maxAge: 7 * 24 * 60 * 60,
        });

        return response;
      }

      // 3. Multi-Factor Authentication (MFA) check if enabled
      let mfaSkippedViaTrustedDevice = false;
      let registeredTrustedDevice = false;

      if (user.mfaEnabled && user.mfaSecret) {
        const {
          verifyTrustedDevice,
          createTrustedDevice,
          setTrustedDeviceCookie,
        } = await import("@/lib/trusted-device");

        const candidateTotp = totpCode ? String(totpCode).trim() : null;
        const candidateRecovery = recoveryCode ? String(recoveryCode).trim() : null;

        // If neither TOTP nor recovery code was supplied, check if current browser has a valid trusted device cookie
        if (!candidateTotp && !candidateRecovery) {
          const trustCheck = await verifyTrustedDevice(user.id, req);
          if (trustCheck.isValid) {
            mfaSkippedViaTrustedDevice = true;
          } else {
            return NextResponse.json(
              {
                requiresMfa: true,
                message: "Two-factor authentication code is required.",
              },
              { status: 200 }
            );
          }
        }

        if (!mfaSkippedViaTrustedDevice) {
          // Rate limit MFA code attempts: max 5 per minute per user
          const mfaRl = await rateLimit(`mfa-login:${user.id}`, RATE_LIMIT_CONFIGS.mfa);
          if (!mfaRl.success) {
            return NextResponse.json(
              { error: "Too many two-factor authentication attempts. Please wait a minute." },
              { status: 429 }
            );
          }

          let mfaPassed = false;
          let usedRecovery = false;

          // Try TOTP first if it looks like a 6-digit TOTP code
          if (candidateTotp && /^\d{6}$/.test(candidateTotp.replace(/\s+/g, ""))) {
            mfaPassed = verifyTotpToken(user.mfaSecret, candidateTotp.replace(/\s+/g, ""));
          }

          // If TOTP did not pass (or code was formatted as a recovery code), attempt recovery code consumption
          if (!mfaPassed) {
            const testCode = candidateRecovery || candidateTotp;
            if (testCode) {
              const consumed = await verifyAndConsumeRecoveryCode(user.id, testCode);
              if (consumed) {
                mfaPassed = true;
                usedRecovery = true;
              }
            }
          }

          if (!mfaPassed) {
            return NextResponse.json(
              { error: "Invalid two-factor authentication code or recovery code. Please check your authenticator app or recovery list." },
              { status: 401 }
            );
          }

          // If user checked "Trust this device for 30 days", create TrustedDevice record and set cookie
          if (Boolean(trustDevice)) {
            try {
              const td = await createTrustedDevice(user.id, req);
              await setTrustedDeviceCookie(td.rawToken);
              registeredTrustedDevice = true;
            } catch (tdErr) {
              console.error("[Trusted Device Creation Error]:", tdErr);
            }
          }
        }
      }

      // 4. Server-Authoritative UserSession & Multi-Device Policy:
      const { createServerSession } = await import("@/lib/session");
      const serverSession = await createServerSession(user.id, req);

      const userUpdateData: any = {
        lastLoginAt: new Date(),
      };
      const isStaff = isPlatformStaffRole(user.role);
      // Preserve SINGLE_DEVICE policy enforcement for students.
      // For platform staff, routine web logins do not increment global sessionVersion,
      // allowing authorized staff workstations and browsers to operate concurrently.
      if (!isStaff && user.devicePolicy !== "TWO_DEVICES") {
        userUpdateData.sessionVersion = { increment: 1 };
      }

      const updatedUser = await prisma.user.update({
        where: { id: user.id },
        data: userUpdateData,
      });

      // Record login action in history
      await prisma.accountAction.create({
        data: {
          userId: updatedUser.id,
          action: mfaSkippedViaTrustedDevice ? "LOGIN_MFA_SKIPPED_TRUSTED_DEVICE" : "LOGIN",
          reason: mfaSkippedViaTrustedDevice
            ? "User authenticated with password; MFA skipped via valid 30-day trusted device"
            : registeredTrustedDevice
            ? "User authenticated with password + MFA; registered new 30-day trusted device"
            : "User authenticated successfully",
        },
      });

      // 5. Set secure HTTP-only cookie with new session details
      await setSessionCookie({
        userId: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role as any,
        name: updatedUser.name || (isPlatformStaffRole(updatedUser.role) ? "Administrator" : "Student"),
        status: updatedUser.status as any,
        sessionVersion: updatedUser.sessionVersion,
        sessionId: serverSession.sessionId,
        sessionToken: serverSession.sessionToken,
      });

      const redirectTo = isStaff ? "/admin" : "/";

      const response = NextResponse.json({
        success: true,
        role: updatedUser.role,
        redirectTo,
        userName: updatedUser.name,
        mustChangePassword: updatedUser.mustChangePassword,
      });

      // Clear any pending/unverified status cookie now that user is actively logged in
      response.cookies.delete("edclipse_account_status_token");
      return response;
    }

    // Reject any retired legacy passcode attempt cleanly
    if (passcode) {
      return NextResponse.json(
        {
          error: "Shared passcodes have been permanently retired. Please sign in with your email and password.",
          code: "PASSCODE_AUTH_RETIRED",
        },
        { status: 400 }
      );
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
