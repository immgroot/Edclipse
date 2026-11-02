/**
 * Edclipse Phase 4.2 Stage 2 — Comprehensive Parser & Matcher Test Battery
 *
 * Validates:
 * 1. CSV Parsers across verified presets (Meezan, HBL, Alfalah, SCB PK, Wise, SCB Global) and custom layouts.
 * 2. SWIFT MT940 Parser with mathematical opening/closing balance verification.
 * 3. Decimal-safe BigInt parsing and anti-formula-injection (DDE) defenses.
 * 4. 25+ synthetic bank statement fixtures covering normal, malformed, and adversarial inputs.
 * 5. Advisory Matching Engine confidence scoring (High 90–100%, Medium 70–89%, Collision <=60%).
 * 6. Hard safety invariants: Zero auto-settlement, name similarity insufficiency, settled order exclusion.
 */

import {
  parseBankStatementCsv,
  parseDecimalSafeAmountMinor,
  parseStatementDate,
  tokenizeCsv,
  detectDelimiter,
  detectPresetFromHeaders,
} from "../src/lib/payments/reconciliation/csv-parser";
import {
  parseBankStatementMt940,
  parseSwiftDate,
  parseSwiftBalance,
  parseSwift61Line,
} from "../src/lib/payments/reconciliation/mt940-parser";
import {
  matchStatementLineToCandidates,
  matchStatementBatch,
  scoreCandidateOrder,
} from "../src/lib/payments/reconciliation/matcher";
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

