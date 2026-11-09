import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose/jwt/verify";
import { getJwtSecret } from "@/lib/auth-secrets";

const SESSION_COOKIE_NAME = "private_lms_session";

interface SessionPayload {
  userId: string;
  role: string;
  status?: string;
  sessionVersion?: number;
}

const STAFF_ROLES = new Set([
  "ADMIN",
  "SUPER_ADMIN",
  "PLATFORM_ADMIN",
  "BILLING_ADMIN",
  "SUPPORT_AGENT",
  "SUPPORT",
  "MODERATOR",
  "HEAD_MODERATOR",
  "ADMINISTRATOR",
  "HEAD_ADMINISTRATOR",
  "CO_FOUNDER",
  "FOUNDER",
]);

function isStaffRole(role?: string): boolean {
  if (!role) return false;
  return STAFF_ROLES.has(role);
}

async function getSessionFromRequest(req: NextRequest): Promise<SessionPayload | null> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  // Authoritative JWT secret resolution: fails closed if SESSION_SECRET is misconfigured
  const secret = getJwtSecret();
  try {
    const { payload } = await jwtVerify(token, secret);
    if (!payload.userId || !payload.role) return null;
    return {
      userId: payload.userId as string,
      role: payload.role as string,
      status: (payload.status as string) || "ACTIVE",
      sessionVersion: typeof payload.sessionVersion === "number" ? payload.sessionVersion : 1,
    };
  } catch {
    return null;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // 1. Static assets, Next.js internals, favicons
  if (
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  // 2. PRIORITY 1: Payment Gateway Webhook Ingestion Routes
  // Must be accessible without student login session.
  // Handler routes (/api/webhooks/nowpayments and /api/webhooks/safepay) enforce
  // HMAC cryptographic signatures, timestamps, replay protection, and idempotency.
  if (pathname.startsWith("/api/webhooks/")) {
    return NextResponse.next();
  }

  // PRIORITY 1B: System Cron Service Endpoints
  // Service-to-service automation must be accessible without student or staff browser login sessions.
  // Handler route (/api/cron/subscription-expiry) enforces constant-time CRON_SECRET verification.
  if (pathname.startsWith("/api/cron/")) {
    return NextResponse.next();
  }

  const session = await getSessionFromRequest(req);

  // 3. PRIORITY 2: Student Status Enforcement (Suspended, Pending, Unverified accounts)
  // Authenticated non-active student sessions are strictly restricted to status/verification surfaces
  // and essential auth endpoints (e.g. logout).
  if (session && session.status !== "ACTIVE" && !isStaffRole(session.role)) {
    const isAllowedForNonActive =
      pathname === "/account-status" ||
      pathname === "/pending-approval" ||
      pathname === "/verify-email" ||
      pathname === "/login" ||
      pathname === "/register" ||
      pathname.startsWith("/api/auth/");

    if (!isAllowedForNonActive) {
      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          { error: `Account status is ${session.status}. Access restricted.` },
          { status: 403 }
        );
      }
      return NextResponse.redirect(new URL("/account-status", req.url));
    }
  }

  // 4. PRIORITY 3: Public API Endpoints
  // Explicit whitelist for unauthenticated platform access (auth, health, desktop auth, webhooks, owner claim, course discovery)
  // Note: Only GET /api/courses (catalog) and GET /api/courses/[slug] (course overview) are public.
  // Sensitive course sub-routes (/trial, /enroll, /manage, /admin-edit, /reviews, /purchase) strictly require authentication.
  const coursePathParts = pathname.split("/").filter(Boolean);
  const isCourseOverviewApi =
    req.method === "GET" &&
    (pathname === "/api/courses" ||
      (coursePathParts.length === 3 && coursePathParts[0] === "api" && coursePathParts[1] === "courses"));

  const isPublicApi =
    pathname === "/api/health" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/desktop/") ||
    pathname === "/api/contact" ||
    pathname.startsWith("/api/admin/owner-claim") ||
    isCourseOverviewApi;

  if (isPublicApi) {
    return NextResponse.next();
  }

  // 5. PRIORITY 4: Public Pages (Storefront, Catalog, Course Overview, Auth, Status, Legal)
  const isPublicPage =
    pathname === "/" ||
    pathname === "/courses" ||
    pathname.startsWith("/courses/") ||
    pathname === "/terms" ||
    pathname === "/privacy" ||
    pathname === "/copyright" ||
    pathname === "/contact" ||
    pathname === "/admin/claim-owner" ||
    pathname === "/auth/desktop-authorize" ||
    pathname === "/auth/sso/redeem" ||
    pathname === "/auth/mfa/setup" ||
    pathname.startsWith("/auth/mfa/setup") ||
    pathname.startsWith("/invite");

  // 5. Login & Register page routing
  if (pathname === "/login" || pathname === "/register") {
    const returnUrl = req.nextUrl.searchParams.get("returnUrl") || req.nextUrl.searchParams.get("from");
    const reason = req.nextUrl.searchParams.get("reason");
    const reauth = req.nextUrl.searchParams.get("reauth");

    // If visitor was directed to login with an explicit returnUrl, reason, or reauth directive,
    // do NOT short-circuit redirect them back to the return destination (prevents infinite redirect loops
    // when returning from desktop-authorize, MFA checkpoints, or expired sessions).
    if (returnUrl || reason || reauth) {
      return NextResponse.next();
    }

    if (session) {
      if (session.status !== "ACTIVE" && !isStaffRole(session.role)) {
        return NextResponse.redirect(new URL("/account-status", req.url));
      }
      if (isStaffRole(session.role)) {
        return NextResponse.redirect(new URL("/admin", req.url));
      }
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  // 6. Account Status & Verification Pages
  // Allows unapproved/unverified learners to check their status or submit verification tokens.
  // Active learners & staff are redirected to the homepage/admin console to prevent loops.
  if (
    pathname === "/account-status" ||
    pathname === "/pending-approval" ||
    pathname === "/verify-email"
  ) {
    if (session && (session.status === "ACTIVE" || isStaffRole(session.role))) {
      if (isStaffRole(session.role)) {
        return NextResponse.redirect(new URL("/admin", req.url));
      }
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  // 7. Admin API endpoints
  if (pathname.startsWith("/api/admin")) {
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
    }
    return NextResponse.next();
  }

  // 8. Public Pages: allow through without requiring authentication
  if (isPublicPage) {
    return NextResponse.next();
  }

  // 9. Admin Pages
  if (pathname.startsWith("/admin")) {
    if (!session) {
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("from", pathname);
      return NextResponse.redirect(loginUrl);
    }
    if (!isStaffRole(session.role)) {
      return NextResponse.redirect(new URL("/", req.url));
    }
    const requestHeaders = new Headers(req.headers);
    requestHeaders.set("x-admin-pathname", pathname);
    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  }

  // 10. Protected Platform Routes & APIs (Homepage, Catalog, Player, Learning, Settings)
  // Private Platform Rule: Unauthenticated visitors MUST log in first.
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Safety Gate: Next.js background prefetch requests must never trigger an HTTP 307 redirect
    // for unauthenticated guests, as following cross-origin or ambient-credential redirects can
    // strip Authorization headers and destabilize HTTP Basic Auth gateways.
    const isPrefetch =
      req.headers.get("next-router-prefetch") === "1" ||
      req.headers.get("purpose") === "prefetch";

    if (isPrefetch) {
      return new NextResponse(null, { status: 204 });
    }

    const loginUrl = new URL("/login", req.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("from", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // 11. Student Status Enforcement
  // If student is not ACTIVE (e.g. PENDING, UNVERIFIED, SUSPENDED, REJECTED), block from platform content
  if (session.status !== "ACTIVE" && !isStaffRole(session.role)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: `Account status is ${session.status}. Access restricted.` },
        { status: 403 }
      );
    }
    return NextResponse.redirect(new URL("/account-status", req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
