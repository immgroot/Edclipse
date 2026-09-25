import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { getSession, verifyPassword } from "@/lib/auth-server";
import { maskEmail, verifyStatusToken, signStatusToken } from "@/lib/tokens";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const STATUS_COOKIE_NAME = "edclipse_account_status_token";

/**
 * GET /api/auth/account-status
 * Authoritative, non-cached server status evaluation.
 * Reads either the authenticated session cookie or the secure signed account status cookie.
 * Never leaks PII to unauthenticated callers.
 */
export async function GET(req: Request) {
  try {
    const cookieStore = await cookies();

    // 1. Check active authenticated session first
    const session = await getSession();
    if (session && session.userId) {
      const user = await prisma.user.findUnique({
        where: { id: session.userId },
        select: {
          id: true,
          email: true,
          name: true,
          status: true,
          rejectionReason: true,
          suspensionReason: true,
          membershipType: true,
          membershipStartedAt: true,
          membershipExpiresAt: true,
        },
      });

      if (user) {
        return NextResponse.json(
          {
            success: true,
            authenticated: true,
            status: user.status,
            name: user.name || "Student",
            maskedEmail: maskEmail(user.email),
            rejectionReason: user.rejectionReason,
            suspensionReason: user.suspensionReason,
            membershipType: user.membershipType,
            membershipStartedAt: user.membershipStartedAt,
            membershipExpiresAt: user.membershipExpiresAt,
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
              Pragma: "no-cache",
              Expires: "0",
            },
          }
        );
      }
    }

    // 2. Check signed status verification cookie (for unverified/pending/rejected learners)
    const statusCookie = cookieStore.get(STATUS_COOKIE_NAME)?.value;
    if (statusCookie) {
      const payload = await verifyStatusToken(statusCookie);
      if (payload && payload.userId) {
        const user = await prisma.user.findUnique({
          where: { id: payload.userId },
          select: {
            id: true,
            email: true,
            name: true,
            status: true,
            rejectionReason: true,
            suspensionReason: true,
            membershipType: true,
            membershipStartedAt: true,
            membershipExpiresAt: true,
          },
        });

        if (!user) {
          // User was permanently deleted!
          return NextResponse.json(
            {
              success: true,
              authenticated: false,
              status: "DELETED",
              message: "Account no longer exists or was permanently removed.",
            },
            {
              headers: {
                "Cache-Control": "no-store, no-cache, must-revalidate",
              },
            }
          );
        }

        return NextResponse.json(
          {
            success: true,
            authenticated: false,
            status: user.status,
            name: user.name || "Student",
            maskedEmail: maskEmail(user.email),
            rejectionReason: user.rejectionReason,
            suspensionReason: user.suspensionReason,
            membershipType: user.membershipType,
            membershipStartedAt: user.membershipStartedAt,
            membershipExpiresAt: user.membershipExpiresAt,
          },
          {
            headers: {
              "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
              Pragma: "no-cache",
              Expires: "0",
            },
          }
        );
      }
    }

    // 3. No active session or status cookie
    return NextResponse.json(
      {
        success: false,
        authenticated: false,
        status: "UNAUTHENTICATED",
        message: "No active verification or login session found.",
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Account status check error:", error);
    return NextResponse.json(
      { error: "Failed to check account status." },
      { status: 500 }
    );
  }
}

/**
 * POST /api/auth/account-status
 * Allows a learner on any browser to safely verify their credentials and receive their current status.
 * Preserves strict anti-enumeration protection (invalid credentials always return generic error).
 */
export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`account_status:${ip}`, RATE_LIMIT_CONFIGS.login);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a minute before trying again." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { error: "Email and password are required to check account status." },
        { status: 400 }
      );
    }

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

    // Credentials valid! Mint status token
    const statusToken = await signStatusToken(user.id, user.email || normalizedEmail);

    const response = NextResponse.json({
      success: true,
      status: user.status,
      name: user.name || "Student",
      maskedEmail: maskEmail(user.email),
      rejectionReason: user.rejectionReason,
      suspensionReason: user.suspensionReason,
      membershipType: user.membershipType,
    });

    response.cookies.set(STATUS_COOKIE_NAME, statusToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 7 * 24 * 60 * 60, // 7 days
    });

    return response;
  } catch (error) {
    console.error("Account status POST error:", error);
    return NextResponse.json(
      { error: "Failed to retrieve status." },
      { status: 500 }
    );
  }
}
