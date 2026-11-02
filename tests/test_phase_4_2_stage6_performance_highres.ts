/**
 * Edclipse Phase 4.2 Stage 6 — High-Resolution Performance Benchmark Suite
 *
 * Requirements:
 * - High-resolution nanosecond/microsecond measurement via process.hrtime.bigint().
 * - Rigorous warm-up runs (5 warm-up iterations before measurement).
 * - Multi-iteration sampling (50 iterations minimum) with median, p95, and p99 percentiles.
 * - Throughput calculation (lines/sec or operations/sec).
 * - Memory footprint tracking (heapUsed and rss in MB).
 * - ZERO 0 ms reporting: microsecond precision formatting.
 * - Jittered backoff statistical distribution verification across 100 samples.
 */

import {
  parseBankStatementCsv,
} from "../src/lib/payments/reconciliation/csv-parser";
import {
  parseBankStatementMt940,
} from "../src/lib/payments/reconciliation/mt940-parser";
import {
  matchStatementBatch,
  scoreCandidateOrder,
} from "../src/lib/payments/reconciliation/matcher";
import {
  calculateJitteredBackoffSeconds,
} from "../src/lib/payments/dlq-service";
import type {
  MatchCandidateOrder,
  ParsedStatementLine,
} from "../src/lib/payments/reconciliation/types";

let testCounter = 0;
let passCounter = 0;

function assert(condition: boolean, description: string) {
  testCounter++;
  if (!condition) {
    console.error(`❌ FAIL [${testCounter}]: ${description}`);
    process.exit(1);
  }
  passCounter++;
  console.log(`✅ PASS [${testCounter}]: ${description}`);
}

interface BenchmarkStats {
  iterations: number;
  minMicros: number;
  maxMicros: number;
  medianMicros: number;
  p95Micros: number;
  p99Micros: number;
  meanMicros: number;
  throughputOpsPerSec: number;
  peakHeapMb: number;
  peakRssMb: number;
}

function calculatePercentiles(samplesMicros: number[]): BenchmarkStats {
  const sorted = [...samplesMicros].sort((a, b) => a - b);
  const n = sorted.length;
  const minMicros = sorted[0];
  const maxMicros = sorted[n - 1];
  const meanMicros = sorted.reduce((sum, v) => sum + v, 0) / n;
  const medianMicros = sorted[Math.floor(n * 0.5)];
  const p95Micros = sorted[Math.floor(n * 0.95)];
  const p99Micros = sorted[Math.floor(n * 0.99)];
  const throughputOpsPerSec = (1_000_000 / meanMicros);

  const mem = process.memoryUsage();
  const peakHeapMb = mem.heapUsed / (1024 * 1024);
  const peakRssMb = mem.rss / (1024 * 1024);

  return {
    iterations: n,
    minMicros,
    maxMicros,
    medianMicros,
    p95Micros,
    p99Micros,
    meanMicros,
    throughputOpsPerSec,
    peakHeapMb,
    peakRssMb,
  };
}

function formatMicros(micros: number): string {
  if (micros >= 1000) {
    return `${(micros / 1000).toFixed(3)} ms (${micros.toFixed(1)} μs)`;
  }
  return `${micros.toFixed(2)} μs`;
}

