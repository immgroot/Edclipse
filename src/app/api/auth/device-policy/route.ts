import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { revokeAllOtherServerSessions } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { devicePolicy: true },
  });

  return NextResponse.json({
    devicePolicy: dbUser?.devicePolicy || "SINGLE_DEVICE",
  });
}

export async function POST(req: Request) {
  const { user, session: authSession, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { policy } = body;

    if (policy !== "SINGLE_DEVICE" && policy !== "TWO_DEVICES") {
      return NextResponse.json(
        { error: "Invalid device policy. Must be SINGLE_DEVICE or TWO_DEVICES." },
        { status: 400 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { devicePolicy: policy },
    });

    // If switching back to SINGLE_DEVICE from TWO_DEVICES, immediately revoke all other active sessions
    if (policy === "SINGLE_DEVICE") {
      const currentSessionId = authSession?.sessionId || null;
      await revokeAllOtherServerSessions(user.id, currentSessionId);
    }

    return NextResponse.json({
      success: true,
      devicePolicy: policy,
      message: `Device policy updated to ${policy === "SINGLE_DEVICE" ? "Single Device Only" : "Allow up to 2 Devices"}`,
    });
  } catch (err) {
    console.error("Device policy update error:", err);
    return NextResponse.json({ error: "Failed to update device policy" }, { status: 500 });
  }
}