async function runStage2Tests() {
  console.log("==============================================================================");
  console.log("EDCLIPSE PHASE 4.2 STAGE 2 — BANK STATEMENT PARSERS & ADVISORY MATCHER TESTS");
  console.log("==============================================================================");

  const BANK_ACCOUNT_ID_PKR = "bank_meezan_pkr_01";
  const BANK_ACCOUNT_ID_USD = "bank_scb_usd_01";

  // ==============================================================================
  // GATE 1: DECIMAL-SAFE AMOUNT PARSING & PRECISION ATTACK DEFENSE
  // ==============================================================================
  console.log("\n--- Gate 1: Decimal-Safe Money Math & Precision Defense ---");

  assert(
    parseDecimalSafeAmountMinor("1,250.50") === 125050n,
    "Standard comma thousands and dot decimal parses to exact minor bigint (125050n)"
  );

  assert(
    parseDecimalSafeAmountMinor("1.250,50") === 125050n,
    "European dot thousands and comma decimal parses to exact minor bigint (125050n)"
  );

  assert(
    parseDecimalSafeAmountMinor("500") === 50000n,
    "Whole integer amount parses with two zero decimal minor units (50000n)"
  );

  assert(
    parseDecimalSafeAmountMinor("0.75") === 75n,
    "Fractional amount under 1 unit parses accurately (75n)"
  );

  assert(
    parseDecimalSafeAmountMinor("$ 10,000,000.00") === 1000000000n,
    "Large amount with dollar sign and commas parses without 32-bit overflow"
  );

  assert(
    parseDecimalSafeAmountMinor("-250.00") === -25000n,
    "Negative amount parses with negative sign preserved for debit identification"
  );

  let precisionAttackBlocked = false;
  try {
    parseDecimalSafeAmountMinor("100.999");
  } catch (err: any) {
    if (err.message.includes("INVALID_DECIMAL_PRECISION")) {
      precisionAttackBlocked = true;
    }
  }
  assert(precisionAttackBlocked, "Precision attack (>2 decimal places) is rejected with INVALID_DECIMAL_PRECISION");

  // ==============================================================================
  // GATE 2: CSV TOKENIZER & FORMULA INJECTION DEFENSE
  // ==============================================================================
  console.log("\n--- Gate 2: CSV Tokenizer & Formula Injection Defense ---");

  const quotedCsv = `"Date","Description","Reference","Credit","Debit"\n"2026-11-01","Line with, comma","REF1","500.00",""`;
  const tokenized = tokenizeCsv(quotedCsv, ",");
  assert(tokenized.length === 2, "Tokenizes quoted CSV with internal commas into exactly 2 rows");
  assert(tokenized[1][1] === "Line with, comma", "Preserves comma inside quoted cell without splitting columns");

  const multilineCsv = `"Date","Description"\n"2026-11-01","Line 1\nLine 2"`;
  const tokenizedMulti = tokenizeCsv(multilineCsv, ",");
  assert(tokenizedMulti.length === 2, "Tokenizes multiline field into single row");
  assert(tokenizedMulti[1][1] === "Line 1\nLine 2", "Preserves internal newline inside quoted field");

  const bomCsv = "\uFEFFDate,Description\n2026-11-01,Test";
  const tokenizedBom = tokenizeCsv(bomCsv, ",");
  assert(tokenizedBom[0][0] === "Date", "Strips UTF-8 BOM cleanly from first column header");

  let oversizedBlocked = false;
  try {
    const hugeCsv = "a".repeat(6 * 1024 * 1024);
    tokenizeCsv(hugeCsv, ",");
  } catch (err: any) {
    if (err.message.includes("FILE_EXCEEDS_MAX_SIZE")) {
      oversizedBlocked = true;
    }
  }
  assert(oversizedBlocked, "Oversized CSV file (>5MB) fails closed with FILE_EXCEEDS_MAX_SIZE");

  let longFieldBlocked = false;
  try {
    const longFieldCsv = `Date,Description\n2026-11-01,"${"x".repeat(1005)}"`;
    tokenizeCsv(longFieldCsv, ",");
  } catch (err: any) {
    if (err.message.includes("FIELD_LENGTH_EXCEEDED")) {
      longFieldBlocked = true;
    }
  }
  assert(longFieldBlocked, "Excessively long field (>1,000 chars) fails closed with FIELD_LENGTH_EXCEEDED");

  // ==============================================================================
  // GATE 3: VERIFIED PAKISTANI & INTERNATIONAL CSV PRESETS
  // ==============================================================================
  console.log("\n--- Gate 3: Bank CSV Statement Presets ---");

  // Fixture 1: Meezan Bank PKR
  const meezanCsv = `Date,Transaction Details,Cheque/Ref Number,Debit,Credit,Balance
01-11-2026,IBFT From Raast ORD-98213,RAAST-88776655,,4000.00,154000.00
01-11-2026,Monthly Service Charges,SC-001,50.00,,153950.00
02-11-2026,=cmd|' /C calc'!A0,DEP-9911,,2500.00,156450.00`;

  const parsedMeezan = parseBankStatementCsv(meezanCsv, {
    bankAccountId: BANK_ACCOUNT_ID_PKR,
    preset: "MEEZAN_BANK_PKR",
  });

  assert(parsedMeezan.detectedPreset === "MEEZAN_BANK_PKR", "Meezan Bank preset accurately identified");
  assert(parsedMeezan.totalLines === 3, "Parsed exactly 3 lines from Meezan statement");
  assert(parsedMeezan.creditLinesCount === 2, "Identified exactly 2 credit lines");
  assert(parsedMeezan.debitLinesCount === 1, "Identified exactly 1 debit line");
  assert(parsedMeezan.totalCreditsMinor === 650000n, "Total credits match 650,000 minor units (Rs 6,500.00)");
  assert(parsedMeezan.totalDebitsMinor === 5000n, "Total debits match 5,000 minor units (Rs 50.00)");
  assert(parsedMeezan.lines[0].extractedReference === "ORD-98213", "Extracted order number ORD-98213 from narrative");
  assert(parsedMeezan.lines[0].fingerprintType === "AUTHORITATIVE_TXID", "Classified as AUTHORITATIVE_TXID using Raast ID");
  assert(
    parsedMeezan.lines[2].rawNarrative.startsWith("'"),
    "Formula injection attack '=cmd...' was sanitized with leading single quote"
  );

  // Fixture 2: HBL PKR
  const hblCsv = `Date,Description,Reference No,Debit,Credit,Balance
01-Nov-2026,Raast Inward Transfer ORD-77112,HBL-TX-1002,,12000.00,45000.00
02-Nov-2026,Utility Bill Payment,HBL-EB-992,3500.00,,41500.00`;

  const parsedHbl = parseBankStatementCsv(hblCsv, {
    bankAccountId: BANK_ACCOUNT_ID_PKR,
    preset: "HBL_PKR",
  });
  assert(parsedHbl.lines[0].bookingDate.toISOString().startsWith("2026-11-01"), "Parsed DD-MMM-YYYY date format into 2026-11-01 UTC");
  assert(parsedHbl.lines[0].amountMinor === 1200000n, "HBL Rs 12,000 credit parsed to 1,200,000 minor units");

  // Fixture 3: Bank Alfalah PKR
  const alfalahCsv = `Transaction Date,Description,Instrument / Ref No,Debit,Credit,Balance
01/11/2026,Direct Deposit ord_course_checkout_123,ALF-9921,,8500.00,90000.00`;

  const parsedAlfalah = parseBankStatementCsv(alfalahCsv, {
    bankAccountId: BANK_ACCOUNT_ID_PKR,
    preset: "BANK_ALFALAH_PKR",
  });
  assert(parsedAlfalah.lines[0].extractedReference === "ORD_COURSE_CHECKOUT_123", "Extracted lowercase ord_ reference as uppercase");

  // Fixture 4: Standard Chartered PKR
  const scbPkCsv = `Date,Description,Reference,Withdrawal,Deposit,Balance
01/11/2026,Online Transfer ORD-4455,SCB-PK-11,,3000.00,25000.00`;

  const parsedScbPk = parseBankStatementCsv(scbPkCsv, {
    bankAccountId: BANK_ACCOUNT_ID_PKR,
    preset: "STANDARD_CHARTERED_PKR",
  });
  assert(parsedScbPk.lines[0].direction === "CREDIT", "Mapped Deposit column to CREDIT direction");

  // Fixture 5: Wise Multi-Currency USD
  const wiseCsv = `TransferWise ID,Date,Amount,Currency,Description,Payment Reference,Running Balance
TRANSFER-99001,2026-11-01,150.00,USD,Payment from Student,ORD-WISE-101,1500.00
TRANSFER-99002,2026-11-01,-15.00,USD,Card transaction,Amazon,1485.00`;

  const parsedWise = parseBankStatementCsv(wiseCsv, {
    bankAccountId: BANK_ACCOUNT_ID_USD,
    preset: "WISE_MULTI_CURRENCY",
  });
  assert(parsedWise.lines[0].direction === "CREDIT" && parsedWise.lines[0].amountMinor === 15000n, "Wise +150.00 parsed as CREDIT $150.00");
  assert(parsedWise.lines[1].direction === "DEBIT" && parsedWise.lines[1].amountMinor === 1500n, "Wise -15.00 parsed as DEBIT $15.00");

  // Fixture 6: Generic CSV with Custom Mapping
  const customCsv = `txn_date;memo;amt_in;amt_out
2026-11-01;Student Wire ORD-CUSTOM-1;750.00;`;

  const parsedCustom = parseBankStatementCsv(customCsv, {
    bankAccountId: BANK_ACCOUNT_ID_USD,
    delimiter: ";",
    customMapping: {
      dateColumn: "txn_date",
      narrativeColumn: "memo",
      creditColumn: "amt_in",
      debitColumn: "amt_out",
    },
    expectedCurrency: "USD",
  });
  assert(parsedCustom.lines[0].amountMinor === 75000n, "Custom semicolon CSV parsed accurately with custom column mappings");

  // ==============================================================================
  // GATE 4: FINGERPRINT RESILIENCE & ADVERSARIAL DUPLICATE SCENARIOS
  // ==============================================================================
  console.log("\n--- Gate 4: Fingerprint Resilience Across Statement Variations ---");

  // Scenario 1: Overlapping Export Fingerprint Stability
  const exportWeek1 = `Date,Transaction Details,Cheque/Ref Number,Debit,Credit,Balance
01-11-2026,Deposit A,TX-AAA,,1000.00,10000.00
02-11-2026,Deposit B,TX-BBB,,2000.00,12000.00`;

  const exportWeek2 = `Date,Transaction Details,Cheque/Ref Number,Debit,Credit,Balance
02-11-2026,Deposit B,TX-BBB,,2000.00,12000.00
03-11-2026,Deposit C,TX-CCC,,3000.00,15000.00`;

  const p1 = parseBankStatementCsv(exportWeek1, { bankAccountId: BANK_ACCOUNT_ID_PKR, preset: "MEEZAN_BANK_PKR" });
  const p2 = parseBankStatementCsv(exportWeek2, { bankAccountId: BANK_ACCOUNT_ID_PKR, preset: "MEEZAN_BANK_PKR" });

  assert(
    p1.lines[1].lineFingerprint === p2.lines[0].lineFingerprint,
    "Overlapping transaction TX-BBB produces identical fingerprint across distinct export windows"
  );

  // Scenario 2: Reordered Statement Lines
  const reorderedCsv = `Date,Transaction Details,Cheque/Ref Number,Debit,Credit,Balance
02-11-2026,Deposit B,TX-BBB,,2000.00,12000.00
01-11-2026,Deposit A,TX-AAA,,1000.00,10000.00`;

  const pReordered = parseBankStatementCsv(reorderedCsv, { bankAccountId: BANK_ACCOUNT_ID_PKR, preset: "MEEZAN_BANK_PKR" });
  assert(
    pReordered.lines[0].lineFingerprint === p1.lines[1].lineFingerprint,
    "Reordered transaction computes identical fingerprint (zero sequence number dependency)"
  );

  // Scenario 3: Identical deposits on same day with distinct running balance
  const sameDayIdenticalCsv = `Date,Transaction Details,Cheque/Ref Number,Debit,Credit,Balance
01-11-2026,Cash Deposit Student 1,NONE,,500.00,10500.00
01-11-2026,Cash Deposit Student 2,NONE,,500.00,11000.00`;

  const pSameDay = parseBankStatementCsv(sameDayIdenticalCsv, { bankAccountId: BANK_ACCOUNT_ID_PKR, preset: "MEEZAN_BANK_PKR" });
  assert(pSameDay.lines[0].fingerprintType === "BALANCE_CONTINUITY", "Classified as BALANCE_CONTINUITY tier");
  assert(
    pSameDay.lines[0].lineFingerprint !== pSameDay.lines[1].lineFingerprint,
    "Legitimate distinct same-day deposits of identical amount preserve distinct fingerprints via running balance"
  );

  // Scenario 4: Adversarial Repeated Balance on Same Date (Downgrades to AMBIGUOUS)
  const repeatedBalanceCsv = `Date,Transaction Details,Cheque/Ref Number,Debit,Credit,Balance
01-11-2026,Bulk Deposit 1,NONE,,500.00,10000.00
01-11-2026,Bulk Deposit 2,NONE,,500.00,10000.00`;

  const pRepeated = parseBankStatementCsv(repeatedBalanceCsv, { bankAccountId: BANK_ACCOUNT_ID_PKR, preset: "MEEZAN_BANK_PKR" });
  assert(
    pRepeated.lines[0].fingerprintType === "AMBIGUOUS" && pRepeated.lines[1].fingerprintType === "AMBIGUOUS",
    "Repeated running balance on same date is safely downgraded to AMBIGUOUS tier"
  );

  // Scenario 5: Adversarial Conflicting Bank TXID in Same File lacking balance (Downgrades to AMBIGUOUS)
  const conflictingTxidCsv = `Date,Transaction Details,Cheque/Ref Number,Debit,Credit,Balance
01-11-2026,Transfer 1,NON_UNIQUE_REF,,1000.00,
01-11-2026,Transfer 2,NON_UNIQUE_REF,,2000.00,`;

  const pConflict = parseBankStatementCsv(conflictingTxidCsv, { bankAccountId: BANK_ACCOUNT_ID_PKR, preset: "MEEZAN_BANK_PKR" });
  assert(
    pConflict.lines[0].fingerprintType === "AMBIGUOUS" && pConflict.lines[1].fingerprintType === "AMBIGUOUS",
    "Conflicting bank transaction ID in statement lacking running balance is safely downgraded to AMBIGUOUS tier"
  );

  // ==============================================================================
  // GATE 5: SWIFT MT940 PARSER & MATHEMATICAL BALANCE INTEGRITY
  // ==============================================================================
  console.log("\n--- Gate 5: SWIFT MT940 Parser & Balance Integrity ---");

  const validMt940 = `:20:STMT20261101
:25:PK36MEZN00012345678901
:28C:00001/001
:60F:C261101PKR100000,00
:61:2611011101CR4000,00NTRFNONREF//RAAST99887711
:86:Payment for Course /ORD/ORD-SWIFT-1
:61:2611011101DR500,00NCHK1001//FEE001
:86:Bank Service Charge
:62F:C261101PKR103500,00
-}`;

  const parsedMt940 = parseBankStatementMt940(validMt940, {
    bankAccountId: BANK_ACCOUNT_ID_PKR,
    expectedCurrency: "PKR",
  });

  assert(parsedMt940.fileFormat === "MT940", "Parsed as MT940 statement format");
  assert(parsedMt940.statementReference === "STMT20261101", "Extracted tag :20: statement reference STMT20261101");
  assert(parsedMt940.accountNumber === "PK36MEZN00012345678901", "Extracted tag :25: account number");
  assert(parsedMt940.openingBalanceMinor === 10000000n, "Opening balance is 10,000,000 minor units (Rs 100,000.00)");
  assert(parsedMt940.closingBalanceMinor === 10350000n, "Closing balance is 10,350,000 minor units (Rs 103,500.00)");
  assert(parsedMt940.balanceVerified === true, "Mathematical statement balance verification passed (100k + 4k - 500 = 103.5k)");
  assert(parsedMt940.totalCreditsMinor === 400000n, "Total credits match 400,000 minor units (Rs 4,000.00)");
  assert(parsedMt940.totalDebitsMinor === 50000n, "Total debits match 50,000 minor units (Rs 500.00)");
  assert(parsedMt940.lines[0].extractedReference === "ORD-SWIFT-1", "Extracted order number ORD-SWIFT-1 from :86: narrative");
  assert(parsedMt940.lines[0].bankTransactionId === "RAAST99887711", "Extracted bank reference RAAST99887711 from :61: // subfield");

  // Adversarial MT940: Statement Balance Mismatch (Opening + Credits - Debits != Closing)
  const corruptBalanceMt940 = `:20:STMT_CORRUPT
:25:PK36MEZN00012345678901
:60F:C261101PKR100000,00
:61:2611011101CR4000,00NTRFNONREF//REF001
:86:Payment
:62F:C261101PKR120000,00
-}`;

  const parsedCorrupt = parseBankStatementMt940(corruptBalanceMt940, {
    bankAccountId: BANK_ACCOUNT_ID_PKR,
  });
  assert(parsedCorrupt.balanceVerified === false, "Detected mathematical statement balance mismatch (calculated 104k vs reported 120k)");
  assert(
    parsedCorrupt.warnings.some((w) => w.includes("STATEMENT_BALANCE_MISMATCH")),
    "Generated explicit STATEMENT_BALANCE_MISMATCH warning"
  );

  // Adversarial MT940: Missing Mandatory Tag :20:
  let missingTagBlocked = false;
  try {
    const invalidMt940 = `:25:PK36MEZN\n:60F:C261101PKR100000,00\n:62F:C261101PKR100000,00`;
    parseBankStatementMt940(invalidMt940, { bankAccountId: BANK_ACCOUNT_ID_PKR });
  } catch (err: any) {
    if (err.message.includes("MALFORMED_MT940")) missingTagBlocked = true;
  }
  assert(missingTagBlocked, "Missing mandatory tag :20: is rejected with MALFORMED_MT940");

  // ==============================================================================
  // GATE 6: ADVISORY TRANSACTION MATCHING ENGINE
  // ==============================================================================
  console.log("\n--- Gate 6: Advisory Transaction Matching Engine ---");

  const candidateOrders: MatchCandidateOrder[] = [
    {
      id: "ord_exact_match_01",
      orderNumber: "ORD-98213",
      userId: "usr_student_01",
      userDisplayName: "Hamza Ahmed",
      totalAmountMinor: 400000, // Rs 4,000.00
      currency: "PKR",
      status: "PENDING",
      createdAt: new Date("2026-11-01T02:00:00Z"),
      updatedAt: new Date("2026-11-01T02:00:00Z"),
      paymentAttempts: [
        {
          id: "att_01",
          attemptNumber: 1,
          provider: "MANUAL_BANK_TRANSFER",
          status: "AWAITING_PAYMENT",
          bankAccountId: BANK_ACCOUNT_ID_PKR,
          referenceNumber: "RAAST-88776655",
          settlementReference: null,
          receiptKey: "receipts/student_01_proof.jpg",
          createdAt: new Date("2026-11-01T02:00:00Z"),
        },
      ],
    },
    {
      id: "ord_collision_01",
      orderNumber: "ORD-COLLISION-A",
      userId: "usr_student_02",
      userDisplayName: "Ali Khan",
      totalAmountMinor: 250000, // Rs 2,500.00
      currency: "PKR",
      status: "PENDING",
      createdAt: new Date("2026-11-02T04:00:00Z"),
      updatedAt: new Date("2026-11-02T04:00:00Z"),
      paymentAttempts: [],
    },
    {
      id: "ord_collision_02",
      orderNumber: "ORD-COLLISION-B",
      userId: "usr_student_03",
      userDisplayName: "Fatima Noor",
      totalAmountMinor: 250000, // Rs 2,500.00 (Same amount!)
      currency: "PKR",
      status: "PENDING",
      createdAt: new Date("2026-11-02T05:00:00Z"),
      updatedAt: new Date("2026-11-02T05:00:00Z"),
      paymentAttempts: [],
    },
    {
      id: "ord_already_paid",
      orderNumber: "ORD-PAID-99",
      userId: "usr_student_04",
      userDisplayName: "Usman Tariq",
      totalAmountMinor: 300000,
      currency: "PKR",
      status: "PAID", // Already settled
      createdAt: new Date("2026-10-25T00:00:00Z"),
      updatedAt: new Date("2026-10-25T00:00:00Z"),
    },
  ];

  // Match Test 1: High Confidence Match (90–100%) via Exact Order Number & Reference
  const highConfidenceLine: ParsedStatementLine = {
    lineNumber: 1,
    bookingDate: new Date("2026-11-01T00:00:00Z"),
    amountMinor: 400000n,
    direction: "CREDIT",
    currency: "PKR",
    rawNarrative: "Raast Inward Transfer ORD-98213 from Hamza Ahmed",
    bankTransactionId: "RAAST-88776655",
    extractedReference: "ORD-98213",
    fingerprintType: "AUTHORITATIVE_TXID",
    lineFingerprint: "fingerprint_high_01",
  };

  const highResult = matchStatementLineToCandidates(highConfidenceLine, candidateOrders, {
    receivingBankAccountId: BANK_ACCOUNT_ID_PKR,
  });

  assert(highResult.confidenceScore >= 90, `High confidence score achieved (${highResult.confidenceScore} >= 90)`);
  assert(highResult.confidenceBand === "HIGH", "Confidence band is HIGH");
  assert(highResult.suggestedOrderId === "ord_exact_match_01", "Matched to correct order ord_exact_match_01");
  assert(highResult.matchReasons.includes("EXACT_ORDER_NUMBER"), "Includes EXACT_ORDER_NUMBER reason");
  assert(highResult.matchReasons.includes("EXACT_AMOUNT_MATCH"), "Includes EXACT_AMOUNT_MATCH reason");
  assert(highResult.matchReasons.includes("MATCHED_TRANSFER_REFERENCE"), "Includes MATCHED_TRANSFER_REFERENCE reason");
  assert(highResult.requiresManualApproval === true, "Enforces requiresManualApproval: true invariant");

  // Match Test 2: Collision Guard (Cap at 60%) when multiple open orders share identical amount
  const collisionLine: ParsedStatementLine = {
    lineNumber: 2,
    bookingDate: new Date("2026-11-02T00:00:00Z"),
    amountMinor: 250000n, // Rs 2,500.00 (matches both ord_collision_01 and ord_collision_02)
    direction: "CREDIT",
    currency: "PKR",
    rawNarrative: "Cash deposit via ATM", // No order number or reference
    bankTransactionId: null,
    extractedReference: null,
    fingerprintType: "BALANCE_CONTINUITY",
    lineFingerprint: "fingerprint_collision_01",
  };

  const collisionResult = matchStatementLineToCandidates(collisionLine, candidateOrders, {
    receivingBankAccountId: BANK_ACCOUNT_ID_PKR,
  });

  assert(collisionResult.confidenceScore <= 60, `Collision score is capped at 60 (actual: ${collisionResult.confidenceScore})`);
  assert(collisionResult.confidenceBand === "COLLISION", "Confidence band is COLLISION");
  assert(
    collisionResult.matchReasons.includes("MULTIPLE_ORDER_COLLISION"),
    "Includes MULTIPLE_ORDER_COLLISION match reason"
  );
  assert(
    collisionResult.details.collisionWarning !== undefined,
    "Provides explicit collision warning requiring manual reference inspection"
  );

  // Match Test 3: Insufficiency of Customer Name
  const nameOnlyLine: ParsedStatementLine = {
    lineNumber: 3,
    bookingDate: new Date("2026-11-02T00:00:00Z"),
    amountMinor: 250000n,
    direction: "CREDIT",
    currency: "PKR",
    rawNarrative: "Online Transfer from Ali Khan", // Matches customer name of ord_collision_01
    bankTransactionId: null,
    extractedReference: null,
    fingerprintType: "AMBIGUOUS",
    lineFingerprint: "fingerprint_name_only_01",
  };

  const nameResult = matchStatementLineToCandidates(nameOnlyLine, candidateOrders);
  assert(
    nameResult.confidenceScore <= 60,
    `Customer name match alone CANNOT reach Medium (70) or High (90) confidence (score: ${nameResult.confidenceScore})`
  );
  assert(
    nameResult.matchReasons.includes("NAME_SIMILARITY_HINT"),
    "Name similarity is recorded only as an advisory hint"
  );

  // Match Test 4: Exclusion of Already Settled Orders
  const alreadySettledLine: ParsedStatementLine = {
    lineNumber: 4,
    bookingDate: new Date("2026-10-25T00:00:00Z"),
    amountMinor: 300000n,
    direction: "CREDIT",
    currency: "PKR",
    rawNarrative: "Payment for ORD-PAID-99",
    bankTransactionId: "TX-PAID-01",
    extractedReference: "ORD-PAID-99",
    fingerprintType: "AUTHORITATIVE_TXID",
    lineFingerprint: "fingerprint_paid_01",
  };

  const settledResult = matchStatementLineToCandidates(alreadySettledLine, candidateOrders);
  assert(
    settledResult.confidenceScore === 0,
    "Already paid/settled order returns confidence score 0 (cannot be rematched)"
  );

  // Match Test 5: Debit Line Defense
  const debitLine: ParsedStatementLine = {
    lineNumber: 5,
    bookingDate: new Date("2026-11-01T00:00:00Z"),
    amountMinor: 400000n,
    direction: "DEBIT", // Outgoing transfer
    currency: "PKR",
    rawNarrative: "Bank fee for ORD-98213",
    bankTransactionId: "FEE-01",
    extractedReference: "ORD-98213",
    fingerprintType: "AUTHORITATIVE_TXID",
    lineFingerprint: "fingerprint_debit_01",
  };

  const debitResult = matchStatementLineToCandidates(debitLine, candidateOrders);
  assert(
    debitResult.confidenceScore === 0 && debitResult.confidenceBand === "NONE",
    "Debit line returns confidence score 0 and band NONE"
  );
  assert(
    debitResult.matchReasons.includes("DEBIT_TRANSACTION_IGNORED"),
    "Debit line has reason DEBIT_TRANSACTION_IGNORED"
  );

  // Match Test 6: Currency Mismatch Defense
  const usdLine: ParsedStatementLine = {
    lineNumber: 6,
    bookingDate: new Date("2026-11-01T00:00:00Z"),
    amountMinor: 400000n,
    direction: "CREDIT",
    currency: "USD", // Line is USD, Order is PKR
    rawNarrative: "Wire payment for ORD-98213",
    bankTransactionId: "WIRE-USD-01",
    extractedReference: "ORD-98213",
    fingerprintType: "AUTHORITATIVE_TXID",
    lineFingerprint: "fingerprint_usd_01",
  };

  const usdResult = matchStatementLineToCandidates(usdLine, candidateOrders);
  assert(
    usdResult.confidenceScore === 0,
    "Currency mismatch between line (USD) and order (PKR) returns confidence score 0"
  );

  // Match Test 7: Medium Confidence Band (70–89%) via Transfer Ref + Exact Amount + Date
  // Candidate: exact amount (30) + matched transfer reference (40) + date within 48h (10) = 80 pts
  const mediumCandidateOrder: MatchCandidateOrder = {
    id: "ord_medium_01",
    orderNumber: "ORD-MEDIUM-99", // Note: line narrative does NOT have this order number
    userId: "usr_student_medium",
    userDisplayName: "Zubair Shah",
    totalAmountMinor: 150000, // Rs 1,500.00
    currency: "PKR",
    status: "PENDING",
    createdAt: new Date("2026-11-01T02:00:00Z"),
    updatedAt: new Date("2026-11-01T02:00:00Z"),
    paymentAttempts: [
      {
        id: "att_med_01",
        attemptNumber: 1,
        provider: "MANUAL_BANK_TRANSFER",
        status: "AWAITING_PAYMENT",
        bankAccountId: BANK_ACCOUNT_ID_PKR,
        referenceNumber: "TX-MED-8899",
        settlementReference: null,
        createdAt: new Date("2026-11-01T02:00:00Z"),
      },
    ],
  };

  const mediumLine: ParsedStatementLine = {
    lineNumber: 7,
    bookingDate: new Date("2026-11-01T00:00:00Z"),
    amountMinor: 150000n,
    direction: "CREDIT",
    currency: "PKR",
    rawNarrative: "Online Transfer Ref TX-MED-8899",
    bankTransactionId: "TX-MED-8899",
    extractedReference: null, // No order number extracted
    fingerprintType: "AUTHORITATIVE_TXID",
    lineFingerprint: "fingerprint_med_01",
  };

  const mediumResult = matchStatementLineToCandidates(mediumLine, [mediumCandidateOrder]);

  assert(
    mediumResult.confidenceScore >= 70 && mediumResult.confidenceScore <= 89,
    `Medium confidence achieved (${mediumResult.confidenceScore} is within 70-89)`
  );
  assert(mediumResult.confidenceBand === "MEDIUM", "Confidence band is accurately classified as MEDIUM");
  assert(
    mediumResult.matchReasons.includes("MATCHED_TRANSFER_REFERENCE") &&
      mediumResult.matchReasons.includes("EXACT_AMOUNT_MATCH") &&
      !mediumResult.matchReasons.includes("EXACT_ORDER_NUMBER"),
    "Medium match contains transfer reference and amount without order number"
  );

  // Match Test 8: Batch Matching Function
  const batchResults = matchStatementBatch([highConfidenceLine, mediumLine], [
    ...candidateOrders,
    mediumCandidateOrder,
  ]);
  assert(batchResults.length === 2, "matchStatementBatch returns results for all input lines");
  assert(batchResults[0].confidenceBand === "HIGH" && batchResults[1].confidenceBand === "MEDIUM", "Batch results match individual evaluations");

  // ==============================================================================
  // GATE 7: ADVERSARIAL EDGE CASES & PARSER HARDENING
  // ==============================================================================
  console.log("\n--- Gate 7: Adversarial Edge Cases & Format Rejection ---");

  // Invalid Dates
  let calendarOverflowCaught = false;
  try {
    parseStatementDate("2026-02-31");
  } catch (err: any) {
    if (err.message.includes("Calendar date overflow")) calendarOverflowCaught = true;
  }
  assert(calendarOverflowCaught, "Calendar date overflow (Feb 31) is rejected");

  let outOfBoundsYearCaught = false;
  try {
    parseStatementDate("1899-01-01");
  } catch (err: any) {
    if (err.message.includes("range (2000-2099)")) outOfBoundsYearCaught = true;
  }
  assert(outOfBoundsYearCaught, "Out-of-range year (<2000) is rejected");

  // Unrecognized CSV Format (Never silently guess)
  let unrecognizedCsvCaught = false;
  try {
    const garbageCsv = `ColA,ColB,ColC\nFoo,Bar,Baz`;
    parseBankStatementCsv(garbageCsv, { bankAccountId: BANK_ACCOUNT_ID_PKR });
  } catch (err: any) {
    if (err.message.includes("UNRECOGNIZED_CSV_FORMAT")) unrecognizedCsvCaught = true;
  }
  assert(unrecognizedCsvCaught, "Unrecognized CSV layout fails closed with UNRECOGNIZED_CSV_FORMAT (never silently guesses)");

  // Unsupported Currency
  let unsupportedCurrencyCaught = false;
  try {
    const validHeaders = `Date,Description,Reference,Credit,Debit\n2026-11-01,Test,Ref1,100,`;
    parseBankStatementCsv(validHeaders, {
      bankAccountId: BANK_ACCOUNT_ID_PKR,
      expectedCurrency: "EUR" as any,
      preset: "GENERIC_CSV",
    });
  } catch (err: any) {
    if (err.message.includes("UNSUPPORTED_STATEMENT_CURRENCY")) unsupportedCurrencyCaught = true;
  }
  assert(unsupportedCurrencyCaught, "Unsupported currency (EUR) is rejected with UNSUPPORTED_STATEMENT_CURRENCY");

  // Empty Statement Validation
  let emptyStatementCaught = false;
  try {
    parseBankStatementCsv("Date,Description\n", { bankAccountId: BANK_ACCOUNT_ID_PKR, preset: "GENERIC_CSV" });
  } catch (err: any) {
    if (err.message.includes("INVALID_CSV_STATEMENT")) emptyStatementCaught = true;
  }
  assert(emptyStatementCaught, "Header-only statement with zero transaction rows is rejected with INVALID_CSV_STATEMENT");

  console.log("\n==============================================================================");
  console.log(`PHASE 4.2 STAGE 2 TESTS COMPLETE: ${passCounter} / ${testCounter} ASSERTIONS PASSED (100% GREEN)`);
  console.log("==============================================================================");
}

runStage2Tests().catch((err) => {
  console.error("Test execution fatal error:", err);
  process.exit(1);
});
