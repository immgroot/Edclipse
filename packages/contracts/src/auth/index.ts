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

export type AccountStatus = "UNVERIFIED" | "PENDING" | "ACTIVE" | "SUSPENDED" | "REJECTED";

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

/**
 * Account summary model used in cross-account conflict detection during SSO redemption.
 */
export interface SsoAccountInfo {
  userId: string;
  email?: string | null;
  name?: string | null;
  role: string;
}

export interface DesktopSsoTicketPayload {
  ticket: string;
  expiresInSeconds: number;
  expiresAt: string;
  targetPath: string;
  browserUrl: string;
}

/**
 * Request payload submitted by the browser client to redeem a Desktop SSO ticket.
 * POST /api/auth/sso
 */
export interface SsoRedemptionRequest {
  ticket: string;
  confirmSwitch?: boolean;
}

/**
 * Complete, authoritative response structure for POST /api/auth/sso.
 * Reflects all runtime outcomes from Phase 2.1:
 * 1. Direct session establishment (success: true, destination, mfaVerified)
 * 2. Cross-account switch confirmation (success: false, requiresConfirmation: true, currentAccount, incomingAccount, destination)
 * 3. MFA challenge required (success: true, requiresMfa: true, mfaToken, methods, preferredMethod, maskedEmail, destination)
 * 4. Mandatory MFA setup required (success: true, requiresMfaSetup: true, setupToken, redirectTo, destination)
 * 5. Error conditions (success: false, error, message)
 */
export interface SsoRedemptionResponse {
  success: boolean;
  destination?: string;
  mfaVerified?: boolean;

  // Cross-account conflict fields
  requiresConfirmation?: boolean;
  currentAccount?: SsoAccountInfo;
  incomingAccount?: SsoAccountInfo;

  // MFA verification challenge fields
  requiresMfa?: boolean;
  mfaToken?: string;
  methods?: string[];
  preferredMethod?: string;
  maskedEmail?: string;

  // Mandatory MFA setup fields
  requiresMfaSetup?: boolean;
  setupToken?: string;
  redirectTo?: string;

  // Status & error messages
  error?: string;
  message?: string;

  // Backwards-compatibility aliases
  /** @deprecated Use currentAccount instead */
  currentUser?: {
    id: string;
    email?: string | null;
    name?: string | null;
    role: string;
  };
  /** @deprecated Use incomingAccount instead */
  targetUser?: {
    id: string;
    email?: string | null;
    name?: string | null;
    role: string;
  };
}

/**
 * Request payload for minting an SSO ticket from the desktop client.
 * POST /api/desktop/auth/sso
 */
export interface DesktopSsoDispatchRequest {
  destination?: string;
}

/**
 * Response returned by POST /api/desktop/auth/sso.
 */
export interface DesktopSsoDispatchResponse {
  success: boolean;
  ssoPath?: string;
  expiresInSeconds?: number;
  destination?: string;
  error?: string;
  message?: string;
  requiredCapability?: string;
}

/**
 * Real-Time Desktop Session & Device Telemetry Event Types (Phase 2.5)
 */
export type DesktopTelemetryEventType =
  | "CONNECTED"
  | "PING"
  | "DEVICE_REVOKED"
  | "STAFF_REVOKED"
  | "ACCOUNT_SUSPENDED"
  | "SESSION_TERMINATED"
  | "CAPABILITIES_UPDATED";

/**
 * Standard Server-Sent Events (SSE) Telemetry Payload for Desktop Control Center.
 * Delivered via GET /api/desktop/events.
 */
export interface DesktopTelemetryEvent {
  type: DesktopTelemetryEventType;
  userId: string;
  clientDeviceId?: string;
  timestamp: number;
  reason?: string;
  capabilities?: Record<string, boolean>;
}

/**
 * Client-Side Connection Lifecycle Status for Desktop Telemetry Stream.
 */
export type DesktopEventStreamStatus =
  | "DISCONNECTED"
  | "CONNECTING"
  | "CONNECTED"
  | "RECONNECTING";
