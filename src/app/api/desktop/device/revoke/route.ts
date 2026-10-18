import { NextResponse } from "next/server";
import { requireDesktopStaff, revokeDesktopDevice, parseJsonBody } from "@/lib/desktop-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user || !auth.device) {
      return NextResponse.json(
        { error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    const parsed = await parseJsonBody(req, { allowEmpty: true });
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const reason = body?.reason || "USER_REVOKED_DEVICE";

    await revokeDesktopDevice(auth.user.id, auth.device.id, reason);

    return NextResponse.json({
      success: true,
      message: "Device trust has been revoked. All active desktop access tokens are now void.",
      deviceId: auth.device.id,
    });
  } catch (err: any) {
    console.error("Desktop device revoke error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: String(err?.message || err) },
      { status: 500 }
    );
  }
}
