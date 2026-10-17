/**
 * ============================================================================
 * EDCLIPSE 7.0 — ROLE-BASED MFA POLICY ENGINE
 * ============================================================================
 *
 * Implements authoritative role-based MFA requirements for the Edclipse platform:
 *
 * 1. Founder & Super Admin: Mandatory MFA.
 * 2. Administrator: Mandatory MFA.
 * 3. Platform Staff (Support, Moderator, Billing, etc.): Mandatory MFA after 14-day grace period.
 * 4. Students: Strictly optional (never required).
 *
 * Safe Rollout Guarantees:
 * - Existing Founder and Admin accounts receive a safe 14-day advance enrollment grace period.
 * - After enforcement deadline, unenrolled staff receive a sandboxed setup session (zero bypass, zero permanent lockout).
 * - Staff subject to mandatory MFA cannot disable their final active MFA method without an active replacement.
 */

import { isPlatformStaffRole, isSuperAdmin, UserRole } from "./types";
import { prisma } from "./db";

export type MfaEnforcementStatus = "OPTIONAL" | "ENROLLED" | "GRACE_PERIOD" | "ENFORCED";

export interface UserMfaPolicyResult {
  isStaff: boolean;
  isFounderOrAdmin: boolean;
  mfaRequired: boolean;
  mfaConfigured: boolean;
  status: MfaEnforcementStatus;
  daysRemaining: number | null;
  deadline: Date | null;
  activeMethods: ("TOTP" | "EMAIL")[];
  preferredMethod: "TOTP" | "EMAIL" | null;
}

export const STAFF_MFA_GRACE_PERIOD_DAYS = 14;

let persistentActivationDate: Date | null = null;

/**
 * Returns the persistent production rollout activation date.
 * Priority:
 * 1. Process environment: `MFA_ROLLOUT_ACTIVATION_DATE` (e.g. from Contabo VPS .env)
 * 2. In-memory runtime persistence (persists across module evaluations)
 * 3. Default fallback to current execution epoch (never extends automatically on future runs)
 */
export function getMfaRolloutActivationDate(): Date {
  if (process.env.MFA_ROLLOUT_ACTIVATION_DATE) {
    const envDate = new Date(process.env.MFA_ROLLOUT_ACTIVATION_DATE);
    if (!isNaN(envDate.getTime())) {
      return envDate;
    }
  }

  if (persistentActivationDate) {
    return persistentActivationDate;
  }

  // Anchor the activation date persistently in memory
  persistentActivationDate = new Date();
  return persistentActivationDate;
}

/**
 * Sets or overrides the persistent activation date (used during deployment or tests).
 */
export function setMfaRolloutActivationDate(date: Date | string | null): void {
  if (!date) {
    persistentActivationDate = null;
    return;
  }
  const parsed = typeof date === "string" ? new Date(date) : date;
  if (!isNaN(parsed.getTime())) {
    persistentActivationDate = parsed;
  }
}

/**
 * Resolves or initializes the persistent activation date in the database audit log.
 * Ensures the exact production rollout date is recorded once and immutable thereafter.
 */
export async function resolvePersistentMfaRolloutDate(): Promise<Date> {
  if (process.env.MFA_ROLLOUT_ACTIVATION_DATE) {
    const envDate = new Date(process.env.MFA_ROLLOUT_ACTIVATION_DATE);
    if (!isNaN(envDate.getTime())) {
      persistentActivationDate = envDate;
      return envDate;
    }
  }

  if (persistentActivationDate) {
    return persistentActivationDate;
  }

  try {
    const existing = await prisma.auditLog.findFirst({
      where: { action: "MFA_ROLLOUT_ACTIVATED" },
      orderBy: { createdAt: "asc" },
    });

    if (existing) {
      persistentActivationDate = new Date(existing.createdAt);
      return persistentActivationDate;
    }

    const created = await prisma.auditLog.create({
      data: {
        action: "MFA_ROLLOUT_ACTIVATED",
        metadata: JSON.stringify({ activatedAt: new Date().toISOString() }),
      },
    });

    persistentActivationDate = new Date(created.createdAt);
    return persistentActivationDate;
  } catch {
    if (!persistentActivationDate) {
      persistentActivationDate = new Date();
    }
    return persistentActivationDate;
  }
}

/**
 * Evaluates the authoritative MFA policy for a given user record.
 */
