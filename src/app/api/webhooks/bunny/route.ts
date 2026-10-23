import { NextRequest, NextResponse } from "next/server";
import { processBunnyWebhook } from "@/lib/bunny-webhook-service";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * ============================================================================
 * POST /api/webhooks/bunny
 * ============================================================================
 *
 * Ingests authenticated Bunny Stream video processing webhook notifications.
 *
 * Headers expected:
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
 * Invariants:
 * - Constant-time HMAC-SHA256 verification (timingSafeEqual) on raw body bytes.
 * - Idempotent replay protection: duplicates acknowledged with 200 without duplicate mutations.
 * - Monotonic event ordering: a completed video NEVER regresses to processing.
 * - Synchronizes Lecture, Asset, and WorkspaceUploadJob states authoritatively.
 */
export async function POST(req: NextRequest) {
  try {
    // 1. Rate Limiting Protection
    const ip = getClientIp(req);
    const rate = await rateLimit(`webhook:bunny:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json(
        {
          success: false,
          error: "TOO_MANY_REQUESTS",
          message: "Webhook rate limit exceeded. Please retry later.",
          retryAfterMs: rate.resetMs,
        },
        { status: 429 }
      );
    }

    // 2. Read Raw Request Body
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

    // 3. Optional Query Secret Parameter
    const { searchParams } = new URL(req.url);
    const querySecret = searchParams.get("secret");

    // 4. Delegate to Webhook Processor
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
    console.error("Bunny Stream webhook ingestion error:", err);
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
