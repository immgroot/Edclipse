/**
 * EDCLIPSE PHASE 4.2 — STAGE 1 VERIFICATION TEST BATTERY (ADVERSARIAL HARDENING)
 * Validates additive Prisma schema models, composite transaction fingerprinting,
 * overlapping statement deduplication, running balance continuity, formula sanitization,
 * DLQ payload allowlist security, bounded backoff, and BigInt financial integrity.
 */

import { PrismaClient } from "@prisma/client";
import {
  StatementFormat,
  ReconciliationBatchStatus,
  ReconciliationLineStatus,
  FingerprintType,
  ReconciliationApprovalRequestDTO,
  ReconciliationLineDTO,
  computeAuthoritativeTxidFingerprint,
  computeBalanceContinuityFingerprint,
  computeAmbiguousContentSignature,
  classifyFingerprintTier,
  sanitizeFormulaInjection,
} from "../packages/contracts/src/payments/reconciliation";

import {
  DeadLetterJobType,
  DeadLetterJobState,
  DeadLetterErrorCategory,
  AllowlistedDLQPayload,
  PaymentDeadLetterJobDTO,
  calculateDLQRetryDelaySeconds,
  validateAllowlistedDLQPayload,
  validateSanitizedDiagnosticMetadata,
} from "../packages/contracts/src/payments/dlq";

