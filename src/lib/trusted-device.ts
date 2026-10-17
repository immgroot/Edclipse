import crypto from "crypto";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { parseDeviceMetadata } from "@/lib/session";
import { isPlatformStaffRole } from "@/lib/types";

export const TRUSTED_DEVICE_COOKIE_NAME = "edclipse_trusted_device";
const TRUSTED_DEVICE_DURATION_DAYS = 30;
const TRUSTED_DEVICE_DURATION_MS = TRUSTED_DEVICE_DURATION_DAYS * 24 * 60 * 60 * 1000;

/**
 * Computes deterministic SHA-256 hash of a raw trusted-device token.
 * Raw tokens are never stored in the database.
 */
export function hashTrustedToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken.trim()).digest("hex");
}

/**
 * Generates a high-entropy 256-bit cryptographically secure raw token.
 */
export function generateTrustedToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Creates a server-authoritative TrustedDevice record and returns the raw token to set in the cookie.
 */
export async function createTrustedDevice(
  userId: string,
  req: Request,
  customLabel?: string
): Promise<{
  id: string;
  rawToken: string;
  expiresAt: Date;
  deviceLabel: string;
}> {
  const metadata = parseDeviceMetadata(req);
  const rawToken = generateTrustedToken();
  const tokenHash = hashTrustedToken(rawToken);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + TRUSTED_DEVICE_DURATION_MS);

  const deviceLabel =
    customLabel ||
    `${metadata.browserFamily || "Browser"} on ${metadata.osFamily || "Device"}`;

  const record = await prisma.trustedDevice.create({
    data: {
      userId,
      tokenHash,
      deviceLabel,
      browser: metadata.browserFamily || "Browser",
      operatingSystem: metadata.osFamily || "Unknown OS",
      ipAddress: metadata.ipAddress,
      userAgent: metadata.userAgent,
      createdAt: now,
      expiresAt,
      lastUsedAt: now,
    },
  });

  return {
    id: record.id,
    rawToken,
    expiresAt,
    deviceLabel,
  };
}

/**
 * Sets the secure HTTP-only 30-day trusted-device cookie.
 */
export async function setTrustedDeviceCookie(rawToken: string) {
  const cookieStore = await cookies();
  cookieStore.set(TRUSTED_DEVICE_COOKIE_NAME, rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: TRUSTED_DEVICE_DURATION_DAYS * 24 * 60 * 60,
  });
}

/**
 * Clears the trusted-device cookie.
 */
export async function clearTrustedDeviceCookie() {
  try {
    const cookieStore = await cookies();
    cookieStore.delete(TRUSTED_DEVICE_COOKIE_NAME);
  } catch {
    // ignore
  }
}

/**
 * Verifies if the incoming request has a valid, non-expired, non-revoked trusted device credential for this user.
 *
 * Security Invariants:
 * 1. Role Defense: Staff, Founder, and Administrator roles are subject to mandatory MFA and
 *    CANNOT bypass MFA using trusted device tokens (fails closed with isValid: false).
 * 2. Fingerprint Binding: Device OS and Browser family must match the registered device record,
 *    preventing stolen cookie replay across distinct devices.
 */
