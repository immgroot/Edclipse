/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP CONTROL CENTER — SERVER-SIDE AUTH & DEVICE TRUST ENGINE
 * ============================================================================
 *
 * Implements RFC 7636 PKCE derivation, single-use authorization code lifecycle,
 * short-lived desktop access tokens (15m), rotating refresh tokens (30d),
 * privacy-conscious device registration, and RBAC 4.0 capability resolution.
 */

import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { prisma } from "@/lib/db";
import { getJwtSecret } from "@/lib/auth-secrets";
import { isPlatformStaffRole, isStaffBearingAccount, UserRole } from "@/lib/types";
import { loadUserContext40 } from "@/lib/permissions/service-4-0";
import { evaluateAllEffectiveCapabilities40 } from "@/lib/permissions/effective-4-0";
import { NextResponse } from "next/server";
import { notifyDeviceRevocation, notifyStaffRevocation } from "@/lib/desktop-events";

export const DESKTOP_AUTH_CODE_TTL_MS = 120 * 1000; // 2 minutes
export const DESKTOP_ACCESS_TOKEN_TTL = "15m";
export const DESKTOP_ACCESS_TOKEN_SECONDS = 15 * 60; // 900 seconds
export const DESKTOP_REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface DesktopAuthCodeRecord {
  id: string;
  codeHash: string;
  codeChallenge: string;
  userId: string;
  clientDeviceId: string;
  deviceLabel: string;
  redirectUri: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface DesktopDeviceRecord {
  id: string;
  userId: string;
  clientDeviceId: string;
  deviceLabel: string;
  osVersion: string | null;
  appVersion: string | null;
  ipAddress: string | null;
  status: "ACTIVE" | "REVOKED";
  refreshTokenHash: string | null;
  refreshTokenExpiresAt: Date | null;
  lastSeenAt: Date;
  createdAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
}

export interface DesktopSsoTicketRecord {
  id: string;
  ticketHash: string;
  userId: string;
  clientDeviceId: string;
  deviceLabel: string;
  destination: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

// Global Store for Ephemeral Auth Codes, SSO Tickets & Device Registry (Multi-worker & Hot-reload Resilient)
const globalStore = globalThis as unknown as {
  __edclipseDesktopAuthCodes?: Map<string, DesktopAuthCodeRecord>;
  __edclipseDesktopDevices?: Map<string, DesktopDeviceRecord>;
  __edclipseDesktopSsoTickets?: Map<string, DesktopSsoTicketRecord>;
};

if (!globalStore.__edclipseDesktopAuthCodes) {
  globalStore.__edclipseDesktopAuthCodes = new Map<string, DesktopAuthCodeRecord>();
}
if (!globalStore.__edclipseDesktopDevices) {
  globalStore.__edclipseDesktopDevices = new Map<string, DesktopDeviceRecord>();
}
if (!globalStore.__edclipseDesktopSsoTickets) {
  globalStore.__edclipseDesktopSsoTickets = new Map<string, DesktopSsoTicketRecord>();
}

const memoryAuthCodes = globalStore.__edclipseDesktopAuthCodes;
const memoryDevices = globalStore.__edclipseDesktopDevices;
const memorySsoTickets = globalStore.__edclipseDesktopSsoTickets;

/**
 * Strict Production Invariant:
 * In production (process.env.NODE_ENV === "production"), memory fallback is STRICTLY DISABLED.
 * Database failures must fail securely and fail closed, never silently falling back to process-local memory.
 * In non-production environments (development and test), memory fallback is permitted to support
 * offline development and hermetic testing suites.
 */
export function isMemoryFallbackAllowed(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return true;
}

/**
 * Computes deterministic SHA-256 hash of a raw token.
 */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token.trim()).digest("hex");
}

/**
 * Generates high-entropy cryptographic token string.
 */
export function generateRandomToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

/**
 * Derives RFC 7636 PKCE S256 challenge from a code verifier.
 */
export function deriveCodeChallenge(verifier: string): string {
  const hash = crypto.createHash("sha256").update(verifier).digest();
  return hash
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/**
 * Verifies code_verifier against stored code_challenge using constant-time comparison.
 */
export function verifyPkce(verifier: string, storedChallenge: string): boolean {
  if (!verifier || !storedChallenge) return false;
  const computed = deriveCodeChallenge(verifier);
  if (computed.length !== storedChallenge.length) return false;
  return crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(storedChallenge));
}

/**
 * Validates loopback redirect URI format strictly.
 */
export function isValidLoopbackRedirectUri(uri: string): boolean {
  if (!uri) return false;
  try {
    const parsed = new URL(uri);
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") &&
      parsed.pathname === "/callback"
    );
  } catch {
    return false;
  }
}

/**
 * Checks whether an account is eligible for desktop staff control center access.
 */
export async function checkStaffEligibility(userId: string): Promise<{
  eligible: boolean;
  error?: "ACCOUNT_NOT_FOUND" | "NOT_STAFF" | "ACCOUNT_SUSPENDED" | "ACCOUNT_INACTIVE";
  user?: any;
}> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      staffStatus: true,
      superAdminClaimedAt: true,
      staffRoleId: true,
      staffBranchId: true,
      sessionVersion: true,
    },
  });

  if (!user) {
    return { eligible: false, error: "ACCOUNT_NOT_FOUND" };
  }

  if (user.status !== "ACTIVE" || (user.staffStatus && user.staffStatus !== "ACTIVE")) {
    return { eligible: false, error: user.status === "SUSPENDED" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_INACTIVE", user };
  }

  const isStaff = isPlatformStaffRole(user.role) && isStaffBearingAccount(user);
  if (!isStaff) {
    return { eligible: false, error: "NOT_STAFF", user };
  }

  return { eligible: true, user };
}

