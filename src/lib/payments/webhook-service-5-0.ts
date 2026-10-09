import { prisma } from "@/lib/db";
import { sanitizePayloadToString } from "./sanitizer";
import { fulfillConfirmedPayment } from "./fulfillment-service-5-0";
import { paymentAdapterRegistry } from "./adapters/base";
import {
  createAuthoritativePaymentProof,
  verifyPaymentProofAuthenticity,
} from "./verification-proof";
import {
  PaymentProvider,
  WebhookVerificationResult,
  FulfillmentResult,
  PaymentVerificationProof,
  PaymentAttemptStatus,
} from "./types-5-0";

export interface WebhookProcessResult {
  received: boolean;
  duplicate: boolean;
  processed: boolean;
  eventId: string;
  provider: PaymentProvider;
  fulfillment?: FulfillmentResult;
  error?: string;
  authFailure?: boolean;
}

export interface RawWebhookInput {
  provider: PaymentProvider;
  rawBody: string;
  headers: Record<string, string | string[] | undefined>;
}

export interface ProcessWebhookInput extends Partial<WebhookVerificationResult> {
  provider: PaymentProvider;
  eventId: string;
  eventType?: string;
  rawWebhook?: {
    rawBody: string;
    headers: Record<string, string | string[] | undefined>;
  };
  verificationProof?: PaymentVerificationProof;
}

interface InternalIngestionParams extends WebhookVerificationResult {
  verificationProof?: PaymentVerificationProof;
  isAuthenticAdapterVerification?: boolean;
}

/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0 Ã¢â‚¬â€ AUTHENTIC RAW WEBHOOK INGESTION ENGINE
 * ============================================================================
 *
 * Invariants:
 * 1. Executes provider adapter verifyWebhook(rawBody, headers) against authentic payload.
 * 2. Rejects any caller-supplied verification status.
 * 3. Differentiates permanent authentication failures from transient processing failures.
 * 4. Generates unforgeable server-authoritative HMAC proof for downstream fulfillment.
 */
export async function processRawWebhook(
  input: RawWebhookInput,
  client: any = prisma
): Promise<WebhookProcessResult> {
  const adapter = paymentAdapterRegistry.get(input.provider);

  // Normalize headers to Record<string, string>
  const normalizedHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.headers)) {
    if (v !== undefined) {
      normalizedHeaders[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
    }
  }

  // 1. Execute actual provider verification specification on authentic payload
  const verification = await adapter.verifyWebhook(input.rawBody, normalizedHeaders);

  // If verified, generate authoritative proof binding all transaction parameters
  let proof: PaymentVerificationProof | undefined;
  if (verification.isValid && verification.providerPaymentId && verification.orderNumber) {
    proof = createAuthoritativePaymentProof({
      provider: verification.provider,
      providerPaymentId: verification.providerPaymentId,
      orderNumber: verification.orderNumber,
      amountMinor: verification.paidAmountMinor ?? 0,
      currency: verification.paidCurrency || "USD",
      authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
    });
  }

  return await executeWebhookIngestion(
    {
      ...verification,
      verificationProof: proof,
      isAuthenticAdapterVerification: true,
    },
    client
  );
}

/**
 * Direct/Internal Webhook processor.
 * Fails closed if caller attempts to supply isValid: true without authentic raw payload or signed proof.
 */
