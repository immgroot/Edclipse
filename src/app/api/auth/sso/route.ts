import { NextRequest, NextResponse } from "next/server";
import { redeemDesktopSsoTicket, parseJsonBody } from "@/lib/desktop-auth";
import {
  signSessionToken,
  SESSION_COOKIE_NAME,
  createAuditLog,
  verifySessionToken,
} from "@/lib/auth-server";
import { SessionUser } from "@/lib/types";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { getUserMfaPolicy } from "@/lib/mfa-policy";
import { signMfaChallengeToken, signMfaSetupToken, maskEmail } from "@/lib/tokens";

export const dynamic = "force-dynamic";

/**
 * POST /api/auth/sso
 * Redeems a single-use Desktop SSO ticket submitted via JSON payload in the request body.
 *
 * Security Guarantees:
 * 1. Zero Query-Param Exposure: Tickets strictly received via POST body (never in URL query params).
 * 2. Cross-Account Defense: Detects active browser sessions for different accounts, preventing
 *    silent account switching and privilege leakage by requiring explicit user confirmation.
 * 3. Atomic Conditional Claim: Every database-backed ticket requires conditional single-use claim
 *    (usedAt: null). In-memory fallback never bypasses a failed DB claim.
 * 4. Honest MFA Assurance: Never fabricates mfaVerified claims. Accounts requiring MFA are issued
 *    an authentic mfaToken and routed to standard MFA verification unless the browser already holds
 *    an established verified MFA session for that same user.
 * 5. Replay & Capability Defense: Full TTL, device trust, suspension check, and RBAC capability revalidation.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`auth:sso:redeem:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        { success: false, error: "TOO_MANY_REQUESTS", message: "Rate limit exceeded." },
        { status: 429 }
      );
    }

    const parsed = await parseJsonBody<{ ticket?: string; confirmSwitch?: boolean }>(req);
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

    // Inspect existing browser session (if any)
    const existingCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    let existingSession: SessionUser | null = null;
    if (existingCookie) {
      existingSession = await verifySessionToken(existingCookie);
    }

    // 1. Non-destructive pre-validation (validates ticket signature, expiry, eligibility, destination)
    // without consuming single-use DB claim, allowing safe cross-account conflict detection.
    const precheck = await redeemDesktopSsoTicket(rawTicket.trim(), { claimTicket: false });
    if (!precheck.valid || !precheck.user) {
      console.warn(`[SSO Bridge] Ticket precheck failed from IP ${ip}: ${precheck.error}`);
      return NextResponse.json(
        { success: false, error: precheck.error || "INVALID_OR_EXPIRED_TICKET", message: "SSO ticket could not be redeemed." },
        { status: 400 }
      );
    }

    const ticketUser = precheck.user;
    const destinationPath = precheck.destination || "/admin";

    // 2. Cross-Account Browser Handoff Defense:
    // If browser holds an active session for a different account, require explicit confirmation
    // before claiming ticket and replacing session cookie.
    const hasMismatchedSession = Boolean(
      existingSession &&
      existingSession.userId &&
      existingSession.userId !== ticketUser.id
    );

    if (hasMismatchedSession && !parsed.data.confirmSwitch) {
      return NextResponse.json(
        {
          success: false,
          requiresConfirmation: true,
          currentAccount: {
            userId: existingSession!.userId,
            email: existingSession!.email,
            name: existingSession!.name || "Logged-in User",
            role: existingSession!.role,
          },
          incomingAccount: {
            userId: ticketUser.id,
            email: ticketUser.email,
            name: ticketUser.name || "Staff Member",
            role: ticketUser.role,
          },
          destination: destinationPath,
          message: "An active session for a different account was detected in this browser. Please confirm switching accounts.",
        },
        { status: 200 }
      );
    }

    // 3. Atomic Single-Use Claim: Conditionally consume ticket in database.
    // Fails closed if already used or concurrent race occurs.
    const claimResult = await redeemDesktopSsoTicket(rawTicket.trim(), { claimTicket: true });
    if (!claimResult.valid || !claimResult.user) {
      console.warn(`[SSO Bridge] Atomic ticket claim failed from IP ${ip}: ${claimResult.error}`);
      return NextResponse.json(
        { success: false, error: claimResult.error || "TICKET_ALREADY_USED", message: "SSO ticket could not be redeemed." },
        { status: 400 }
      );
    }

    const claimedUser = claimResult.user;

    // 4. Honest MFA Assurance Policy Check:
    // Never fabricate mfaVerified: true.
    const policy = getUserMfaPolicy(claimedUser);
    const browserHasEstablishedMfa = Boolean(
      existingSession &&
      existingSession.userId === claimedUser.id &&
      existingSession.mfaVerified === true &&
      (existingSession.sessionVersion ?? 1) === (claimedUser.sessionVersion ?? 1)
    );

    // If account requires MFA and browser has not already verified MFA for this user:
    if (!browserHasEstablishedMfa) {
      if (policy.mfaConfigured) {
        const mfaToken = await signMfaChallengeToken({
          userId: claimedUser.id,
          email: claimedUser.email || "",
          allowedMethods: policy.activeMethods.concat("RECOVERY_CODE" as any),
          preferredMethod: policy.preferredMethod,
        });

        return NextResponse.json(
          {
            success: true,
            requiresMfa: true,
            mfaToken,
            methods: policy.activeMethods.concat("RECOVERY_CODE" as any),
            preferredMethod: policy.preferredMethod || (policy.activeMethods[0] || "TOTP"),
            maskedEmail: maskEmail(claimedUser.email || ""),
            destination: destinationPath,
            message: "Two-factor authentication code is required.",
          },
          { status: 200 }
        );
      }

      if (policy.status === "ENFORCED") {
        const setupToken = await signMfaSetupToken({
          userId: claimedUser.id,
          email: claimedUser.email || "",
        });

        return NextResponse.json(
          {
            success: true,
            requiresMfaSetup: true,
            setupToken,
            redirectTo: "/auth/mfa/setup",
            destination: destinationPath,
            message: "Two-factor authentication setup is mandatory for your staff account.",
          },
          { status: 200 }
        );
      }
    }

    // 5. Build verified session payload matching full-stack auth expectations
    const sessionUser: SessionUser = {
      userId: claimedUser.id,
      email: claimedUser.email,
      role: claimedUser.role,
      name: claimedUser.name,
      status: claimedUser.status,
      sessionVersion: claimedUser.sessionVersion || 1,
      mfaVerified: browserHasEstablishedMfa,
      authTime: Math.floor(Date.now() / 1000),
    };

    // 6. Sign authentic Next.js session JWT using platform secret
    const sessionToken = await signSessionToken(sessionUser);

    const response = NextResponse.json({
      success: true,
      destination: destinationPath,
      mfaVerified: browserHasEstablishedMfa,
    });

    // 7. Establish HTTP-only, secure, SameSite=Lax session cookie
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 30 * 24 * 60 * 60, // 30 days
    });

    // 8. Record audit log
    await createAuditLog({
      userId: claimedUser.id,
      action: "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED",
      metadata: {
        destination: destinationPath,
        clientDeviceId: claimResult.clientDeviceId,
        userRole: claimedUser.role,
        mfaVerified: browserHasEstablishedMfa,
        accountSwitched: hasMismatchedSession,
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