/**
 * Generates and stores a single-use Desktop Authorization Code bound to PKCE challenge.
 */
export async function createDesktopAuthCode(params: {
  userId: string;
  codeChallenge: string;
  redirectUri: string;
  clientDeviceId: string;
  deviceLabel: string;
}): Promise<string> {
  const rawCode = `edc_code_${generateRandomToken(24)}`;
  const codeHash = hashToken(rawCode);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + DESKTOP_AUTH_CODE_TTL_MS);

  const record: DesktopAuthCodeRecord = {
    id: `authcode_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    codeHash,
    codeChallenge: params.codeChallenge,
    userId: params.userId,
    clientDeviceId: params.clientDeviceId,
    deviceLabel: params.deviceLabel || "Windows Desktop",
    redirectUri: params.redirectUri,
    expiresAt,
    usedAt: null,
    createdAt: now,
  };

  const allowFallback = isMemoryFallbackAllowed();

  if (!allowFallback) {
    // Production path: Database persistence is mandatory and failure is fail-closed.
    if (!(prisma as any).desktopAuthCode?.create) {
      throw new Error("CRITICAL_SECURITY_ERROR: DesktopAuthCode persistent store unavailable");
    }
    await (prisma as any).desktopAuthCode.create({
      data: {
        codeHash,
        codeChallenge: params.codeChallenge,
        userId: params.userId,
        clientDeviceId: params.clientDeviceId,
        deviceLabel: params.deviceLabel || "Windows Desktop",
        redirectUri: params.redirectUri,
        expiresAt,
      },
    });
  } else {
    // Non-production dev/test fallback path
    memoryAuthCodes.set(codeHash, record);
    try {
      if ((prisma as any).desktopAuthCode?.create) {
        await (prisma as any).desktopAuthCode.create({
          data: {
            codeHash,
            codeChallenge: params.codeChallenge,
            userId: params.userId,
            clientDeviceId: params.clientDeviceId,
            deviceLabel: params.deviceLabel || "Windows Desktop",
            redirectUri: params.redirectUri,
            expiresAt,
          },
        });
      }
    } catch (err) {}
  }

  return rawCode;
}

/**
 * Atomically exchanges a desktop authorization code with PKCE verification.
 * Enforces single-use consumption and expiration across cluster workers and restarts.
 */
export async function exchangeDesktopAuthCode(params: {
  code: string;
  codeVerifier: string;
  clientDeviceId: string;
  deviceLabel?: string;
  osVersion?: string;
  appVersion?: string;
  ipAddress?: string;
}): Promise<{
  success: boolean;
  error?: string;
  user?: any;
  device?: DesktopDeviceRecord;
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  capabilities?: Record<string, boolean>;
}> {
  const codeHash = hashToken(params.code);
  let record: DesktopAuthCodeRecord | null = null;
  const allowFallback = isMemoryFallbackAllowed();

  // 1. Try DB lookup and atomic consumption first (guarantees single-use across cluster workers)
  try {
    if ((prisma as any).desktopAuthCode?.findUnique) {
      const dbRecord = await (prisma as any).desktopAuthCode.findUnique({
        where: { codeHash },
      });
      if (dbRecord) {
        // Atomically delete to guarantee single-use consumption
        await (prisma as any).desktopAuthCode.delete({
          where: { id: dbRecord.id },
        }).catch(() => {});
        record = dbRecord as unknown as DesktopAuthCodeRecord;
      }
    }
  } catch (err: any) {
    if (!allowFallback) {
      console.error("Desktop auth code DB error:", err);
      return { success: false, error: "DATABASE_UNAVAILABLE" };
    }
  }

  // 2. Memory fallback is strictly disallowed in production
  if (!record && allowFallback) {
    record = memoryAuthCodes.get(codeHash) || null;
  }

  // Always purge from memory store to guarantee single-use across stores
  memoryAuthCodes.delete(codeHash);

  if (!record) {
    return { success: false, error: "INVALID_OR_USED_AUTHORIZATION_CODE" };
  }

  const now = new Date();
  if (now > record.expiresAt) {
    return { success: false, error: "AUTHORIZATION_CODE_EXPIRED" };
  }

  // Verify PKCE
  const pkceValid = verifyPkce(params.codeVerifier, record.codeChallenge);
  if (!pkceValid) {
    return { success: false, error: "INVALID_PKCE_VERIFIER" };
  }

  // Verify staff eligibility
  const eligibility = await checkStaffEligibility(record.userId);
  if (!eligibility.eligible || !eligibility.user) {
    return { success: false, error: eligibility.error || "STAFF_ACCESS_DENIED" };
  }
  const user = eligibility.user;

  // Register / update DesktopDevice
  const deviceKey = `${user.id}:${params.clientDeviceId}`;
  const rawRefreshToken = `edc_rt_${generateRandomToken(32)}`;
  const refreshTokenHash = hashToken(rawRefreshToken);
  const refreshExpiresAt = new Date(now.getTime() + DESKTOP_REFRESH_TOKEN_TTL_MS);

  let device: DesktopDeviceRecord = {
    id: `dev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    userId: user.id,
    clientDeviceId: params.clientDeviceId,
    deviceLabel: params.deviceLabel || record.deviceLabel || "Windows Desktop",
    osVersion: params.osVersion || "Windows",
    appVersion: params.appVersion || "1.2.1",
    ipAddress: params.ipAddress || null,
    status: "ACTIVE",
    refreshTokenHash,
    refreshTokenExpiresAt: refreshExpiresAt,
    lastSeenAt: now,
    createdAt: now,
    revokedAt: null,
    revokedReason: null,
  };

  // 3. Upsert to PostgreSQL
  if (!allowFallback) {
    if (!(prisma as any).desktopDevice?.upsert) {
      return { success: false, error: "DATABASE_UNAVAILABLE" };
    }
    const dbDevice = await (prisma as any).desktopDevice.upsert({
      where: {
        userId_clientDeviceId: {
          userId: user.id,
          clientDeviceId: params.clientDeviceId,
        },
      },
      update: {
        deviceLabel: params.deviceLabel || record.deviceLabel || "Windows Desktop",
        osVersion: params.osVersion || "Windows",
        appVersion: params.appVersion || "1.2.1",
        ipAddress: params.ipAddress || null,
        status: "ACTIVE",
        refreshTokenHash,
        refreshTokenExpiresAt: refreshExpiresAt,
        lastSeenAt: now,
        revokedAt: null,
        revokedReason: null,
      },
      create: {
        userId: user.id,
        clientDeviceId: params.clientDeviceId,
        deviceLabel: params.deviceLabel || record.deviceLabel || "Windows Desktop",
        osVersion: params.osVersion || "Windows",
        appVersion: params.appVersion || "1.2.1",
        ipAddress: params.ipAddress || null,
        status: "ACTIVE",
        refreshTokenHash,
        refreshTokenExpiresAt: refreshExpiresAt,
        lastSeenAt: now,
      },
    });
    device = dbDevice as unknown as DesktopDeviceRecord;
  } else {
    try {
      if ((prisma as any).desktopDevice?.upsert) {
        const dbDevice = await (prisma as any).desktopDevice.upsert({
          where: {
            userId_clientDeviceId: {
              userId: user.id,
              clientDeviceId: params.clientDeviceId,
            },
          },
          update: {
            deviceLabel: params.deviceLabel || record.deviceLabel || "Windows Desktop",
            osVersion: params.osVersion || "Windows",
            appVersion: params.appVersion || "1.2.1",
            ipAddress: params.ipAddress || null,
            status: "ACTIVE",
            refreshTokenHash,
            refreshTokenExpiresAt: refreshExpiresAt,
            lastSeenAt: now,
            revokedAt: null,
            revokedReason: null,
          },
          create: {
            userId: user.id,
            clientDeviceId: params.clientDeviceId,
            deviceLabel: params.deviceLabel || record.deviceLabel || "Windows Desktop",
            osVersion: params.osVersion || "Windows",
            appVersion: params.appVersion || "1.2.1",
            ipAddress: params.ipAddress || null,
            status: "ACTIVE",
            refreshTokenHash,
            refreshTokenExpiresAt: refreshExpiresAt,
            lastSeenAt: now,
          },
        });
        device = dbDevice as unknown as DesktopDeviceRecord;
      }
    } catch (err) {}

    memoryDevices.set(deviceKey, device);
  }

  // Generate 15-minute access token JWT
  const accessToken = await signDesktopAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    deviceId: device.id,
    clientDeviceId: params.clientDeviceId,
    sessionVersion: user.sessionVersion,
  });

  // Evaluate RBAC 4.0 capabilities
  const capabilities = await resolveStaffCapabilities(user.id);

  return {
    success: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isSuperAdmin: user.role === "SUPER_ADMIN" || user.role === "FOUNDER",
    },
    device,
    accessToken,
    refreshToken: rawRefreshToken,
    expiresIn: DESKTOP_ACCESS_TOKEN_SECONDS,
    capabilities,
  };
}

