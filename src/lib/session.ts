import crypto from "crypto";
import { prisma } from "@/lib/db";
import { getTrustedClientIp, resolveGeoLocation, formatCountryName } from "@/lib/geoip";
import { isPlatformStaffRole } from "@/lib/types";

export interface DeviceMetadata {
  browserFamily: string;
  osFamily: string;
  deviceCategory: string;
  countryCode: string | null;
  countryName: string;
  city: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Maps 2-letter ISO country codes to localized friendly country names.
 */
export function getCountryName(countryCode?: string | null): string {
  if (!countryCode) return "Unknown location";
  const formatted = formatCountryName(countryCode);
  return formatted === "Unknown" ? "Unknown location" : formatted;
}

/**
 * Parses request headers and User-Agent to extract privacy-safe device and country metadata.
 * Uses trusted server-side GeoIP abstraction.
 */
export function parseDeviceMetadata(req: Request): DeviceMetadata {
  const ua = req.headers.get("user-agent") || "";
  
  // Safe client IP extraction from reverse proxy (Caddy X-Real-IP)
  const ipAddress = getTrustedClientIp(req);
  
  // Authoritative server-side GeoIP lookup
  const geo = resolveGeoLocation(ipAddress);
  const countryCode = geo.countryCode;
  const city = geo.city;
  const countryName = geo.countryName || getCountryName(countryCode);

  // Browser Family Detection
  let browserFamily = "Browser";
  if (/edg([ea]|ios)?\//i.test(ua)) {
    browserFamily = "Edge";
  } else if (/opr\/|opera/i.test(ua)) {
    browserFamily = "Opera";
  } else if (/brave/i.test(ua)) {
    browserFamily = "Brave";
  } else if (/chrome|crios/i.test(ua)) {
    browserFamily = "Chrome";
  } else if (/firefox|fxios/i.test(ua)) {
    browserFamily = "Firefox";
  } else if (/safari/i.test(ua) && !/chrome|crios|android/i.test(ua)) {
    browserFamily = "Safari";
  }

  // OS Family Detection
  let osFamily = "Unknown OS";
  if (/windows/i.test(ua)) {
    osFamily = "Windows";
  } else if (/macintosh|mac os x/i.test(ua) && !/iphone|ipad|ipod/i.test(ua)) {
    osFamily = "macOS";
  } else if (/iphone|ipad|ipod/i.test(ua)) {
    osFamily = /ipad/i.test(ua) ? "iPadOS" : "iOS";
  } else if (/android/i.test(ua)) {
    osFamily = "Android";
  } else if (/linux/i.test(ua)) {
    osFamily = "Linux";
  } else if (/cros/i.test(ua)) {
    osFamily = "ChromeOS";
  }

  // Device Category Detection
  let deviceCategory = "Desktop";
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) {
    deviceCategory = "Tablet";
  } else if (/mobile|iphone|ipod|android/i.test(ua)) {
    deviceCategory = "Mobile";
  }

  return {
    browserFamily,
    osFamily,
    deviceCategory,
    countryCode,
    countryName,
    city,
    ipAddress,
    userAgent: ua.slice(0, 500),
  };
}

/**
 * Creates a server-authoritative session record obeying the user's Device Login Policy.
 * - SINGLE_DEVICE (default): Revokes all previous active sessions with REPLACED_BY_NEW_LOGIN.
 * - TWO_DEVICES: Allows 2 concurrent sessions. If a 3rd logs in, deterministically revokes the oldest.
 */
