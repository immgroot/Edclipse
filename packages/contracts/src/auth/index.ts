/**
 * Edclipse Contracts — Authentication, Sessions & Identity
 * Canonical contracts shared between Web Application and Desktop Control Center.
 */

export type CanonicalStaffRole =
  | "SUPPORT"
  | "MODERATOR"
  | "HEAD_MODERATOR"
  | "ADMINISTRATOR"
  | "HEAD_ADMINISTRATOR"
  | "CO_FOUNDER"
  | "FOUNDER";

export type PlatformStaffRole =
  | "SUPER_ADMIN"
  | "PLATFORM_ADMIN"
  | "BILLING_ADMIN"
  | "SUPPORT_AGENT"
  | CanonicalStaffRole;

export type UserRole = "STUDENT" | "ADMIN" | PlatformStaffRole;

export type AccountStatus = "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";

export type MembershipType = "NORMAL" | "UNLIMITED";

export interface SessionUser {
  userId: string;
  email?: string | null;
  role: UserRole;
  name?: string | null;
  status?: AccountStatus;
  sessionVersion?: number;
  sessionId?: string | null;
  sessionToken?: string | null;
  mfaVerified?: boolean;
  authTime?: number;
}

export type DesktopAuthState =
  | "SIGNED_OUT"
  | "AUTHORIZING"
  | "AUTHENTICATED"
  | "SESSION_EXPIRED"
  | "DEVICE_REVOKED";

export interface StaffProfile {
  id: string;
  name: string;
  email: string | null;
  role: string;
  branchCode?: string | null;
  isSuperAdmin: boolean;
}

export interface DesktopDeviceInfo {
  id: string;
  label: string;
  status: "ACTIVE" | "REVOKED";
  registeredAt: string;
  lastSeenAt: string;
}

export interface DesktopSession {
  user: StaffProfile;
  device: DesktopDeviceInfo;
  capabilities: Record<string, boolean>;
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // Unix timestamp in ms
  isSimulated?: boolean;
  environment?: "production" | "development";
}

export interface LoopbackCallbackResult {
  port: number;
  code: string;
  state: string;
}

export type AdminPortalKey =
  | "support"
  | "payments"
  | "access-matrix"
  | "health"
  | "audit"
  | "homepage"
  | "storefront";

export interface DesktopSsoTicketPayload {
  ticket: string;
  expiresInSeconds: number;
  expiresAt: string;
  targetPath: string;
  browserUrl: string;
}

export interface SsoRedemptionRequest {
  ticket: string;
  confirmSwitch?: boolean;
}

export interface SsoRedemptionResponse {
  success: boolean;
  destination?: string;
  requiresMfa?: boolean;
  mfaToken?: string;
  requiresConfirmation?: boolean;
  currentUser?: {
    id: string;
    email?: string | null;
    name?: string | null;
    role: string;
  };
  targetUser?: {
    id: string;
    email?: string | null;
    name?: string | null;
    role: string;
  };
  error?: string;
  code?: string;
}