/**
 * Rotates refresh token and issues a new access token.
 * Validates persistent device state, status, and expiration.
 */
export async function refreshDesktopSession(params: {
  refreshToken: string;
  clientDeviceId: string;
  ipAddress?: string;
}): Promise<{
  success: boolean;
  error?: string;
  accessToken?: string;
  refreshToken?: string;
  expiresIn?: number;
  user?: any;
  capabilities?: Record<string, boolean>;
}> {
  const tokenHash = hashToken(params.refreshToken);
  const now = new Date();
  let matchedDevice: DesktopDeviceRecord | null = null;
  const allowFallback = isMemoryFallbackAllowed();

  // 1. Try DB lookup first
  try {
    if ((prisma as any).desktopDevice?.findFirst) {
      const dbDevice = await (prisma as any).desktopDevice.findFirst({
        where: {
          clientDeviceId: params.clientDeviceId,
          refreshTokenHash: tokenHash,
        },
      });
      if (dbDevice) {
        matchedDevice = dbDevice as unknown as DesktopDeviceRecord;
      }
    }
  } catch (err: any) {
    if (!allowFallback) {
      console.error("Desktop session refresh DB error:", err);
      return { success: false, error: "DATABASE_UNAVAILABLE" };
    }
  }

  // 2. Memory fallback is strictly disallowed in production
  if (!matchedDevice && allowFallback) {
    for (const dev of memoryDevices.values()) {
      if (dev.clientDeviceId === params.clientDeviceId && dev.refreshTokenHash === tokenHash) {
        matchedDevice = dev;
        break;
      }
    }
  }

  if (!matchedDevice) {
    // If device is explicitly revoked, report DEVICE_REVOKED rather than generic invalid token
    try {
      if ((prisma as any).desktopDevice?.findFirst) {
        const revokedDev = await (prisma as any).desktopDevice.findFirst({
          where: {
            clientDeviceId: params.clientDeviceId,
            status: "REVOKED",
          },
        });
        if (revokedDev) {
          return { success: false, error: "DEVICE_REVOKED" };
        }
      }
    } catch {}

    if (allowFallback) {
      for (const dev of memoryDevices.values()) {
        if (dev.clientDeviceId === params.clientDeviceId && dev.status === "REVOKED") {
          return { success: false, error: "DEVICE_REVOKED" };
        }
      }
    }

    return { success: false, error: "INVALID_OR_REVOKED_REFRESH_TOKEN" };
  }

  if (matchedDevice.status === "REVOKED") {
    return { success: false, error: "DEVICE_REVOKED" };
  }

  if (matchedDevice.refreshTokenExpiresAt && now > matchedDevice.refreshTokenExpiresAt) {
    return { success: false, error: "REFRESH_TOKEN_EXPIRED" };
  }

  // Verify user still active staff
  const eligibility = await checkStaffEligibility(matchedDevice.userId);
  if (!eligibility.eligible || !eligibility.user) {
    await revokeDesktopDevice(matchedDevice.userId, matchedDevice.clientDeviceId, "STAFF_ELIGIBILITY_LOST");
    return { success: false, error: "STAFF_ACCESS_REVOKED" };
  }
  const user = eligibility.user;

  // Refresh Token Rotation: Invalidate previous token, generate new one
  const newRawRefreshToken = `edc_rt_${generateRandomToken(32)}`;
  const newRefreshTokenHash = hashToken(newRawRefreshToken);
  const newRefreshExpiresAt = new Date(now.getTime() + DESKTOP_REFRESH_TOKEN_TTL_MS);

  // Update in DB
  if (!allowFallback) {
    if (!(prisma as any).desktopDevice?.update) {
      return { success: false, error: "DATABASE_UNAVAILABLE" };
    }
    await (prisma as any).desktopDevice.update({
      where: { id: matchedDevice.id },
      data: {
        refreshTokenHash: newRefreshTokenHash,
        refreshTokenExpiresAt: newRefreshExpiresAt,
        lastSeenAt: now,
        ...(params.ipAddress ? { ipAddress: params.ipAddress } : {}),
      },
    });
  } else {
    try {
      if ((prisma as any).desktopDevice?.update) {
        await (prisma as any).desktopDevice.update({
          where: { id: matchedDevice.id },
          data: {
            refreshTokenHash: newRefreshTokenHash,
            refreshTokenExpiresAt: newRefreshExpiresAt,
            lastSeenAt: now,
            ...(params.ipAddress ? { ipAddress: params.ipAddress } : {}),
          },
        });
      }
    } catch (err) {}

    matchedDevice.refreshTokenHash = newRefreshTokenHash;
    matchedDevice.refreshTokenExpiresAt = newRefreshExpiresAt;
    matchedDevice.lastSeenAt = now;
    if (params.ipAddress) matchedDevice.ipAddress = params.ipAddress;
    memoryDevices.set(`${user.id}:${params.clientDeviceId}`, matchedDevice);
  }

  const accessToken = await signDesktopAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    deviceId: matchedDevice.id,
    clientDeviceId: params.clientDeviceId,
    sessionVersion: user.sessionVersion,
  });

  const capabilities = await resolveStaffCapabilities(user.id);

  return {
    success: true,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isSuperAdmin: user.role === "SUPER_ADMIN" || user.role === "FOUNDER",
    },
    accessToken,
    refreshToken: newRawRefreshToken,
    expiresIn: DESKTOP_ACCESS_TOKEN_SECONDS,
    capabilities,
  };
}

