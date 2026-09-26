import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession, checkMembershipActive } from "@/lib/auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET() {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return NextResponse.json(
        { authenticated: false, reason: "unauthenticated" },
        {
          status: 200,
          headers: { "Cache-Control": "no-store, max-age=0" },
        }
      );
    }

    // 0. Server-Authoritative Session Validation
    if (session.sessionId) {
      const { validateServerSession } = await import("@/lib/session");
      const val = await validateServerSession(session.sessionId, session.sessionToken);

      if (!val.valid) {
        if (val.error === "SESSION_REVOKED") {
          return NextResponse.json(
            {
              authenticated: false,
              reason: val.revokeReason === "REPLACED_BY_NEW_LOGIN" ? "session_replaced" : "session_revoked",
              code: val.revokeReason === "REPLACED_BY_NEW_LOGIN" ? "SESSION_REPLACED" : "SESSION_REVOKED",
              details: val.revokeReason,
              newSignInContext: val.newSignInContext,
            },
            { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
          );
        }

        return NextResponse.json(
          {
            authenticated: false,
            reason: "session_expired",
            code: "SESSION_EXPIRED",
          },
          { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
        );
      }
    }

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        status: true,
        role: true,
        sessionVersion: true,
        membershipType: true,
        membershipExpiresAt: true,
        suspensionReason: true,
        rejectionReason: true,
        emailVerifiedAt: true,
      },
    });

    if (!user) {
      return NextResponse.json(
        { authenticated: false, reason: "account_disabled", code: "ACCOUNT_DISABLED" },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    // 1. Session Version Invalidation (Legacy check & admin force logout)
    if (user.sessionVersion !== session.sessionVersion) {
      return NextResponse.json(
        { authenticated: false, reason: "forced_logout", code: "SESSION_EXPIRED" },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    // 2. Account Status Invalidation
    if (user.status === "SUSPENDED") {
      return NextResponse.json(
        {
          authenticated: false,
          reason: "suspended",
          details: user.suspensionReason || null,
        },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    if (user.status === "REJECTED") {
      return NextResponse.json(
        {
          authenticated: false,
          reason: "rejected",
          details: user.rejectionReason || null,
        },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    if (user.status === "UNVERIFIED" && !user.emailVerifiedAt) {
      return NextResponse.json(
        { authenticated: false, reason: "unverified" },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    if (user.status === "PENDING") {
      return NextResponse.json(
        { authenticated: false, reason: "pending" },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    // 3. Platform Membership Status (active students stay authenticated regardless of membership tier)
    const membership = checkMembershipActive(user);

    return NextResponse.json(
      {
        authenticated: true,
        status: user.status,
        role: user.role,
        sessionVersion: user.sessionVersion,
        membershipActive: membership.isActive,
        membershipType: user.membershipType,
      },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (error) {
    console.error("Session status check error:", error);
    return NextResponse.json(
      { authenticated: true, error: "Transient check error" },
      { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
