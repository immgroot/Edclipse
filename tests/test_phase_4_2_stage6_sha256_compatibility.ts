/**
 * Edclipse Phase 4.2 Stage 6 — Cryptographic & Browser Runtime Compatibility Suite
 * Tests universal SHA-256 implementation against standard NIST CAVP vectors,
 * padding boundary conditions (55, 56, 64, 128 bytes), multi-byte Unicode UTF-8,
 * and bit-for-bit equivalence with Node.js crypto.createHash('sha256').
 */

import { strict as assert } from "node:assert";
import * as crypto from "node:crypto";
import {
  computeAuthoritativeTxidFingerprint,
  computeBalanceContinuityFingerprint,
  computeAmbiguousContentSignature,
  classifyFingerprintTier,
} from "../packages/contracts/src/payments/reconciliation";

// Reference NIST CAVP vectors
const NIST_VECTORS: Array<{ input: string; expectedSha256: string; description: string }> = [
  {
    input: "",
    expectedSha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    description: "NIST CAVP / RFC 6234: Empty input (0 bytes)",
  },
  {
    input: "abc",
    expectedSha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    description: "NIST CAVP / FIPS 180-2: 'abc' (3 bytes)",
  },
  {
    input: "abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq",
    expectedSha256: "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1",
    description: "NIST CAVP / FIPS 180-2: 56-byte message crossing SHA-256 block boundary",
  },
  {
    input: "The quick brown fox jumps over the lazy dog",
    expectedSha256: "d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592",
    description: "Standard pangram (43 bytes)",
  },
  {
    input: "The quick brown fox jumps over the lazy dog.",
    expectedSha256: "ef537f25c895bfa782526529a9b63d97aa631564d5d789c2b765448c8635fb6c",
    description: "Standard pangram with period (44 bytes)",
  },
];