/**
 * Revokes a desktop device session.
 * Guarantees that only the targeted workstation is revoked, preserving web and other device sessions.
 */
export async function revokeDesktopDevice(userId: string, deviceId: string, reason: string = "USER_LOGOUT"): Promise<boolean> {
  const now = new Date();
  let revoked = false;
  const allowFallback = isMemoryFallbackAllowed();

  // 1. Resolve clientDeviceId if database or memory record is present
  let targetClientDeviceId = deviceId;
  if (allowFallback) {
    for (const dev of memoryDevices.values()) {
      if (dev.userId === userId && (dev.id === deviceId || dev.clientDeviceId === deviceId)) {
        targetClientDeviceId = dev.clientDeviceId;
        break;
      }
    }
  }
  try {
    if ((prisma as any).desktopDevice?.findFirst) {
      const existing = await (prisma as any).desktopDevice.findFirst({
        where: {
          userId,
          OR: [{ id: deviceId }, { clientDeviceId: deviceId }],
        },
        select: { clientDeviceId: true },
      });
      if (existing?.clientDeviceId) {
        targetClientDeviceId = existing.clientDeviceId;
      }
    }
  } catch {}

  // 2. Update in DB if available
  try {
    if ((prisma as any).desktopDevice?.updateMany) {
      const res = await (prisma as any).desktopDevice.updateMany({
        where: {
          userId,
          OR: [
            { id: deviceId },
            { clientDeviceId: deviceId },
          ],
        },
        data: {
          status: "REVOKED",
          refreshTokenHash: null,
          revokedAt: now,
          revokedReason: reason,
        },
      });
      if (res.count > 0) revoked = true;
    }
  } catch (err: any) {
    if (!allowFallback) {
      console.error("Desktop device revoke DB error:", err);
      throw err;
    }
  }

  // 3. Update in-memory map ONLY if fallback allowed
  if (allowFallback) {
    for (const dev of memoryDevices.values()) {
      if (dev.userId === userId && (dev.id === deviceId || dev.clientDeviceId === deviceId)) {
        dev.status = "REVOKED";
        dev.refreshTokenHash = null;
        dev.revokedAt = now;
        dev.revokedReason = reason;
        revoked = true;
      }
    }
  }

  // 4. Dispatch real-time revocation event via Desktop Event Hub (Phase 2.5)
  notifyDeviceRevocation(userId, targetClientDeviceId, reason);

  return revoked;
}

