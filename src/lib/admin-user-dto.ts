import { NextResponse } from "next/server";

/**
 * Strict list of sensitive credential, token, and MFA internal fields that must NEVER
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
  "sessionToken",
] as const;

/**
 * Explicit Prisma select projection for GET /api/admin/users/[id].
 * Guarantees zero sensitive credential, internal token, or replay counter fields are queried,
 * enforcing strict nested select projections across all related entities.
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
    select: {
      id: true,
      courseId: true,
      enrollmentType: true,
      grantedAt: true,
      expiresAt: true,
      isUnlimited: true,
      status: true,
      consumesFreeSlot: true,
      isTrialEnrollment: true,
      allowanceCost: true,
      subscriptionPeriodId: true,
      paymentId: true,
      grantedByAdminId: true,
      notes: true,
      createdAt: true,
      updatedAt: true,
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
    select: {
      id: true,
      orderNumber: true,
      courseId: true,
      offerId: true,
      tierId: true,
      amountMinor: true,
      currency: true,
      pricingRegion: true,
      purpose: true,
      status: true,
      paymentMethod: true,
      externalReference: true,
      notes: true,
      verifiedAt: true,
      verifiedByAdminId: true,
      rejectionReason: true,
      rejectedAt: true,
      rejectedByAdminId: true,
      voidReason: true,
      voidedAt: true,
      voidedByAdminId: true,
      refundedAt: true,
      refundReason: true,
      refundedByAdminId: true,
      refundAmountMinor: true,
      offerNameSnapshot: true,
      regularPriceSnapshot: true,
      purchasePriceSnapshot: true,
      durationDaysSnapshot: true,
      allowanceSnapshot: true,
      loyaltyBonusSnapshot: true,
      regionalRuleSnapshot: true,
      canceledAt: true,
      canceledBy: true,
      cancellationSource: true,
      cancellationReason: true,
      isBinned: true,
      binReason: true,
      binnedAt: true,
      binnedByAdminId: true,
      walletEraId: true,
      orderId: true,
      paymentAttemptId: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" as const },
  },
  accountActions: {
    select: {
      id: true,
      action: true,
      reason: true,
      performedByAdminId: true,
      metadata: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" as const },
  },
  subscriptionPeriods: {
    select: {
      id: true,
      offerId: true,
      tierId: true,
      status: true,
      startedAt: true,
      expiresAt: true,
      offerNameSnapshot: true,
      tierNameSnapshot: true,
      durationDaysSnapshot: true,
      baseAllowanceSnapshot: true,
      bonusAllowanceSnapshot: true,
      totalAllowanceSnapshot: true,
      priceSnapshot: true,
      currencySnapshot: true,
      source: true,
      paymentId: true,
      notes: true,
      refundedAt: true,
      refundReason: true,
      refundedByAdminId: true,
      createdAt: true,
      updatedAt: true,
      offer: {
        select: {
          id: true,
          name: true,
          badge: true,
          status: true,
          durationDays: true,
          baseAllowance: true,
          bonusAllowance: true,
          priceMinor: true,
          currency: true,
        },
      },
    },
    orderBy: { createdAt: "desc" as const },
  },
  loyaltyTransactions: {
    select: {
      id: true,
      pointsDelta: true,
      type: true,
      source: true,
      reference: true,
      description: true,
      adminActorId: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" as const },
  },
  walletTransactions: {
    select: {
      id: true,
      amountMinor: true,
      currency: true,
      type: true,
      status: true,
      source: true,
      referenceId: true,
      paymentId: true,
      description: true,
      createdByAdminId: true,
      walletEraId: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { createdAt: "desc" as const },
    take: 50,
  },
  walletEras: {
    select: {
      id: true,
      eraNumber: true,
      region: true,
      currency: true,
      openedAt: true,
      closedAt: true,
      closingBalanceMinor: true,
      reason: true,
      adminId: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { eraNumber: "desc" as const },
  },
  sessions: {
    select: {
      id: true,
      browserFamily: true,
      osFamily: true,
      deviceCategory: true,
      countryCode: true,
      countryName: true,
      city: true,
      ipAddress: true,
      lastSeenAt: true,
      createdAt: true,
      expiresAt: true,
      revokedAt: true,
      revokeReason: true,
    },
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Sanitizes any raw user record or DTO by explicitly stripping sensitive credentials.
 * Supports recursive sanitization across nested arrays and objects to guarantee
 * no credential or token fields can leak via sub-structures or object spreading.
 */
export function sanitizeUserResponseDto<T>(data: T): T {
  if (!data || typeof data !== "object") {
    return data;
  }

  if (Array.isArray(data)) {
    return data.map((item) => sanitizeUserResponseDto(item)) as unknown as T;
  }

  if (!isPlainObject(data)) {
    return data;
  }

  const clone: Record<string, any> = { ...(data as Record<string, any>) };

  for (const field of SENSITIVE_USER_CREDENTIAL_FIELDS) {
    delete clone[field];
  }

  // Defend against common token/secret leaks in nested structures
  delete clone.sessionToken;

  // Recursively sanitize all nested object and array properties
  for (const key of Object.keys(clone)) {
    const val = clone[key];
    if (val && typeof val === "object") {
      clone[key] = sanitizeUserResponseDto(val);
    }
  }

  return clone as T;
}

/**
 * Safe JSON response serializer that converts BigInt values to string representation
 * to prevent "TypeError: Do not know how to serialize a BigInt" without precision loss.
 */
export function safeJsonResponse(body: any, init?: ResponseInit): NextResponse {
  const jsonString = JSON.stringify(body, (_, value) =>
    typeof value === "bigint" ? value.toString() : value
  );
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  return new NextResponse(jsonString, { ...init, headers });
}