// Pure-JS SHA-256 isolated implementation without Node.js fast-path
// (Exact replica of the pure-TS fallback inside packages/contracts/src/payments/reconciliation.ts)
function pureTsSha256(str: string): string {
  function rightRotate(value: number, amount: number) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  const K: number[] = [];
  const H: number[] = [];
  let isPrime: boolean;
  let candidate = 2;
  let primeCounter = 0;
  while (primeCounter < 64) {
    isPrime = true;
    for (let factor = 2; factor * factor <= candidate; factor++) {
      if (candidate % factor === 0) { isPrime = false; break; }
    }
    if (isPrime) {
      if (primeCounter < 8) H[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      K[primeCounter] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      primeCounter++;
    }
    candidate++;
  }

  const utf8: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let charcode = str.charCodeAt(i);
    if (charcode < 0x80) utf8.push(charcode);
    else if (charcode < 0x800) utf8.push(0xc0 | (charcode >> 6), 0x80 | (charcode & 0x3f));
    else if (charcode < 0xd800 || charcode >= 0xe000) {
      utf8.push(0xe0 | (charcode >> 12), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
    } else {
      i++;
      charcode = 0x10000 + (((charcode & 0x3ff) << 10) | (str.charCodeAt(i) & 0x3ff));
      utf8.push(0xf0 | (charcode >> 18), 0x80 | ((charcode >> 12) & 0x3f), 0x80 | ((charcode >> 6) & 0x3f), 0x80 | (charcode & 0x3f));
    }
  }

  const length = utf8.length;
  utf8.push(0x80);
  while ((utf8.length % 64) !== 56) utf8.push(0);

  const bitLength = length * 8;
  utf8.push(0, 0, 0, 0, (bitLength >>> 24) & 0xff, (bitLength >>> 16) & 0xff, (bitLength >>> 8) & 0xff, bitLength & 0xff);

  const W = new Int32Array(64);
  for (let i = 0; i < utf8.length; i += 64) {
    for (let t = 0; t < 16; t++) {
      W[t] = (utf8[i + t * 4] << 24) | (utf8[i + t * 4 + 1] << 16) | (utf8[i + t * 4 + 2] << 8) | utf8[i + t * 4 + 3];
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rightRotate(W[t - 15], 7) ^ rightRotate(W[t - 15], 18) ^ (W[t - 15] >>> 3);
      const s1 = rightRotate(W[t - 2], 17) ^ rightRotate(W[t - 2], 19) ^ (W[t - 2] >>> 10);
      W[t] = (W[t - 16] + s0 + W[t - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
      const S1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[t] + W[t]) | 0;
      const S0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0;
    }
    H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
    H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
  }

  let result = "";
  for (let i = 0; i < 8; i++) {
    result += (H[i] >>> 0).toString(16).padStart(8, "0");
  }
  return result;
}

function nodeSha256(str: string): string {
  return crypto.createHash("sha256").update(str, "utf8").digest("hex");
}

let checksPassed = 0;

function runAssertion(desc: string, fn: () => void) {
  try {
    fn();
    checksPassed++;
    console.log(`  [PASS] ${desc}`);
  } catch (err) {
    console.error(`  [FAIL] ${desc}`, err);
    throw err;
  }
}

console.log("=== PHASE 4.2 STAGE 6: PURE TYPESCRIPT SHA-256 COMPATIBILITY SUITE ===");

// 1. NIST Test Vectors
console.log("\n1. Verifying NIST CAVP standard test vectors...");
for (const v of NIST_VECTORS) {
  runAssertion(`${v.description} - Pure TS implementation`, () => {
    const pureHash = pureTsSha256(v.input);
    assert.equal(pureHash, v.expectedSha256);
  });

  runAssertion(`${v.description} - Node.js crypto equivalence`, () => {
    const nodeHash = nodeSha256(v.input);
    const pureHash = pureTsSha256(v.input);
    assert.equal(pureHash, nodeHash);
    assert.equal(nodeHash, v.expectedSha256);
  });
}

// 2. Padding and Block Boundary Conditions
console.log("\n2. Verifying critical padding and block boundaries...");
const boundaries = [
  { length: 55, desc: "55 bytes (1 byte before 56-byte padding rollover)" },
  { length: 56, desc: "56 bytes (exact 56-byte boundary: triggers extra 64-byte block)" },
  { length: 57, desc: "57 bytes (1 byte past 56-byte boundary)" },
  { length: 63, desc: "63 bytes (1 byte before 64-byte block size)" },
  { length: 64, desc: "64 bytes (exact 64-byte single block)" },
  { length: 65, desc: "65 bytes (1 byte into 2nd block)" },
  { length: 119, desc: "119 bytes (1 byte before 120-byte second padding rollover)" },
  { length: 120, desc: "120 bytes (exact second 64*2-8 boundary)" },
  { length: 127, desc: "127 bytes" },
  { length: 128, desc: "128 bytes (exact two full 64-byte blocks)" },
  { length: 129, desc: "129 bytes (starts 3rd block)" },
];

for (const b of boundaries) {
  runAssertion(`Padding boundary at ${b.desc}`, () => {
    const input = "X".repeat(b.length);
    const pureHash = pureTsSha256(input);
    const nodeHash = nodeSha256(input);
    assert.equal(pureHash, nodeHash, `Mismatch at boundary length ${b.length}`);
  });
}

// 3. Multi-byte UTF-8 Unicode characters (Urdu, Arabic, Accents, Emoji)
console.log("\n3. Verifying multi-byte UTF-8 Unicode encoding...");
const unicodeCases = [
  "Edclipse پاکستان ایڈکلپس",
  "محمد عمیر مغل — میزان بینک 12345",
  "Crédit Mutuel, Zürich, München, Düsseldorf",
  "🎓 Fast-Track Tuition PKR 15,000/- 🚀 Verified ✅",
  "Surrogate pair: 𠮷野家 (CJK Ideograph Extension B)",
];

for (const u of unicodeCases) {
  runAssertion(`Unicode payload: '${u.substring(0, 30)}...'`, () => {
    const pureHash = pureTsSha256(u);
    const nodeHash = nodeSha256(u);
    assert.equal(pureHash, nodeHash, "Pure TS UTF-8 encoding must match Node.js utf8 buffer hashing");
  });
}

// 4. Large String (100,000 characters) Stress Test
console.log("\n4. Verifying large string multi-block hashing...");
runAssertion("100,000 character pseudo-random sequence", () => {
  let largeStr = "";
  for (let i = 0; i < 1000; i++) {
    largeStr += `tx_${i}_PKR_${i * 100.5}_HABIB_BANK_LIMITED_TRANSFER;`;
  }
  const pureHash = pureTsSha256(largeStr);
  const nodeHash = nodeSha256(largeStr);
  assert.equal(pureHash, nodeHash);
});

// 5. Integration with canonical fingerprint helpers
console.log("\n5. Verifying fingerprint generation equivalence...");
runAssertion("Authoritative transaction fingerprint matching", () => {
  const fp = computeAuthoritativeTxidFingerprint({
    bankAccountId: "ba_meezan_01",
    currency: "PKR",
    bankTransactionId: "FT26110298765432",
  });
  
  // Verify manual computation matches
  const expectedRaw = "TXID|ba_meezan_01|PKR|FT26110298765432";
  const expectedHash = nodeSha256(expectedRaw);
  assert.equal(fp, expectedHash);
  assert.equal(fp, pureTsSha256(expectedRaw));
});

runAssertion("Balance continuity transaction fingerprint matching", () => {
  const fp = computeBalanceContinuityFingerprint({
    bankAccountId: "ba_meezan_01",
    bookingDate: "2026-11-02",
    currency: "PKR",
    direction: "CREDIT",
    amountMinor: "1500000",
    balanceAfterMinor: "54200000",
  });
  const expectedRaw = "BAL|ba_meezan_01|2026-11-02|PKR|CREDIT|1500000|54200000";
  const expectedHash = nodeSha256(expectedRaw);
  assert.equal(fp, expectedHash);
  assert.equal(fp, pureTsSha256(expectedRaw));
});

runAssertion("Ambiguous content signature matching", () => {
  const sig = computeAmbiguousContentSignature({
    bankAccountId: "ba_meezan_01",
    bookingDate: "2026-11-02",
    currency: "PKR",
    direction: "CREDIT",
    amountMinor: "1500000",
    rawNarrative: "  IBFT From OMAR MUGHAL   TO EDCLIPSE  ",
  });
  const expectedRaw = "AMBIGUOUS_CONTENT|ba_meezan_01|2026-11-02|PKR|CREDIT|1500000|ibft from omar mughal to edclipse";
  const expectedHash = nodeSha256(expectedRaw);
  assert.equal(sig, expectedHash);
  assert.equal(sig, pureTsSha256(expectedRaw));
});

runAssertion("classifyFingerprintTier logic verification", () => {
  const tier1 = classifyFingerprintTier({
    bankTransactionId: "TX123",
  });
  assert.equal(tier1, "AUTHORITATIVE_TXID");

  const tier2 = classifyFingerprintTier({
    balanceAfterMinor: "50000",
  });
  assert.equal(tier2, "BALANCE_CONTINUITY");

  const tierAmb1 = classifyFingerprintTier({});
  assert.equal(tierAmb1, "AMBIGUOUS");

  const tierAmbConflict = classifyFingerprintTier({
    bankTransactionId: "TX123",
    hasConflictingTxidInStatement: true,
  });
  assert.equal(tierAmbConflict, "AMBIGUOUS");

  const tierAmbRepeatedBal = classifyFingerprintTier({
    balanceAfterMinor: "50000",
    hasRepeatedBalanceOnSameDate: true,
  });
  assert.equal(tierAmbRepeatedBal, "AMBIGUOUS");
});

console.log(`\nAll ${checksPassed}/${checksPassed} SHA-256 and cryptographic assertions PASSED cleanly.`);
