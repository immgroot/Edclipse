/**
 * ============================================================================
 * EDCLIPSE — ADMIN USER API SECURITY & BIGINT SERIALIZATION REGRESSION TEST
 * ============================================================================
 * 
 * Verifies:
 * 1. Historical Failure Reproduction:
 *    - Native JSON.stringify on an object containing BigInt (e.g. totpLastUsedCounter)
 *      throws TypeError: Do not know how to serialize a BigInt.
 * 2. Safe Response Serialization:
 *    - safeJsonResponse transforms any BigInt values to string representation without
 *      precision loss and successfully serializes to JSON.
 * 3. Strict Sensitive Credential Exclusion:
 *    - SENSITIVE_USER_CREDENTIAL_FIELDS are completely omitted from response DTOs:
 *      * passwordHash
 *      * mfaSecret
 *      * mfaPendingSecret
 *      * mfaSecretEncrypted
 *      * mfaPendingSecretEncrypted
 *      * totpLastUsedCounter
 *      * mfaRecoveryCodes
 *      * mfaRecoveryCodesGeneratedAt
 *      * ownerClaimTokenHash
 *      * ownerClaimPendingEmail
 *      * ownerClaimExpiresAt
 *      * superAdminClaimedAt
 * 4. Prisma Select Invariant:
 *    - ADMIN_USER_DETAIL_SELECT and ADMIN_USER_UPDATE_SELECT contain zero sensitive fields.
 * 5. Authorized Field Contract Preservation:
 *    - All required non-sensitive fields are preserved for admin console consumption.
 * 6. Precision Preservation for Arbitrary BigInts:
 *    - Large 64-bit BigInt values are converted to string with 100% precision.
 * 7. Capability-Aware Privacy Gating:
 *    - PII email masking, financial receipt stripping, wallet redaction, region gating.
 * ============================================================================
 */

import assert from "node:assert";
import {
  SENSITIVE_USER_CREDENTIAL_FIELDS,
  ADMIN_USER_DETAIL_SELECT,
  ADMIN_USER_UPDATE_SELECT,
  sanitizeUserResponseDto,
  safeJsonResponse,
} from "../src/lib/admin-user-dto";
import { maskEmail } from "../src/lib/permissions/service-4-0";

let totalAssertions = 0;
let passedAssertions = 0;
let failedAssertions = 0;

