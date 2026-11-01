import { NextResponse } from "next/server";
import { readBoundedBody, DEFAULT_MAX_BODY_BYTES } from "@/lib/bounded-body-reader";
import {
  processResendWebhook,
  getTrustedClientIp,
  checkUntrustedAbuseLimit,
  recordUntrustedFailure,
  checkAuthenticatedRateLimit,
} from "@/lib/resend-webhook-service";
import { verifyResendWebhookSignature } from "@/lib/resend-webhook-verifier";

export const dynamic = "force-dynamic";

/** Maximum allowed payload size for Resend webhooks: 64 KB */
const MAX_WEBHOOK_PAYLOAD_BYTES = DEFAULT_MAX_BODY_BYTES;

/**
 * POST /api/webhooks/resend
 *
 * Ingests authenticated Resend delivery events (sent, delivered, bounced, complained, delayed).
 *
 * Execution sequence strictly adhering to Founder Directives:
 * 1. Apply appropriate pre-authentication abuse protection.
 * 2. Read the bounded request body (64 KB ceiling).
 * 3. Verify the Svix cryptographic signature (HMAC-SHA256).
 * 4. Apply the authenticated provider rate limit (600 req/min).
 * 5. Process the webhook transaction (atomic DB transaction with row-level locks).
 * 6. Return the correct processing result.
 *
 * Defense-in-depth architecture:
 * - Perimeter reverse proxy (Caddy / Cloudflare) provides L4/L7 volumetric DDoS defense.
 * - Trusted client IP extraction prioritizes Caddy's X-Real-IP header over spoofable forwardings.
 * - Pre-auth abuse protection limits unauthenticated failures to 60 req/min, preventing CPU burn on HMAC hashing.
 * - Authenticated burst allowance (600 req/min) guarantees legitimate Resend batch deliveries and retries succeed.
 * - Zero database writes occur before the authenticated rate-limit decision.
 * - PostgreSQL row-level locking (SELECT ... FOR UPDATE) guarantees monotonic delivery status progression.
 * - Zero PII logging: error logs never output student emails, subjects, secrets, or raw payloads.
 */
export async function POST(req: Request) {
  try {
    const clientIp = getTrustedClientIp(req);

    // 1. Step 1: Pre-Authentication Abuse Protection
    // Drops requests from IPs that have already exceeded 60 unauthenticated failures within the window
    const untrustedCheck = await checkUntrustedAbuseLimit(clientIp);
    if (!untrustedCheck.success) {
      return NextResponse.json(
        { error: "Too many unauthenticated webhook attempts. Please retry later." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    // 2. Step 2: Read Bounded Request Body (enforces 64 KB ceiling without unbounded memory buffering)
    const bodyResult = await readBoundedBody(req, MAX_WEBHOOK_PAYLOAD_BYTES);

    if (bodyResult.error === "PAYLOAD_TOO_LARGE") {
      await recordUntrustedFailure(clientIp);
      return NextResponse.json(
        { error: `Payload too large. Maximum size is ${MAX_WEBHOOK_PAYLOAD_BYTES} bytes.` },
        { status: 413 }
      );
    }

    if (bodyResult.error === "EMPTY_BODY" || !bodyResult.rawBody || bodyResult.rawBody.byteLength === 0) {
      await recordUntrustedFailure(clientIp);
      return NextResponse.json(
        { error: "Empty request payload." },
        { status: 400 }
      );
    }

    if (bodyResult.error === "READ_ERROR") {
      await recordUntrustedFailure(clientIp);
      return NextResponse.json(
        { error: "Failed to read request stream." },
        { status: 400 }
      );
    }

    // 3. Step 3: Verify Cryptographic Svix Signature
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    if (!secret) {
      console.error("[ResendWebhookRoute] RESEND_WEBHOOK_SECRET is not configured.");
      return NextResponse.json(
        { error: "Webhook endpoint not configured." },
        { status: 500 }
      );
    }

    const authResult = verifyResendWebhookSignature(bodyResult.rawBody, req.headers, secret);
    if (!authResult.valid) {
      // Record unauthenticated failure to increment abuse limiter
      await recordUntrustedFailure(clientIp);
      return NextResponse.json(
        { error: `Invalid webhook signature: ${authResult.reason}` },
        { status: 401 }
      );
    }

    // 4. Step 4: Apply Authenticated Provider Rate Limit (600 req/min)
    // Only cryptographically verified Resend traffic increments this bucket.
    // Zero database writes have occurred or will occur if this limit is reached.
    const authLimit = await checkAuthenticatedRateLimit(clientIp);
    if (!authLimit.success) {
      return NextResponse.json(
        { error: "Provider delivery rate ceiling reached. Please retry later." },
        { status: 429, headers: { "Retry-After": "30" } }
      );
    }

    // 5. Step 5: Process Webhook Transaction (atomic PostgreSQL transaction with row-level locks)
    const result = await processResendWebhook(bodyResult.rawBody, req.headers, {
      alreadyVerified: true,
      svixId: authResult.svixId,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode }
      );
    }

    // 6. Step 6: Return Correct Processing Result
    return NextResponse.json(
      {
        received: true,
        duplicate: Boolean(result.duplicate),
        svixId: result.svixId,
        eventType: result.eventType,
        attemptId: result.attemptId,
      },
      { status: 200 }
    );
  } catch (err: any) {
    // Zero PII / secret disclosure in public route logs
    console.error(`[ResendWebhookRoute] Internal error: ${err instanceof Error ? err.name : "UnknownError"}`);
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