export async function createServerSession(
  userId: string,
  req: Request
): Promise<{
  sessionId: string;
  sessionToken: string;
}> {
  const metadata = parseDeviceMetadata(req);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000); // 30 days
  const sessionToken = crypto.randomBytes(32).toString("hex");

  const runSessionCreation = async (db: any) => {
    let devicePolicy = "SINGLE_DEVICE";
    let isStaff = false;
    if (typeof db.$queryRaw === "function") {
      const lockedUsers: Array<{ id: string; devicePolicy: string | null; role: string | null }> = await db.$queryRaw`
        SELECT id, "devicePolicy", role FROM "User" WHERE id = ${userId} FOR UPDATE
      `;
      devicePolicy = lockedUsers[0]?.devicePolicy || "SINGLE_DEVICE";
      isStaff = isPlatformStaffRole(lockedUsers[0]?.role || "");
    } else {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { id: true, devicePolicy: true, role: true },
      });
      devicePolicy = user?.devicePolicy || "SINGLE_DEVICE";
      isStaff = isPlatformStaffRole(user?.role || "");
    }

    // Query currently active sessions (unrevoked and unexpired)
    const activeSessions = await db.userSession.findMany({
      where: {
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "asc" },
    });

    if (isStaff) {
      // Platform Staff / Founder: Support up to 5 concurrent workstation & browser sessions.
      // Revoke only the oldest session if the 5-session concurrency threshold is exceeded.
      if (activeSessions.length >= 5) {
        const oldestSession = activeSessions[0];
        await db.userSession.update({
          where: { id: oldestSession.id },
          data: {
            revokedAt: now,
            revokeReason: "REPLACED_BY_NEW_LOGIN",
          },
        });
      }
    } else if (devicePolicy === "SINGLE_DEVICE") {
      // Students (Strict SINGLE_DEVICE policy): Revoke all previous active sessions immediately
      if (activeSessions.length > 0) {
        await db.userSession.updateMany({
          where: {
            userId,
            revokedAt: null,
          },
          data: {
            revokedAt: now,
            revokeReason: "REPLACED_BY_NEW_LOGIN",
          },
        });
      }
    } else if (devicePolicy === "TWO_DEVICES") {
      // Students with TWO_DEVICES policy: If user already has 2 or more active sessions, revoke the oldest
      if (activeSessions.length >= 2) {
        const oldestSession = activeSessions[0];
        await db.userSession.update({
          where: { id: oldestSession.id },
          data: {
            revokedAt: now,
            revokeReason: "REPLACED_BY_NEW_LOGIN",
          },
        });
      }
    }

    // Create new session record
    const session = await db.userSession.create({
      data: {
        sessionToken,
        userId,
        browserFamily: metadata.browserFamily,
        osFamily: metadata.osFamily,
        deviceCategory: metadata.deviceCategory,
        countryCode: metadata.countryCode,
        countryName: metadata.countryName,
        city: metadata.city,
        ipAddress: metadata.ipAddress,
        userAgent: metadata.userAgent,
        lastSeenAt: now,
        expiresAt,
      },
    });

    return {
      sessionId: session.id,
      sessionToken: session.sessionToken,
    };
  };

  if (typeof prisma.$transaction === "function") {
    return await prisma.$transaction(async (tx) => runSessionCreation(tx));
  }
  return await runSessionCreation(prisma);
}

/**
 * Validates a session against the database.
 * Detects revocation (SESSION_REVOKED), expiration, or device replacement.
 * Throttles lastSeenAt updates to avoid DB thrashing.
 */
export async function validateServerSession(
  sessionId?: string | null,
  sessionToken?: string | null
): Promise<{
  valid: boolean;
  error?: "SESSION_NOT_FOUND" | "SESSION_REVOKED" | "SESSION_EXPIRED";
  session?: any;
  revokeReason?: string | null;
  newSignInContext?: {
    browserFamily?: string | null;
    osFamily?: string | null;
    countryName?: string | null;
  } | null;
}> {
  if (!sessionId) {
    return { valid: false, error: "SESSION_NOT_FOUND" };
  }

  const session = await prisma.userSession.findUnique({
    where: { id: sessionId },
    include: {
      user: true,
    },
  });

  if (!session) {
    return { valid: false, error: "SESSION_NOT_FOUND" };
  }

  // Verify session token integrity if provided
  if (sessionToken && session.sessionToken !== sessionToken) {
    return { valid: false, error: "SESSION_NOT_FOUND" };
  }

  const now = new Date();

  // Check if session has been revoked
  if (session.revokedAt) {
    let newSignInContext = null;
    if (session.revokeReason === "REPLACED_BY_NEW_LOGIN") {
      // Find the active session that replaced it to show safe context: e.g. "Chrome • Windows • Pakistan"
      const newestSession = await prisma.userSession.findFirst({
        where: {
          userId: session.userId,
          revokedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: "desc" },
        select: {
          browserFamily: true,
          osFamily: true,
          countryName: true,
        },
      });

      if (newestSession) {
        newSignInContext = newestSession;
      }
    }

    return {
      valid: false,
      error: "SESSION_REVOKED",
      revokeReason: session.revokeReason,
      newSignInContext,
      session,
    };
  }

  // Check if session has expired
  if (now > session.expiresAt) {
    return { valid: false, error: "SESSION_EXPIRED", session };
  }

  // Throttled lastSeenAt update (at most once every 5 minutes = 300,000 ms)
  const lastSeenMs = new Date(session.lastSeenAt).getTime();
  if (now.getTime() - lastSeenMs > 5 * 60 * 1000) {
    // Asynchronous non-blocking update
    prisma.userSession
      .update({
        where: { id: session.id },
        data: { lastSeenAt: now },
      })
      .catch(() => {});
  }

  return { valid: true, session };
}

/**
 * Revokes a specific session belonging to a user (IDOR protected).
 */
export async function revokeServerSession(
  userId: string,
  sessionId: string,
  reason = "USER_LOGOUT"
): Promise<boolean> {
  const result = await prisma.userSession.updateMany({
    where: {
      id: sessionId,
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
      revokeReason: reason,
    },
  });

  return result.count > 0;
}

/**
 * Revokes all other active sessions belonging to a user except the current one (IDOR protected).
 */
export async function revokeAllOtherServerSessions(
  userId: string,
  currentSessionId?: string | null
): Promise<number> {
  const where: any = {
    userId,
    revokedAt: null,
  };

  if (currentSessionId) {
    where.id = { not: currentSessionId };
  }

  const result = await prisma.userSession.updateMany({
    where,
    data: {
      revokedAt: new Date(),
      revokeReason: "USER_REVOKED_ALL",
    },
  });

  return result.count;
}
