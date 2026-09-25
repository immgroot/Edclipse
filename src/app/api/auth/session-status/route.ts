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
        { authenticated: false, reason: "account_disabled" },
        { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    // 1. Session Version Invalidation (Force logout or new login on another device)
    if (user.sessionVersion !== session.sessionVersion) {
      return NextResponse.json(
        { authenticated: false, reason: "forced_logout" },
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

    // 3. Platform Membership Expiration Check (Students only)
    if (user.role !== "ADMIN") {
      const membership = checkMembershipActive(user);
      if (!membership.isActive) {
        return NextResponse.json(
          { authenticated: false, reason: "membership_expired" },
          { status: 200, headers: { "Cache-Control": "no-store, max-age=0" } }
        );
      }
    }

    return NextResponse.json(
      {
        authenticated: true,
        status: user.status,
        role: user.role,
        sessionVersion: user.sessionVersion,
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
