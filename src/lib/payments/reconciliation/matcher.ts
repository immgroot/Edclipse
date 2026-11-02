/**
 * Edclipse Payments 5.0 — Advisory Bank Reconciliation Matching Engine
 *
 * Implements deterministic, multi-factor advisory transaction matching:
 * - Computes 0–100 confidence scores with structured match reasons.
 * - Preserves strict confidence bands:
 *   * HIGH: 90–100 (exact order number or verified transfer reference + exact amount)
 *   * MEDIUM: 70–89 (exact amount + date proximity + receiving bank match)
 *   * COLLISION: hard-capped at 60 (multiple candidate orders sharing identical amount)
 *   * LOW: < 70
 * - Invariant: Zero automatic settlement. Requires human-in-the-loop staff verification.
 * - Invariant: Customer name/email similarity is NEVER sufficient evidence for settlement.
 * - Invariant: Excludes already settled/paid orders.
 */

import type {
  MatchConfidenceBand,
  MatchReasonCode,
} from "@edclipse/contracts";
import type {
  ParsedStatementLine,
  MatchCandidateOrder,
  AdvisoryMatchResult,
  MatchOptions,
} from "./types";

// ==============================================================================
// CANDIDATE ORDER SCORING ENGINE
// ==============================================================================

interface ScoredCandidate {
  order: MatchCandidateOrder;
  attemptId: string | null;
  score: number;
  reasons: MatchReasonCode[];
  hasExactOrderNumber: boolean;
  hasMatchedTransferRef: boolean;
  hasAuthoritativeTxid: boolean;
  amountDifferenceMinor: number;
  daysDifference: number;
  warnings: string[];
}

