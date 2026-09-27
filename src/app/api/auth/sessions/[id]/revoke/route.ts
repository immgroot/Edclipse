import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { revokeServerSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  const { id: targetSessionId } = await params;
  if (!targetSessionId) {
    return NextResponse.json({ error: "Session ID is required" }, { status: 400 });
  }

  // IDOR protected: revokeServerSession strictly checks `userId: user.id`
  const revoked = await revokeServerSession(user.id, targetSessionId, "USER_REVOKED_REMOTE");

  if (!revoked) {
    return NextResponse.json({
      success: true,
      alreadyRevoked: true,
      message: "Session is already signed out.",
    });
  }

  return NextResponse.json({
    success: true,
    message: "Session has been signed out remotely.",
  });
}
