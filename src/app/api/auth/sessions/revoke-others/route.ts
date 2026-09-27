import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { revokeAllOtherServerSessions } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST() {
  const { user, session: authSession, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  const currentSessionId = authSession?.sessionId || null;
  const count = await revokeAllOtherServerSessions(user.id, currentSessionId);

  return NextResponse.json({
    success: true,
    revokedCount: count,
    message: count > 0 ? `Successfully signed out ${count} other device(s).` : "No other active devices found.",
  });
}