export function scoreCandidateOrder(
  line: ParsedStatementLine,
  order: MatchCandidateOrder,
  options?: MatchOptions
): ScoredCandidate {
  const reasons: MatchReasonCode[] = [];
  const warnings: string[] = [];
  let score = 0;
  let hasExactOrderNumber = false;
  let hasMatchedTransferRef = false;
  let hasAuthoritativeTxid = false;
  let matchedAttemptId: string | null = null;

  // 1. Invariant: Settled / Paid orders are never matched to new bank lines
  const settledStatuses = ["PAID", "FULFILLED", "SETTLED"];
  if (settledStatuses.includes(order.status.toUpperCase())) {
    reasons.push("ORDER_ALREADY_SETTLED");
    return {
      order,
      attemptId: null,
      score: 0,
      reasons,
      hasExactOrderNumber: false,
      hasMatchedTransferRef: false,
      hasAuthoritativeTxid: false,
      amountDifferenceMinor: 0,
      daysDifference: 0,
      warnings: ["Order is already settled and cannot be rematched."],
    };
  }

  // 2. Currency Equality (Strict Hard Gate)
  if (line.currency.toUpperCase() !== order.currency.toUpperCase()) {
    reasons.push("CURRENCY_MISMATCH");
    return {
      order,
      attemptId: null,
      score: 0,
      reasons,
      hasExactOrderNumber: false,
      hasMatchedTransferRef: false,
      hasAuthoritativeTxid: false,
      amountDifferenceMinor: 0,
      daysDifference: 0,
      warnings: [
        `Currency mismatch: Statement is ${line.currency}, Order is ${order.currency}.`,
      ],
    };
  }

  // 3. Exact Minor Amount Matching
  const orderAmountBigInt = BigInt(order.totalAmountMinor);
  const diffMinor = Number(line.amountMinor - orderAmountBigInt);

  if (line.amountMinor === orderAmountBigInt) {
    score += 30;
    reasons.push("EXACT_AMOUNT_MATCH");
  } else {
    reasons.push("AMOUNT_MISMATCH");
    warnings.push(
      `Amount mismatch: Statement line is ${line.amountMinor.toString()} minor units, Order is ${order.totalAmountMinor} minor units.`
    );
  }

  // 4. Exact Order Number Match in Narrative or Reference
  const normalizedNarrative = line.rawNarrative.toUpperCase();
  const normalizedOrderNumber = order.orderNumber.toUpperCase();
  const normalizedOrderId = order.id.toUpperCase();

  const refUpper = (line.extractedReference || "").toUpperCase();
  const orderNumberTokenRegex = new RegExp(`(?:^|[^A-Z0-9_-])${normalizedOrderNumber}(?:[^A-Z0-9_-]|$)`);
  const orderIdTokenRegex = new RegExp(`(?:^|[^A-Z0-9_-])${normalizedOrderId}(?:[^A-Z0-9_-]|$)`);

  if (
    refUpper === normalizedOrderNumber ||
    refUpper === normalizedOrderId ||
    orderNumberTokenRegex.test(normalizedNarrative) ||
    orderIdTokenRegex.test(normalizedNarrative)
  ) {
    score += 50;
    hasExactOrderNumber = true;
    reasons.push("EXACT_ORDER_NUMBER");
  }

  // 5. Payment Attempt Reference / UTR / Raast Correlation
  const attempts = order.paymentAttempts || [];
  for (const attempt of attempts) {
    // Check if attempt referenceNumber or settlementReference matches statement line
    const attemptRef = (attempt.referenceNumber || "").trim().toUpperCase();
    const attemptSettlement = (attempt.settlementReference || "").trim().toUpperCase();
    const bankTxId = (line.bankTransactionId || "").trim().toUpperCase();

    if (
      attemptRef &&
      attemptRef.length >= 4 &&
      (attemptRef === bankTxId ||
        attemptRef === refUpper ||
        normalizedNarrative.includes(attemptRef))
    ) {
      score += 40;
      hasMatchedTransferRef = true;
      matchedAttemptId = attempt.id;
      reasons.push("MATCHED_TRANSFER_REFERENCE");
      break;
    }

    if (
      attemptSettlement &&
      attemptSettlement.length >= 4 &&
      (attemptSettlement === bankTxId ||
        attemptSettlement === refUpper ||
        normalizedNarrative.includes(attemptSettlement))
    ) {
      score += 35;
      hasAuthoritativeTxid = true;
      matchedAttemptId = attempt.id;
      reasons.push("AUTHORITATIVE_TXID_MATCH");
      break;
    }

    // Check receipt key reference
    if (attempt.receiptKey && refUpper && refUpper.includes(attempt.receiptKey.toUpperCase())) {
      score += 15;
      reasons.push("RECEIPT_REFERENCE_MATCH");
      if (!matchedAttemptId) matchedAttemptId = attempt.id;
      break;
    }
  }

  // 6. Receiving Bank Account Match
  const receivingBankAccountId = options?.receivingBankAccountId;
  if (receivingBankAccountId && attempts.length > 0) {
    const relevantAttempt = attempts[0];
    if (relevantAttempt.bankAccountId) {
      if (relevantAttempt.bankAccountId === receivingBankAccountId) {
        score += 10;
        reasons.push("RECEIVING_BANK_ACCOUNT_MATCH");
      } else {
        score -= 20;
        reasons.push("RECEIVING_BANK_ACCOUNT_MISMATCH");
        warnings.push("Payment attempt was directed to a different bank account than statement account.");
      }
    }
  }

  // 7. Date Proximity
  const orderDate = new Date(order.createdAt);
  const lineDate = new Date(line.bookingDate);
  const diffMs = Math.abs(lineDate.getTime() - orderDate.getTime());
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays <= 2) {
    score += 10;
    reasons.push("DATE_WITHIN_48H");
  } else if (diffDays <= 5) {
    score += 5;
    reasons.push("DATE_WITHIN_5D");
  } else if (diffDays > 14) {
    reasons.push("DATE_OUTSIDE_WINDOW");
    warnings.push(`Transaction date is ${diffDays} days away from order creation.`);
  }

  // 8. Customer Name Advisory Hint (Max 5 pts — NEVER sufficient for settlement)
  if (order.userDisplayName && order.userDisplayName.trim().length >= 3) {
    const normName = order.userDisplayName.trim().toUpperCase();
    if (normalizedNarrative.includes(normName)) {
      score += 5;
      reasons.push("NAME_SIMILARITY_HINT");
    }
  }

  // Cap score between 0 and 100
  score = Math.max(0, Math.min(100, score));

  // If amount didn't match, score cannot exceed 20
  if (diffMinor !== 0) {
    score = Math.min(20, score);
  }

  return {
    order,
    attemptId: matchedAttemptId || (attempts.length > 0 ? attempts[0].id : null),
    score,
    reasons,
    hasExactOrderNumber,
    hasMatchedTransferRef,
    hasAuthoritativeTxid,
    amountDifferenceMinor: diffMinor,
    daysDifference: diffDays,
    warnings,
  };
}

// ==============================================================================
// SINGLE LINE TO CANDIDATES MATCHER
// ==============================================================================

