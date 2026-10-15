import { NextResponse } from "next/server";
import { requireDesktopStaff, revokeDesktopDevice } from "@/lib/desktop-auth";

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

    await revokeDesktopDevice(auth.user.id, auth.device.id, "USER_EXPLICIT_LOGOUT");

    return NextResponse.json({
      success: true,
      message: "Desktop session and refresh token successfully revoked.",
    });
  } catch (err: any) {
    console.error("Desktop logout error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: String(err?.message || err) },
      { status: 500 }
    );
  }
}
