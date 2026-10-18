import { NextResponse } from "next/server";
import { exchangeDesktopAuthCode, parseJsonBody } from "@/lib/desktop-auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`desktop_token:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many token exchange requests. Please slow down." },
        { status: 429 }
      );
    }

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const {
      code,
      code_verifier,
      client_device_id,
      device_label,
      os_version,
      app_version,
    } = body;

    if (!code || typeof code !== "string") {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "Authorization code is required." },
        { status: 400 }
      );
    }

    if (!code_verifier || typeof code_verifier !== "string") {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "PKCE code verifier is required." },
        { status: 400 }
      );
    }

    if (!client_device_id || typeof client_device_id !== "string") {
      return NextResponse.json(
        { error: "INVALID_REQUEST", message: "Client device identifier is required." },
        { status: 400 }
      );
    }

    const result = await exchangeDesktopAuthCode({
      code,
      codeVerifier: code_verifier,
      clientDeviceId: client_device_id,
      deviceLabel: device_label,
      osVersion: os_version,
      appVersion: app_version,
      ipAddress: ip,
    });

    if (!result.success) {
      const status =
        result.error === "INVALID_OR_USED_AUTHORIZATION_CODE" ||
        result.error === "INVALID_PKCE_VERIFIER" ||
        result.error === "AUTHORIZATION_CODE_EXPIRED"
          ? 400
          : 403;

      return NextResponse.json(
        { error: result.error, message: "Token exchange failed." },
        { status }
      );
    }

    return NextResponse.json({
      token_type: "Bearer",
      access_token: result.accessToken,
      expires_in: result.expiresIn,
      refresh_token: result.refreshToken,
      user: result.user,
      device: result.device,
      capabilities: result.capabilities,
    });
  } catch (err: any) {
    console.error("Desktop token exchange error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: String(err?.message || err) },
      { status: 500 }
    );
  }
}
