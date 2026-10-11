import { prisma } from "@/lib/db";
import { generateOrderNumber } from "@/lib/order-utils";
import { createAuditLog } from "@/lib/auth-server";
import { sanitizePayloadToString } from "./sanitizer";
import {
  assertOrderTransition,
  assertAttemptTransition,
} from "./state-machine-5-0";
import {
  CreateOrderInput,
  CreatePaymentAttemptInput,
  OrderStatus,
  PaymentAttemptStatus,
} from "./types-5-0";

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0 Ã¢â‚¬â€ ORDER & PAYMENT ATTEMPT SERVICE LAYER
 * ============================================================================
 */

export async function createOrder(
  input: CreateOrderInput,
  client: any = prisma
) {
  const {
    userId,
    purpose,
    courseId,
    tierId,
    offerId,
    productTitleSnapshot,
    amountMinor,
    currency = "USD",
    pricingRegion = "GLOBAL",
    regionalRuleSnapshot,
    settlementAmountMinor,
    settlementCurrency,
    fxRateMicros,
    fxRateSource,
    fxRoundingMode,
    quoteExpiresAt,
    notes,
    expiresInMinutes = 30,
  } = input;

  if (amountMinor <= 0 && purpose !== "COURSE_PURCHASE") {
    throw new Error("ORDER_AMOUNT_INVALID: Order amount must be positive.");
  }

  const orderNumber = generateOrderNumber("EDC-ORD");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + expiresInMinutes * 60 * 1000);
  const resolvedQuoteExpiresAt = quoteExpiresAt
    ? typeof quoteExpiresAt === "string"
      ? new Date(quoteExpiresAt)
      : quoteExpiresAt
    : null;

  const order = await client.order.create({
    data: {
      orderNumber,
      userId,
      purpose,
      status: "PENDING",
      courseId: courseId || null,
      tierId: tierId || null,
      offerId: offerId || null,
      productTitleSnapshot: productTitleSnapshot || null,
      amountMinor: Math.floor(amountMinor),
      currency: currency.toUpperCase(),
      pricingRegion,
      regionalRuleSnapshot: regionalRuleSnapshot || null,
      ...(settlementAmountMinor !== undefined
        ? {
            settlementAmountMinor:
              settlementAmountMinor !== null ? Math.floor(settlementAmountMinor) : null,
          }
        : {}),
      ...(settlementCurrency !== undefined
        ? {
            settlementCurrency: settlementCurrency ? settlementCurrency.toUpperCase() : null,
          }
        : {}),
      ...(fxRateMicros !== undefined ? { fxRateMicros: fxRateMicros ?? null } : {}),
      ...(fxRateSource !== undefined ? { fxRateSource: fxRateSource ?? null } : {}),
      ...(fxRoundingMode !== undefined ? { fxRoundingMode: fxRoundingMode ?? null } : {}),
      ...(quoteExpiresAt !== undefined ? { quoteExpiresAt: resolvedQuoteExpiresAt } : {}),
      notes: notes || null,
      expiresAt,
    },
    include: {
      user: { select: { id: true, email: true, name: true } },
      course: { select: { id: true, title: true, slug: true } },
      tier: { select: { id: true, name: true, slug: true } },
      offer: { select: { id: true, name: true } },
    },
  });

  await createAuditLog({
    action: "ORDER_CREATED",
    userId,
    courseId: courseId || undefined,
    client,
    metadata: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      purpose,
      amountMinor: order.amountMinor,
      currency: order.currency,
    },
  });

  return order;
}