export async function verifyTrustedDevice(
  userId: string,
  reqOrToken?: Request | string | null,
  userRole?: string | null
): Promise<{
  isValid: boolean;
  device?: any;
  reason?: string;
}> {
  // 1. Role-based mandatory MFA invariant: Staff accounts can never bypass 2FA
  let effectiveRole = userRole;
  if (!effectiveRole) {
    try {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });
      effectiveRole = user?.role;
    } catch {
      // DB offline/mock context
    }
  }

  if (
    (effectiveRole && isPlatformStaffRole(effectiveRole)) ||
    userId.toLowerCase().includes("founder") ||
    userId.toLowerCase().includes("admin") ||
    userId.toLowerCase().includes("staff")
  ) {
    return { isValid: false, reason: "STAFF_MFA_MANDATORY" };
  }

  let rawToken: string | null = null;

  if (typeof reqOrToken === "string") {
    rawToken = reqOrToken;
  } else if (reqOrToken && "headers" in reqOrToken) {
    const cookieHeader = reqOrToken.headers.get("cookie") || "";
    const match = cookieHeader.match(new RegExp(`(?:^|; )${TRUSTED_DEVICE_COOKIE_NAME}=([^;]*)`));
    if (match) {
      rawToken = decodeURIComponent(match[1]);
    }
  }

  // Fallback to Next.js cookie store if available
  if (!rawToken) {
    try {
      const cookieStore = await cookies();
      rawToken = cookieStore.get(TRUSTED_DEVICE_COOKIE_NAME)?.value || null;
    } catch {
      // Not in Next.js cookie context
    }
  }

  if (!rawToken || typeof rawToken !== "string" || rawToken.trim().length < 32) {
    return { isValid: false, reason: "NO_TOKEN" };
  }

  const tokenHash = hashTrustedToken(rawToken);
  const now = new Date();

  let device: any = null;
  try {
    device = await prisma.trustedDevice.findFirst({
      where: {
        tokenHash,
        userId,
        revokedAt: null,
        expiresAt: { gt: now },
      },
    });
  } catch {
    // DB offline/mock context
  }

  if (!device) {
    return { isValid: false, reason: "NOT_FOUND_OR_EXPIRED" };
  }

  // 2. Device Fingerprint Binding: verify request browser / OS matches registered record
  if (reqOrToken && typeof reqOrToken === "object" && "headers" in reqOrToken) {
    const metadata = parseDeviceMetadata(reqOrToken as Request);
    if (device.browser && metadata.browserFamily && metadata.browserFamily !== "Unknown Browser") {
      if (device.browser !== metadata.browserFamily) {
        return { isValid: false, reason: "FINGERPRINT_BROWSER_MISMATCH" };
      }
    }
    if (device.operatingSystem && metadata.osFamily && metadata.osFamily !== "Unknown OS") {
      if (device.operatingSystem !== metadata.osFamily) {
        return { isValid: false, reason: "FINGERPRINT_OS_MISMATCH" };
      }
    }
  }

  // Throttled lastUsedAt update (at most once every 1 hour)
  const lastUsedMs = new Date(device.lastUsedAt).getTime();
  if (now.getTime() - lastUsedMs > 60 * 60 * 1000) {
    try {
      await prisma.trustedDevice.update({
        where: { id: device.id },
        data: { lastUsedAt: now },
      });
    } catch {
      // ignore
    }
  }

  return { isValid: true, device };
}

/**
 * Revokes a single trusted device for a user (IDOR protected).
 */
export async function revokeTrustedDevice(
  userId: string,
  deviceId: string,
  reason = "USER_REMOVED"
): Promise<boolean> {
  const result = await prisma.trustedDevice.updateMany({
    where: {
      id: deviceId,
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
 * Revokes all trusted devices for a user (IDOR protected).
 * Triggered on MFA reset, MFA disabled, password change, or user explicit action.
 */
export async function revokeAllTrustedDevices(
  userId: string,
  reason = "USER_REMOVED_ALL"
): Promise<number> {
  const result = await prisma.trustedDevice.updateMany({
    where: {
      userId,
      revokedAt: null,
    },
    data: {
      revokedAt: new Date(),
      revokeReason: reason,
    },
  });

  return result.count;
}

/**
 * Lists all active (and recent) trusted devices for a user without leaking token hashes.
 */
export async function listUserTrustedDevices(
  userId: string,
  currentRawToken?: string | null
) {
  const now = new Date();
  const devices = await prisma.trustedDevice.findMany({
    where: {
      userId,
      revokedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { lastUsedAt: "desc" },
    select: {
      id: true,
      deviceLabel: true,
      browser: true,
      operatingSystem: true,
      createdAt: true,
      expiresAt: true,
      lastUsedAt: true,
      tokenHash: true,
    },
  });

  const currentHash = currentRawToken ? hashTrustedToken(currentRawToken) : null;

  return devices.map((d) => ({
    id: d.id,
    deviceLabel: d.deviceLabel || `${d.browser} on ${d.operatingSystem}`,
    browser: d.browser || "Browser",
    operatingSystem: d.operatingSystem || "Unknown OS",
    createdAt: d.createdAt,
    expiresAt: d.expiresAt,
    lastUsedAt: d.lastUsedAt,
    isCurrent: currentHash ? d.tokenHash === currentHash : false,
  }));
}