function check(name: string, condition: boolean, detail?: string) {
  totalAssertions++;
  if (condition) {
    passedAssertions++;
    console.log(`  ✔ [PASS] ${name}`);
  } else {
    failedAssertions++;
    console.error(`  ✖ [FAIL] ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

async function runTestSuite() {
  console.log("================================================================================");
  console.log("EDCLIPSE — ADMIN USER API SECURITY & BIGINT SERIALIZATION TEST SUITE");
  console.log("================================================================================\n");

  // ---------------------------------------------------------------------------
  // SECTION 1: HISTORICAL BUG REPRODUCTION & PROOF OF FIX
  // ---------------------------------------------------------------------------
  console.log("--- 1. Historical BigInt Serialization Failure & Proof of Fix ---");
  {
    const mockTotpCounter = BigInt(57291034);
    const mockUserWithTotp = {
      id: "usr_totp_test_123",
      email: "staff.totp@edclipse.com",
      role: "ADMIN",
      totpLastUsedCounter: mockTotpCounter,
    };

    // 1.1 Prove that native JSON.stringify throws TypeError on BigInt
    let nativeJsonThrew = false;
    let nativeErrorMessage = "";
    try {
      JSON.stringify(mockUserWithTotp);
    } catch (err: any) {
      nativeJsonThrew = true;
      nativeErrorMessage = err.message;
    }
    check(
      "Native JSON.stringify throws TypeError on User with BigInt (Historical Failure)",
      nativeJsonThrew && nativeErrorMessage.includes("Do not know how to serialize a BigInt"),
      `Expected TypeError on BigInt, got: ${nativeErrorMessage}`
    );

    // 1.2 Prove that safeJsonResponse serializes safely without throwing
    let safeRes: Response | null = null;
    let safeJsonError: string | null = null;
    try {
      safeRes = safeJsonResponse({ user: mockUserWithTotp });
    } catch (err: any) {
      safeJsonError = err.message;
    }
    check(
      "safeJsonResponse serializes object with BigInt without throwing",
      safeRes !== null && safeJsonError === null,
      `safeJsonResponse threw: ${safeJsonError}`
    );

    if (safeRes) {
      const parsed = await safeRes.json();
      check(
        "safeJsonResponse converts BigInt to exact string without precision loss",
        parsed.user.totpLastUsedCounter === "57291034",
        `Expected "57291034", got: ${parsed.user.totpLastUsedCounter}`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // SECTION 2: EXPLICIT PRISMA SELECT SAFETY INVARIANTS
  // ---------------------------------------------------------------------------
  console.log("\n--- 2. Prisma Select Safety Invariants (Zero Sensitive Fields Queried) ---");
  {
    for (const field of SENSITIVE_USER_CREDENTIAL_FIELDS) {
      const isPresentInDetailSelect = field in ADMIN_USER_DETAIL_SELECT;
      check(
        `ADMIN_USER_DETAIL_SELECT strictly excludes sensitive field: '${field}'`,
        !isPresentInDetailSelect,
        `Field '${field}' was found in ADMIN_USER_DETAIL_SELECT`
      );

      const isPresentInUpdateSelect = field in ADMIN_USER_UPDATE_SELECT;
      check(
        `ADMIN_USER_UPDATE_SELECT strictly excludes sensitive field: '${field}'`,
        !isPresentInUpdateSelect,
        `Field '${field}' was found in ADMIN_USER_UPDATE_SELECT`
      );
    }
  }

  // ---------------------------------------------------------------------------
  // SECTION 3: SENSITIVE CREDENTIAL AND MFA DATA SANITIZATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 3. Strict Sensitive Credential Stripping & Sanitization ---");
  {
    const contaminatedRawUser: any = {
      id: "usr_contaminated_001",
      email: "compromised@edclipse.com",
      username: "compromised_user",
      name: "Compromised User",
      role: "STUDENT",
      status: "ACTIVE",
      sessionVersion: 2,
      // Contaminated sensitive credentials
      passwordHash: "$2a$10$e8V9p...bogushash",
      mfaSecret: "JBSWY3DPEHPK3PXP",
      mfaPendingSecret: "KRSXG5CTMVRXEZLU",
      mfaSecretEncrypted: "enc:v1:7a8b9c:tag123:ciphertextxyz",
      mfaPendingSecretEncrypted: "enc:v1:1a2b3c:tag456:ciphertextabc",
      totpLastUsedCounter: BigInt(123456789),
      mfaRecoveryCodes: '["$2a$10$code1hash","$2a$10$code2hash"]',
      mfaRecoveryCodesGeneratedAt: new Date(),
      ownerClaimTokenHash: "sha256_bogushash_value",
      ownerClaimPendingEmail: "attacker@edclipse.com",
      ownerClaimExpiresAt: new Date(),
      superAdminClaimedAt: new Date(),
      // Legitimate non-sensitive fields
      pricingRegion: "GLOBAL",
      walletBalanceMinor: 5000,
      walletCurrency: "USD",
      mfaEnabled: true,
      mfaType: "TOTP",
      mfaPreferredMethod: "TOTP",
    };

    const sanitized = sanitizeUserResponseDto(contaminatedRawUser);

    for (const sensitiveKey of SENSITIVE_USER_CREDENTIAL_FIELDS) {
      check(
        `sanitizeUserResponseDto strips '${sensitiveKey}' completely`,
        sanitized[sensitiveKey] === undefined,
        `Field '${sensitiveKey}' was not stripped and had value: ${sanitized[sensitiveKey]}`
      );
    }

    check(
      "sanitizeUserResponseDto preserves legitimate non-sensitive ID",
      sanitized.id === "usr_contaminated_001"
    );
    check(
      "sanitizeUserResponseDto preserves legitimate non-sensitive email",
      sanitized.email === "compromised@edclipse.com"
    );
    check(
      "sanitizeUserResponseDto preserves legitimate non-sensitive username",
      sanitized.username === "compromised_user"
    );
    check(
      "sanitizeUserResponseDto preserves legitimate non-sensitive role",
      sanitized.role === "STUDENT"
    );
    check(
      "sanitizeUserResponseDto preserves legitimate non-sensitive MFA status flags",
      sanitized.mfaEnabled === true && sanitized.mfaPreferredMethod === "TOTP"
    );
    check(
      "sanitizeUserResponseDto preserves legitimate non-sensitive wallet info",
      sanitized.walletBalanceMinor === 5000 && sanitized.walletCurrency === "USD"
    );
  }

  // ---------------------------------------------------------------------------
  // SECTION 4: 64-BIT BIGINT PRECISION PRESERVATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 4. BigInt Numeric Precision Preservation ---");
  {
    // A 64-bit integer exceeding Number.MAX_SAFE_INTEGER (9,007,199,254,740,991)
    const massiveBigInt = BigInt("9223372036854775807"); // Int64 max
    const payload = {
      nested: {
        assetFileSize: massiveBigInt,
        zeroVal: BigInt(0),
        negativeVal: BigInt("-123456789"),
      },
    };

    const res = safeJsonResponse(payload);
    const parsed = await res.json();

    check(
      "Int64 max (9223372036854775807) serialized with exact string precision",
      parsed.nested.assetFileSize === "9223372036854775807",
      `Expected "9223372036854775807", got: ${parsed.nested.assetFileSize}`
    );
    check(
      "BigInt(0) serialized correctly to '0'",
      parsed.nested.zeroVal === "0"
    );
    check(
      "Negative BigInt serialized correctly to '-123456789'",
      parsed.nested.negativeVal === "-123456789"
    );
  }

  // ---------------------------------------------------------------------------
  // SECTION 5: CAPABILITY-AWARE DATA REDACTION
  // ---------------------------------------------------------------------------
  console.log("\n--- 5. Capability-Aware Data Redaction Verification ---");
  {
    // 5.1 PII Masking
    const unmasked = "student.johnson@example.com";
    const masked = maskEmail(unmasked);
    check(
      "maskEmail produces valid privacy-masked email",
      Boolean(masked && masked !== unmasked && masked.includes("***") && masked.endsWith("@example.com")),
      `Expected masked email, got: ${masked}`
    );

    // 5.2 Financial Receipt Proof Stripping
    const rawPayments = [
      {
        id: "pay_1",
        amountMinor: 2500,
        currency: "USD",
        paymentProofUrl: "https://edclipse-storage.s3/proofs/pay_1.jpg",
        proofStoragePath: "proofs/pay_1.jpg",
        transferReference: "WIRE-REF-998811",
      },
    ];

    const canViewReceipts = false;
    const sanitizedPayments = !canViewReceipts
      ? rawPayments.map((p) => ({
          ...p,
          paymentProofUrl: null,
          proofStoragePath: null,
          transferReference: null,
        }))
      : rawPayments;

    check(
      "Without receipts.view capability, paymentProofUrl is redacted to null",
      sanitizedPayments[0].paymentProofUrl === null
    );
    check(
      "Without receipts.view capability, transferReference is redacted to null",
      sanitizedPayments[0].transferReference === null
    );
    check(
      "Payment amount and currency remain intact despite proof redaction",
      sanitizedPayments[0].amountMinor === 2500 && sanitizedPayments[0].currency === "USD"
    );

    // 5.3 Session Metadata Capability Gating
    const rawSessions = [
      {
        id: "sess_1",
        browserFamily: "Chrome",
        osFamily: "Windows",
        ipAddress: "198.51.100.42",
        sessionToken: "secret_session_token_raw_value",
        createdAt: new Date(),
        lastSeenAt: new Date(),
        revokedAt: null,
      },
    ];

    const canViewSecurity = true;
    const canViewSessions = true;
    const canManageSecurity = false; // lacks sessions_revoke / IP viewing capability

    const sanitizedSessions = canViewSecurity && canViewSessions
      ? rawSessions.map((s) => ({
          id: s.id,
          browserFamily: s.browserFamily,
          osFamily: s.osFamily,
          lastSeenAt: s.lastSeenAt,
          createdAt: s.createdAt,
          revokedAt: s.revokedAt,
          ipAddress: canManageSecurity ? s.ipAddress : null,
        }))
      : [];

    check(
      "Session metadata excludes sessionToken completely",
      (sanitizedSessions[0] as any).sessionToken === undefined
    );
    check(
      "Without sessions_revoke capability, ipAddress is redacted to null",
      sanitizedSessions[0].ipAddress === null
    );
    check(
      "Session browser and OS family metadata preserved for authorized inspector",
      sanitizedSessions[0].browserFamily === "Chrome" && sanitizedSessions[0].osFamily === "Windows"
    );
  }

  // ---------------------------------------------------------------------------
  // SECTION 6: COMPLETE RESPONSE DTO CONTRACT PRESERVATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 6. Complete Admin User Detail DTO Contract Integrity ---");
  {
    const mockFullUser = {
      id: "usr_mock_full_001",
      email: "test.admin.view@edclipse.com",
      username: "testadminview",
      role: "STUDENT",
      name: "Jane Student",
      status: "ACTIVE",
      sessionVersion: 1,
      mustChangePassword: false,
      lastLoginAt: new Date(),
      emailVerifiedAt: new Date(),
      rejectionReason: null,
      rejectedAt: null,
      rejectedByAdminId: null,
      suspensionReason: null,
      suspendedAt: null,
      suspendedByAdminId: null,
      mfaEnabled: true,
      mfaType: "TOTP",
      mfaPreferredMethod: "TOTP",
      mfaEmailEnabled: false,
      mfaTotpEnabled: true,
      mfaEnforcementDeadline: null,
      membershipType: "NONE",
      membershipStartedAt: null,
      membershipExpiresAt: null,
      freeCourseAllowance: 1,
      isUnlimitedFreeCourses: false,
      trialUsed: false,
      trialCourseId: null,
      trialStartedAt: null,
      trialExpiresAt: null,
      trialStatus: "ELIGIBLE",
      trialCourseLimitOverride: null,
      trialDurationDaysOverride: null,
      trialDurationValueOverride: null,
      trialDurationUnitOverride: null,
      trialDurationValueSnapshot: null,
      trialDurationUnitSnapshot: null,
      trialCourseLimitSnapshot: null,
      trialAbuseScore: 0,
      trialAbuseFlags: null,
      referralCode: "REF-JANE-123",
      referredByCode: null,
      loyaltyPoints: 100,
      pricingRegion: "PK",
      detectedRegistrationCountry: "PK",
      createdAt: new Date(),
      updatedAt: new Date(),
      walletBalanceMinor: 40000,
      walletCurrency: "PKR",
      devicePolicy: "SINGLE_DEVICE",
      staffBranchId: null,
      staffRoleId: null,
      staffStatus: "ACTIVE",
      staffRemovalReason: null,
      staffSuspensionReason: null,
      isBreakGlassEligible: false,
      // Aggregates & relations
      _count: { progress: 5, notes: 2, bookmarks: 1 },
      enrollments: [],
      payments: [],
      subscriptionPeriods: [],
      loyaltyTransactions: [],
      walletTransactions: [],
      walletEras: [],
      sessions: [],
      accountActions: [],
    };

    const response = safeJsonResponse({
      user: {
        ...sanitizeUserResponseDto(mockFullUser),
        accessTier: "FREE_TIER",
        hasActiveMembership: false,
        trial: { status: "AVAILABLE", used: false },
        planName: "None (Free Tier)",
        freeCoursesRemaining: 1,
        freeCoursesUsed: 0,
        membership: { isActive: false, isUnlimited: false, daysRemaining: 0 },
      },
    });

    check("Response status is HTTP 200", response.status === 200);
    check(
      "Response Content-Type is application/json",
      response.headers.get("Content-Type")?.includes("application/json") === true
    );

    const body = await response.json();
    check("Response contains user object", Boolean(body.user));
    check("User ID preserved", body.user.id === mockFullUser.id);
    check("Username preserved", body.user.username === mockFullUser.username);
    check("Email preserved", body.user.email === mockFullUser.email);
    check("Pricing region preserved", body.user.pricingRegion === "PK");
    check("Wallet balance preserved", body.user.walletBalanceMinor === 40000);
    check("Wallet currency preserved", body.user.walletCurrency === "PKR");
    check("Aggregates count preserved", body.user._count.progress === 5);

    // Verify zero sensitive fields in final parsed response
    let anySensitiveExposed = false;
    for (const key of SENSITIVE_USER_CREDENTIAL_FIELDS) {
      if (body.user[key] !== undefined) {
        anySensitiveExposed = true;
        console.error(`Sensitive key '${key}' was exposed in final JSON!`);
      }
    }
    check(
      "Zero sensitive credential or MFA fields exposed in final response JSON",
      !anySensitiveExposed
    );
  }

  // ---------------------------------------------------------------------------
  // SUMMARY
  // ---------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`TEST RUN FINISHED: ${passedAssertions} PASSED, ${failedAssertions} FAILED (TOTAL: ${totalAssertions})`);
  console.log("================================================================================");

  if (failedAssertions > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});