export async function createPaymentAttempt(
  input: CreatePaymentAttemptInput,
  client: any = prisma
) {
  const {
    orderId,
    method,
    subMethod,
    provider,
    amountMinor,
    currency,
    baseAmountMinor,
    baseCurrency,
    settlementAmountMinor,
    settlementCurrency,
    fxRateMicros,
    fxRateSource,
    fxRoundingMode,
    providerPaymentId,
    quoteExpiresInMinutes,
    quoteExpiresAt: explicitQuoteExpiresAt,
    providerMetadata,
    bankAccountId,
    bankAccountSnapshot,
  } = input;

  const order = await client.order.findUnique({
    where: { id: orderId },
    include: { paymentAttempts: { orderBy: { attemptNumber: "desc" }, take: 1 } },
  });

  if (!order) {
    throw new Error(`ORDER_NOT_FOUND: Order "${orderId}" not found.`);
  }

  // Terminal state check
  if (["PAID", "FULFILLED", "CANCELLED", "EXPIRED", "REFUNDED"].includes(order.status)) {
    throw new Error(`ORDER_NOT_PAYABLE: Cannot create payment attempt for order in status "${order.status}".`);
  }

  // 1. Audit provider payment ID uniqueness per provider
  if (providerPaymentId) {
    const existingProviderTx = await client.paymentAttempt.findFirst({
      where: {
        provider,
        providerPaymentId,
      },
    });
    if (existingProviderTx) {
      throw new Error(
        `DUPLICATE_PROVIDER_PAYMENT_ID: Provider payment ID "${providerPaymentId}" is already bound to attempt "${existingProviderTx.id}" for provider "${provider}".`
      );
    }
  }

  const now = new Date();
  const quoteExpiresAt = explicitQuoteExpiresAt
    ? new Date(explicitQuoteExpiresAt)
    : quoteExpiresInMinutes
    ? new Date(now.getTime() + quoteExpiresInMinutes * 60 * 1000)
    : null;

  const safeMetadata = providerMetadata
    ? sanitizePayloadToString(providerMetadata)
    : null;

  const safeBankSnapshot = bankAccountSnapshot
    ? typeof bankAccountSnapshot === "string"
      ? bankAccountSnapshot
      : sanitizePayloadToString(bankAccountSnapshot)
    : null;

  const resolvedBankAccountId =
    bankAccountId && bankAccountId !== "legacy-default" ? bankAccountId : null;

  // 2. Safe concurrent attemptNumber allocation with optimistic retry
  let attempt: any = null;
  let retries = 3;

  while (retries > 0) {
    const lastAttempt = await client.paymentAttempt.findFirst({
      where: { orderId },
      orderBy: { attemptNumber: "desc" },
      select: { attemptNumber: true },
    });
    const attemptNumber = (lastAttempt?.attemptNumber || 0) + 1;

    try {
      attempt = await client.paymentAttempt.create({
        data: {
          orderId,
          attemptNumber,
          method,
          subMethod: subMethod || null,
          provider,
          providerPaymentId: providerPaymentId || null,
          status: "PENDING",
          amountMinor: Math.floor(amountMinor),
          currency: currency.toUpperCase(),
          baseAmountMinor:
            typeof baseAmountMinor === "number" ? Math.floor(baseAmountMinor) : Math.floor(amountMinor),
          baseCurrency: (baseCurrency || currency).toUpperCase(),
          settlementAmountMinor:
            typeof settlementAmountMinor === "number"
              ? Math.floor(settlementAmountMinor)
              : Math.floor(amountMinor),
          settlementCurrency: (settlementCurrency || currency).toUpperCase(),
          fxRateMicros: typeof fxRateMicros === "number" ? Math.floor(fxRateMicros) : null,
          fxRateSource: fxRateSource || null,
          fxRoundingMode: fxRoundingMode || null,
          providerMetadata: safeMetadata,
          bankAccountId: resolvedBankAccountId,
          bankAccountSnapshot: safeBankSnapshot,
          quoteExpiresAt,
        },
      });
      break;
    } catch (err: any) {
      const isUniqueAttemptError =
        err?.code === "P2002" ||
        err?.message?.includes("PaymentAttempt_orderId_attemptNumber_key") ||
        (err?.message?.includes("unique") && err?.message?.includes("attemptNumber"));

      if (isUniqueAttemptError && retries > 1) {
        retries--;
        continue;
      }
      throw err;
    }
  }

  // Advance Order status to PROCESSING if it was PENDING
  if (order.status === "PENDING") {
    assertOrderTransition(order.status as OrderStatus, "PROCESSING");
    await client.order.update({
      where: { id: order.id },
      data: { status: "PROCESSING" },
    });
  }

  return attempt;
}

export async function cancelOrder(
  orderId: string,
  reason: string,
  cancelledByUserId?: string,
  client: any = prisma
) {
  const order = await client.order.findUnique({
    where: { id: orderId },
  });

  if (!order) {
    throw new Error(`ORDER_NOT_FOUND: Order "${orderId}" not found.`);
  }

  assertOrderTransition(order.status as OrderStatus, "CANCELLED");

  const now = new Date();
  const updatedOrder = await client.order.update({
    where: { id: order.id },
    data: {
      status: "CANCELLED",
      cancelledAt: now,
      cancellationReason: reason.trim(),
    },
  });

  // Cancel any active attempts
  await client.paymentAttempt.updateMany({
    where: {
      orderId: order.id,
      status: { in: ["PENDING", "AWAITING_PAYMENT", "PROCESSING"] },
    },
    data: {
      status: "CANCELLED",
      failureReason: `Order cancelled: ${reason.trim()}`,
    },
  });

  await createAuditLog({
    action: "ORDER_CANCELLED",
    userId: order.userId,
    adminId: cancelledByUserId || null,
    client,
    metadata: {
      orderId: order.id,
      orderNumber: order.orderNumber,
      reason,
    },
  });

  return updatedOrder;
}

export async function getOrder(
  orderIdOrNumber: string,
  requestingUserId?: string,
  isStaff = false,
  client: any = prisma
) {
  const order = await client.order.findFirst({
    where: {
      OR: [{ id: orderIdOrNumber }, { orderNumber: orderIdOrNumber }],
    },
    include: {
      paymentAttempts: {
        orderBy: { attemptNumber: "asc" },
      },
      payments: true,
      course: { select: { id: true, title: true, slug: true } },
      tier: { select: { id: true, name: true, slug: true } },
      offer: { select: { id: true, name: true } },
      user: { select: { id: true, email: true, name: true } },
    },
  });

  if (!order) {
    return null;
  }

  // IDOR protection: Non-staff users may only view their own orders
  if (!isStaff && requestingUserId && order.userId !== requestingUserId) {
    throw new Error("UNAUTHORIZED_ORDER_ACCESS: You do not have permission to view this order.");
  }

  return order;
}