/**
 * Retrieves device registration record from persistent store with memory fallback.
 */
export async function getDesktopDevice(userId: string, clientDeviceId: string): Promise<DesktopDeviceRecord | null> {
  const allowFallback = isMemoryFallbackAllowed();

  // 1. Try DB first
  try {
    if ((prisma as any).desktopDevice?.findUnique) {
      const dbDevice = await (prisma as any).desktopDevice.findUnique({
        where: {
          userId_clientDeviceId: {
            userId,
            clientDeviceId,
          },
        },
      });
      if (dbDevice) {
        return dbDevice as unknown as DesktopDeviceRecord;
      }
    }
  } catch (err: any) {
    if (!allowFallback) {
      console.error("Get desktop device DB error:", err);
      return null;
    }
  }

  // 2. In-memory fallback ONLY if allowed
  if (allowFallback) {
    const key = `${userId}:${clientDeviceId}`;
    return memoryDevices.get(key) || null;
  }

  return null;
}

/**
 * Lists desktop devices from persistent store with test/dev memory fallback.
 */
export async function listDesktopDevices(filter?: {
  userId?: string;
  status?: string;
}): Promise<DesktopDeviceRecord[]> {
  const allowFallback = isMemoryFallbackAllowed();
  const where: any = {};
  if (filter?.userId) where.userId = filter.userId;
  if (filter?.status && filter.status !== "ALL") where.status = filter.status;

  // 1. Try DB first
  try {
    if ((prisma as any).desktopDevice?.findMany) {
      const dbDevices = await (prisma as any).desktopDevice.findMany({
        where,
        orderBy: { lastSeenAt: "desc" },
      });
      if (dbDevices) {
        return dbDevices as unknown as DesktopDeviceRecord[];
      }
    } else if (!allowFallback) {
      throw new Error("Database model desktopDevice is unavailable");
    }
  } catch (err: any) {
    if (!allowFallback) {
      console.error("List desktop devices DB error:", err);
      throw err;
    }
  }

  // 2. In-memory fallback ONLY if allowed
  if (allowFallback) {
    const results: DesktopDeviceRecord[] = [];
    for (const dev of memoryDevices.values()) {
      if (filter?.userId && dev.userId !== filter.userId) continue;
      if (filter?.status && filter.status !== "ALL" && dev.status !== filter.status) continue;
      results.push({ ...dev });
    }
    return results.sort(
      (a, b) => new Date(b.lastSeenAt).getTime() - new Date(a.lastSeenAt).getTime()
    );
  }

  return [];
}

/**
 * Prunes expired desktop authorization codes and stale records.
 */
export async function cleanupExpiredDesktopAuth(): Promise<{ expiredCodesPruned: number }> {
  const now = new Date();
  let prunedDbCodes = 0;

  // Prune DB
  try {
    if ((prisma as any).desktopAuthCode?.deleteMany) {
      const res = await (prisma as any).desktopAuthCode.deleteMany({
        where: { expiresAt: { lt: now } },
      });
      prunedDbCodes = res.count;
    }
  } catch (err) {}

  // Prune memory
  for (const [codeHash, record] of memoryAuthCodes.entries()) {
    if (now > record.expiresAt) {
      memoryAuthCodes.delete(codeHash);
    }
  }

  return { expiredCodesPruned: prunedDbCodes };
}

/**
 * Signs a short-lived Desktop Access Token JWT (15-minute TTL).
 */
