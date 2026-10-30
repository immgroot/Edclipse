import { NextResponse } from "next/server";

/**
 * Strict list of sensitive credential and MFA internal fields that must NEVER
 * be exposed across administrative user endpoints under any circumstances.
 */
export const SENSITIVE_USER_CREDENTIAL_FIELDS = [
  "passwordHash",
  "mfaSecret",
  "mfaPendingSecret",
  "mfaSecretEncrypted",
  "mfaPendingSecretEncrypted",
  "totpLastUsedCounter",
  "mfaRecoveryCodes",
  "mfaRecoveryCodesGeneratedAt",
  "ownerClaimTokenHash",
  "ownerClaimPendingEmail",
  "ownerClaimExpiresAt",
  "superAdminClaimedAt",
] as const;

/**
 * Explicit Prisma select projection for GET /api/admin/users/[id].
 * Guarantees zero sensitive credential or internal replay counter fields are queried.
 */
export const ADMIN_USER_DETAIL_SELECT = {
  id: true,
  email: true,
  username: true,
  role: true,
  name: true,
  status: true,
  sessionVersion: true,
  mustChangePassword: true,
  lastLoginAt: true,
  emailVerifiedAt: true,
  rejectionReason: true,
  rejectedAt: true,
  rejectedByAdminId: true,
  suspensionReason: true,
  suspendedAt: true,
  suspendedByAdminId: true,
  mfaEnabled: true,
  mfaType: true,
  mfaPreferredMethod: true,
  mfaEmailEnabled: true,
  mfaTotpEnabled: true,
  mfaEnforcementDeadline: true,
  membershipType: true,
  membershipStartedAt: true,
  membershipExpiresAt: true,
  freeCourseAllowance: true,
  isUnlimitedFreeCourses: true,
  trialUsed: true,
  trialCourseId: true,
  trialStartedAt: true,
  trialExpiresAt: true,
  trialStatus: true,
  trialCourseLimitOverride: true,
  trialDurationDaysOverride: true,
  trialDurationValueOverride: true,
  trialDurationUnitOverride: true,
  trialDurationValueSnapshot: true,
  trialDurationUnitSnapshot: true,
  trialCourseLimitSnapshot: true,
  trialAbuseScore: true,
  trialAbuseFlags: true,
  referralCode: true,
  referredByCode: true,
  loyaltyPoints: true,
  pricingRegion: true,
  detectedRegistrationCountry: true,
  createdAt: true,
  updatedAt: true,
  walletBalanceMinor: true,
  walletCurrency: true,
  devicePolicy: true,
  staffBranchId: true,
  staffRoleId: true,
  staffStatus: true,
  staffRemovalReason: true,
  staffSuspensionReason: true,
  isBreakGlassEligible: true,
  enrollments: {
    include: {
      course: {
        select: {
          id: true,
          title: true,
          slug: true,
          thumbnailUrl: true,
          priceMinor: true,
        },
      },
    },
    orderBy: { grantedAt: "desc" as const },
  },
  payments: {
    orderBy: { createdAt: "desc" as const },
  },
  accountActions: {
    orderBy: { createdAt: "desc" as const },
  },
  subscriptionPeriods: {
    include: { offer: true },
    orderBy: { createdAt: "desc" as const },
  },
  loyaltyTransactions: {
    orderBy: { createdAt: "desc" as const },
  },
  walletTransactions: {
    orderBy: { createdAt: "desc" as const },
    take: 50,
  },
  walletEras: {
    orderBy: { eraNumber: "desc" as const },
  },
  sessions: {
    orderBy: { lastSeenAt: "desc" as const },
    take: 20,
  },
  _count: {
    select: {
      progress: true,
      notes: true,
      bookmarks: true,
    },
  },
} as const;

/**
 * Explicit Prisma select projection for PATCH /api/admin/users/[id].
 * Guarantees zero sensitive credential or internal replay counter fields are returned.
 */
export const ADMIN_USER_UPDATE_SELECT = {
  id: true,
  email: true,
  username: true,
  role: true,
  name: true,
  status: true,
  sessionVersion: true,
  mustChangePassword: true,
  lastLoginAt: true,
  emailVerifiedAt: true,
  rejectionReason: true,
  rejectedAt: true,
  rejectedByAdminId: true,
  suspensionReason: true,
  suspendedAt: true,
  suspendedByAdminId: true,
  mfaEnabled: true,
  mfaType: true,
  mfaPreferredMethod: true,
  mfaEmailEnabled: true,
  mfaTotpEnabled: true,
  mfaEnforcementDeadline: true,
  membershipType: true,
  membershipStartedAt: true,
  membershipExpiresAt: true,
  freeCourseAllowance: true,
  isUnlimitedFreeCourses: true,
  trialUsed: true,
  trialCourseId: true,
  trialStartedAt: true,
  trialExpiresAt: true,
  trialStatus: true,
  trialCourseLimitOverride: true,
  trialDurationDaysOverride: true,
  trialDurationValueOverride: true,
  trialDurationUnitOverride: true,
  trialDurationValueSnapshot: true,
  trialDurationUnitSnapshot: true,
  trialCourseLimitSnapshot: true,
  trialAbuseScore: true,
  trialAbuseFlags: true,
  referralCode: true,
  referredByCode: true,
  loyaltyPoints: true,
  pricingRegion: true,
  detectedRegistrationCountry: true,
  createdAt: true,
  updatedAt: true,
  walletBalanceMinor: true,
  walletCurrency: true,
  devicePolicy: true,
  staffBranchId: true,
  staffRoleId: true,
  staffStatus: true,
  staffRemovalReason: true,
  staffSuspensionReason: true,
  isBreakGlassEligible: true,
} as const;

/**
 * Sanitizes any raw user record or DTO by explicitly stripping sensitive credentials.
 */
export function sanitizeUserResponseDto<T extends Record<string, any>>(userObj: T): T {
  if (!userObj || typeof userObj !== "object") return userObj;
  const clone = { ...userObj };
  for (const field of SENSITIVE_USER_CREDENTIAL_FIELDS) {
    delete clone[field];
  }
  return clone;
}

/**
 * Safe JSON response serializer that converts BigInt values to string representation
 * to prevent "TypeError: Do not know how to serialize a BigInt" without precision loss.
 */
export function safeJsonResponse(body: any, init?: ResponseInit): NextResponse {
  const jsonString = JSON.stringify(body, (_, value) =>
    typeof value === "bigint" ? value.toString() : value
  );
  return new NextResponse(jsonString, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
}
