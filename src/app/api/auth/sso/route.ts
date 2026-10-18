import { NextRequest, NextResponse } from "next/server";
import { redeemDesktopSsoTicket, parseJsonBody } from "@/lib/desktop-auth";
import { signSessionToken, SESSION_COOKIE_NAME, createAuditLog } from "@/lib/auth-server";
import { SessionUser } from "@/lib/types";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/sso
 * Redeems a single-use Desktop SSO ticket submitted via JSON payload in the request body.
 * Atomically invalidates the ticket, verifies permissions, establishes a verified private_lms_session cookie,
 * and returns the authorized administration destination path.
 *
 * Tickets are strictly received via request body (never in URL query params) to eliminate credential leakage
 * in web server access logs, browser navigation history, and Referer headers.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`auth:sso:redeem:${ip}`, RATE_LIMIT_CONFIGS.login);
    if (!rate.success) {
      return NextResponse.json(
        { success: false, error: "TOO_MANY_REQUESTS", message: "Rate limit exceeded." },
        { status: 429 }
      );
    }

    const parsed = await parseJsonBody<{ ticket?: string }>(req);
    if (!parsed.ok) {
      return parsed.response;
    }

    const rawTicket = parsed.data.ticket;
    if (!rawTicket || typeof rawTicket !== "string" || !rawTicket.trim()) {
      return NextResponse.json(
        { success: false, error: "MISSING_TICKET", message: "A valid SSO authorization ticket is required." },
        { status: 400 }
      );
    }

    // 1. Atomic redemption & validation (enforces 60s TTL, single-use, device trust, staff status, and RBAC capability)
    const result = await redeemDesktopSsoTicket(rawTicket.trim());

    if (!result.valid || !result.user) {
      console.warn(`[SSO Bridge] Redemption failed from IP ${ip}: ${result.error}`);
      return NextResponse.json(
        { success: false, error: result.error || "INVALID_OR_EXPIRED_TICKET", message: "SSO ticket could not be redeemed." },
        { status: 400 }
      );
    }

    const user = result.user;

    // 2. Build verified session payload matching full-stack auth expectations
    const sessionUser: SessionUser = {
      userId: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      status: user.status,
      sessionVersion: user.sessionVersion || 1,
      mfaVerified: true,
      authTime: Math.floor(Date.now() / 1000),
    };

    // 3. Sign authentic Next.js session JWT using platform secret
    const sessionToken = await signSessionToken(sessionUser);

    // 4. Construct safe destination URL (always internal /admin route)
    const destinationPath = result.destination || "/admin";

    const response = NextResponse.json({
      success: true,
      destination: destinationPath,
    });

    // 5. Establish HTTP-only, secure, SameSite=Lax session cookie
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60, // 30 days
    });

    // 6. Record audit log
    await createAuditLog({
      userId: user.id,
      action: "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED",
      metadata: {
        destination: destinationPath,
        clientDeviceId: result.clientDeviceId,
        userRole: user.role,
        ipAddress: ip,
      },
    }).catch(() => null);

    return response;
  } catch (err: any) {
    console.error("SSO redemption error:", err);
    return NextResponse.json(
      { success: false, error: "INTERNAL_SERVER_ERROR", message: "Unexpected server error during SSO redemption." },
      { status: 500 }
    );
  }
}

/**
 * GET /api/auth/sso
 * Strictly disallowed to prevent transmitting or logging credentials in URL query parameters.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  if (searchParams.has("ticket")) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("reason", "SSO_FAILED");
    loginUrl.searchParams.set("error", "INSECURE_GET_DISALLOWED");
    return NextResponse.redirect(loginUrl, { status: 303 });
  }

  return NextResponse.json(
    {
      success: false,
      error: "METHOD_NOT_ALLOWED",
      message: "SSO ticket redemption requires a secure POST request to prevent credential leakage in URLs.",
    },
    { status: 405 }
  );
}
