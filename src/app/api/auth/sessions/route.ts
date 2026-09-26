import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";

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
      countryName: true,
      lastSeenAt: true,
      createdAt: true,
      revokedAt: true,
      revokeReason: true,
    },
  });

  const formattedSessions = sessions.map((s) => ({
    id: s.id,
    browser: s.browserFamily || "Browser",
    os: s.osFamily || "Unknown OS",
    deviceType: s.deviceCategory || "Desktop",
    location: s.countryName || "Unknown location",
    lastSeenAt: s.lastSeenAt,
    signedInAt: s.createdAt,
    isCurrent: s.id === currentSessionId,
    isActive: !s.revokedAt,
    revokeReason: s.revokeReason,
  }));

  // Sort so current session is always at top
  formattedSessions.sort((a, b) => {
    if (a.isCurrent) return -1;
    if (b.isCurrent) return 1;
    if (a.isActive && !b.isActive) return -1;
    if (!a.isActive && b.isActive) return 1;
    return new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime();
  });

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { devicePolicy: true },
  });

  return NextResponse.json({
    sessions: formattedSessions,
    devicePolicy: dbUser?.devicePolicy || "SINGLE_DEVICE",
  });
}
