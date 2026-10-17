import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { formatCountryName, maskIpAddress } from "@/lib/geoip";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, session: authSession, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  const currentSessionId = authSession?.sessionId || null;

  // Retrieve user's sessions (active + recent revoked within 7 days)
  const sessions = await prisma.userSession.findMany({
    where: {
      userId: user.id,
      OR: [
        { revokedAt: null },
        { revokedAt: { gt: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } },
      ],
    },
    orderBy: { lastSeenAt: "desc" },
    select: {
      id: true,
      browserFamily: true,
      osFamily: true,
      deviceCategory: true,
      countryCode: true,
      countryName: true,
      city: true,
      ipAddress: true,
      lastSeenAt: true,
      createdAt: true,
      expiresAt: true,
      revokedAt: true,
      revokeReason: true,
    },
  });

  const now = new Date();

  const formattedSessions = sessions.map((s) => {
    const locationParts: string[] = [];
    if (s.city) locationParts.push(s.city);
    if (s.countryName && s.countryName !== "Unknown location") {
      locationParts.push(s.countryName);
    } else if (s.countryCode) {
      const friendlyCountry = formatCountryName(s.countryCode);
      if (friendlyCountry !== "Unknown") {
        locationParts.push(friendlyCountry);
      }
    }
    const location = locationParts.length > 0 ? locationParts.join(", ") : "Location unavailable";
    const isActive = !s.revokedAt && new Date(s.expiresAt) > now;

    return {
      id: s.id,
      browser: s.browserFamily || "Browser",
      browserFamily: s.browserFamily || "Browser",
      os: s.osFamily || "Unknown OS",
      osFamily: s.osFamily || "Unknown OS",
      deviceType: s.deviceCategory || "Desktop",
      deviceCategory: s.deviceCategory || "Desktop",
      location,
      countryName: location,
      countryCode: s.countryCode,
      city: s.city,
      maskedIp: maskIpAddress(s.ipAddress),
      lastSeenAt: s.lastSeenAt,
      signedInAt: s.createdAt,
      isCurrent: s.id === currentSessionId,
      isActive,
      revokeReason: s.revokeReason,
    };
  });

  // Sort so current session is always at top, followed by active sessions, then history
  formattedSessions.sort((a, b) => {
    if (a.isCurrent) return -1;
    if (b.isCurrent) return 1;
    if (a.isActive && !b.isActive) return -1;
    if (!a.isActive && b.isActive) return 1;
    return new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime();
  });

  const activeCount = formattedSessions.filter((s) => s.isActive).length;

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { devicePolicy: true, role: true },
  });

  const { isPlatformStaffRole } = await import("@/lib/types");
  const isStaff = isPlatformStaffRole(dbUser?.role || user.role);

  return NextResponse.json({
    sessions: formattedSessions,
    activeCount,
    devicePolicy: dbUser?.devicePolicy || "SINGLE_DEVICE",
    effectivePolicy: isStaff ? "STAFF_MULTI_SESSION" : (dbUser?.devicePolicy || "SINGLE_DEVICE"),
    maxAllowedSessions: isStaff ? 5 : (dbUser?.devicePolicy === "TWO_DEVICES" ? 2 : 1),
    isStaff,
  });
}

export async function DELETE(req: Request) {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  let sessionId = searchParams.get("sessionId");

  if (!sessionId) {
    try {
      const body = await req.json();
      sessionId = body?.sessionId;
    } catch {
      // ignore
    }
  }

  if (!sessionId) {
    return NextResponse.json({ error: "Session ID is required." }, { status: 400 });
  }

  const { revokeServerSession } = await import("@/lib/session");
  const revoked = await revokeServerSession(user.id, sessionId, "USER_REVOKED_REMOTE");

  // Idempotent: whether newly revoked or previously revoked, return success
  return NextResponse.json({
    success: true,
    message: "Session signed out successfully.",
    alreadyRevoked: !revoked,
  });
}

