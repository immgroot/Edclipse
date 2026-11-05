import crypto from "crypto";
import { PaymentProvider, PaymentVerificationProof } from "./types-5-0";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0 Ã¢â‚¬â€ AUTHORITATIVE PAYMENT VERIFICATION PROOF ENGINE
 * ============================================================================
 *
 * Invariants:
 * 1. Proofs are cryptographically unforgeable: signed with an internal server HMAC key.
 * 2. Proofs bind the full tuple:
 *    (provider, providerPaymentId, orderNumber, amountMinor, currency, authoritativeSource, timestamp).
 * 3. Constant-time comparison prevents timing attacks.
 * 4. Untrusted callers or client browsers CANNOT supply a valid proof.
 */

// Internal server-only secret:
// Generated per-process lifecycle if not configured in env.
// This secret NEVER leaves backend memory and is NEVER exposed to client bundles.
const SERVER_PROOF_SECRET: string =
  process.env.PAYMENT_INTERNAL_PROOF_SECRET ||
  process.env.PAYMENT_PROOF_HMAC_SECRET ||
  (process.env.NODE_ENV === "production"
    ? crypto.randomBytes(32).toString("hex")
    : "edclipse_core_dev_test_proof_secret_2026_unforgeable");

export interface GenerateProofParams {
  provider: PaymentProvider;
  providerPaymentId: string;
  orderNumber: string;
  amountMinor: number;
  currency: string;
  authoritativeSource: PaymentVerificationProof["authoritativeSource"];
  verifiedAt?: Date;
}

/**
 * Generates an authoritative, unforgeable cryptographic proof of payment verification.
 * MUST only be invoked by trusted server-side engines (e.g. after adapter cryptographic webhook check).
 */
export function createAuthoritativePaymentProof(
  params: GenerateProofParams
): PaymentVerificationProof {
  const verifiedAt = params.verifiedAt || new Date();
  const isoTimestamp = verifiedAt.toISOString();

  // Canonical preimage strictly binding all critical transaction parameters
  const preimage = [
    params.provider,
    params.providerPaymentId,
    params.orderNumber,
    params.amountMinor.toString(),
    params.currency.toUpperCase(),
    params.authoritativeSource,
    isoTimestamp,
  ].join(":::");

  const proofSignature = crypto
    .createHmac("sha256", SERVER_PROOF_SECRET)
    .update(preimage)
    .digest("hex");

  return {
    signatureVerified: true,
    provider: params.provider,
    providerPaymentId: params.providerPaymentId,
    orderNumber: params.orderNumber,
    amountMinor: params.amountMinor,
    currency: params.currency.toUpperCase(),
    verifiedAt,
    authoritativeSource: params.authoritativeSource,
    proofSignature,
  };
}

export interface VerifyProofExpectations {
  expectedProvider?: PaymentProvider;
  expectedProviderPaymentId?: string;
  expectedOrderNumber?: string;
  expectedAmountMinor?: number;
  expectedCurrency?: string;
}

export interface ProofVerificationResult {
  isValid: boolean;
  code?: string;
  error?: string;
}

/**
 * Validates the authenticity and consistency of a payment verification proof.
 * Fails closed if the proof is missing, unverified, forged, or inconsistent with target parameters.
 */
export function verifyPaymentProofAuthenticity(
  proof: PaymentVerificationProof | undefined,
  expectations: VerifyProofExpectations = {}
): ProofVerificationResult {
  if (!proof) {
    return {
      isValid: false,
      code: "MISSING_VERIFICATION_PROOF",
      error: "Untrusted payment confirmation: Cryptographic verification proof is missing.",
    };
  }

  if (proof.signatureVerified !== true) {
    return {
      isValid: false,
      code: "PROOF_NOT_VERIFIED",
      error: "Untrusted payment confirmation: Verification proof explicitly indicates unverified signature.",
    };
  }

  if (!proof.proofSignature || typeof proof.proofSignature !== "string") {
    return {
      isValid: false,
      code: "MISSING_PROOF_SIGNATURE",
      error: "Untrusted payment confirmation: Verification proof lacks authoritative HMAC signature (plain boolean flags rejected).",
    };
  }

  // Recalculate authoritative signature over canonical preimage
  const isoTimestamp =
    proof.verifiedAt instanceof Date
      ? proof.verifiedAt.toISOString()
      : new Date(proof.verifiedAt).toISOString();

  const preimage = [
    proof.provider,
    proof.providerPaymentId,
    proof.orderNumber,
    (proof.amountMinor ?? 0).toString(),
    (proof.currency || "").toUpperCase(),
    proof.authoritativeSource,
    isoTimestamp,
  ].join(":::");

  const expectedSignature = crypto
    .createHmac("sha256", SERVER_PROOF_SECRET)
    .update(preimage)
    .digest("hex");

  // Constant-time comparison to prevent timing attacks
  const proofSigBuf = Buffer.from(proof.proofSignature, "hex");
  const expectedSigBuf = Buffer.from(expectedSignature, "hex");

  if (
    proofSigBuf.length !== expectedSigBuf.length ||
    !crypto.timingSafeEqual(proofSigBuf, expectedSigBuf)
  ) {
    return {
      isValid: false,
      code: "FORGED_PROOF_SIGNATURE",
      error: "Security breach blocked: Verification proof signature does not match server authority (forged proof rejected).",
    };
  }

  // Cross-check parameter bindings against fulfillment target
  if (expectations.expectedProvider && proof.provider !== expectations.expectedProvider) {
    return {
      isValid: false,
      code: "PROOF_PROVIDER_MISMATCH",
      error: `Proof provider "${proof.provider}" does not match target attempt provider "${expectations.expectedProvider}".`,
    };
  }

  if (
    expectations.expectedProviderPaymentId &&
    proof.providerPaymentId !== expectations.expectedProviderPaymentId
  ) {
    return {
      isValid: false,
      code: "PROOF_TRANSACTION_MISMATCH",
      error: `Proof transaction ID "${proof.providerPaymentId}" does not match target attempt transaction ID "${expectations.expectedProviderPaymentId}".`,
    };
  }

  if (
    expectations.expectedOrderNumber &&
    proof.orderNumber !== expectations.expectedOrderNumber
  ) {
    return {
      isValid: false,
      code: "PROOF_ORDER_MISMATCH",
      error: `Proof order number "${proof.orderNumber}" does not match target order "${expectations.expectedOrderNumber}".`,
    };
  }

  if (
    typeof expectations.expectedAmountMinor === "number" &&
    proof.amountMinor !== expectations.expectedAmountMinor
  ) {
    return {
      isValid: false,
      code: "PROOF_AMOUNT_MISMATCH",
      error: `Proof amount "${proof.amountMinor}" does not match target paid amount "${expectations.expectedAmountMinor}".`,
    };
  }

  if (
    expectations.expectedCurrency &&
    proof.currency.toUpperCase() !== expectations.expectedCurrency.toUpperCase()
  ) {
    return {
      isValid: false,
      code: "PROOF_CURRENCY_MISMATCH",
      error: `Proof currency "${proof.currency}" does not match target currency "${expectations.expectedCurrency}".`,
    };
  }

  return { isValid: true };
}