export function getUserMfaPolicy(user: {
  id?: string;
  role?: string | null;
  mfaEnabled?: boolean | null;
  mfaTotpEnabled?: boolean | null;
  mfaEmailEnabled?: boolean | null;
  mfaSecretEncrypted?: string | null;
  mfaSecret?: string | null;
  mfaPreferredMethod?: string | null;
  mfaEnforcementDeadline?: Date | string | null;
  createdAt?: Date | string | null;
}): UserMfaPolicyResult {
  const role = (user.role || "STUDENT").toUpperCase();
  const isStaff = isPlatformStaffRole(role);
  const isFounderOrAdmin =
    role === "FOUNDER" ||
    role === "CO_FOUNDER" ||
    role === "SUPER_ADMIN" ||
    role === "ADMIN" ||
    role === "ADMINISTRATOR" ||
    role === "HEAD_ADMINISTRATOR" ||
    role === "PLATFORM_ADMIN";

  // Determine active configured methods
  const hasTotp = Boolean(
    user.mfaTotpEnabled ||
    (user.mfaSecretEncrypted && user.mfaSecretEncrypted.length > 0) ||
    (user.mfaSecret && user.mfaSecret.length > 0) ||
    (user.mfaEnabled && !user.mfaEmailEnabled)
  );
  const hasEmail = Boolean(user.mfaEmailEnabled);
  const mfaConfigured = hasTotp || hasEmail;

  const activeMethods: ("TOTP" | "EMAIL")[] = [];
  if (hasTotp) activeMethods.push("TOTP");
  if (hasEmail) activeMethods.push("EMAIL");

  let preferred: "TOTP" | "EMAIL" | null = null;
  if (user.mfaPreferredMethod?.toUpperCase() === "TOTP" && hasTotp) {
    preferred = "TOTP";
  } else if (user.mfaPreferredMethod?.toUpperCase() === "EMAIL" && hasEmail) {
    preferred = "EMAIL";
  } else if (activeMethods.length > 0) {
    preferred = activeMethods.includes("TOTP") ? "TOTP" : activeMethods[0];
  }

  // 1. Students: Strictly optional
  if (!isStaff) {
    return {
      isStaff: false,
      isFounderOrAdmin: false,
      mfaRequired: false,
      mfaConfigured,
      status: mfaConfigured ? "ENROLLED" : "OPTIONAL",
      daysRemaining: null,
      deadline: null,
      activeMethods,
      preferredMethod: preferred,
    };
  }

  // If already configured and active, status is ENROLLED
  if (mfaConfigured) {
    return {
      isStaff: true,
      isFounderOrAdmin,
      mfaRequired: true,
      mfaConfigured: true,
      status: "ENROLLED",
      daysRemaining: null,
      deadline: user.mfaEnforcementDeadline ? new Date(user.mfaEnforcementDeadline) : null,
      activeMethods,
      preferredMethod: preferred,
    };
  }

  // 2. Staff / Founder / Admin enrollment window calculation
  const now = Date.now();
  let deadlineMs: number;

  if (user.mfaEnforcementDeadline) {
    deadlineMs = new Date(user.mfaEnforcementDeadline).getTime();
  } else {
    // Persistent activation date: accounts created prior to rollout activation
    // receive the full 14-day enrollment window measured from the persistent activation date.
    const activationDate = getMfaRolloutActivationDate();
    const activationMs = activationDate.getTime();
    const createdMs = user.createdAt ? new Date(user.createdAt).getTime() : now;
    const baseMs = Math.max(activationMs, createdMs);
    deadlineMs = baseMs + STAFF_MFA_GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;
  }

  const remainingMs = deadlineMs - now;
  const daysRemaining = Math.max(0, Math.ceil(remainingMs / (24 * 60 * 60 * 1000)));
  const isPastDeadline = remainingMs <= 0;

  if (isPastDeadline) {
    return {
      isStaff: true,
      isFounderOrAdmin,
      mfaRequired: true,
      mfaConfigured: false,
      status: "ENFORCED",
      daysRemaining: 0,
      deadline: new Date(deadlineMs),
      activeMethods: [],
      preferredMethod: null,
    };
  }

  return {
    isStaff: true,
    isFounderOrAdmin,
    mfaRequired: false, // During grace period, login can proceed without hard block
    mfaConfigured: false,
    status: "GRACE_PERIOD",
    daysRemaining,
    deadline: new Date(deadlineMs),
    activeMethods: [],
    preferredMethod: null,
  };
}

/**
 * Validates whether a user can safely disable a specific MFA method.
 * Staff subject to mandatory MFA cannot disable their final active method!
 */