export async function processWebhookEvent(
  input: ProcessWebhookInput,
  client: any = prisma
): Promise<WebhookProcessResult> {
  // If raw webhook is provided, route through authentic adapter verification
  if (input.rawWebhook) {
    return await processRawWebhook(
      {
        provider: input.provider,
        rawBody: input.rawWebhook.rawBody,
        headers: input.rawWebhook.headers,
      },
      client
    );
  }

  // SECURITY BOUNDARY: Never accept caller-supplied verification status!
  // If the caller supplied isValid: true but provided NO authoritative cryptographic proof and NO raw payload:
  // MUST FAIL CLOSED!
  if (input.isValid && !input.verificationProof) {
    return {
      received: false,
      duplicate: false,
      processed: false,
      eventId: input.eventId || "unknown",
      provider: input.provider,
      authFailure: true,
      error: "UNTRUSTED_WEBHOOK_INPUT: Caller-supplied verification status is forbidden. Webhook ingestion requires authentic rawBody & headers for adapter signature verification or server-authoritative cryptographic proof.",
    };
  }

  // If a verification proof was supplied, verify its authenticity
  if (input.verificationProof) {
    const proofCheck = verifyPaymentProofAuthenticity(input.verificationProof, {
      expectedProvider: input.provider,
      expectedProviderPaymentId: input.providerPaymentId,
      expectedOrderNumber: input.orderNumber,
      expectedAmountMinor: input.paidAmountMinor,
      expectedCurrency: input.paidCurrency,
    });

    if (!proofCheck.isValid) {
      return {
        received: false,
        duplicate: false,
        processed: false,
        eventId: input.eventId || "unknown",
        provider: input.provider,
        authFailure: true,
        error: `UNTRUSTED_WEBHOOK_PROOF: ${proofCheck.error}`,
      };
    }
  }

  // Determine event type semantics
  const isSuccessEventType =
    input.eventType === "payment.succeeded" ||
    input.eventType === "payment.completed" ||
    input.eventType === "payment.settled" ||
    input.eventType === "invoice.finished";

  const isFailureEventType =
    input.eventType === "payment.failed" ||
    input.eventType === "payment.rejected" ||
    input.eventType === "payment.cancelled";

  const isExpiredEventType = input.eventType === "payment.expired";
  const isUnderpaidEventType = input.eventType === "payment.underpaid";

  const hasAuthenticEvidence = Boolean(input.verificationProof);

  // Condition 4: PAID normalization must require the correct success event/status and authentic evidence.
  // Do not automatically mark every event with a valid proof as PAID.
  let normalizedStatus: PaymentAttemptStatus;

  if (isFailureEventType) {
    normalizedStatus = "FAILED";
  } else if (isExpiredEventType) {
    normalizedStatus = "EXPIRED";
  } else if (isUnderpaidEventType) {
    normalizedStatus = "UNDERPAID";
  } else if ((isSuccessEventType || input.normalizedStatus === "PAID") && hasAuthenticEvidence) {
    normalizedStatus = "PAID";
  } else if (input.normalizedStatus && input.normalizedStatus !== "PAID") {
    normalizedStatus = input.normalizedStatus;
  } else {
    normalizedStatus = "PENDING";
  }

  const isEventValid =
    input.isValid === false
      ? false
      : Boolean(input.verificationProof || input.isValid);

  return await executeWebhookIngestion(
    {
      isValid: isEventValid,
      provider: input.provider,
      eventId: input.eventId,
      eventType: input.eventType || "unknown",
      providerPaymentId: input.providerPaymentId,
      orderNumber: input.orderNumber,
      normalizedStatus,
      paidAmountMinor: input.paidAmountMinor,
      paidCurrency: input.paidCurrency,
      sanitizedPayload: input.sanitizedPayload || {},
      error: input.error,
      verificationProof: input.verificationProof,
      isNormalizedByAdapter: input.isNormalizedByAdapter,
      normalizedFiatAmountMinor: input.normalizedFiatAmountMinor,
      isAuthenticAdapterVerification: Boolean(input.verificationProof),
    },
    client
  );
}

/**
 * Core canonical ingestion pipeline.
 */