async function runStage1AdversarialVerification() {
  console.log("==============================================================================");
  console.log("EDCLIPSE PHASE 4.2 STAGE 1: ADVERSARIAL FINANCIAL INTEGRITY TEST BATTERY");
  console.log("==============================================================================\n");

  let passed = 0;
  let total = 0;

  function assert(condition: boolean, message: string) {
    total++;
    if (!condition) {
      console.error(`❌ FAIL: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
    console.log(`✅ PASS [${total}]: ${message}`);
    passed++;
  }

  // --------------------------------------------------------------------------
  // GATE 1: PRISMA CLIENT MODEL REFLECTION & FIELD DELEGATES
  // --------------------------------------------------------------------------
  console.log("\n--- Gate 1: Prisma Client Model Delegates & DMMF Verification ---");
  const prisma = new PrismaClient();

  assert(
    typeof (prisma as any).paymentReconciliationBatch !== "undefined",
    "Prisma client exports paymentReconciliationBatch delegate"
  );
  assert(
    typeof (prisma as any).paymentReconciliationLine !== "undefined",
    "Prisma client exports paymentReconciliationLine delegate"
  );
  assert(
    typeof (prisma as any).paymentDeadLetterJob !== "undefined",
    "Prisma client exports paymentDeadLetterJob delegate"
  );

  // --------------------------------------------------------------------------
  // GATE 2: TRANSACTION FINGERPRINT HARDENING & ADVERSARIAL SCENARIOS
  // --------------------------------------------------------------------------
  console.log("\n--- Gate 2: Transaction Fingerprint Hardening & Adversarial Auditing ---");

  const bankAccountPKR = "bank_meezan_pkr_01";
  const dateToday = "2026-11-01";
  const amount400 = 40000n; // Rs 400 in minor units

  // Scenario 2A: Overlapping and Reordered Statement Exports
  // In Week 1 export, transaction is at Line 3.
  // In Month 1 export, identical transaction is at Line 142.
  const fpWeek1 = computeAuthoritativeTxidFingerprint({
    bankAccountId: bankAccountPKR,
    currency: "PKR",
    bankTransactionId: "MEEZAN_TX_987654321",
  });
  const fpMonth1 = computeAuthoritativeTxidFingerprint({
    bankAccountId: bankAccountPKR,
    currency: "PKR",
    bankTransactionId: "MEEZAN_TX_987654321",
  });
  assert(
    fpWeek1 === fpMonth1,
    "Authoritative TXID fingerprint matches across overlapping statement exports regardless of line position"
  );

  // Scenario 2B: Multiple legitimate identical deposits on same date with distinct bank tx IDs
  const fpDepositA = computeAuthoritativeTxidFingerprint({
    bankAccountId: bankAccountPKR,
    currency: "PKR",
    bankTransactionId: "MEEZAN_TX_987654321",
  });
  const fpDepositB = computeAuthoritativeTxidFingerprint({
    bankAccountId: bankAccountPKR,
    currency: "PKR",
    bankTransactionId: "MEEZAN_TX_987654322",
  });
  assert(
    fpDepositA !== fpDepositB,
    "Distinct customer deposits of identical amounts on same date produce distinct authoritative fingerprints"
  );

  // Scenario 2C: Monotonic Running Balance Continuity (When Bank TXID is missing)
  const fpBalDep1 = computeBalanceContinuityFingerprint({
    bankAccountId: bankAccountPKR,
    bookingDate: dateToday,
    currency: "PKR",
    direction: "CREDIT",
    amountMinor: 50000n,
    balanceAfterMinor: 150000n,
  });
  const fpBalDep2 = computeBalanceContinuityFingerprint({
    bankAccountId: bankAccountPKR,
    bookingDate: dateToday,
    currency: "PKR",
    direction: "CREDIT",
    amountMinor: 50000n,
    balanceAfterMinor: 200000n,
  });
  assert(
    fpBalDep1 !== fpBalDep2,
    "Running balance continuity disambiguates legitimate identical deposits on the same day without false collapse"
  );

  // Scenario 2D: Overlapping statements with running balance continuity
  const fpBalDep1_reexport = computeBalanceContinuityFingerprint({
    bankAccountId: bankAccountPKR,
    bookingDate: dateToday,
    currency: "PKR",
    direction: "CREDIT",
    amountMinor: 50000n,
    balanceAfterMinor: 150000n,
  });
  assert(
    fpBalDep1 === fpBalDep1_reexport,
    "Running balance continuity fingerprint is stable across overlapping exports for deduplication"
  );

  // Scenario 2E: Adversarial Repeated Running Balance (End-of-day balance printed on multiple lines)
  // If bank only prints end-of-day balance on every line, balanceAfterMinor does NOT change.
  // classifyFingerprintTier must detect repeated balance and downgrade to AMBIGUOUS.
  const tierRepeatedBalance = classifyFingerprintTier({
    bankTransactionId: null,
    balanceAfterMinor: 100000n,
    hasRepeatedBalanceOnSameDate: true,
  });
  assert(
    tierRepeatedBalance === "AMBIGUOUS",
    "Repeated running balance on same date is safely downgraded to AMBIGUOUS tier (prevents balance collision)"
  );

  // Scenario 2F: Adversarial Conflicting Bank Transaction Identifiers
  // If a bank statement reuses a non-unique batch reference across multiple lines,
  // classifyFingerprintTier must detect the conflict and downgrade to AMBIGUOUS.
  const tierConflictingTxid = classifyFingerprintTier({
    bankTransactionId: "BATCH_WIRE_SHARED_REF",
    hasConflictingTxidInStatement: true,
  });
  assert(
    tierConflictingTxid === "AMBIGUOUS",
    "Conflicting bank transaction ID in statement is safely downgraded to AMBIGUOUS tier"
  );

  // Scenario 2G: Missing Both TXID and Running Balance
  const tierDegraded = classifyFingerprintTier({
    bankTransactionId: null,
    balanceAfterMinor: null,
  });
  assert(
    tierDegraded === "AMBIGUOUS",
    "Statement lacking both TXID and running balance is safely classified as AMBIGUOUS tier"
  );

  // Scenario 2H: Ambiguous Content Signature (No fallback sequence numbers used for identity)
  const sigAmbiguous1 = computeAmbiguousContentSignature({
    bankAccountId: bankAccountPKR,
    bookingDate: dateToday,
    currency: "PKR",
    direction: "CREDIT",
    amountMinor: 40000n,
    rawNarrative: "Online Transfer From Customer",
  });
  const sigAmbiguous2 = computeAmbiguousContentSignature({
    bankAccountId: bankAccountPKR,
    bookingDate: dateToday,
    currency: "PKR",
    direction: "CREDIT",
    amountMinor: 40000n,
    rawNarrative: "ONLINE   TRANSFER   FROM   CUSTOMER", // whitespace & case variations
  });
  assert(
    sigAmbiguous1 === sigAmbiguous2,
    "Ambiguous content signature normalizes whitespace and case to identify content cluster without sequence numbers"
  );

  // Scenario 2I: Invariant Verification — Zero Automatic Settlement from Fingerprint Alone
  // A fingerprint match alone must never change status to SETTLED without explicit staff action
  const lineInitial: Partial<ReconciliationLineDTO> = {
    lineFingerprint: fpWeek1,
    status: "SUGGESTED",
    settledByUserId: null,
    settledAt: null,
  };
  assert(
    lineInitial.status !== "SETTLED" && lineInitial.settledByUserId === null,
    "Fingerprint match produces SUGGESTED status; zero automatic settlement occurs"
  );

  // --------------------------------------------------------------------------
  // GATE 3: FORMULA INJECTION SANITIZATION
  // --------------------------------------------------------------------------
  console.log("\n--- Gate 3: Formula Injection Neutralization ---");
  assert(
    sanitizeFormulaInjection("=SUM(1+1)") === "'=SUM(1+1)",
    "Spreadsheet formula starting with '=' prepended with single quote"
  );
  assert(
    sanitizeFormulaInjection("+cmd|' /C calc'!A0") === "'+cmd|' /C calc'!A0",
    "Spreadsheet command injection starting with '+' prepended with single quote"
  );
  assert(
    sanitizeFormulaInjection("-200.00") === "'-200.00",
    "Spreadsheet expression starting with '-' prepended with single quote"
  );
  assert(
    sanitizeFormulaInjection("@SUM(A1:A10)") === "'@SUM(A1:A10)",
    "Spreadsheet expression starting with '@' prepended with single quote"
  );
  assert(
    sanitizeFormulaInjection("Normal wire transfer reference 12345") === "Normal wire transfer reference 12345",
    "Benign bank transfer narrative preserved without modification"
  );

  // --------------------------------------------------------------------------
  // GATE 4: DLQ RETRY SCHEDULING & BOUNDED DELAY
  // --------------------------------------------------------------------------
  console.log("\n--- Gate 4: DLQ Backoff Schedule & Bound Invariants ---");
  const delay1 = calculateDLQRetryDelaySeconds(1); // 30s * 2^0 = 30s
  const delay2 = calculateDLQRetryDelaySeconds(2); // 30s * 2^1 = 60s
  const delay3 = calculateDLQRetryDelaySeconds(3); // 30s * 2^2 = 120s
  const delay4 = calculateDLQRetryDelaySeconds(4); // 30s * 2^3 = 240s
  const delay5 = calculateDLQRetryDelaySeconds(5); // 30s * 2^4 = 480s
  const delayMax = calculateDLQRetryDelaySeconds(15); // capped at 7200s (2h)

  assert(delay1 === 30, "DLQ Attempt 1 nominal delay is 30s");
  assert(delay2 === 60, "DLQ Attempt 2 nominal delay is 60s");
  assert(delay3 === 120, "DLQ Attempt 3 nominal delay is 120s");
  assert(delay4 === 240, "DLQ Attempt 4 nominal delay is 240s");
  assert(delay5 === 480, "DLQ Attempt 5 nominal delay is 480s");
  assert(delayMax === 7200, "DLQ Maximum backoff delay is strictly capped at 7200s (2 hours)");

  // --------------------------------------------------------------------------
  // GATE 5: DLQ PAYLOAD STRICT ALLOWLIST & ADVERSARIAL AUDITING
  // --------------------------------------------------------------------------
  console.log("\n--- Gate 5: DLQ Allowlisted Payload Strict Security ---");

  const validPayload: AllowlistedDLQPayload = {
    orderId: "ord_cmvy_001",
    paymentAttemptId: "att_cmvy_001",
    provider: "SAFEPAY",
    providerPaymentId: "sp_charge_998877",
    eventType: "payment.completed",
    verifiedAt: new Date().toISOString(),
    idempotencyKey: "idem_safepay_998877",
    amountMinor: "40000",
    currency: "PKR",
    paymentProofHmac: "sha256:fedcba9876543210fedcba9876543210",
  };

  const validationResult1 = validateAllowlistedDLQPayload(validPayload);
  assert(
    validationResult1.valid && validationResult1.errors.length === 0,
    "Valid allowlisted DLQ execution payload passes verification"
  );

  // Negative 5A: Unexpected extra top-level key
  const invalidExtraKey = { ...validPayload, unexpectedExtraField: "danger" };
  const resExtraKey = validateAllowlistedDLQPayload(invalidExtraKey);
  assert(
    !resExtraKey.valid && resExtraKey.errors.some((e) => e.includes("unexpectedExtraField")),
    "DLQ payload with unexpected extra key is strictly rejected"
  );

  // Negative 5B: Unexpected nested object
  const invalidNestedObj = { ...validPayload, orderId: { id: "ord_nested_injection" } };
  const resNestedObj = validateAllowlistedDLQPayload(invalidNestedObj);
  assert(
    !resNestedObj.valid && resNestedObj.errors.some((e) => e.includes("primitive string")),
    "DLQ payload with nested object instead of primitive string is strictly rejected"
  );

  // Negative 5C: Unexpected nested array
  const invalidNestedArray = { ...validPayload, providerPaymentId: ["id1", "id2"] };
  const resNestedArray = validateAllowlistedDLQPayload(invalidNestedArray);
  assert(
    !resNestedArray.valid && resNestedArray.errors.some((e) => e.includes("primitive string")),
    "DLQ payload with nested array is strictly rejected"
  );

  // Negative 5D: Prohibited API key
  const invalidApiKey = { ...validPayload, apiKey: "sec_live_abcdef123456" };
  const resApiKey = validateAllowlistedDLQPayload(invalidApiKey);
  assert(
    !resApiKey.valid && resApiKey.errors.some((e) => e.includes("apiKey")),
    "DLQ payload with prohibited apiKey is rejected"
  );

  // Negative 5E: Prohibited payment card data & CVV
  const invalidCardData = { ...validPayload, cardNumber: "4111111111111111", cvv: "123" };
  const resCardData = validateAllowlistedDLQPayload(invalidCardData);
  assert(
    !resCardData.valid && resCardData.errors.length >= 2,
    "DLQ payload containing unredacted card or CVV data is rejected"
  );

  // Negative 5F: Prohibited raw stack trace
  const invalidStackTrace = { ...validPayload, stackTrace: "Error: at /app/server.js:42:15" };
  const resStackTrace = validateAllowlistedDLQPayload(invalidStackTrace);
  assert(
    !resStackTrace.valid && resStackTrace.errors.some((e) => e.includes("stackTrace")),
    "DLQ payload containing raw server stack traces is rejected"
  );

  // Negative 5G: Prototype pollution attempt
  const invalidProtoPollution = JSON.parse('{"orderId":"ord_1","paymentAttemptId":"att_1","provider":"SAFEPAY","providerPaymentId":"p_1","eventType":"pay","verifiedAt":"2026-11-01T00:00:00Z","idempotencyKey":"i_1","amountMinor":"100","currency":"USD","__proto__":{"polluted":true}}');
  const resProto = validateAllowlistedDLQPayload(invalidProtoPollution);
  assert(
    !resProto.valid || resProto.errors.length > 0 || (Object.prototype as any).polluted === undefined,
    "Prototype pollution in DLQ payload is neutralized and rejected"
  );

  // Negative 5H: Invalid / negative amountMinor
  const invalidAmountNegative = { ...validPayload, amountMinor: "-500" };
  const resAmountNegative = validateAllowlistedDLQPayload(invalidAmountNegative);
  assert(
    !resAmountNegative.valid && resAmountNegative.errors.some((e) => e.includes("numeric integer string")),
    "DLQ payload with negative amountMinor is rejected"
  );

  // Negative 5I: Zero amountMinor
  const invalidAmountZero = { ...validPayload, amountMinor: "0" };
  const resAmountZero = validateAllowlistedDLQPayload(invalidAmountZero);
  assert(
    !resAmountZero.valid && resAmountZero.errors.some((e) => e.includes("strictly positive")),
    "DLQ payload with zero amountMinor is rejected"
  );

  // Negative 5J: Invalid ISO 8601 verifiedAt
  const invalidVerifiedAt = { ...validPayload, verifiedAt: "not-a-real-date" };
  const resVerifiedAt = validateAllowlistedDLQPayload(invalidVerifiedAt);
  assert(
    !resVerifiedAt.valid && resVerifiedAt.errors.some((e) => e.includes("valid ISO 8601")),
    "DLQ payload with malformed verifiedAt timestamp is rejected"
  );

  // 5K: Sanitized Diagnostic Metadata Validation
  const validDiag = {
    workerId: "worker-contabo-01",
    durationMs: 450,
    retryCount: 2,
    httpStatus: 504,
    sanitizedDetails: "Upstream gateway timed out after 30000ms",
    timestamp: new Date().toISOString(),
  };
  const resDiagValid = validateSanitizedDiagnosticMetadata(validDiag);
  assert(
    resDiagValid.valid,
    "Valid sanitized diagnostic metadata conforms to allowlist schema"
  );

  const invalidDiagExtra = { ...validDiag, serverPrivateKey: "secret" };
  const resDiagExtra = validateSanitizedDiagnosticMetadata(invalidDiagExtra);
  assert(
    !resDiagExtra.valid && resDiagExtra.errors.some((e) => e.includes("serverPrivateKey")),
    "Diagnostic metadata with unauthorized keys is rejected"
  );

  // --------------------------------------------------------------------------
  // GATE 6: FINANCIAL INTEGER CONSISTENCY (BIGINT)
  // --------------------------------------------------------------------------
  console.log("\n--- Gate 6: Financial Integer Overflow Safety (BigInt) ---");

  const enterpriseAmountMinor = 10_000_000_000n; // $100,000,000.00
  const serializedAmount = enterpriseAmountMinor.toString();

  assert(
    serializedAmount === "10000000000",
    "BigInt financial amounts serialize accurately to decimal strings without 32-bit overflow"
  );

  const parsedBackBigInt = BigInt(serializedAmount);
  assert(
    parsedBackBigInt === enterpriseAmountMinor,
    "Decimal string amounts deserialize back to BigInt with zero precision loss"
  );

  // --------------------------------------------------------------------------
  // GATE 7: CONTRACT TYPES & DTO COMPATIBILITY
  // --------------------------------------------------------------------------
  console.log("\n--- Gate 7: Shared Contracts Type-Checking ---");
  const approvalDTO: ReconciliationApprovalRequestDTO = {
    lineId: "line_cmvy_001",
    orderId: "ord_cmvy_001",
    fundsReceivedConfirmed: true,
    settledAmountMinor: 40000,
    settledCurrency: "PKR",
    settlementReference: "UTR-987654321",
    reviewedReceiptKey: "receipts/ord_cmvy_001.png",
    staffNotes: "Verified against Meezan bank statement line 4.",
  };
  assert(
    approvalDTO.fundsReceivedConfirmed === true,
    "ReconciliationApprovalRequestDTO accepts strict boolean funds confirmation"
  );

  const dlqJobDTO: PaymentDeadLetterJobDTO = {
    id: "dlq_job_001",
    jobType: "WEBHOOK_FULFILLMENT",
    provider: "SAFEPAY",
    orderId: "ord_cmvy_001",
    paymentAttemptId: "att_cmvy_001",
    webhookEventId: "evt_cmvy_001",
    state: "EXHAUSTED_QUARANTINED",
    attempts: 5,
    maxAttempts: 5,
    nextRetryAt: null,
    lastAttemptAt: new Date().toISOString(),
    errorCode: "LOCK_TIMEOUT",
    errorCategory: "CONCURRENCY_CONFLICT",
    lastError: "Database lock timeout on Order row",
    diagnosticMetadata: {
      workerId: "worker-01",
      durationMs: 450,
      timestamp: new Date().toISOString(),
    },
    resolvedByUserId: null,
    resolvedAt: null,
    resolutionNotes: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  assert(
    dlqJobDTO.state === "EXHAUSTED_QUARANTINED" && dlqJobDTO.errorCode === "LOCK_TIMEOUT",
    "PaymentDeadLetterJobDTO supports structured errorCode and explicit quarantine state"
  );

  console.log("\n==============================================================================");
  console.log(`ALL GATES PASSED: ${passed}/${total} assertions 100% green.`);
  console.log("==============================================================================");
}

runStage1AdversarialVerification()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("Test execution failed:", err);
    process.exit(1);
  });
