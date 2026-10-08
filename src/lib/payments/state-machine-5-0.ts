import { OrderStatus, PaymentAttemptStatus } from "./types-5-0";

export class InvalidOrderTransitionError extends Error {
  constructor(public readonly from: OrderStatus, public readonly to: OrderStatus) {
    super(`INVALID_ORDER_TRANSITION: Cannot transition Order from "${from}" to "${to}".`);
    this.name = "InvalidOrderTransitionError";
  }
}

export class InvalidAttemptTransitionError extends Error {
  constructor(public readonly from: PaymentAttemptStatus, public readonly to: PaymentAttemptStatus) {
    super(`INVALID_ATTEMPT_TRANSITION: Cannot transition PaymentAttempt from "${from}" to "${to}".`);
    this.name = "InvalidAttemptTransitionError";
  }
}

/**
 * Strict legal transitions for Commercial Orders
 */
const LEGAL_ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PENDING: ["PROCESSING", "PAID", "FULFILLED", "CANCELLED", "EXPIRED", "FAILED"],
  PROCESSING: ["PAID", "FULFILLED", "CANCELLED", "EXPIRED", "FAILED"],
  PAID: ["FULFILLED", "REFUNDED"],
  FULFILLED: ["REFUNDED"],
  CANCELLED: [], // Terminal
  EXPIRED: [],   // Terminal
  FAILED: [],    // Terminal
  REFUNDED: [],  // Terminal
};

/**
 * Strict legal transitions for Gateway Payment Attempts
 */
const LEGAL_ATTEMPT_TRANSITIONS: Record<PaymentAttemptStatus, readonly PaymentAttemptStatus[]> = {
  PENDING: ["AWAITING_PAYMENT", "UNDER_REVIEW", "PROCESSING", "PAID", "FAILED", "EXPIRED", "CANCELLED"],
  AWAITING_PAYMENT: ["UNDER_REVIEW", "PROCESSING", "PAID", "FAILED", "EXPIRED", "CANCELLED", "UNDERPAID", "OVERPAID"],
  UNDER_REVIEW: ["PAID", "FAILED", "EXPIRED", "CANCELLED"],
  PROCESSING: ["UNDER_REVIEW", "PAID", "FAILED", "EXPIRED", "CANCELLED", "UNDERPAID", "OVERPAID"],
  UNDERPAID: ["PAID", "FAILED", "EXPIRED", "CANCELLED"], // Allows subsequent manual top-up settlement
  OVERPAID: ["PAID", "FAILED", "CANCELLED"],
  PAID: [],      // Terminal
  FAILED: [],    // Terminal
  EXPIRED: [],   // Terminal
  CANCELLED: [], // Terminal
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  if (from === to) return true; // Idempotent same-state transition
  return LEGAL_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertOrderTransition(from: OrderStatus, to: OrderStatus): void {
  if (!canTransitionOrder(from, to)) {
    throw new InvalidOrderTransitionError(from, to);
  }
}

export function canTransitionAttempt(from: PaymentAttemptStatus, to: PaymentAttemptStatus): boolean {
  if (from === to) return true; // Idempotent same-state transition
  return LEGAL_ATTEMPT_TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertAttemptTransition(from: PaymentAttemptStatus, to: PaymentAttemptStatus): void {
  if (!canTransitionAttempt(from, to)) {
    throw new InvalidAttemptTransitionError(from, to);
  }
}
