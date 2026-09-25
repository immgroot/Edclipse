import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  verifyPassword,
  setSessionCookie,
  verifyPasscode,
  getOrCreateUserForPasscode,
} from "@/lib/auth";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { email, password, passcode } = body;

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

      // 2. Account Status Verification (PENDING, SUSPENDED, REJECTED blocked)
      if (user.status === "PENDING") {
        return NextResponse.json(
          {
            error:
              "Your account is waiting for administrator approval. You will be able to access VAULT LEARN after your account has been approved.",
            status: "PENDING",
          },
          { status: 403 }
        );
      }

      if (user.status === "SUSPENDED") {
        return NextResponse.json(
          {
            error: "Your account has been suspended by the administrator.",
            status: "SUSPENDED",
          },
          { status: 403 }
        );
      }

      if (user.status === "REJECTED") {
        return NextResponse.json(
          {
            error: "Your registration has been rejected by the administrator.",
            status: "REJECTED",
          },
          { status: 403 }
        );
      }

      // 3. Single Active Session Enforcement:
      // Increment sessionVersion so any previous active session becomes invalid immediately
      const updatedUser = await prisma.user.update({
        where: { id: user.id },
        data: {
          sessionVersion: { increment: 1 },
          lastLoginAt: new Date(),
        },
      });

      // 4. Set secure HTTP-only cookie with new sessionVersion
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

    // 2. Legacy Passcode Fallback (for admin bootstrap or legacy test access)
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