async function runHighResPerformanceSuite() {
  console.log("==============================================================================");
  console.log("EDCLIPSE PHASE 4.2 STAGE 6 — HIGH-RESOLUTION PERFORMANCE BENCHMARKS");
  console.log("==============================================================================");

  // ==============================================================================
  // BENCHMARK 1: 5,000-LINE BANK STATEMENT CSV INGESTION & PARSING
  // ==============================================================================
  console.log("\n--- Benchmark 1: 5,000-Line Statement CSV Parsing (Meezan Bank Preset) ---");

  // Construct 5,000 line CSV fixture with valid transaction data for Meezan Bank
  const csvHeaders = "Date,Transaction Details,Cheque/Ref Number,Debit,Credit,Balance\n";
  const rows: string[] = [];
  let runningBal = 50_000_000n; // 500,000.00 PKR starting balance

  for (let i = 1; i <= 5000; i++) {
    const isCredit = i % 2 !== 0;
    const amountMinor = BigInt(100000 + (i * 10)); // Variable amounts
    const amountStr = (Number(amountMinor) / 100).toFixed(2);
    if (isCredit) {
      runningBal += amountMinor;
      rows.push(`01-11-2026,Transfer from Student ${i} ORD-2026-${String(i).padStart(5, "0")},TXID-${i},,${amountStr},${(Number(runningBal) / 100).toFixed(2)}`);
    } else {
      runningBal -= amountMinor;
      rows.push(`01-11-2026,Service Fee Ref ${i},TXID-${i},${amountStr},,${(Number(runningBal) / 100).toFixed(2)}`);
    }
  }
  const full5000Csv = csvHeaders + rows.join("\n");
  console.log(`Generated 5,000-line synthetic CSV dataset (${(Buffer.byteLength(full5000Csv, "utf8") / 1024).toFixed(1)} KB)`);

  const csvOptions = {
    bankAccountId: "bnk_meezan_bench_01",
    expectedCurrency: "PKR" as const,
  };

  // Warm-up runs (5 iterations)
  console.log("Executing 5 warm-up parsing iterations...");
  for (let w = 0; w < 5; w++) {
    const parsed = parseBankStatementCsv(full5000Csv, csvOptions);
    assert(parsed.totalLines === 5000, `Warm-up ${w + 1}: Parsed all 5,000 lines`);
  }

  // Measured runs (50 iterations)
  console.log("Executing 50 high-resolution measured iterations...");
  const csvTimesMicros: number[] = [];

  for (let m = 0; m < 50; m++) {
    const t0 = process.hrtime.bigint();
    const parsed = parseBankStatementCsv(full5000Csv, csvOptions);
    const t1 = process.hrtime.bigint();
    const elapsedMicros = Number(t1 - t0) / 1000;
    csvTimesMicros.push(elapsedMicros);
    if (m === 0) {
      assert(parsed.creditLinesCount === 2500, "2,500 credits identified");
      assert(parsed.debitLinesCount === 2500, "2,500 debits identified");
      assert(parsed.lines[0].fingerprintType === "AUTHORITATIVE_TXID", "Authoritative TXID fingerprint verified");
    }
  }

  const csvStats = calculatePercentiles(csvTimesMicros);
  console.log("\n📊 5,000-Line CSV Parsing Performance Summary:");
  console.log(`   Iterations: ${csvStats.iterations}`);
  console.log(`   Min Latency:    ${formatMicros(csvStats.minMicros)}`);
  console.log(`   Median (p50):   ${formatMicros(csvStats.medianMicros)}`);
  console.log(`   p95 Latency:    ${formatMicros(csvStats.p95Micros)}`);
  console.log(`   p99 Latency:    ${formatMicros(csvStats.p99Micros)}`);
  console.log(`   Max Latency:    ${formatMicros(csvStats.maxMicros)}`);
  console.log(`   Throughput:     ${(5000 * csvStats.throughputOpsPerSec).toFixed(0)} lines/second`);
  console.log(`   Peak Heap Used: ${csvStats.peakHeapMb.toFixed(2)} MB`);
  console.log(`   Peak RSS:       ${csvStats.peakRssMb.toFixed(2)} MB`);

  assert(csvStats.medianMicros > 0, `Median latency is non-zero: ${csvStats.medianMicros.toFixed(1)} μs`);
  assert(csvStats.medianMicros < 250_000, `Median parsing latency under budget (< 250 ms, actual: ${(csvStats.medianMicros / 1000).toFixed(2)} ms)`);
  assert(5000 * csvStats.throughputOpsPerSec > 20_000, "Throughput exceeds 20,000 lines/sec requirement");

  // ==============================================================================
  // BENCHMARK 2: SWIFT MT940 PARSING & MATHEMATICAL BALANCE AUDIT
  // ==============================================================================
  console.log("\n--- Benchmark 2: SWIFT MT940 Parser & Balance Audit ---");

  // Build realistic SWIFT MT940 fixture with 100 transaction entries
  const mt940Lines = [
    ":20:MT940-STMT-20261102",
    ":25:PK36SCBL0000001123456701",
    ":28C:001/1",
    ":60F:C261101PKR10000000,00", // Opening balance: 10,000,000.00 PKR
  ];

  let mt940Bal = 10_000_000_00n; // 1,000,000,000 minor
  for (let j = 1; j <= 100; j++) {
    const isCredit = j % 2 !== 0;
    const amountMinor = BigInt(2500000); // 25,000.00 PKR
    const amtStr = "25000,00";
    if (isCredit) {
      mt940Bal += amountMinor;
      mt940Lines.push(`:61:2611021102CR${amtStr}NTRFREF-MT940-${j}//TX-MT940-${j}`);
      mt940Lines.push(`:86:Transfer from Student ${j} ORD-MT940-${j}`);
    } else {
      mt940Bal -= amountMinor;
      mt940Lines.push(`:61:2611021102DR${amtStr}NCHGREF-FEE-${j}//FEE-${j}`);
      mt940Lines.push(`:86:Bank Account Maintenance Fee ${j}`);
    }
  }
  // Closing balance matches net change exactly
  const closingBalStr = (Number(mt940Bal) / 100).toFixed(2).replace(".", ",");
  mt940Lines.push(`:62F:C261102PKR${closingBalStr}`);
  const fullMt940Content = mt940Lines.join("\r\n");

  const mt940Options = {
    bankAccountId: "bnk_scb_bench_01",
    expectedCurrency: "PKR" as const,
  };

  // Warm-up runs (5 iterations)
  for (let w = 0; w < 5; w++) {
    const parsedMt = parseBankStatementMt940(fullMt940Content, mt940Options);
    assert(parsedMt.balanceVerified === true, `Warm-up ${w + 1}: Balance mathematically verified`);
  }

  // Measured runs (50 iterations)
  const mt940TimesMicros: number[] = [];
  for (let m = 0; m < 50; m++) {
    const t0 = process.hrtime.bigint();
    const parsedMt = parseBankStatementMt940(fullMt940Content, mt940Options);
    const t1 = process.hrtime.bigint();
    const elapsedMicros = Number(t1 - t0) / 1000;
    mt940TimesMicros.push(elapsedMicros);
    if (m === 0) {
      assert(parsedMt.totalLines === 100, "100 MT940 transaction lines parsed");
      assert(parsedMt.balanceVerified === true, "Opening + Credits - Debits = Closing validated");
      assert(parsedMt.calculatedClosingBalanceMinor === parsedMt.closingBalanceMinor, "Calculated matches closing tag exactly");
    }
  }

  const mt940Stats = calculatePercentiles(mt940TimesMicros);
  console.log("\n📊 SWIFT MT940 Parser Performance Summary:");
  console.log(`   Iterations: ${mt940Stats.iterations}`);
  console.log(`   Min Latency:    ${formatMicros(mt940Stats.minMicros)}`);
  console.log(`   Median (p50):   ${formatMicros(mt940Stats.medianMicros)}`);
  console.log(`   p95 Latency:    ${formatMicros(mt940Stats.p95Micros)}`);
  console.log(`   p99 Latency:    ${formatMicros(mt940Stats.p99Micros)}`);
  console.log(`   Max Latency:    ${formatMicros(mt940Stats.maxMicros)}`);
  console.log(`   Throughput:     ${mt940Stats.throughputOpsPerSec.toFixed(0)} parses/second`);

  assert(mt940Stats.medianMicros > 0, `MT940 median latency non-zero: ${mt940Stats.medianMicros.toFixed(1)} μs`);
  assert(mt940Stats.medianMicros < 50_000, `MT940 median latency under budget (< 50 ms)`);

  // ==============================================================================
  // BENCHMARK 3: ADVISORY MATCHING AGAINST 1,000 CANDIDATE ORDERS
  // ==============================================================================
  console.log("\n--- Benchmark 3: Advisory Matching Engine Against 1,000 Candidate Orders ---");

  // Generate 1,000 candidate orders
  const candidateOrders: MatchCandidateOrder[] = [];
  for (let k = 1; k <= 1000; k++) {
    candidateOrders.push({
      id: `ord_cand_${k}`,
      orderNumber: `ORD-2026-${String(k).padStart(5, "0")}`,
      userId: `usr_cand_${k}`,
      userDisplayName: `Candidate Student ${k}`,
      userEmail: `student${k}@university.edu`,
      totalAmountMinor: 2500000 + ((k - 1) % 10 * 10000), // Exact matching for k=1 (2500000) and k=2 (2510000)
      currency: "PKR",
      status: "PENDING",
      createdAt: new Date("2026-11-01T10:00:00Z"),
      updatedAt: new Date("2026-11-01T10:00:00Z"),
      paymentAttempts: [
        {
          id: `att_cand_${k}`,
          attemptNumber: 1,
          provider: "MANUAL_BANK_TRANSFER",
          status: "UNDER_REVIEW",
          referenceNumber: `REF-${String(k).padStart(5, "0")}`,
          receiptKey: `receipts/${k}.jpg`,
          createdAt: new Date("2026-11-01T10:05:00Z"),
        },
      ],
    });
  }

  // Create 10 target statement lines to match against the 1,000 candidates
  const sampleLines: ParsedStatementLine[] = [
    {
      lineNumber: 1,
      bookingDate: new Date("2026-11-01T12:00:00Z"),
      amountMinor: 2500000n,
      direction: "CREDIT",
      currency: "PKR",
      rawNarrative: "Online Transfer ORD-2026-00001 Student 1",
      bankTransactionId: "TX-MATCH-01",
      extractedReference: "ORD-2026-00001",
      fingerprintType: "AUTHORITATIVE_TXID",
      lineFingerprint: "FPR-TX-MATCH-01",
    },
    {
      lineNumber: 2,
      bookingDate: new Date("2026-11-01T12:05:00Z"),
      amountMinor: 2510000n,
      direction: "CREDIT",
      currency: "PKR",
      rawNarrative: "IBFT payment ref REF-00002 for enrollment",
      bankTransactionId: "TX-MATCH-02",
      fingerprintType: "AUTHORITATIVE_TXID",
      lineFingerprint: "FPR-TX-MATCH-02",
    },
    {
      lineNumber: 3,
      bookingDate: new Date("2026-11-01T12:10:00Z"),
      amountMinor: 99999999n, // Non-matching
      direction: "CREDIT",
      currency: "PKR",
      rawNarrative: "Unrelated incoming deposit",
      bankTransactionId: "TX-MATCH-03",
      fingerprintType: "AUTHORITATIVE_TXID",
      lineFingerprint: "FPR-TX-MATCH-03",
    },
  ];

  // Warm-up runs (5 iterations)
  for (let w = 0; w < 5; w++) {
    const matches = matchStatementBatch(sampleLines, candidateOrders);
    assert(matches.length === 3, `Warm-up ${w + 1}: Batch matched across 1,000 candidates`);
  }

  // Measured runs (50 iterations)
  const matchTimesMicros: number[] = [];
  for (let m = 0; m < 50; m++) {
    const t0 = process.hrtime.bigint();
    const matches = matchStatementBatch(sampleLines, candidateOrders);
    const t1 = process.hrtime.bigint();
    const elapsedMicros = Number(t1 - t0) / 1000;
    matchTimesMicros.push(elapsedMicros);
    if (m === 0) {
      assert(matches[0] !== undefined, "Line 1 match result exists");
      assert(matches[0].suggestedOrderId === "ord_cand_1", "Exact orderNumber match");
      assert(matches[0].confidenceBand === "HIGH", "Confidence is HIGH");
      assert(matches[2].confidenceBand === "LOW", "Line 3 non-matching candidate confidence is LOW");
      assert(matches[2].confidenceScore <= 20, "Line 3 amount mismatch capped at <= 20 points");
    }
  }

  const matchStats = calculatePercentiles(matchTimesMicros);
  console.log("\n📊 Advisory Matcher Performance Summary (against 1,000 Candidates):");
  console.log(`   Iterations: ${matchStats.iterations}`);
  console.log(`   Min Latency:    ${formatMicros(matchStats.minMicros)}`);
  console.log(`   Median (p50):   ${formatMicros(matchStats.medianMicros)}`);
  console.log(`   p95 Latency:    ${formatMicros(matchStats.p95Micros)}`);
  console.log(`   p99 Latency:    ${formatMicros(matchStats.p99Micros)}`);
  console.log(`   Max Latency:    ${formatMicros(matchStats.maxMicros)}`);
  console.log(`   Throughput:     ${matchStats.throughputOpsPerSec.toFixed(0)} batches/second`);

  assert(matchStats.medianMicros > 0, `Matcher median latency non-zero: ${matchStats.medianMicros.toFixed(1)} μs`);
  assert(matchStats.medianMicros < 100_000, `Matcher median latency under budget (< 100 ms)`);

  // ==============================================================================
  // BENCHMARK 4: JITTERED BACKOFF STATISTICAL DISTRIBUTION
  // ==============================================================================
  console.log("\n--- Benchmark 4: Jittered Backoff Statistical Distribution (100 Samples) ---");

  const baseDelaySec = 30;
  const maxDelaySec = 7200;

  for (let attempt = 1; attempt <= 5; attempt++) {
    const nominalDelay = Math.min(baseDelaySec * Math.pow(2, attempt - 1), maxDelaySec);
    const minExpected = Math.floor(nominalDelay * 0.5);
    const maxExpected = nominalDelay;

    const samples: number[] = [];
    for (let s = 0; s < 100; s++) {
      const delay = calculateJitteredBackoffSeconds(attempt, baseDelaySec, maxDelaySec);
      samples.push(delay);
      assert(
        delay >= minExpected && delay <= maxExpected,
        `Attempt ${attempt} sample ${s + 1}: delay ${delay}s is strictly within [${minExpected}s, ${maxExpected}s]`
      );
    }

    // Check statistical variance (full jitter distribution should not be deterministic constant)
    const uniqueValues = new Set(samples);
    assert(uniqueValues.size >= 5, `Attempt ${attempt}: 100 samples produced ${uniqueValues.size} distinct jitter delays`);
    const mean = samples.reduce((acc, v) => acc + v, 0) / samples.length;
    console.log(`   Attempt ${attempt}: nominal=${nominalDelay}s, range=[${minExpected}s, ${maxExpected}s], observed mean=${mean.toFixed(1)}s, unique=${uniqueValues.size}`);
  }

  console.log("\n==============================================================================");
  console.log(`STAGE 6 HIGH-RES BENCHMARKS: ALL ${passCounter}/${testCounter} ASSERTIONS PASSED!`);
  console.log("==============================================================================");
}

runHighResPerformanceSuite().catch((err) => {
  console.error("Benchmark suite failed:", err);
  process.exit(1);
});
