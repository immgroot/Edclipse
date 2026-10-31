import { NextResponse } from "next/server";
import { rateLimit, getClientIp } from "@/lib/rate-limit";
import { processResendWebhook } from "@/lib/resend-webhook-service";

export const dynamic = "force-dynamic";

/** Maximum allowed payload size for Resend webhooks: 64 KB */
const MAX_WEBHOOK_PAYLOAD_BYTES = 65536;

/** Dedicated webhook rate limit: 300 requests/minute per IP (allows high-volume batch deliveries) */
const WEBHOOK_RATE_LIMIT = { windowMs: 60 * 1000, max: 300 };

/**
 * POST /api/webhooks/resend
 *
 * Ingests authenticated Resend delivery events (sent, delivered, bounced, complained).
 * Enforces:
 * 1. Per-IP rate limiting (300 req/min).
 * 2. Strict request payload size ceiling (64 KB).
 * 3. Exact raw-body Svix cryptographic signature verification.
 * 4. Database-backed deduplication and idempotency on svix-id.
 * 5. Monotonic notification state machine progression.
 * 6. Minimal data retention with zero unmasked PII storage.
 */
export async function POST(req: Request) {
  try {
    // 1. IP-based rate limiting
    const ip = getClientIp(req);
    const rl = await rateLimit(`webhook:resend:${ip}`, WEBHOOK_RATE_LIMIT);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many webhook requests. Please retry later." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    // 2. Enforce request size boundaries (Content-Length header check)
    const contentLength = req.headers.get("content-length");
    if (contentLength) {
      const parsedLength = parseInt(contentLength, 10);
      if (!Number.isNaN(parsedLength) && parsedLength > MAX_WEBHOOK_PAYLOAD_BYTES) {
        return NextResponse.json(
          { error: `Payload too large. Maximum size is ${MAX_WEBHOOK_PAYLOAD_BYTES} bytes.` },
          { status: 413 }
        );
      }
    }

    // 3. Read raw buffer bytes directly
    const arrayBuffer = await req.arrayBuffer();
    const rawBuffer = Buffer.from(arrayBuffer);

    if (rawBuffer.byteLength > MAX_WEBHOOK_PAYLOAD_BYTES) {
      return NextResponse.json(
        { error: `Payload too large. Maximum size is ${MAX_WEBHOOK_PAYLOAD_BYTES} bytes.` },
        { status: 413 }
      );
    }

    if (rawBuffer.byteLength === 0) {
      return NextResponse.json(
        { error: "Empty request payload." },
        { status: 400 }
      );
    }

    // 4. Delegate to Webhook Processor
    const result = await processResendWebhook(rawBuffer, req.headers);

    if (!result.success) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode }
      );
    }

    return NextResponse.json(
      {
        received: true,
        duplicate: Boolean(result.duplicate),
        svixId: result.svixId,
        eventType: result.eventType,
      },
      { status: 200 }
    );
  } catch (err: any) {
    console.error("[ResendWebhookRoute] Unhandled error during webhook ingestion:", err);
    return NextResponse.json(
      { error: "Internal server error processing webhook." },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    { error: "Method not allowed. Use POST for webhook ingestion." },
    { status: 405, headers: { Allow: "POST" } }
  );
}
