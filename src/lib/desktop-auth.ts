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

// In-Memory Staging Store for Ephemeral Auth Codes & Device Registry (Zero-Production Disruption)
// Thread-safe within Node.js process; provides instant development/staging verification
const memoryAuthCodes = new Map<string, DesktopAuthCodeRecord>();
const memoryDevices = new Map<string, DesktopDeviceRecord>();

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

  memoryAuthCodes.set(codeHash, record);
  return rawCode;
}

/**
 * Atomically exchanges a desktop authorization code with PKCE verification.
 * Enforces single-use consumption and expiration.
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
  const record = memoryAuthCodes.get(codeHash);

  if (!record) {
    return { success: false, error: "INVALID_OR_USED_AUTHORIZATION_CODE" };
  }

  // Atomically delete authorization code immediately (single-use guarantee)
  memoryAuthCodes.delete(codeHash);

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

  let device = memoryDevices.get(deviceKey);
  if (!device) {
    device = {
      id: `dev_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      userId: user.id,
      clientDeviceId: params.clientDeviceId,
      deviceLabel: params.deviceLabel || record.deviceLabel || "Windows Desktop",
      osVersion: params.osVersion || "Windows",
      appVersion: params.appVersion || "1.0.0",
      ipAddress: params.ipAddress || null,
      status: "ACTIVE",
      refreshTokenHash,
      refreshTokenExpiresAt: refreshExpiresAt,
      lastSeenAt: now,
      createdAt: now,
      revokedAt: null,
      revokedReason: null,
    };
  } else {
    device.status = "ACTIVE";
    device.deviceLabel = params.deviceLabel || device.deviceLabel;
    device.osVersion = params.osVersion || device.osVersion;
    device.appVersion = params.appVersion || device.appVersion;
    device.ipAddress = params.ipAddress || device.ipAddress;
    device.refreshTokenHash = refreshTokenHash;
    device.refreshTokenExpiresAt = refreshExpiresAt;
    device.lastSeenAt = now;
    device.revokedAt = null;
    device.revokedReason = null;
  }
  memoryDevices.set(deviceKey, device);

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

  // Find device matching clientDeviceId and active refresh token hash
  let matchedDevice: DesktopDeviceRecord | null = null;
  for (const dev of memoryDevices.values()) {
    if (dev.clientDeviceId === params.clientDeviceId && dev.refreshTokenHash === tokenHash) {
      matchedDevice = dev;
      break;
    }
  }

  if (!matchedDevice) {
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
    matchedDevice.status = "REVOKED";
    matchedDevice.revokedReason = "STAFF_ELIGIBILITY_LOST";
    matchedDevice.revokedAt = now;
    return { success: false, error: "STAFF_ACCESS_REVOKED" };
  }
  const user = eligibility.user;

  // Refresh Token Rotation: Invalidate previous token, generate new one
  const newRawRefreshToken = `edc_rt_${generateRandomToken(32)}`;
  matchedDevice.refreshTokenHash = hashToken(newRawRefreshToken);
  matchedDevice.refreshTokenExpiresAt = new Date(now.getTime() + DESKTOP_REFRESH_TOKEN_TTL_MS);
  matchedDevice.lastSeenAt = now;
  if (params.ipAddress) matchedDevice.ipAddress = params.ipAddress;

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
 */
export async function revokeDesktopDevice(userId: string, deviceId: string, reason: string = "USER_LOGOUT"): Promise<boolean> {
  const now = new Date();
  for (const dev of memoryDevices.values()) {
    if (dev.userId === userId && (dev.id === deviceId || dev.clientDeviceId === deviceId)) {
      dev.status = "REVOKED";
      dev.refreshTokenHash = null;
      dev.revokedAt = now;
      dev.revokedReason = reason;
      return true;
    }
  }
  return false;
}

/**
 * Retrieves device registration record.
 */
export async function getDesktopDevice(userId: string, clientDeviceId: string): Promise<DesktopDeviceRecord | null> {
  const key = `${userId}:${clientDeviceId}`;
  return memoryDevices.get(key) || null;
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

    if (device && device.status === "REVOKED") {
      return { valid: false, error: "DEVICE_REVOKED" };
    }

    const eligibility = await checkStaffEligibility(userId);
    if (!eligibility.eligible || !eligibility.user) {
      return { valid: false, error: "STAFF_REVOKED" };
    }

    // Verify sessionVersion matches
    if (eligibility.user.sessionVersion !== payload.sessionVersion) {
      return { valid: false, error: "TOKEN_EXPIRED" };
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
    const status = verified.error === "DEVICE_REVOKED" || verified.error === "STAFF_REVOKED" ? 403 : 401;
    return { authorized: false, status, error: verified.error || "UNAUTHORIZED" };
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
