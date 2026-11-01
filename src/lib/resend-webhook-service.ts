import { prisma } from "@/lib/db";
import { rateLimit, checkRateLimit } from "@/lib/rate-limit";
import { verifyResendWebhookSignature } from "./resend-webhook-verifier";

export interface ResendWebhookEventPayload {
  type: string;
  created_at: string;
  data: {
    created_at?: string;
    email_id?: string;
    id?: string;
    from?: string;
    to?: string[];
    subject?: string;
    tags?: Record<string, string> | Array<{ name: string; value: string }>;
    bounce?: {
      message?: string;
      type?: string;
    };
    [key: string]: any;
  };
}

export interface ProcessWebhookResult {
  success: boolean;
  duplicate?: boolean;
  unlinked?: boolean;
  ignored?: boolean;
  correlationMismatch?: boolean;
  svixId?: string;
  emailProviderId?: string | null;
  eventType?: string;
  notificationId?: string | null;
  attemptId?: string | null;
  error?: string;
  statusCode: number;
}

export interface ProcessWebhookOptions {
  webhookSecret?: string;
  prismaClient?: any;
  now?: Date;
  toleranceSeconds?: number;
  alreadyVerified?: boolean;
  svixId?: string;
}

/**
 * Pre-auth rate limit for untrusted client IPs: 60 req/min
 * Mitigates CPU exhaustion attacks on HMAC verification without blocking Resend.
 */
export const UNTRUSTED_RATE_LIMIT = { windowMs: 60 * 1000, max: 60 };

/**
 * Authenticated provider burst allowance: 600 req/min
 * Accommodates high-volume batch delivery events and legitimate provider retry bursts.
 */
export const AUTHENTICATED_RATE_LIMIT = { windowMs: 60 * 1000, max: 600 };

/**
 * Checks whether an untrusted client IP has exceeded the abuse threshold (60 failures/min).
 * Non-mutating check: does not increment counters.
 */
export async function checkUntrustedAbuseLimit(
  clientIp: string,
  options = UNTRUSTED_RATE_LIMIT
): Promise<{ success: boolean; remaining: number; resetMs: number }> {
  return await checkRateLimit(`webhook:untrusted:${clientIp}`, options);
}

/**
 * Records an unauthenticated failure (invalid signature, missing headers, bad payload) against the client IP.
 * Increments the failure counter towards the 60 req/min abuse threshold.
 */
export async function recordUntrustedFailure(
  clientIp: string,
  options = UNTRUSTED_RATE_LIMIT
): Promise<{ success: boolean; remaining: number; resetMs: number }> {
  return await rateLimit(`webhook:untrusted:${clientIp}`, options);
}

/**
 * Checks and increments the authenticated rate limit for verified Resend provider traffic (600 req/min).
 * Must ONLY be called after cryptographic signature verification passes.
 */
export async function checkAuthenticatedRateLimit(
  clientIp: string,
  options = AUTHENTICATED_RATE_LIMIT
): Promise<{ success: boolean; remaining: number; resetMs: number }> {
  return await rateLimit(`webhook:resend:auth:${clientIp}`, options);
}

/**
 * Terminal delivery statuses that cannot be overridden by intermediate events.
 */
export const TERMINAL_EMAIL_STATUSES = new Set(["BOUNCED", "COMPLAINED"]);

/**
 * Validates state machine progression for an individual email delivery attempt.
 *
 * Rules:
 * - Identical status: idempotent no-op (true).
 * - Terminal states (BOUNCED, COMPLAINED): cannot transition to any other status.
 * - PENDING: can transition to SENT, DELAYED, DELIVERED, BOUNCED, COMPLAINED, FAILED.
 * - SENT: can transition to DELAYED, DELIVERED, BOUNCED, COMPLAINED, FAILED.
 * - DELAYED: can transition to DELIVERED, BOUNCED, COMPLAINED, FAILED (cannot regress to SENT).
 * - DELIVERED: can transition to COMPLAINED (spam report after delivery) or asynchronous BOUNCED (cannot regress to SENT or DELAYED).
 * - FAILED: can transition to SENT, DELIVERED, BOUNCED if provider succeeded despite local dispatch timeout.
 */
