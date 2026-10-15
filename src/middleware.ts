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

  // 3. PRIORITY 2: Public API Endpoints
  // Explicit whitelist for unauthenticated access (discovery, public settings, catalog search)
  // Strict pattern matching prevents unintentional exposure of protected nested endpoints.
  const isExactCourseDetail = /^\/api\/courses\/[a-zA-Z0-9_\-]+$/.test(pathname);
  const isCourseReviewsGet = req.method === "GET" && /^\/api\/courses\/[a-zA-Z0-9_\-]+\/reviews$/.test(pathname);
  const isPublicCourseApi =
    pathname === "/api/courses" ||
    pathname === "/api/courses/search" ||
    isExactCourseDetail ||
    isCourseReviewsGet;

  const isPublicApi =
    pathname === "/api/health" ||
    pathname.startsWith("/api/auth/") ||
    pathname.startsWith("/api/desktop/") ||
    pathname === "/api/contact" ||
    pathname === "/api/faq" ||
    pathname === "/api/settings" ||
    pathname === "/api/membership-comparison" ||
    pathname === "/api/membership/tiers" ||
    pathname.startsWith("/api/admin/owner-claim") ||
    isPublicCourseApi;

  if (isPublicApi) {
    return NextResponse.next();
  }

  // 4. PRIORITY 2: Public Pages (Marketing, Curriculum Catalog, Course Detail, Info, Legal)
  const isExactCoursePage = /^\/courses\/[a-zA-Z0-9_\-]+$/.test(pathname);
  const isPublicPage =
    pathname === "/" ||
    pathname === "/courses" ||
    isExactCoursePage ||
    pathname === "/subscribe" ||
    pathname === "/faq" ||
    pathname === "/contact" ||
    pathname === "/terms" ||
    pathname === "/privacy" ||
    pathname === "/copyright" ||
    pathname === "/pending-approval" ||
    pathname === "/account-status" ||
    pathname === "/verify-email" ||
    pathname === "/admin/claim-owner" ||
    pathname === "/auth/desktop-authorize" ||
    pathname.startsWith("/invite");

  const session = await getSessionFromRequest(req);

  // 5. Login & Register page routing
  if (pathname === "/login" || pathname === "/register") {
    if (session) {
      if (session.status === "PENDING") {
        return NextResponse.redirect(new URL("/account-status", req.url));
      }
      const returnUrl = req.nextUrl.searchParams.get("returnUrl") || req.nextUrl.searchParams.get("from");
      if (returnUrl && returnUrl.startsWith("/") && !returnUrl.startsWith("//") && !returnUrl.includes("://")) {
        return NextResponse.redirect(new URL(returnUrl, req.url));
      }
      if (isStaffRole(session.role)) {
        return NextResponse.redirect(new URL("/admin", req.url));
      }
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  // 6. Admin API endpoints
  if (pathname.startsWith("/api/admin")) {
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
    }
    return NextResponse.next();
  }

  // 7. Public Pages: allow through without requiring authentication (e.g. /admin/claim-owner, /, /courses, etc.)
  if (isPublicPage) {
    return NextResponse.next();
  }

  // 8. Admin Pages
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

  // 9. Protected Student Routes & APIs
  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", req.url);
    if (pathname !== "/") {
      loginUrl.searchParams.set("from", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // 10. Student Status Enforcement
  // If student is not ACTIVE (e.g. PENDING, UNVERIFIED, SUSPENDED, REJECTED), block from protected student routes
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
