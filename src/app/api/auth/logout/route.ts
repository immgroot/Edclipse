import { NextResponse } from "next/server";
import { clearSessionCookie, getSession } from "@/lib/auth";
import { revokeServerSession } from "@/lib/session";

export async function POST() {
  const session = await getSession();
  if (session?.userId && session?.sessionId) {
    await revokeServerSession(session.userId, session.sessionId, "USER_LOGOUT").catch(() => {});
  }
  await clearSessionCookie();
  return NextResponse.json({ success: true, message: "Logged out successfully" });
}

