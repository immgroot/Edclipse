import { NextResponse } from "next/server";
import { findValidInvitation } from "@/lib/permissions/invitations";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.json({ error: "Invitation token is required" }, { status: 400 });
    }

    const invitation = await findValidInvitation(token);
    if (!invitation) {
      return NextResponse.json(
        { error: "This invitation is invalid, expired, or has already been accepted." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      valid: true,
      email: invitation.email,
      role: invitation.role,
      inviterName: invitation.inviter?.name || "Edclipse Administrator",
      expiresAt: invitation.expiresAt,
    });
  } catch (err: any) {
    console.error("[Verify Invitation Error]:", err);
    return NextResponse.json({ error: "Failed to verify invitation" }, { status: 500 });
  }
}
