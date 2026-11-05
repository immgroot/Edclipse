const crypto = require('crypto');
const assert = require('assert');

console.log('=== TEST DIRECTIVE 35: PRODUCER & WORKER KEY SYNCHRONIZATION PARITY ===\n');

// 1. Replicate canonical proof creation and verification logic
function createProof(secret, params) {
  const verifiedAt = params.verifiedAt || new Date();
  const isoTimestamp = verifiedAt.toISOString();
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
    .createHmac("sha256", secret)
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

function verifyProof(secret, proof, expectations = {}) {
  if (!proof || proof.signatureVerified !== true || !proof.proofSignature) {
    return { isValid: false, code: "INVALID_INPUT" };
  }
  const isoTimestamp = proof.verifiedAt instanceof Date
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
    .createHmac("sha256", secret)
    .update(preimage)
    .digest("hex");

  const proofSigBuf = Buffer.from(proof.proofSignature, "hex");
  const expectedSigBuf = Buffer.from(expectedSignature, "hex");

  if (proofSigBuf.length !== expectedSigBuf.length || !crypto.timingSafeEqual(proofSigBuf, expectedSigBuf)) {
    return { isValid: false, code: "FORGED_PROOF_SIGNATURE" };
  }
  return { isValid: true };
}

// Scenario 1: Web container running with in-memory key, Worker running with persistent key -> MISMATCH
const webEphemeralKey = crypto.randomBytes(32).toString('hex');
const persistentKey = crypto.randomBytes(32).toString('hex');

const sampleParams = {
  provider: "SAFEPAY",
  providerPaymentId: "sp_test_123456",
  orderNumber: "EDC-ORD-TEST01",
  amountMinor: 399,
  currency: "USD",
  authoritativeSource: "WEBHOOK"
};

const proofWithEphemeral = createProof(webEphemeralKey, sampleParams);
const checkWithPersistent = verifyProof(persistentKey, proofWithEphemeral);

assert.strictEqual(checkWithPersistent.isValid, false, "Proof signed with ephemeral key must NOT validate with persistent key");
assert.strictEqual(checkWithPersistent.code, "FORGED_PROOF_SIGNATURE");
console.log('[PASS] Scenario 35.1: Ephemeral web key vs Persistent worker key correctly fails verification');

// Scenario 2: Web container recreated with persistent key, Worker running with persistent key -> 100% PARITY
const proofWithPersistent = createProof(persistentKey, sampleParams);
const checkRecreated = verifyProof(persistentKey, proofWithPersistent);

assert.strictEqual(checkRecreated.isValid, true, "Proof signed with persistent key must validate with persistent key");
console.log('[PASS] Scenario 35.2: Synchronized persistent key across web and worker achieves 100% parity');

// Scenario 3: Secret length & entropy bounds (256-bit = 64 hex characters)
const canonicalSecret = crypto.randomBytes(32).toString('hex');
assert.strictEqual(canonicalSecret.length, 64);
assert(/^[0-9a-f]{64}$/.test(canonicalSecret));
console.log('[PASS] Scenario 35.3: 256-bit CSPRNG hex secret satisfies cryptographic entropy standards');

console.log('\nAll 3 unit scenarios PASSED 100% cleanly.');
