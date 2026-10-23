import { NextRequest, NextResponse } from "next/server";
import { processBunnyWebhook } from "@/lib/bunny-webhook-service";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** Maximum allowed payload size for Bunny Stream webhooks: 64 KB */
const MAX_WEBHOOK_PAYLOAD_BYTES = 65536;

/** Dedicated webhook rate limit: 300 requests/minute per IP (permits rapid multi-resolution bursts) */
const WEBHOOK_RATE_LIMIT = { windowMs: 60 * 1000, max: 300 };

/**
 * ============================================================================
 * POST /api/webhooks/bunny
 * ============================================================================
 *
 * Ingests authenticated Bunny Stream video processing webhook notifications.
 *
 * Official Bunny Headers Expected:
 * - X-BunnyStream-Signature-Version: "v1"
 * - X-BunnyStream-Signature-Algorithm: "hmac-sha256"
 * - X-BunnyStream-Signature: hex-encoded HMAC-SHA256 signature
 *
 * Payload format:
 * {
 *   "VideoLibraryId": 763761,
 *   "VideoGuid": "32130cf3-c878-433b-8526-778ea2ca2c64",
 *   "Status": 3
 * }
 *
 * Security & Reliability Invariants:
 * 1. Constant-time HMAC-SHA256 verification (timingSafeEqual) on raw body bytes.
 * 2. Strict payload size bounding (64 KB ceiling, rejecting oversized bodies with HTTP 413).
 * 3. Dedicated 300 req/min rate limit with standard Retry-After headers to prevent denial of service.
 * 4. Idempotent replay protection with PostgreSQL transaction-level advisory locks.
 * 5. Monotonic event ordering: a completed video NEVER regresses to processing.
 * 6. Cross-library isolation: events for foreign libraries are strictly rejected.
 * 7. Synchronizes Lecture, Asset, and WorkspaceUploadJob states authoritatively.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Rate Limiting Protection (Dedicated 300 req/min for provider bursts)
    const ip = getClientIp(req);
    const rate = await rateLimit(`webhook:bunny:${ip}`, WEBHOOK_RATE_LIMIT);
    if (!rate.success) {
      return NextResponse.json(
        {
          success: false,
          error: "TOO_MANY_REQUESTS",
          message: "Webhook rate limit exceeded. Please retry later.",
          retryAfterMs: rate.resetMs,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(Math.ceil((rate.resetMs || 60000) / 1000)),
          },
        }
      );
    }

    // 2. Strict Pre-Read Content-Length Size Check
    const contentLengthHeader = req.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredLength = parseInt(contentLengthHeader, 10);
      if (!Number.isNaN(declaredLength) && declaredLength > MAX_WEBHOOK_PAYLOAD_BYTES) {
        return NextResponse.json(
          {
            success: false,
            error: "Payload too large. Maximum size is 64 KB.",
            code: "PAYLOAD_TOO_LARGE",
          },
          { status: 413 }
        );
      }
    }

    // 3. Read Raw Request Body
    // Must capture exact raw bytes before JSON parsing to preserve signature integrity
    const rawBody = await req.text();

    if (!rawBody || rawBody.trim().length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Empty request body.",
          code: "EMPTY_BODY",
        },
        { status: 400 }
      );
    }

    // 4. Strict Post-Read Byte Length Validation
    const byteLength = Buffer.byteLength(rawBody, "utf8");
    if (byteLength > MAX_WEBHOOK_PAYLOAD_BYTES) {
      return NextResponse.json(
        {
          success: false,
          error: "Payload too large. Maximum size is 64 KB.",
          code: "PAYLOAD_TOO_LARGE",
        },
        { status: 413 }
      );
    }

    // 5. Optional Query Secret Parameter (Never logged or echoed)
    const { searchParams } = new URL(req.url);
    const querySecret = searchParams.get("secret");

    // 6. Delegate to Webhook Processor
    const result = await processBunnyWebhook(rawBody, req.headers, querySecret);

    return NextResponse.json(
      {
        success: result.success,
        duplicate: result.duplicate,
        videoGuid: result.videoGuid,
        statusName: result.statusName,
        resolvedStatus: result.resolvedStatus,
        lecturesUpdated: result.lecturesUpdated,
        assetsUpdated: result.assetsUpdated,
        jobsUpdated: result.jobsUpdated,
        message: result.message,
        error: result.error,
        code: result.code,
      },
      { status: result.httpStatus }
    );
  } catch (err: any) {
    // Sanitize path without query string in logs to prevent secret leakage
    const safePath = req.nextUrl.pathname;
    console.error(`Bunny Stream webhook ingestion error at ${safePath}:`, err?.message || err);
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error processing Bunny Stream webhook.",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}