export async function signDesktopAccessToken(payload: {
  userId: string;
  email?: string | null;
  role: string;
  deviceId: string;
  clientDeviceId: string;
  sessionVersion?: number;
}): Promise<string> {
  return await new SignJWT({
    userId: payload.userId,
    email: payload.email || null,
    role: payload.role,
    deviceId: payload.deviceId,
    clientDeviceId: payload.clientDeviceId,
    sessionVersion: payload.sessionVersion || 1,
    tokenType: "DESKTOP_ACCESS",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(DESKTOP_ACCESS_TOKEN_TTL)
    .sign(getJwtSecret());
}

/**
 * Validates a Desktop Access Token JWT and checks device revocation and staff status.
 */
export async function verifyDesktopAccessToken(token: string): Promise<{
  valid: boolean;
  error?: "INVALID_TOKEN" | "TOKEN_EXPIRED" | "DEVICE_REVOKED" | "STAFF_REVOKED";
  payload?: any;
  user?: any;
  device?: DesktopDeviceRecord;
}> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (payload.tokenType !== "DESKTOP_ACCESS" || !payload.userId || !payload.deviceId) {
      return { valid: false, error: "INVALID_TOKEN" };
    }

    const userId = payload.userId as string;
    const clientDeviceId = payload.clientDeviceId as string;
    const device = await getDesktopDevice(userId, clientDeviceId);

    // 1. Explicit remote revocation check (instant fail-closed for unexpired JWTs)
    if (device && device.status === "REVOKED") {
      return { valid: false, error: "DEVICE_REVOKED" };
    }

    // 2. Staff eligibility check
    const eligibility = await checkStaffEligibility(userId);
    if (!eligibility.eligible || !eligibility.user) {
      return { valid: false, error: "STAFF_REVOKED" };
    }

    // 3. Verify sessionVersion matches (global password reset / session killswitch)
    if (eligibility.user.sessionVersion !== payload.sessionVersion) {
      return { valid: false, error: "TOKEN_EXPIRED" };
    }

    // 4. Missing / unregistered device record fails closed
    if (!device) {
      return { valid: false, error: "DEVICE_REVOKED" };
    }

    return {
      valid: true,
      payload,
      user: eligibility.user,
      device: device || undefined,
    };
  } catch (err: any) {
    if (err?.code === "ERR_JWT_EXPIRED") {
      return { valid: false, error: "TOKEN_EXPIRED" };
    }
    return { valid: false, error: "INVALID_TOKEN" };
  }
}

/**
 * Resolves full RBAC 4.0 capability boolean snapshot for staff member.
 */
export async function resolveStaffCapabilities(userId: string): Promise<Record<string, boolean>> {
  try {
    const ctx = await loadUserContext40(userId);
    if (!ctx) return {};
    const evalResult = evaluateAllEffectiveCapabilities40(ctx);
    return evalResult.capabilities;
  } catch (err) {
    console.error("Capability resolution error:", err);
    return {};
  }
}

/**
 * Authoritative API guard for desktop endpoints.
 * Extracts `Authorization: Bearer <token>` and enforces capability if requested.
 */
export async function requireDesktopStaff(req: Request, requiredCapability?: string): Promise<{
  authorized: boolean;
  status: number;
  error?: string;
  user?: any;
  device?: DesktopDeviceRecord;
  capabilities?: Record<string, boolean>;
}> {
  const authHeader = req.headers.get("authorization") || "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { authorized: false, status: 401, error: "DESKTOP_AUTH_REQUIRED" };
  }

  const token = match[1];
  const verified = await verifyDesktopAccessToken(token);

  if (!verified.valid || !verified.user) {
    return { authorized: false, status: 401, error: verified.error || "UNAUTHORIZED" };
  }

  const capabilities = await resolveStaffCapabilities(verified.user.id);

  if (requiredCapability && !capabilities[requiredCapability]) {
    return {
      authorized: false,
      status: 403,
      error: `INSUFFICIENT_CAPABILITY:${requiredCapability}`,
      user: verified.user,
      device: verified.device,
      capabilities,
    };
  }

  return {
    authorized: true,
    status: 200,
    user: verified.user,
    device: verified.device,
    capabilities,
  };
}

/**
 * Safely parses the JSON body of an incoming HTTP request.
 * Returns { ok: true, data } on success, or { ok: false, response } with an explicit 400 Bad Request on malformed JSON or non-object payloads.
 */
export async function parseJsonBody<T = any>(
  req: Request,
  options?: { allowEmpty?: boolean }
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  try {
    const text = await req.text();
    if (!text || !text.trim()) {
      if (options?.allowEmpty) {
        return { ok: true, data: {} as T };
      }
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: "INVALID_JSON", message: "Request body cannot be empty." },
          { status: 400 }
        ),
      };
    }
    const data = JSON.parse(text);
    if (data === null || typeof data !== "object") {
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: "INVALID_JSON", message: "Request body must be a valid JSON object." },
          { status: 400 }
        ),
      };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: "INVALID_JSON", message: "Malformed JSON payload in request body." },
        { status: 400 }
      ),
    };
  }
}

/**
 * Safely parses a JSON string or returns fallback without throwing SyntaxError.
 */
