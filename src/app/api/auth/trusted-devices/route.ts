import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import {
  listUserTrustedDevices,
  revokeTrustedDevice,
  revokeAllTrustedDevices,
  clearTrustedDeviceCookie,
  TRUSTED_DEVICE_COOKIE_NAME,
} from "@/lib/trusted-device";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  const cookieStore = await cookies();
  const currentRawToken = cookieStore.get(TRUSTED_DEVICE_COOKIE_NAME)?.value || null;

  const trustedDevices = await listUserTrustedDevices(user.id, currentRawToken);

  return NextResponse.json({
    trustedDevices,
  });
}

export async function DELETE(req: Request) {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const deviceId = searchParams.get("id");
  const revokeAll = searchParams.get("all") === "true";

  if (revokeAll) {
    const count = await revokeAllTrustedDevices(user.id, "USER_REMOVED_ALL");
    await clearTrustedDeviceCookie();
    return NextResponse.json({
      success: true,
      message: `All ${count} trusted device(s) have been removed. Future logins will require two-factor verification.`,
      revokedCount: count,
    });
  }

  if (!deviceId) {
    return NextResponse.json({ error: "Device ID is required." }, { status: 400 });
  }

  const revoked = await revokeTrustedDevice(user.id, deviceId, "USER_REMOVED");
  if (!revoked) {
    return NextResponse.json({
      success: true,
      alreadyRevoked: true,
      message: "Device was already removed or not found.",
    });
  }

  return NextResponse.json({
    success: true,
    message: "Trusted device removed successfully. Future logins from that browser will require two-factor verification.",
  });
}