async function executeWebhookIngestion(
  verification: InternalIngestionParams,
  client: any
): Promise<WebhookProcessResult> {
  const {
    isValid,
    provider,
    eventId,
    eventType,
    orderNumber,
    normalizedStatus,
    paidAmountMinor,
    paidCurrency,
    sanitizedPayload,
    providerPaymentId,
    error: verificationError,
  } = verification;

  const now = new Date();
  const safePayloadString = sanitizePayloadToString(sanitizedPayload);

  // 1. Signature & Authenticity Boundary
  // Permanent authentication failure: record failure and terminate immediately
  if (!isValid) {
    let invalidRecord = await client.paymentWebhookEvent.findFirst({
      where: { provider, eventId },
    });
    if (!invalidRecord) {
      try {
        invalidRecord = await client.paymentWebhookEvent.create({
          data: {
            provider,
            eventId,
            eventType,
            status: "FAILED",
            orderId: null,
            paymentAttemptId: null,
            sanitizedPayload: safePayloadString,
            attempts: 1,
            failureReason: `INVALID_WEBHOOK_SIGNATURE: ${verificationError || "Signature or authenticity check failed."}`,
            processedAt: now,
          },
        });
      } catch {}
    }
    return {
      received: true,
      duplicate: false,
      processed: false,
      eventId,
      provider,
      authFailure: true,
      error: `INVALID_WEBHOOK_SIGNATURE: ${verificationError || "Signature or authenticity check failed."}`,
    };
  }

  // 2. Idempotent Deduplication with Retry Recovery
  // Webhook deduplication cannot permanently discard an event whose processing previously failed.
  let webhookRecord: any;
  try {
    webhookRecord = await client.paymentWebhookEvent.create({
      data: {
        provider,
        eventId,
        eventType,
        status: "RECEIVED",
        orderId: null,
        paymentAttemptId: null,
        sanitizedPayload: safePayloadString,
        attempts: 1,
      },
    });
  } catch (err: any) {
    const isUniqueViolation =
      err?.code === "P2002" ||
      err?.message?.includes("Unique constraint") ||
      err?.message?.includes("unique");

    if (isUniqueViolation) {
      const existing = await client.paymentWebhookEvent.findFirst({
        where: { provider, eventId },
      });

      if (!existing) {
        throw err;
      }

      // If previously processed successfully, return idempotent duplicate response
      if (existing.status === "PROCESSED") {
        return {
          received: true,
          duplicate: true,
          processed: true,
          eventId,
          provider,
        };
      }

      // If previously FAILED or stuck in RECEIVED: RETRY! Do NOT permanently discard.
      // Because this retry passed cryptographic authentication on its authentic payload,
      // it is safely retried.
      webhookRecord = await client.paymentWebhookEvent.update({
        where: { id: existing.id },
        data: {
          attempts: { increment: 1 },
          status: "RECEIVED",
          failureReason: null,
        },
      });
    } else {
      throw err;
    }
  }

  // 3. Strict Provider Transaction Binding (SECURITY BOUNDARY)
  // Matching an order number alone MUST NEVER authorize fulfillment through the latest attempt.
  // Require verified provider identity and matching provider transaction ID.
  if (!providerPaymentId) {
    let auditOrder = null;
    if (orderNumber) {
      auditOrder = await client.order.findUnique({ where: { orderNumber } });
    }

    await client.paymentWebhookEvent.update({
      where: { id: webhookRecord.id },
      data: {
        orderId: auditOrder?.id || null,
        paymentAttemptId: null,
        status: "FAILED",
        failureReason: "UNBOUND_TRANSACTION: Webhook lacks providerPaymentId. Order number alone cannot authorize payment fulfillment.",
        processedAt: now,
      },
    });

    return {
      received: true,
      duplicate: false,
      processed: false,
      eventId,
      provider,
      error: "UNBOUND_TRANSACTION: Webhook lacks providerPaymentId. Order number alone cannot authorize payment fulfillment.",
    };
  }

  // Look up target attempt strictly by provider-scoped external transaction ID
  const targetAttempt = await client.paymentAttempt.findFirst({
    where: {
      provider,
      providerPaymentId,
    },
    include: { order: true },
  });

  if (!targetAttempt) {
    let auditOrder = null;
    if (orderNumber) {
      auditOrder = await client.order.findUnique({ where: { orderNumber } });
    }

    await client.paymentWebhookEvent.update({
      where: { id: webhookRecord.id },
      data: {
        orderId: auditOrder?.id || null,
        paymentAttemptId: null,
        status: "FAILED",
        failureReason: `UNMATCHED_PROVIDER_TRANSACTION: No attempt found for provider "${provider}" with transaction ID "${providerPaymentId}".`,
        processedAt: now,
      },
    });

    return {
      received: true,
      duplicate: false,
      processed: false,
      eventId,
      provider,
      error: `UNMATCHED_PROVIDER_TRANSACTION: No attempt found for provider "${provider}" with transaction ID "${providerPaymentId}".`,
    };
  }

  const targetOrder = targetAttempt.order;

  // Strict Order Association: If orderNumber was also specified, verify it matches targetOrder.orderNumber!
  if (orderNumber && targetOrder.orderNumber !== orderNumber) {
    await client.paymentWebhookEvent.update({
      where: { id: webhookRecord.id },
      data: {
        orderId: targetOrder.id,
        paymentAttemptId: targetAttempt.id,
        status: "FAILED",
        failureReason: `ORDER_TRANSACTION_MISMATCH: Webhook orderNumber "${orderNumber}" does not match attempt order "${targetOrder.orderNumber}".`,
        processedAt: now,
      },
    });

    return {
      received: true,
      duplicate: false,
      processed: false,
      eventId,
      provider,
      error: `ORDER_TRANSACTION_MISMATCH: Webhook orderNumber "${orderNumber}" does not match attempt order "${targetOrder.orderNumber}".`,
    };
  }

  // Strict Pricing Currency Association: If pricing currency was reported, verify it matches targetOrder.currency!
  if (
    sanitizedPayload?.priceCurrency &&
    targetOrder.currency &&
    String(sanitizedPayload.priceCurrency).toUpperCase() !== targetOrder.currency.toUpperCase()
  ) {
    await client.paymentWebhookEvent.update({
      where: { id: webhookRecord.id },
      data: {
        orderId: targetOrder.id,
        paymentAttemptId: targetAttempt.id,
        status: "FAILED",
        failureReason: `CURRENCY_TRANSACTION_MISMATCH: Webhook pricing currency "${sanitizedPayload.priceCurrency}" does not match order currency "${targetOrder.currency}".`,
        processedAt: now,
      },
    });

    return {
      received: true,
      duplicate: false,
      processed: false,
      eventId,
      provider,
      error: `CURRENCY_TRANSACTION_MISMATCH: Webhook pricing currency "${sanitizedPayload.priceCurrency}" does not match order currency "${targetOrder.currency}".`,
    };
  }

  // Link event record to resolved order and attempt
  await client.paymentWebhookEvent.update({
    where: { id: webhookRecord.id },
    data: {
      orderId: targetOrder.id,
      paymentAttemptId: targetAttempt.id,
    },
  });

  // 4. Atomic Fulfillment (Only when status is PAID)
  let fulfillmentResult: FulfillmentResult | undefined;

  if (normalizedStatus === "PAID") {
    const finalPaidAmount = paidAmountMinor ?? targetAttempt.amountMinor;
    const finalPaidCurrency = paidCurrency ?? targetAttempt.currency;

    // Use authoritative verification proof or generate one binding the verified parameters
    const verificationProof =
      verification.verificationProof ||
      createAuthoritativePaymentProof({
        provider,
        providerPaymentId,
        orderNumber: targetOrder.orderNumber,
        amountMinor: finalPaidAmount,
        currency: finalPaidCurrency,
        authoritativeSource: "PROVIDER_WEBHOOK_SIGNATURE",
        verifiedAt: now,
      });

    fulfillmentResult = await fulfillConfirmedPayment(
      {
        orderId: targetOrder.id,
        paymentAttemptId: targetAttempt.id,
        providerPaymentId,
        paidAmountMinor: finalPaidAmount,
        paidCurrency: finalPaidCurrency,
        confirmedBy: "WEBHOOK",
        verificationProof,
        isNormalizedByAdapter: verification.isNormalizedByAdapter,
        normalizedFiatAmountMinor: verification.normalizedFiatAmountMinor,
        metadata: {
          webhookEventId: eventId,
          provider,
        },
      },
      client
    );

    // Update event record status based on fulfillment outcome
    await client.paymentWebhookEvent.update({
      where: { id: webhookRecord.id },
      data: {
        status: fulfillmentResult.success ? "PROCESSED" : "FAILED",
        processedAt: now,
        failureReason: fulfillmentResult.error || null,
      },
    });
  } else {
    // Non-fulfillment event (e.g. pending, partially_paid, failed, expired)
    // Update attempt status when not already in terminal successful state
    if (
      targetAttempt &&
      targetAttempt.status !== normalizedStatus &&
      !["PAID", "FULFILLED"].includes(targetAttempt.status) &&
      !["PAID", "FULFILLED"].includes(targetOrder.status)
    ) {
      await client.paymentAttempt.update({
        where: { id: targetAttempt.id },
        data: {
          status: normalizedStatus,
          failureReason:
            normalizedStatus === "UNDERPAID"
              ? `Underpayment reported by ${provider}`
              : normalizedStatus === "EXPIRED"
              ? `Payment expired on ${provider}`
              : normalizedStatus === "FAILED"
              ? `Payment failed on ${provider}`
              : undefined,
        },
      });

      // Synchronize legacy bridge Payment if present and not already verified
      const legacyPayment = await client.payment.findFirst({
        where: {
          OR: [
            { paymentAttemptId: targetAttempt.id },
            { orderId: targetOrder.id },
          ],
        },
      });

      if (legacyPayment && !["VERIFIED", "PAID"].includes(legacyPayment.status)) {
        const legacyStatus =
          normalizedStatus === "FAILED" || normalizedStatus === "EXPIRED"
            ? "FAILED"
            : legacyPayment.status;
        if (legacyStatus !== legacyPayment.status) {
          await client.payment.update({
            where: { id: legacyPayment.id },
            data: {
              status: legacyStatus,
              rejectionReason: `${provider} status: ${normalizedStatus}`,
            },
          });
        }
      }
    }

    await client.paymentWebhookEvent.update({
      where: { id: webhookRecord.id },
      data: {
        status: "PROCESSED",
        processedAt: now,
      },
    });
  }

  return {
    received: true,
    duplicate: false,
    processed: fulfillmentResult ? fulfillmentResult.success : true,
    eventId,
    provider,
    fulfillment: fulfillmentResult,
    error: fulfillmentResult && !fulfillmentResult.success ? fulfillmentResult.error : undefined,
  };
}
