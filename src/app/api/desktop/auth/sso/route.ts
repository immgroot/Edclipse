import { NextRequest, NextResponse } from "next/server";
import {
  requireDesktopStaff,
  parseJsonBody,
  isValidAdminDestination,
  getRequiredCapabilityForDestination,
  createDesktopSsoTicket,
} from "@/lib/desktop-auth";
import { createAuditLog } from "@/lib/auth-server";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * POST /api/desktop/auth/sso
 * Mints a cryptographically secure, single-use, 60-second SSO authorization ticket
 * allowing authenticated desktop staff to transition into allowed web administration consoles.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:auth:sso:${ip}`, RATE_LIMIT_CONFIGS.login);
    if (!rate.success) {
      return NextResponse.json(
        { success: false, error: "TOO_MANY_REQUESTS", message: "Rate limit exceeded." },
        { status: 429 }
      );
    }

    const auth = await requireDesktopStaff(req);
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED", message: "Active desktop staff session required." },
        { status: auth.status || 401 }
      );
    }

    const parsed = await parseJsonBody<{ destination?: string }>(req);
    if (!parsed.ok) {
      return parsed.response;
    }

    const destination = (parsed.data.destination || "/admin").trim();

    // 1. Strict destination allowlisting (blocks open redirects & non-admin destinations)
    if (!isValidAdminDestination(destination)) {
      return NextResponse.json(
        {
          success: false,
          error: "INVALID_DESTINATION",
          message: "Requested destination is not an authorized administration portal route.",
        },
        { status: 400 }
      );
    }

    // 2. Authoritative RBAC capability check for target destination
    const requiredCap = getRequiredCapabilityForDestination(destination);
    const isSuper =
      auth.user.role === "SUPER_ADMIN" ||
      auth.user.role === "FOUNDER" ||
      auth.user.superAdminClaimedAt != null;

    if (requiredCap && !isSuper) {
      const hasCap = Boolean(auth.capabilities && auth.capabilities[requiredCap]);
      if (!hasCap) {
        return NextResponse.json(
          {
            success: false,
            error: "INSUFFICIENT_CAPABILITY",
            requiredCapability: requiredCap,
            message: `Staff member lacks permission to access destination (${requiredCap}).`,
          },
          { status: 403 }
        );
      }
    }

    // 3. Mint short-lived, single-use SSO authorization ticket
    const clientDeviceId = auth.device?.clientDeviceId || "desktop-client";
    const rawTicket = await createDesktopSsoTicket({
      userId: auth.user.id,
      clientDeviceId,
      destination,
      deviceLabel: auth.device?.deviceLabel || "Desktop Workstation",
    });

    // 4. Tamper-evident PostgreSQL audit trail logging
    await createAuditLog({
      userId: auth.user.id,
      action: "STAFF_DESKTOP_SSO_BRIDGE_DISPATCHED",
      metadata: {
        destination,
        clientDeviceId,
        userRole: auth.user.role,
        ipAddress: ip,
      },
    }).catch(() => null);

    return NextResponse.json({
      success: true,
      ssoPath: `/auth/sso/redeem#ticket=${rawTicket}`,
      expiresInSeconds: 60,
      destination,
    });
  } catch (err: any) {
    console.error("Desktop SSO bridge error:", err);
    return NextResponse.json(
      { success: false, error: "INTERNAL_ERROR", message: "Failed to dispatch SSO ticket." },
      { status: 500 }
    );
  }
}