export function canTransitionAttemptStatus(currentStatus: string, newStatus: string): boolean {
  const current = currentStatus.toUpperCase();
  const next = newStatus.toUpperCase();

  if (current === next) return true;

  if (TERMINAL_EMAIL_STATUSES.has(current)) {
    return false;
  }

  switch (current) {
    case "PENDING":
      return ["SENT", "DELAYED", "DELIVERED", "BOUNCED", "COMPLAINED", "FAILED"].includes(next);

    case "SENT":
      return ["DELAYED", "DELIVERED", "BOUNCED", "COMPLAINED", "FAILED"].includes(next);

    case "DELAYED":
      return ["DELIVERED", "BOUNCED", "COMPLAINED", "FAILED"].includes(next);

    case "DELIVERED":
      // A delivered message can still receive a spam complaint or an asynchronous NDR bounce
      return ["COMPLAINED", "BOUNCED"].includes(next);

    case "FAILED":
      return ["SENT", "DELAYED", "DELIVERED", "BOUNCED", "COMPLAINED"].includes(next);

    default:
      return false;
  }
}

/**
 * Masks an email address for privacy compliance.
 * e.g. "student@example.com" -> "s***@example.com"
 */
export function maskRecipientEmail(email?: string | null): string | null {
  if (!email || typeof email !== "string" || !email.includes("@")) return null;
  const parts = email.trim().split("@");
  const local = parts[0] || "";
  const domain = parts[1] || "";
  const maskedLocal = local.length <= 2 ? `${local[0] || "*"}***` : `${local[0]}***${local.slice(-1)}`;
  return `${maskedLocal}@${domain}`;
}

/**
 * Sanitizes provider-supplied bounce descriptions before database persistence.
 * Strips email addresses, IP addresses, newlines, and truncates to max 255 chars.
 */
export function sanitizeBounceMessage(rawMessage?: string | null): string | null {
  if (!rawMessage || typeof rawMessage !== "string") return null;
  const stripped = rawMessage
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[REDACTED_EMAIL]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[REDACTED_IP]")
    .replace(/[\r\n\t]+/g, " ")
    .trim();
  if (!stripped) return null;
  return stripped.length > 255 ? stripped.slice(0, 252) + "..." : stripped;
}

/**
 * Extracts a specific tag value from variable Resend tag structures (object or array).
 */
export function extractTagValue(
  tags: Record<string, string> | Array<{ name: string; value: string }> | undefined,
  tagName: string
): string | null {
  if (!tags) return null;
  if (Array.isArray(tags)) {
    const found = tags.find((t) => t && t.name?.toLowerCase() === tagName.toLowerCase());
    return found ? found.value : null;
  }
  if (typeof tags === "object") {
    for (const key of Object.keys(tags)) {
      if (key.toLowerCase() === tagName.toLowerCase()) {
        return tags[key];
      }
    }
  }
  return null;
}

/**
 * Maps Resend event types to internal delivery attempt status values.
 */
export function mapEventToDeliveryStatus(eventType: string): string | null {
  switch (eventType) {
    case "email.sent":
      return "SENT";
    case "email.delivered":
      return "DELIVERED";
    case "email.delivery_delayed":
      return "DELAYED";
    case "email.bounced":
      return "BOUNCED";
    case "email.complained":
      return "COMPLAINED";
    case "email.failed":
      return "FAILED";
    default:
      return null;
  }
}

/**
 * Safely parses dates, falling back to current date if malformed or missing.
 */
export function parseSafeDate(rawDate: any, fallback: Date = new Date()): Date {
  if (!rawDate) return fallback;
  const d = new Date(rawDate);
  return Number.isNaN(d.getTime()) ? fallback : d;
}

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

let defaultPrismaOverride: any = null;

/**
 * Sets a database client override for test execution environments where default DB connection is absent.
 */
