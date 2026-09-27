import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/auth-server";
import { revokeAllTrustedDevices, clearTrustedDeviceCookie } from "@/lib/trusted-device";

export const dynamic = "force-dynamic";

export async function POST() {
  const { user, error } = await requireAuthenticatedUser();
  if (error || !user) {
    return NextResponse.json({ error: error || "UNAUTHENTICATED" }, { status: 401 });
  }

  const count = await revokeAllTrustedDevices(user.id, "USER_REMOVED_ALL");
  await clearTrustedDeviceCookie();

  return NextResponse.json({
    success: true,
    message: count > 0
      ? `Successfully removed ${count} trusted device(s). Future logins will require two-factor verification.`
      : "No active trusted devices found.",
    revokedCount: count,
  });
}