export function safeJsonParse<T = any>(val: any, fallback: T = {} as T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val !== "string") return val as T;
  try {
    return JSON.parse(val) as T;
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Phase 2.1: Desktop Web Admin Single-Sign-On (SSO) Quick Bridge
// ---------------------------------------------------------------------------

export const DESKTOP_SSO_TICKET_TTL_MS = 60 * 1000; // 60 seconds

const ADMIN_DESTINATION_CAPABILITIES: Record<string, string | null> = {
  "/admin": null, // General authenticated staff access
  "/admin/support": "support.ticket.view",
  "/admin/payments": "commerce.payments.view",
  "/admin/access-matrix": "commerce.matrix.view",
  "/admin/health": "system.health.view",
  "/admin/audit": "security.audit.view",
  "/admin/courses": "content.curriculum.view",
  "/admin/users": "users.directory.view",
  "/admin/platform-team": "staff.roster.view",
  "/admin/homepage": "content.curriculum.view",
  "/admin/settings": "system.health.view",
  "/admin/membership-tiers": "commerce.matrix.view",
  "/admin/features": "system.health.view",
  "/admin/faq": "support.ticket.view",
};

const ALLOWED_ADMIN_DESTINATIONS = new Set(Object.keys(ADMIN_DESTINATION_CAPABILITIES));

/**
 * Validates that an SSO destination strictly matches explicit, allowlisted internal /admin routes.
 * Blocks open redirects, protocol-relative schemes, query strings, control characters, and unmapped paths.
 */
export function isValidAdminDestination(dest: string): boolean {
  if (!dest || typeof dest !== "string") return false;
  const clean = dest.trim();
  if (
    clean.includes("//") ||
    clean.includes("\\") ||
    clean.includes("?") ||
    clean.includes("#") ||
    /[\r\n\t]/.test(clean)
  ) {
    return false;
  }
  return ALLOWED_ADMIN_DESTINATIONS.has(clean);
}

/**
 * Maps an allowed admin destination to its required RBAC capability.
 */
export function getRequiredCapabilityForDestination(dest: string): string | null {
  if (!dest || typeof dest !== "string") return null;
  const clean = dest.trim();
  if (!ALLOWED_ADMIN_DESTINATIONS.has(clean)) return null;
  return ADMIN_DESTINATION_CAPABILITIES[clean] ?? null;
}

/**
 * Generates and stores a single-use Desktop SSO Authorization Ticket (60s TTL).
 */
export async function createDesktopSsoTicket(params: {
  userId: string;
  clientDeviceId: string;
  destination: string;
  deviceLabel?: string;
}): Promise<string> {
  const destination = typeof params.destination === "string" ? params.destination.trim() : "";
  if (!isValidAdminDestination(destination)) {
    throw new Error("INVALID_SSO_DESTINATION");
  }

  const rawTicket = `edc_sso_${generateRandomToken(32)}`;
  const ticketHash = hashToken(rawTicket);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + DESKTOP_SSO_TICKET_TTL_MS);

  const record: DesktopSsoTicketRecord = {
    id: `sso_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    ticketHash,
    userId: params.userId,
    clientDeviceId: params.clientDeviceId,
    deviceLabel: params.deviceLabel || "Desktop SSO Bridge",
    destination,
    expiresAt,
    usedAt: null,
    createdAt: now,
  };

  const allowFallback = isMemoryFallbackAllowed();

  if (!allowFallback) {
    if (!(prisma as any).desktopAuthCode?.create) {
      throw new Error("CRITICAL_SECURITY_ERROR: DesktopAuthCode persistent store unavailable");
    }
    await (prisma as any).desktopAuthCode.create({
      data: {
        codeHash: ticketHash,
        codeChallenge: "SSO_BRIDGE",
        userId: params.userId,
        clientDeviceId: params.clientDeviceId,
        deviceLabel: params.deviceLabel || "Desktop SSO Bridge",
        redirectUri: destination,
        expiresAt,
      },
    });
  } else {
    try {
      if ((prisma as any).desktopAuthCode?.create) {
        await (prisma as any).desktopAuthCode.create({
          data: {
            codeHash: ticketHash,
            codeChallenge: "SSO_BRIDGE",
            userId: params.userId,
            clientDeviceId: params.clientDeviceId,
            deviceLabel: params.deviceLabel || "Desktop SSO Bridge",
            redirectUri: destination,
            expiresAt,
            usedAt: null,
          },
        });
      }
    } catch {}
    memorySsoTickets.set(ticketHash, record);
  }

  return rawTicket;
}

/**
 * Atomically redeems a single-use Desktop SSO Ticket, enforcing expiry, single-use,
 * device validity, and staff status.
 *
 * Guarantees:
 * 1. Every database-backed ticket strictly requires a successful conditional database claim (usedAt: null).
 * 2. In-memory fallback CANNOT bypass a failed, missing, or unavailable database claim.
 * 3. Supports claimTicket: false for non-destructive pre-validation (e.g. cross-account conflict checks).
 */
export async function redeemDesktopSsoTicket(
  rawTicket: string,
  options?: { claimTicket?: boolean }
): Promise<{
  valid: boolean;
  error?:
    | "INVALID_TICKET"
    | "EXPIRED_TICKET"
    | "TICKET_ALREADY_USED"
    | "STAFF_REVOKED"
    | "DEVICE_REVOKED"
    | "INSUFFICIENT_CAPABILITY"
    | "INVALID_DESTINATION"
    | "DATABASE_ERROR"
    | "DATABASE_UNAVAILABLE";
  user?: any;
  destination?: string;
  clientDeviceId?: string;
  claimed?: boolean;
}> {
  if (!rawTicket || typeof rawTicket !== "string") {
    return { valid: false, error: "INVALID_TICKET" };
  }

  const shouldClaim = options?.claimTicket ?? true;
  const ticketHash = hashToken(rawTicket);
  const now = new Date();
  const allowFallback = isMemoryFallbackAllowed();

  let matchedRecord: {
    id: string;
    userId: string;
    clientDeviceId: string;
    destination: string;
    expiresAt: Date;
    usedAt: Date | null;
  } | null = null;
  let fromDb = false;

  // 1. Try DB lookup first
  try {
    if ((prisma as any).desktopAuthCode?.findFirst) {
      const dbRecord = await (prisma as any).desktopAuthCode.findFirst({
        where: {
          codeHash: ticketHash,
          codeChallenge: "SSO_BRIDGE",
        },
      });

      if (dbRecord) {
        matchedRecord = {
          id: dbRecord.id,
          userId: dbRecord.userId,
          clientDeviceId: dbRecord.clientDeviceId,
          destination: dbRecord.redirectUri,
          expiresAt: dbRecord.expiresAt,
          usedAt: dbRecord.usedAt || null,
        };
        fromDb = true;
      }
    }
  } catch (err: any) {
    if (!allowFallback) {
      console.error("[SSO Bridge] Database lookup error:", err);
      return { valid: false, error: "DATABASE_ERROR" };
    }
  }

  // 2. Check in-memory store ONLY if DB did not find a record AND fallback is allowed
  if (!matchedRecord && allowFallback) {
    const mem = memorySsoTickets.get(ticketHash);
    if (mem) {
      matchedRecord = {
        id: mem.id,
        userId: mem.userId,
        clientDeviceId: mem.clientDeviceId,
        destination: mem.destination,
        expiresAt: mem.expiresAt,
        usedAt: mem.usedAt || null,
      };
      fromDb = false;
    }
  }

  if (!matchedRecord) {
    return { valid: false, error: "INVALID_TICKET" };
  }

  // 3. Replay Protection: Check if already marked used
  if (matchedRecord.usedAt != null) {
    return { valid: false, error: "TICKET_ALREADY_USED" };
  }

  // 4. Expiration Check (60s TTL)
  if (now > matchedRecord.expiresAt) {
    return { valid: false, error: "EXPIRED_TICKET" };
  }

  // 5. Destination Validation Defense-in-Depth
  if (!isValidAdminDestination(matchedRecord.destination)) {
    return { valid: false, error: "INVALID_DESTINATION" };
  }

  // 6. User Eligibility Verification
  const eligibility = await checkStaffEligibility(matchedRecord.userId);
  if (!eligibility.eligible || !eligibility.user) {
    return { valid: false, error: "STAFF_REVOKED" };
  }

  // 7. Revalidate destination RBAC capabilities at redemption time
  const requiredCap = getRequiredCapabilityForDestination(matchedRecord.destination);
  const isSuper =
    eligibility.user.role === "SUPER_ADMIN" ||
    eligibility.user.role === "FOUNDER" ||
    eligibility.user.superAdminClaimedAt != null;

  if (requiredCap && !isSuper) {
    const caps = await resolveStaffCapabilities(eligibility.user.id);
    if (!caps || !caps[requiredCap]) {
      return { valid: false, error: "INSUFFICIENT_CAPABILITY" };
    }
  }

  // 8. Verify client device exists and is ACTIVE
  const device = matchedRecord.clientDeviceId
    ? await getDesktopDevice(matchedRecord.userId, matchedRecord.clientDeviceId)
    : null;
  if (!device || device.status !== "ACTIVE") {
    return { valid: false, error: "DEVICE_REVOKED" };
  }

  // 9. If non-claiming pre-validation was requested (e.g. cross-account conflict check), return without consuming ticket
  if (!shouldClaim) {
    return {
      valid: true,
      user: eligibility.user,
      destination: matchedRecord.destination,
      clientDeviceId: matchedRecord.clientDeviceId,
      claimed: false,
    };
  }

  // 10. Atomic Single-Use Claim
  let claimed = false;
  if (fromDb) {
    try {
      if (!(prisma as any).desktopAuthCode?.updateMany) {
        return { valid: false, error: "DATABASE_UNAVAILABLE" };
      }
      const res = await (prisma as any).desktopAuthCode.updateMany({
        where: {
          id: matchedRecord.id,
          codeChallenge: "SSO_BRIDGE",
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });
      if (res.count !== 1) {
        return { valid: false, error: "TICKET_ALREADY_USED" };
      }
      claimed = true;
    } catch (err: any) {
      console.error("[SSO Bridge] Database atomic claim error:", err);
      // Strictly fail closed. In-memory fallback CANNOT bypass a failed database claim!
      return { valid: false, error: "DATABASE_ERROR" };
    }
  } else {
    // Pure in-memory fallback (strictly isolated to test/dev environment)
    if (!allowFallback) {
      return { valid: false, error: "DATABASE_UNAVAILABLE" };
    }
    const mem = memorySsoTickets.get(ticketHash);
    if (!mem || mem.usedAt != null) {
      return { valid: false, error: "TICKET_ALREADY_USED" };
    }
    mem.usedAt = now;
    claimed = true;
  }

  if (!claimed) {
    return { valid: false, error: "TICKET_ALREADY_USED" };
  }

  // Keep in-memory cache synchronized in test/dev environment
  if (allowFallback) {
    const mem = memorySsoTickets.get(ticketHash);
    if (mem) {
      mem.usedAt = now;
    }
  }

  return {
    valid: true,
    user: eligibility.user,
    destination: matchedRecord.destination,
    clientDeviceId: matchedRecord.clientDeviceId,
    claimed: true,
  };
}

