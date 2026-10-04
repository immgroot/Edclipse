import { NextResponse, type NextRequest } from "next/server";
import { jwtVerify } from "jose/jwt/verify";

const SESSION_COOKIE_NAME = "private_lms_session";
const JWT_SECRET = new TextEncoder().encode(
  process.env.SESSION_SECRET || "default-secret-change-in-production-vault-learn-key-32c"
);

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

  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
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

  // Ignore static assets, api/auth routes, and next internals
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api/auth") ||
    pathname === "/api/health" ||
    pathname.startsWith("/api/admin/owner-claim") ||
    pathname === "/favicon.ico" ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  // Public unauthenticated pages
  if (
    pathname === "/pending-approval" ||
    pathname === "/account-status" ||
    pathname === "/verify-email" ||
    pathname === "/admin/claim-owner" ||
    pathname.startsWith("/invite")
  ) {
    return NextResponse.next();
  }

  const session = await getSessionFromRequest(req);

  // 1. Login & Register page routing
  if (pathname === "/login" || pathname === "/register") {
    if (session) {
      if (session.status === "PENDING") {
        return NextResponse.redirect(new URL("/account-status", req.url));
      }
      if (isStaffRole(session.role)) {
        return NextResponse.redirect(new URL("/admin", req.url));
      }
      return NextResponse.redirect(new URL("/", req.url));
    }
    return NextResponse.next();
  }

  // 2. Admin API endpoints
  if (pathname.startsWith("/api/admin")) {
    if (!session || !isStaffRole(session.role)) {
      return NextResponse.json({ error: "Unauthorized access" }, { status: 401 });
    }
    return NextResponse.next();
  }

  // 3. Admin Pages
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

  // 4. Protected Student Routes & APIs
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
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
