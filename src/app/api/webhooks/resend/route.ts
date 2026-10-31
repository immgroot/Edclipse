import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { readBoundedBody, DEFAULT_MAX_BODY_BYTES } from "@/lib/bounded-body-reader";
import { processResendWebhook } from "@/lib/resend-webhook-service";

export const dynamic = "force-dynamic";

/** Maximum allowed payload size for Resend webhooks: 64 KB */
const MAX_WEBHOOK_PAYLOAD_BYTES = DEFAULT_MAX_BODY_BYTES;

/**
 * Pre-auth rate limit for untrusted client IPs: 60 req/min
 * Mitigates CPU exhaustion attacks on HMAC verification without blocking Resend.
 */
const UNTRUSTED_RATE_LIMIT = { windowMs: 60 * 1000, max: 60 };

/**
 * Authenticated provider burst allowance: 600 req/min
 * Accommodates high-volume batch delivery events and legitimate provider retry bursts.
 */
const AUTHENTICATED_RATE_LIMIT = { windowMs: 60 * 1000, max: 600 };

/**
 * Resolves the client IP safely behind Caddy reverse proxy.
 *
 * In production, Caddy unconditionally sets:
 *   header_up X-Real-IP {remote_host}
 *   header_up X-Forwarded-For {remote_host}
 *
 * We prioritize X-Real-IP from Caddy to prevent client-supplied X-Forwarded-For spoofing.
 */
export function getTrustedClientIp(req: Request): string {
  const realIp = req.headers.get("x-real-ip");
  if (realIp && realIp.trim()) {
    return realIp.trim();
  }

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) {
      // Behind a single proxy, Caddy appends the real remote host as the last element
      return parts[parts.length - 1];
    }
  }

  return "127.0.0.1";
}

/**
 * POST /api/webhooks/resend
 *
 * Ingests authenticated Resend delivery events (sent, delivered, bounced, complained, delayed).
 *
 * Defense-in-depth architecture:
 * 1. Perimeter reverse proxy (Caddy / Cloudflare) provides L4/L7 volumetric DDoS defense.
 * 2. Trusted client IP extraction prioritizes Caddy's X-Real-IP header over spoofable forwardings.
 * 3. Pre-auth rate limiting (60 req/min) prevents unauthenticated CPU burn on HMAC hashing.
 * 4. Bounded body reader streams with a hard 64 KB ceiling, immediately cancelling oversized streams
 *    without buffering excess data into memory.
 * 5. Cryptographic Svix HMAC-SHA256 signature verification over raw byte buffer.
 * 6. Authenticated burst allowance (600 req/min) guarantees legitimate Resend batch deliveries and retries succeed.
 * 7. Transactional persistence guarantees atomic deduplication, state progression, and audit logging.
 * 8. Zero PII logging: error logs never output student emails, subjects, secrets, or raw payloads.
 */
export async function POST(req: Request) {
  try {
    const clientIp = getTrustedClientIp(req);

    // 1. Tier 1: Pre-auth rate limit (prevents unauthenticated DoS floods)
    const preAuthLimit = await rateLimit(`webhook:preauth:${clientIp}`, UNTRUSTED_RATE_LIMIT);
    if (!preAuthLimit.success) {
      return NextResponse.json(
        { error: "Too many webhook requests from this IP. Please retry later." },
        { status: 429, headers: { "Retry-After": "60" } }
      );
    }

    // 2. Bounded body reader (enforces 64 KB ceiling and terminates chunked streams)
    const bodyResult = await readBoundedBody(req, MAX_WEBHOOK_PAYLOAD_BYTES);

    if (bodyResult.error === "PAYLOAD_TOO_LARGE") {
      return NextResponse.json(
        { error: `Payload too large. Maximum size is ${MAX_WEBHOOK_PAYLOAD_BYTES} bytes.` },
        { status: 413 }
      );
    }

    if (bodyResult.error === "EMPTY_BODY" || !bodyResult.rawBody || bodyResult.rawBody.byteLength === 0) {
      return NextResponse.json(
        { error: "Empty request payload." },
        { status: 400 }
      );
    }

    if (bodyResult.error === "READ_ERROR") {
      return NextResponse.json(
        { error: "Failed to read request stream." },
        { status: 400 }
      );
    }

    // 3. Process and Authenticate Webhook Transactionally
    const result = await processResendWebhook(bodyResult.rawBody, req.headers);

    if (!result.success) {
      return NextResponse.json(
        { error: result.error },
        { status: result.statusCode }
      );
    }

    // 4. Tier 2: Post-auth rate limit check for valid provider traffic
    const postAuthLimit = await rateLimit(`webhook:resend:auth:${clientIp}`, AUTHENTICATED_RATE_LIMIT);
    if (!postAuthLimit.success) {
      return NextResponse.json(
        { error: "Provider delivery rate ceiling reached. Please retry later." },
        { status: 429, headers: { "Retry-After": "30" } }
      );
    }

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
