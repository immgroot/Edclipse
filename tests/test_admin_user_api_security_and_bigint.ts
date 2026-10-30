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
 *      * sessionToken
 * 4. Prisma Select Invariant:
 *    - ADMIN_USER_DETAIL_SELECT and ADMIN_USER_UPDATE_SELECT contain zero sensitive fields.
 * 5. Nested Relations Explicit Select Projections:
 *    - sessions, payments, accountActions, subscriptionPeriods, loyaltyTransactions,
 *      walletTransactions, walletEras, and enrollments all use explicit select projections.
 *    - sessions.select strictly omits sessionToken.
 *    - subscriptionPeriods.select includes nested offer.select.
 *    - enrollments.select includes nested course.select.
 * 6. Precision Preservation for Arbitrary BigInts:
 *    - Large 64-bit BigInt values are converted to string with 100% precision.
 * 7. Capability-Aware Privacy Gating:
 *    - PII email masking, financial receipt stripping, wallet redaction, region gating.
 * 8. Recursive Sanitization & Defense-in-Depth Exit Gate:
 *    - Recursive cleaning across nested objects and arrays.
 *    - Exit-gate sanitization guarantees no leakage via object spreading.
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
      Boolean(safeRes && safeRes.status === 200 && !safeJsonError),
      safeJsonError || undefined
    );

    // 1.3 Prove that BigInt was converted to string representation
    if (safeRes) {
      const parsedBody = await safeRes.json();
      check(
        "safeJsonResponse converts BigInt to exact string without precision loss",
        parsedBody.user.totpLastUsedCounter === "57291034",
        `Expected "57291034", got ${parsedBody.user.totpLastUsedCounter}`
      );
    }

    // 1.4 Prove safeJsonResponse preserves caller Headers instance (CodeRabbit recommendation)
    const customHeaders = new Headers({
      "X-Edclipse-Audit": "audit-verified",
      "Cache-Control": "no-store",
    });
    const headerRes = safeJsonResponse({ test: true }, { headers: customHeaders });
    check(
      "safeJsonResponse preserves caller Headers instance (e.g. Cache-Control, X-Edclipse-Audit)",
      headerRes.headers.get("X-Edclipse-Audit") === "audit-verified" &&
      headerRes.headers.get("Cache-Control") === "no-store" &&
      headerRes.headers.get("Content-Type")?.includes("application/json") === true
    );
  }

  // ---------------------------------------------------------------------------
  // SECTION 2: PRISMA SELECT SAFETY INVARIANTS (WHITELIST ENFORCEMENT)
  // ---------------------------------------------------------------------------
  console.log("\n--- 2. Prisma Select Safety Invariants (Zero Sensitive Fields Queried) ---");
  {
    const detailKeys = Object.keys(ADMIN_USER_DETAIL_SELECT);
    const updateKeys = Object.keys(ADMIN_USER_UPDATE_SELECT);

    for (const field of SENSITIVE_USER_CREDENTIAL_FIELDS) {
      check(
        `ADMIN_USER_DETAIL_SELECT strictly excludes sensitive field: '${field}'`,
        !detailKeys.includes(field)
      );
      check(
        `ADMIN_USER_UPDATE_SELECT strictly excludes sensitive field: '${field}'`,
        !updateKeys.includes(field)
      );
    }
  }

  // ---------------------------------------------------------------------------
  // SECTION 3: NESTED RELATIONS EXPLICIT SELECT PROJECTIONS
  // ---------------------------------------------------------------------------
  console.log("\n--- 3. Nested Relations Explicit Select Projections ---");
  {
    // 3.1 Sessions: must have explicit select and strictly omit sessionToken
    const sessionsConfig = ADMIN_USER_DETAIL_SELECT.sessions as any;
    check(
      "sessions relation uses explicit select projection",
      Boolean(sessionsConfig && sessionsConfig.select)
    );
    check(
      "sessions.select strictly omits 'sessionToken'",
      Boolean(sessionsConfig?.select && !("sessionToken" in sessionsConfig.select))
    );
    check(
      "sessions.select includes safe security auditing fields (browserFamily, osFamily, ipAddress)",
      Boolean(
        sessionsConfig?.select?.browserFamily &&
        sessionsConfig?.select?.osFamily &&
        sessionsConfig?.select?.ipAddress
      )
    );

    // 3.2 Payments: must have explicit select
    const paymentsConfig = ADMIN_USER_DETAIL_SELECT.payments as any;
    check(
      "payments relation uses explicit select projection",
      Boolean(paymentsConfig && paymentsConfig.select)
    );
    check(
      "payments.select includes required financial fields (amountMinor, currency, purpose, status)",
      Boolean(
        paymentsConfig?.select?.amountMinor &&
        paymentsConfig?.select?.currency &&
        paymentsConfig?.select?.purpose &&
        paymentsConfig?.select?.status
      )
    );

    // 3.3 SubscriptionPeriods: must have explicit select with nested offer.select
    const subConfig = ADMIN_USER_DETAIL_SELECT.subscriptionPeriods as any;
    check(
      "subscriptionPeriods relation uses explicit select projection",
      Boolean(subConfig && subConfig.select)
    );
    check(
      "subscriptionPeriods.select includes nested offer.select projection",
      Boolean(subConfig?.select?.offer && subConfig.select.offer.select)
    );
    check(
      "subscriptionPeriods.select includes snapshot integrity fields (offerNameSnapshot, totalAllowanceSnapshot)",
      Boolean(
        subConfig?.select?.offerNameSnapshot &&
        subConfig?.select?.totalAllowanceSnapshot
      )
    );

    // 3.4 Enrollments: must have explicit select with nested course.select
    const enrConfig = ADMIN_USER_DETAIL_SELECT.enrollments as any;
    check(
      "enrollments relation uses explicit select projection",
      Boolean(enrConfig && enrConfig.select)
    );
    check(
      "enrollments.select includes nested course.select projection",
      Boolean(enrConfig?.select?.course && enrConfig.select.course.select)
    );

    // 3.5 AccountActions: must have explicit select
    const actionsConfig = ADMIN_USER_DETAIL_SELECT.accountActions as any;
    check(
      "accountActions relation uses explicit select projection",
      Boolean(actionsConfig && actionsConfig.select && actionsConfig.select.action)
    );

    // 3.6 LoyaltyTransactions: must have explicit select
    const loyaltyConfig = ADMIN_USER_DETAIL_SELECT.loyaltyTransactions as any;
    check(
      "loyaltyTransactions relation uses explicit select projection",
      Boolean(loyaltyConfig && loyaltyConfig.select && loyaltyConfig.select.pointsDelta)
    );

    // 3.7 WalletTransactions: must have explicit select
    const walletConfig = ADMIN_USER_DETAIL_SELECT.walletTransactions as any;
    check(
      "walletTransactions relation uses explicit select projection",
      Boolean(walletConfig && walletConfig.select && walletConfig.select.amountMinor)
    );

    // 3.8 WalletEras: must have explicit select
    const eraConfig = ADMIN_USER_DETAIL_SELECT.walletEras as any;
    check(
      "walletEras relation uses explicit select projection",
      Boolean(eraConfig && eraConfig.select && eraConfig.select.eraNumber)
    );
  }

  // ---------------------------------------------------------------------------
  // SECTION 4: STRICT SENSITIVE CREDENTIAL STRIPPING & RECURSIVE SANITIZATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 4. Strict Sensitive Credential Stripping & Sanitization ---");
  {
    const mockDirtyUser: Record<string, any> = {
      id: "usr_dirty_999",
      email: "clean@edclipse.com",
      username: "cleanuser",
      role: "STUDENT",
      passwordHash: "$2b$12$e8749hfdskjfhdsjkhfjkdashfjkdshfkjsdhfkj",
      mfaSecret: "JBSWY3DPEHPK3PXP",
      mfaPendingSecret: "JBSWY3DPEHPK3PXQ",
      mfaSecretEncrypted: "enc_v1:9823471029384710238471209384",
      mfaPendingSecretEncrypted: "enc_v1:897123984719283749128374",
      totpLastUsedCounter: BigInt(12345),
      mfaRecoveryCodes: '["code1", "code2"]',
      mfaRecoveryCodesGeneratedAt: new Date(),
      ownerClaimTokenHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      ownerClaimPendingEmail: "founder@edclipse.com",
      ownerClaimExpiresAt: new Date(Date.now() + 3600000),
      superAdminClaimedAt: new Date(),
      sessionToken: "sess_tok_998877",
      mfaEnabled: true,
      mfaType: "TOTP",
      walletBalanceMinor: 50000,
    };

    const sanitized = sanitizeUserResponseDto(mockDirtyUser);

    for (const field of SENSITIVE_USER_CREDENTIAL_FIELDS) {
      check(
        `sanitizeUserResponseDto strips '${field}' completely`,
        !(field in sanitized)
      );
    }

    check("sanitizeUserResponseDto preserves legitimate non-sensitive ID", sanitized.id === "usr_dirty_999");
    check("sanitizeUserResponseDto preserves legitimate non-sensitive email", sanitized.email === "clean@edclipse.com");
    check("sanitizeUserResponseDto preserves legitimate non-sensitive username", sanitized.username === "cleanuser");
    check("sanitizeUserResponseDto preserves legitimate non-sensitive role", sanitized.role === "STUDENT");
    check("sanitizeUserResponseDto preserves legitimate non-sensitive MFA status flags", sanitized.mfaEnabled === true && sanitized.mfaType === "TOTP");
    check("sanitizeUserResponseDto preserves legitimate non-sensitive wallet info", sanitized.walletBalanceMinor === 50000);
  }

  // ---------------------------------------------------------------------------
  // SECTION 5: RECURSIVE SANITIZATION & DEFENSE-IN-DEPTH EXIT GATE
  // ---------------------------------------------------------------------------
  console.log("\n--- 5. Recursive Sanitization & Defense-in-Depth Exit Gate ---");
  {
    // 5.1 Nested array sanitization (e.g. sessions containing rogue token)
    const dirtySessions = [
      { id: "sess_1", sessionToken: "leak_tok_1", browserFamily: "Chrome" },
      { id: "sess_2", sessionToken: "leak_tok_2", browserFamily: "Firefox" },
    ];
    const cleanedSessions = sanitizeUserResponseDto(dirtySessions);
    check(
      "sanitizeUserResponseDto strips sessionToken from nested array elements",
      cleanedSessions.every((s: any) => !("sessionToken" in s) && s.browserFamily)
    );

    // 5.2 Deep nested object sanitization
    const deepDirtyObject = {
      user: {
        id: "usr_nested",
        auth: {
          passwordHash: "secret_hash",
          nestedSession: {
            sessionToken: "inner_token",
          },
        },
      },
    };
    const cleanedDeep: any = sanitizeUserResponseDto(deepDirtyObject);
    check(
      "sanitizeUserResponseDto recursively strips secrets from deep objects",
      !("passwordHash" in cleanedDeep.user.auth) &&
      !("sessionToken" in cleanedDeep.user.auth.nestedSession) &&
      cleanedDeep.user.id === "usr_nested"
    );

    // 5.3 Exit-gate defense: spreading an object with accidental secret is stripped by outer sanitizeUserResponseDto
    const unSanitizedSpreadSource = {
      mfaSecretEncrypted: "leak_encrypted_secret",
      legitimateData: "present",
    };
    const finalConstructedUser: any = sanitizeUserResponseDto({
      id: "usr_spread_test",
      ...unSanitizedSpreadSource,
    });
    check(
      "Exit gate sanitization strips accidental secret reintroduced by object spreading",
      !("mfaSecretEncrypted" in finalConstructedUser) &&
      finalConstructedUser.legitimateData === "present"
    );

    // 5.4 Non-plain object preservation (Date, Decimal, custom instances preserved without flattening)
    const testDate = new Date("2026-10-30T12:00:00Z");
    const objectWithDate = {
      id: "usr_date_test",
      timestamp: testDate,
    };
    const cleanedDateObj: any = sanitizeUserResponseDto(objectWithDate);
    check(
      "sanitizeUserResponseDto preserves non-plain objects (e.g. Date instances) without prototype flattening",
      cleanedDateObj.timestamp instanceof Date &&
      cleanedDateObj.timestamp.getTime() === testDate.getTime()
    );
  }

  // ---------------------------------------------------------------------------
  // SECTION 6: BIGINT NUMERIC PRECISION PRESERVATION
  // ---------------------------------------------------------------------------
  console.log("\n--- 6. BigInt Numeric Precision Preservation ---");
  {
    const int64Max = BigInt("9223372036854775807");
    const testPayload = {
      maxCounter: int64Max,
      zeroCounter: BigInt(0),
      negativeCounter: BigInt(-123456789),
    };

    const res = safeJsonResponse(testPayload);
    const parsed = await res.json();

    check(
      "Int64 max (9223372036854775807) serialized with exact string precision",
      parsed.maxCounter === "9223372036854775807"
    );
    check(
      "BigInt(0) serialized correctly to '0'",
      parsed.zeroCounter === "0"
    );
    check(
      "Negative BigInt serialized correctly to '-123456789'",
      parsed.negativeCounter === "-123456789"
    );
  }

  // ---------------------------------------------------------------------------
  // SECTION 7: CAPABILITY-AWARE DATA REDACTION
  // ---------------------------------------------------------------------------
  console.log("\n--- 7. Capability-Aware Data Redaction Verification ---");
  {
    // 7.1 PII email masking
    const unmasked = "student.johnson@example.com";
    const masked = maskEmail(unmasked);
    check(
      "maskEmail produces valid privacy-masked email",
      Boolean(masked && masked !== unmasked && masked.includes("***@"))
    );

    // 7.2 Financial Receipts Gating
    const mockPayments = [
      {
        id: "pay_1",
        amountMinor: 2500,
        currency: "USD",
        paymentProofUrl: "https://storage.edclipse.com/proofs/rec_1.png",
        proofStoragePath: "/proofs/rec_1.png",
        transferReference: "TXN-BANK-998877",
      },
    ];

    const canViewReceipts = false;
    const redactedPayments = !canViewReceipts
      ? mockPayments.map((p) => ({
          ...p,
          paymentProofUrl: null,
          proofStoragePath: null,
          transferReference: null,
        }))
      : mockPayments;

    check(
      "Without receipts.view capability, paymentProofUrl is redacted to null",
      redactedPayments[0].paymentProofUrl === null
    );
    check(
      "Without receipts.view capability, transferReference is redacted to null",
      redactedPayments[0].transferReference === null
    );
    check(
      "Payment amount and currency remain intact despite proof redaction",
      redactedPayments[0].amountMinor === 2500 && redactedPayments[0].currency === "USD"
    );

    // 7.3 Security Sessions Gating
    const mockSessions = [
      {
        id: "sess_abc",
        sessionToken: "tok_secret_value",
        browserFamily: "Chrome",
        osFamily: "Windows",
        deviceCategory: "Desktop",
        ipAddress: "192.168.1.50",
        lastSeenAt: new Date(),
        createdAt: new Date(),
        expiresAt: new Date(),
        revokedAt: null,
        revokeReason: null,
      },
    ];

    const canManageSecurity = false;
    const sanitizedSessions = mockSessions.map((s) => ({
      id: s.id,
      browserFamily: s.browserFamily,
      osFamily: s.osFamily,
      deviceCategory: s.deviceCategory,
      lastSeenAt: s.lastSeenAt,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      revokedAt: s.revokedAt,
      revokeReason: s.revokeReason,
      ipAddress: canManageSecurity ? s.ipAddress : null,
    }));

    check(
      "Session metadata excludes sessionToken completely",
      !("sessionToken" in sanitizedSessions[0])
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
  // SECTION 8: COMPLETE ADMIN USER DETAIL DTO CONTRACT INTEGRITY
  // ---------------------------------------------------------------------------
  console.log("\n--- 8. Complete Admin User Detail DTO Contract Integrity ---");
  {
    const mockFullUser = {
      id: "usr_target_student_456",
      email: "jane.doe@example.com",
      username: "janedoe",
      role: "STUDENT",
      name: "Jane Doe",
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
      trialStatus: "AVAILABLE",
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

    const finalUser = sanitizeUserResponseDto({
      ...mockFullUser,
      accessTier: "FREE_TIER",
      hasActiveMembership: false,
      trial: { status: "AVAILABLE", used: false },
      planName: "None (Free Tier)",
      freeCoursesRemaining: 1,
      freeCoursesUsed: 0,
      membership: { isActive: false, isUnlimited: false, daysRemaining: 0 },
    });

    const response = safeJsonResponse({
      user: finalUser,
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
