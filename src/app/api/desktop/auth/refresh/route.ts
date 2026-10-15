import { NextResponse } from "next/server";
import { refreshDesktopSession } from "@/lib/desktop-auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`desktop_refresh:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many session refresh requests. Please slow down." },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => ({}));
    const { refresh_token, client_device_id } = body;

    if (!refresh_token || typeof refresh_token !== "string") {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "Refresh token is required." },
        { status: 400 }
      );
    }

    if (!client_device_id || typeof client_device_id !== "string") {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "Client device identifier is required." },
        { status: 400 }
      );
    }

    const result = await refreshDesktopSession({
      refreshToken: refresh_token,
      clientDeviceId: client_device_id,
      ipAddress: ip,
    });

    if (!result.success) {
      const status = result.error === "DEVICE_REVOKED" || result.error === "STAFF_ACCESS_REVOKED" ? 403 : 401;
      return NextResponse.json(
        { error: result.error, message: "Session refresh failed." },
        { status }
      );
    }

    return NextResponse.json({
      token_type: "Bearer",
      access_token: result.accessToken,
      expires_in: result.expiresIn,
      refresh_token: result.refreshToken,
      user: result.user,
      capabilities: result.capabilities,
    });
  } catch (err: any) {
    console.error("Desktop session refresh error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: String(err?.message || err) },
      { status: 500 }
    );
  }
}
