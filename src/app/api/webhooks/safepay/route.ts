import { NextResponse } from "next/server";
import { processRawWebhook } from "@/lib/payments/webhook-service-5-0";

export const dynamic = "force-dynamic";

/**
 * ============================================================================
 * POST /api/webhooks/safepay
 * ============================================================================
 *
 * Official Safepay webhook ingestion endpoint.
 *
 * Rules:
 * 1. Reads raw verbatim request body (text()) to preserve exact cryptographic bytes.
 * 2. Signature verification executes inside SafepayAdapter via processRawWebhook.
 * 3. Enforces idempotency via WebhookEvent table.
 * 4. Executes atomic PostgreSQL pessimistic row locking for fulfillment.
 * 5. Returns 200 OK for valid events, 401 for signature failures, 400 for malformed.
 */
export async function POST(req: Request) {
  try {
    const rawBody = await req.text();

    // Extract headers into a normalized map
    const headers: Record<string, string> = {};
    req.headers.forEach((value, key) => {
      headers[key.toLowerCase()] = value;
    });

    const result = await processRawWebhook({
      provider: "SAFEPAY",
      rawBody,
      headers,
    });

    if (result.authFailure) {
      return NextResponse.json(
        { error: result.error || "Invalid webhook signature or expired timestamp." },
        { status: 401 }
      );
    }

    if (!result.received && result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: 400 }
      );
    }

    return NextResponse.json({
      received: true,
      duplicate: result.duplicate,
      processed: result.processed,
      eventId: result.eventId,
      status: result.fulfillment?.orderStatus || "RECEIVED",
    });
  } catch (err: any) {
    console.error("[SafepayWebhook] Unhandled error during webhook processing:", err);
    return NextResponse.json(
      { error: "Internal server error processing webhook." },
      { status: 500 }
    );
  }
}