export function matchStatementLineToCandidates(
  line: ParsedStatementLine,
  candidates: MatchCandidateOrder[],
  options?: MatchOptions
): AdvisoryMatchResult {
  // Invariant: Debit transactions are outgoing transfers and never match customer orders
  if (line.direction === "DEBIT") {
    return {
      lineFingerprint: line.lineFingerprint,
      lineNumber: line.lineNumber,
      suggestedOrderId: null,
      suggestedPaymentAttemptId: null,
      confidenceScore: 0,
      confidenceBand: "NONE",
      matchReasons: ["DEBIT_TRANSACTION_IGNORED"],
      details: {
        statementAmountMinor: line.amountMinor,
        currency: line.currency,
        candidateCount: 0,
        warnings: ["Debit transaction line represents outgoing transfer, not customer payment."],
      },
      requiresManualApproval: true,
    };
  }

  if (!candidates || candidates.length === 0) {
    return {
      lineFingerprint: line.lineFingerprint,
      lineNumber: line.lineNumber,
      suggestedOrderId: null,
      suggestedPaymentAttemptId: null,
      confidenceScore: 0,
      confidenceBand: "NONE",
      matchReasons: [],
      details: {
        statementAmountMinor: line.amountMinor,
        currency: line.currency,
        candidateCount: 0,
        warnings: ["No open candidate orders found for reconciliation."],
      },
      requiresManualApproval: true,
    };
  }

  // Score all candidate orders
  const scored = candidates
    .map((c) => scoreCandidateOrder(line, c, options))
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      lineFingerprint: line.lineFingerprint,
      lineNumber: line.lineNumber,
      suggestedOrderId: null,
      suggestedPaymentAttemptId: null,
      confidenceScore: 0,
      confidenceBand: "LOW",
      matchReasons: [],
      details: {
        statementAmountMinor: line.amountMinor,
        currency: line.currency,
        candidateCount: 0,
        warnings: ["No candidate orders matched currency or minimum criteria."],
      },
      requiresManualApproval: true,
    };
  }

  const top = scored[0];
  let finalScore = top.score;
  const reasons = [...top.reasons];
  const warnings = [...top.warnings];
  let collisionWarning: string | undefined = undefined;

  // Collision Guard: Multiple candidate orders sharing identical amount with no decisive reference
  const candidateExactAmountMatches = scored.filter(
    (s) => s.amountDifferenceMinor === 0
  );

  const hasDecisiveReference =
    top.hasExactOrderNumber || top.hasMatchedTransferRef || top.hasAuthoritativeTxid;

  if (candidateExactAmountMatches.length > 1 && !hasDecisiveReference) {
    // Collision detected! Cap score at 60 points
    finalScore = Math.min(60, finalScore);
    reasons.push("MULTIPLE_ORDER_COLLISION");
    collisionWarning = `MULTIPLE_ORDER_COLLISION: ${candidateExactAmountMatches.length} pending orders found with exact amount ${line.amountMinor.toString()} ${line.currency}. Manual staff reference inspection mandatory.`;
    warnings.push(collisionWarning);
  }

  // Ambiguous statement line guard: If statement line is AMBIGUOUS tier and lacks exact order number
  if (line.fingerprintType === "AMBIGUOUS" && !top.hasExactOrderNumber) {
    finalScore = Math.min(70, finalScore);
    reasons.push("AMBIGUOUS_STATEMENT_LINE");
    warnings.push("Statement line is from an ambiguous statement tier; confidence capped at 70%.");
  }

  // Determine Confidence Band
  let confidenceBand: MatchConfidenceBand = "LOW";
  if (reasons.includes("MULTIPLE_ORDER_COLLISION")) {
    confidenceBand = "COLLISION";
  } else if (finalScore >= 90) {
    confidenceBand = "HIGH";
  } else if (finalScore >= 70) {
    confidenceBand = "MEDIUM";
  } else if (finalScore > 0) {
    confidenceBand = "LOW";
  } else {
    confidenceBand = "NONE";
  }

  return {
    lineFingerprint: line.lineFingerprint,
    lineNumber: line.lineNumber,
    suggestedOrderId: top.order.id,
    suggestedOrderNumber: top.order.orderNumber,
    suggestedPaymentAttemptId: top.attemptId,
    confidenceScore: finalScore,
    confidenceBand,
    matchReasons: reasons,
    details: {
      orderNumber: top.order.orderNumber,
      orderAmountMinor: top.order.totalAmountMinor,
      statementAmountMinor: line.amountMinor,
      currency: line.currency,
      daysDifference: top.daysDifference,
      extractedRef: line.extractedReference,
      candidateCount: scored.length,
      collisionWarning,
      warnings,
    },
    requiresManualApproval: true,
  };
}

// ==============================================================================
// BATCH STATEMENT MATCHER
// ==============================================================================

export function matchStatementBatch(
  lines: ParsedStatementLine[],
  candidates: MatchCandidateOrder[],
  options?: MatchOptions
): AdvisoryMatchResult[] {
  return lines.map((line) => matchStatementLineToCandidates(line, candidates, options));
}