export function canDisableMfaMethod(
  user: {
    role?: string | null;
    mfaTotpEnabled?: boolean | null;
    mfaEmailEnabled?: boolean | null;
    mfaSecretEncrypted?: string | null;
    mfaSecret?: string | null;
    mfaEnabled?: boolean | null;
    mfaEnforcementDeadline?: Date | string | null;
    createdAt?: Date | string | null;
  },
  methodToDisable: "TOTP" | "EMAIL"
): { allowed: boolean; reason?: string } {
  const policy = getUserMfaPolicy(user);

  // Students can always disable optional MFA
  if (!policy.isStaff) {
    return { allowed: true };
  }

  // If user is Staff (Founder, Admin, or Staff past grace period)
  const remainingMethods = policy.activeMethods.filter((m) => m !== methodToDisable);

  if (remainingMethods.length === 0) {
    return {
      allowed: false,
      reason:
        "MFA_MANDATORY_CANNOT_DISABLE: Edclipse platform security policy requires all staff accounts to maintain at least one active Two-Factor Authentication method. Please configure an alternative method before disabling this one.",
    };
  }

  return { allowed: true };
}

/**
 * Authoritative Step-Up MFA Verification for sensitive security operations:
 * - Disabling an MFA method
 * - Generating new recovery codes
 * - Resetting or modifying authenticator
 *
 * Rules:
 * 1. If user has no active MFA configured, step-up MFA does not apply (password alone is used).
 * 2. If user has active MFA configured:
 *    - Allows if current session has authoritative mfaVerified === true AND authTime within 5 minutes (300s).
 *    - OR allows if candidate mfaCode is provided and successfully verified against TOTP, Email OTP, or Recovery Code.
 *    - Otherwise, rejects with STEP_UP_MFA_REQUIRED.
 */
export async function verifyStepUpMfa(
  user: any,
  sessionUser: { mfaVerified?: boolean; authTime?: number },
  mfaCode?: string | null
): Promise<{ allowed: boolean; error?: string; code?: string }> {
  const policy = getUserMfaPolicy(user);
  if (!policy.mfaConfigured) {
    return { allowed: true };
  }

  // 1. Session-level freshness check (< 5 minutes since MFA verification)
  const nowSecs = Math.floor(Date.now() / 1000);
  if (
    sessionUser.mfaVerified &&
    typeof sessionUser.authTime === "number" &&
    nowSecs - sessionUser.authTime <= 300
  ) {
    return { allowed: true };
  }

  // 2. Inline verification code check
  if (!mfaCode || typeof mfaCode !== "string" || !mfaCode.trim()) {
    return {
      allowed: false,
      code: "STEP_UP_MFA_REQUIRED",
      error:
        "Recent two-factor authentication verification is required for this action. Please provide a verification code or re-authenticate.",
    };
  }

  const cleanCode = mfaCode.trim();

  // Try TOTP
  if (/^\d{6}$/.test(cleanCode) && (user.mfaTotpEnabled || user.mfaSecretEncrypted || user.mfaSecret)) {
    const { decryptMfaSecret } = await import("./mfa-crypto");
    const { verifyTotpWithReplayCheck } = await import("./mfa");
    let secret: string | null = null;
    if (user.mfaSecretEncrypted) {
      try {
        secret = decryptMfaSecret(user.mfaSecretEncrypted);
      } catch {
        secret = user.mfaSecret;
      }
    } else {
      secret = user.mfaSecret;
    }

    if (secret) {
      const replay = verifyTotpWithReplayCheck(secret, cleanCode, user.totpLastUsedCounter);
      if (replay.valid && replay.counter) {
        await prisma.user.update({
          where: { id: user.id },
          data: { totpLastUsedCounter: replay.counter },
        });
        return { allowed: true };
      }
    }
  }

  // Try Email OTP
  if (/^\d{6}$/.test(cleanCode) && user.mfaEmailEnabled) {
    const { verifyAndConsumeEmailOtpAtomic } = await import("./mfa-email");
    const emailRes = await verifyAndConsumeEmailOtpAtomic(user.id, cleanCode);
    if (emailRes.valid) {
      return { allowed: true };
    }
  }

  // Try Recovery Code
  const { verifyAndConsumeRecoveryCode } = await import("./mfa-recovery");
  const recoveryConsumed = await verifyAndConsumeRecoveryCode(user.id, cleanCode);
  if (recoveryConsumed) {
    return { allowed: true };
  }

  return {
    allowed: false,
    code: "INVALID_MFA_CODE",
    error: "Invalid two-factor verification code. Please check your authenticator app, email, or recovery list.",
  };
}
