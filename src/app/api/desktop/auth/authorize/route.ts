import { NextResponse } from "next/server";
import { requireActiveUser } from "@/lib/auth-server";
import {
  checkStaffEligibility,
  createDesktopAuthCode,
  isValidLoopbackRedirectUri,
  parseJsonBody,
} from "@/lib/desktop-auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rl = await rateLimit(`desktop_auth:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many requests. Please slow down." },
        { status: 429 }
      );
    }

    const { user, error } = await requireActiveUser();
    if (error || !user) {
      return NextResponse.json(
        { error: error || "AUTHENTICATION_REQUIRED" },
        { status: 401 }
      );
    }

    // Enforce Staff Eligibility (Students and non-staff rejected immediately)
    const eligibility = await checkStaffEligibility(user.id);
    if (!eligibility.eligible) {
      return NextResponse.json(
        {
          error: "STAFF_ACCESS_DENIED",
          message: "Only authorized Edclipse staff accounts may connect the Desktop Control Center.",
        },
        { status: 403 }
      );
    }

    // Enforce MFA Assurance: Staff connecting desktop must have verified Two-Factor Authentication
    const { getSession } = await import("@/lib/auth-server");
    const { getUserMfaPolicy } = await import("@/lib/mfa-policy");
    const session = await getSession();
    const policy = getUserMfaPolicy(user);

    if (policy.status === "ENFORCED" || (policy.mfaConfigured && !session?.mfaVerified)) {
      return NextResponse.json(
        {
          error: "MFA_REQUIRED",
          message: "Two-Factor Authentication verification is required before connecting the Desktop Control Center.",
        },
        { status: 403 }
      );
    }

    const parsed = await parseJsonBody(req);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
    const { code_challenge, state, redirect_uri, client_device_id, device_label } = body;

    if (!code_challenge || typeof code_challenge !== "string" || code_challenge.length < 40) {
      return NextResponse.json(
        { error: "INVALID_CODE_CHALLENGE", message: "Valid PKCE code challenge is required." },
        { status: 400 }
      );
    }

    if (!state || typeof state !== "string" || state.length < 16) {
      return NextResponse.json(
        { error: "INVALID_STATE", message: "Cryptographic state parameter is required." },
        { status: 400 }
      );
    }

    if (!isValidLoopbackRedirectUri(redirect_uri)) {
      return NextResponse.json(
        {
          error: "INVALID_REDIRECT_URI",
          message: "Redirect URI must be a valid loopback callback (http://127.0.0.1:<port>/callback).",
        },
        { status: 400 }
      );
    }

    if (!client_device_id || typeof client_device_id !== "string") {
      return NextResponse.json(
        { error: "INVALID_CLIENT_DEVICE_ID", message: "Client device identifier is required." },
        { status: 400 }
      );
    }

    const code = await createDesktopAuthCode({
      userId: user.id,
      codeChallenge: code_challenge,
      redirectUri: redirect_uri,
      clientDeviceId: client_device_id,
      deviceLabel: device_label || "Windows Desktop",
    });

    const parsedRedirect = new URL(redirect_uri);
    parsedRedirect.searchParams.set("code", code);
    parsedRedirect.searchParams.set("state", state);

    return NextResponse.json({
      success: true,
      code,
      redirect_uri: parsedRedirect.toString(),
    });
  } catch (err: any) {
    console.error("Desktop authorize error:", err);
    return NextResponse.json(
      { error: "INTERNAL_ERROR", message: String(err?.message || err) },
      { status: 500 }
    );
  }
}