export function setPrismaOverride(client: any): void {
  defaultPrismaOverride = client;
}

/**
 * Ingests, authenticates, and transactionally processes an authentic Resend webhook payload.
 *
 * Guarantees:
 * 1. Cryptographic authentication: Svix HMAC-SHA256 and 300s freshness window.
 * 2. Atomic database persistence: interactive Prisma transaction guarantees EmailWebhookEvent,
 *    EmailDeliveryAttempt, and Notification updates succeed or fail together.
 * 3. Atomic deduplication: unique svixId constraint safely catches duplicate deliveries.
 * 4. Provider message correlation: validates providerMessageId against recorded EmailDeliveryAttempt
 *    before mutating notifications; never blindly trusts incoming tags.
 * 5. Monotonic delivery state: enforces strict progression rules; older retry attempts do not
 *    override newer attempt states on the parent notification.
 * 6. Privacy & PII protection: recipient emails are masked, bounce descriptions are sanitized,
 *    and zero raw student PII is written to logs or event tables.
 */
export async function processResendWebhook(
  rawBody: Buffer,
  headers: Headers | Record<string, string | string[] | undefined>,
  options?: ProcessWebhookOptions
): Promise<ProcessWebhookResult> {
  const db = options?.prismaClient || defaultPrismaOverride || prisma;
  const secret = options?.webhookSecret || process.env.RESEND_WEBHOOK_SECRET;

  const now = options?.now || new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);

  let svixId: string;

  if (options?.alreadyVerified) {
    if (options.svixId) {
      svixId = options.svixId;
    } else {
      const headerObj =
        headers instanceof Headers
          ? Object.fromEntries(headers.entries())
          : (headers as Record<string, any>);
      svixId = (headerObj["svix-id"] || headerObj["svix_id"] || "").toString().trim();
    }
  } else {
    if (!secret) {
      console.error("[ResendWebhook] RESEND_WEBHOOK_SECRET is not configured.");
      return {
        success: false,
        statusCode: 500,
        error: "Webhook endpoint not configured.",
      };
    }

    // 1. Cryptographic Authentication
    const authResult = verifyResendWebhookSignature(rawBody, headers, secret, {
      now: nowSeconds,
      toleranceSeconds: options?.toleranceSeconds,
    });

    if (!authResult.valid) {
      console.warn(`[ResendWebhook] Unauthorized webhook call rejected: ${authResult.reason}`);
      return {
        success: false,
        statusCode: 401,
        error: `Invalid webhook signature: ${authResult.reason}`,
      };
    }

    svixId = authResult.svixId!;
  }

  // 2. Parse JSON Payload
  let payload: ResendWebhookEventPayload;
  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch (err: any) {
    console.warn("[ResendWebhook] Malformed JSON payload received.");
    return {
      success: false,
      statusCode: 400,
      svixId,
      error: "Malformed JSON payload.",
    };
  }

  if (!payload || !payload.type || typeof payload.type !== "string") {
    return {
      success: false,
      statusCode: 400,
      svixId,
      error: "Missing required event type in payload.",
    };
  }

  const eventType = payload.type.trim();
  const providerMessageId = payload.data?.email_id || payload.data?.id || null;
  const rawRecipient = Array.isArray(payload.data?.to) ? payload.data.to[0] : null;
  const recipientMasked = maskRecipientEmail(rawRecipient);
  const eventCreatedAt = parseSafeDate(payload.created_at, now);
  const newAttemptStatus = mapEventToDeliveryStatus(eventType);

  const bounceInfo = payload.data?.bounce;
  const sanitizedBounce = sanitizeBounceMessage(bounceInfo?.message);
  const bounceType = bounceInfo?.type ? String(bounceInfo.type).slice(0, 50) : null;
  const notificationIdTag = extractTagValue(payload.data?.tags, "notificationId");

  // Helper for executing operations either inside interactive transaction or directly (for mocks)
  const runTransaction = async (txCallback: (tx: any) => Promise<ProcessWebhookResult>): Promise<ProcessWebhookResult> => {
    if (typeof db.$transaction === "function") {
      return await db.$transaction(txCallback, {
        isolationLevel: "ReadCommitted",
        timeout: 10000,
      });
    }
    // Fallback if client is a mock without $transaction
    return await txCallback(db);
  };

  try {
    return await runTransaction(async (tx) => {
      // 3. Deduplication Check (Database Uniqueness)
      if (typeof tx.emailWebhookEvent?.findUnique === "function") {
        const existingEvent = await tx.emailWebhookEvent.findUnique({
          where: { svixId },
        });

        if (existingEvent) {
          return {
            success: true,
            duplicate: true,
            statusCode: 200,
            svixId,
            emailProviderId: existingEvent.emailProviderId,
            eventType: existingEvent.eventType,
            notificationId: existingEvent.notificationId,
            attemptId: existingEvent.attemptId,
          };
        }
      }

      // 4. Validate Provider Message Identifier
      if (!providerMessageId) {
        // Record event as IGNORED without mutating any attempts or notifications
        if (typeof tx.emailWebhookEvent?.create === "function") {
          await tx.emailWebhookEvent.create({
            data: {
              svixId,
              emailProviderId: null,
              eventType,
              status: "IGNORED",
              recipientMasked,
              bounceType,
              bounceMessage: sanitizedBounce,
              notificationId: null,
              attemptId: null,
              eventCreatedAt,
              processedAt: now,
              errorMessage: "MISSING_PROVIDER_MESSAGE_ID",
            },
          });
        }

        return {
          success: true,
          ignored: true,
          statusCode: 200,
          svixId,
          eventType,
          error: "Missing provider message identifier.",
        };
      }

      // 5. Lookup Recorded Outbound Email Attempt by providerMessageId with Row-Level Lock
      let matchedAttempt: any = null;
      let lockedNotification: any = null;

      if (typeof tx.$queryRaw === "function") {
        const attemptRows = await tx.$queryRaw<Array<any>>`
          SELECT id, "notificationId", "attemptNumber", "providerMessageId", status, "recipientMasked", "deliveredAt", "bouncedAt", "bounceReason"
          FROM "EmailDeliveryAttempt"
          WHERE "providerMessageId" = ${providerMessageId}
          FOR UPDATE
        `;
        if (attemptRows && attemptRows.length > 0) {
          matchedAttempt = attemptRows[0];

          // Also acquire exclusive row-level lock on the parent Notification
          const notifRows = await tx.$queryRaw<Array<any>>`
            SELECT id, "emailStatus", "emailProviderId", "emailDeliveredAt", "emailBouncedAt", "emailBounceReason", link
            FROM "Notification"
            WHERE id = ${matchedAttempt.notificationId}
            FOR UPDATE
          `;
          if (notifRows && notifRows.length > 0) {
            lockedNotification = notifRows[0];
            matchedAttempt.notification = lockedNotification;
          }
        }
      } else if (typeof tx.emailDeliveryAttempt?.findUnique === "function") {
        matchedAttempt = await tx.emailDeliveryAttempt.findUnique({
          where: { providerMessageId },
          include: { notification: true },
        });
        if (matchedAttempt?.notification) {
          lockedNotification = matchedAttempt.notification;
        }
      }

      // 6. Enforce Identity Verification: Never mutate notification without recorded attempt
      if (!matchedAttempt) {
        // Provider message ID is not recorded in our system
        if (typeof tx.emailWebhookEvent?.create === "function") {
          await tx.emailWebhookEvent.create({
            data: {
              svixId,
              emailProviderId: providerMessageId,
              eventType,
              status: "UNLINKED",
              recipientMasked,
              bounceType,
              bounceMessage: sanitizedBounce,
              notificationId: null,
              attemptId: null,
              eventCreatedAt,
              processedAt: now,
              errorMessage: "UNRECORDED_PROVIDER_MESSAGE_ID",
            },
          });
        }

        return {
          success: true,
          unlinked: true,
          statusCode: 200,
          svixId,
          emailProviderId: providerMessageId,
          eventType,
        };
      }

      // 7. Validate Tag-Attempt Correlation Integrity
      if (notificationIdTag && matchedAttempt.notificationId !== notificationIdTag) {
        // Tag spoofing or correlation mismatch detected
        if (typeof tx.emailWebhookEvent?.create === "function") {
          await tx.emailWebhookEvent.create({
            data: {
              svixId,
              emailProviderId: providerMessageId,
              eventType,
              status: "CORRELATION_MISMATCH",
              recipientMasked,
              bounceType,
              bounceMessage: sanitizedBounce,
              notificationId: matchedAttempt.notificationId,
              attemptId: matchedAttempt.id,
              eventCreatedAt,
              processedAt: now,
              errorMessage: "TAG_ATTEMPT_MISMATCH",
            },
          });
        }

        return {
          success: true,
          correlationMismatch: true,
          statusCode: 200,
          svixId,
          emailProviderId: providerMessageId,
          eventType,
          notificationId: matchedAttempt.notificationId,
          attemptId: matchedAttempt.id,
        };
      }

      // 8. Apply Delivery State Machine to Attempt
      let attemptUpdated = false;
      if (newAttemptStatus) {
        const canTransition = canTransitionAttemptStatus(matchedAttempt.status, newAttemptStatus);

        if (canTransition && typeof tx.emailDeliveryAttempt?.update === "function") {
          const attemptUpdateData: any = {
            status: newAttemptStatus,
          };

          if (newAttemptStatus === "DELIVERED") {
            attemptUpdateData.deliveredAt = eventCreatedAt;
          } else if (newAttemptStatus === "BOUNCED") {
            attemptUpdateData.bouncedAt = eventCreatedAt;
            attemptUpdateData.bounceReason = sanitizedBounce || bounceType || "Bounced";
          } else if (newAttemptStatus === "COMPLAINED") {
            attemptUpdateData.bounceReason = "Spam complaint reported";
          } else if (newAttemptStatus === "FAILED") {
            attemptUpdateData.bounceReason = sanitizedBounce || bounceType || "Delivery failed";
          }

          await tx.emailDeliveryAttempt.update({
            where: { id: matchedAttempt.id },
            data: attemptUpdateData,
          });
          attemptUpdated = true;
        }

        // 9. Synchronize Notification Summary State ONLY IF this attempt is the latest attempt
        // When a newer delivery attempt becomes authoritative, its status is allowed to replace
        // the summary of an older attempt (including an older terminal status like BOUNCED/COMPLAINED).
        if (typeof tx.notification?.update === "function") {
          let isLatestAttempt = true;

          if (typeof tx.$queryRaw === "function") {
            const latestRows = await tx.$queryRaw<Array<any>>`
              SELECT id, "attemptNumber"
              FROM "EmailDeliveryAttempt"
              WHERE "notificationId" = ${matchedAttempt.notificationId}
              ORDER BY "attemptNumber" DESC, "createdAt" DESC
              LIMIT 1
            `;
            if (latestRows && latestRows.length > 0) {
              isLatestAttempt = latestRows[0].id === matchedAttempt.id;
            }
          } else if (typeof tx.emailDeliveryAttempt?.findMany === "function") {
            const latestAttempts = await tx.emailDeliveryAttempt.findMany({
              where: { notificationId: matchedAttempt.notificationId },
              orderBy: [{ attemptNumber: "desc" }, { createdAt: "desc" }],
              take: 1,
            });
            if (latestAttempts && latestAttempts.length > 0) {
              isLatestAttempt = latestAttempts[0].id === matchedAttempt.id;
            }
          }

          if (isLatestAttempt && canTransition) {
            const currentLink = lockedNotification?.link || matchedAttempt.notification?.link;
            const notifUpdateData: any = {
              emailStatus: newAttemptStatus,
              emailProviderId: providerMessageId,
            };

            if (newAttemptStatus === "DELIVERED") {
              notifUpdateData.emailDeliveredAt = eventCreatedAt;
              notifUpdateData.emailBouncedAt = null;
              notifUpdateData.emailBounceReason = null;

              // Restore active link state from failed/pending to sent upon successful delivery
              if (currentLink && typeof currentLink === "string") {
                if (currentLink.includes("email=failed") || currentLink.includes("email=pending")) {
                  notifUpdateData.link = currentLink
                    .replace("email=failed", "email=sent")
                    .replace("email=pending", "email=sent");
                }
              }
            } else if (newAttemptStatus === "SENT") {
              notifUpdateData.emailBouncedAt = null;
              notifUpdateData.emailBounceReason = null;

              if (currentLink && typeof currentLink === "string") {
                if (currentLink.includes("email=failed") || currentLink.includes("email=pending")) {
                  notifUpdateData.link = currentLink
                    .replace("email=failed", "email=sent")
                    .replace("email=pending", "email=sent");
                }
              }
            } else if (newAttemptStatus === "BOUNCED") {
              notifUpdateData.emailBouncedAt = eventCreatedAt;
              notifUpdateData.emailBounceReason = sanitizedBounce || bounceType || "Bounced";

              // Update notification link token from email=sent/pending to email=failed
              if (currentLink && typeof currentLink === "string") {
                if (currentLink.includes("email=sent") || currentLink.includes("email=pending")) {
                  notifUpdateData.link = currentLink
                    .replace("email=sent", "email=failed")
                    .replace("email=pending", "email=failed");
                }
              }
            } else if (newAttemptStatus === "COMPLAINED") {
              notifUpdateData.emailBounceReason = "Spam complaint reported";

              if (currentLink && typeof currentLink === "string") {
                if (currentLink.includes("email=sent") || currentLink.includes("email=pending")) {
                  notifUpdateData.link = currentLink
                    .replace("email=sent", "email=failed")
                    .replace("email=pending", "email=failed");
                }
              }
            } else if (newAttemptStatus === "FAILED") {
              notifUpdateData.emailBounceReason = sanitizedBounce || bounceType || "Delivery failed";
              if (currentLink && typeof currentLink === "string") {
                if (currentLink.includes("email=sent") || currentLink.includes("email=pending")) {
                  notifUpdateData.link = currentLink
                    .replace("email=sent", "email=failed")
                    .replace("email=pending", "email=failed");
                }
              }
            }

            await tx.notification.update({
              where: { id: matchedAttempt.notificationId },
              data: notifUpdateData,
            });
          }
        }
      }

      // 10. Record Event in EmailWebhookEvent table
      if (typeof tx.emailWebhookEvent?.create === "function") {
        await tx.emailWebhookEvent.create({
          data: {
            svixId,
            emailProviderId: providerMessageId,
            eventType,
            status: newAttemptStatus ? "PROCESSED" : "UNHANDLED_EVENT_TYPE",
            recipientMasked,
            bounceType,
            bounceMessage: sanitizedBounce,
            notificationId: matchedAttempt.notificationId,
            attemptId: matchedAttempt.id,
            eventCreatedAt,
            processedAt: now,
            errorMessage: newAttemptStatus ? null : "UNKNOWN_EVENT_TYPE",
          },
        });
      }

      return {
        success: true,
        statusCode: 200,
        svixId,
        emailProviderId: providerMessageId,
        eventType,
        notificationId: matchedAttempt.notificationId,
        attemptId: matchedAttempt.id,
      };
    });
  } catch (err: any) {
    // Unique constraint violation (P2002) catches concurrent race conditions cleanly
    if (err?.code === "P2002" || err?.message?.includes("Unique constraint failed")) {
      return {
        success: true,
        duplicate: true,
        statusCode: 200,
        svixId,
        emailProviderId: providerMessageId,
        eventType,
      };
    }

    // Fail closed with HTTP 500 so provider retries safely
    console.error("[ResendWebhook] Transaction failure processing webhook event");
    return {
      success: false,
      statusCode: 500,
      svixId,
      error: "Internal server error processing webhook event.",
    };
  }
}
