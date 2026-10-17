import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { verifyMfaSetupToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";

async function resolveCallerUserId(req: Request): Promise<string | null> {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    const setup = await verifyMfaSetupToken(token);
    if (setup) return setup.userId;
  }

  const { user, error } = await requireAuthenticatedUser();
  if (!error && user) return user.id;

  return null;
}

/**
 * POST /api/auth/mfa/cancel
 * Explicitly cancels an ongoing MFA setup/enrollment and wipes all unverified pending secrets.
 * Leaves active MFA secrets and recovery codes completely intact.
 */
export async function POST(req: Request) {
  try {
    const targetUserId = await resolveCallerUserId(req);
    if (!targetUserId) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
    }

    await prisma.user.update({
      where: { id: targetUserId },
      data: {
        mfaPendingSecret: null,
        mfaPendingSecretEncrypted: null,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Pending MFA enrollment canceled and pending secret invalidated.",
    });
  } catch (err: any) {
    console.error("Cancel MFA setup error:", err);
    return NextResponse.json(
      { error: "Failed to cancel MFA enrollment." },
      { status: 500 }
    );
  }
}
