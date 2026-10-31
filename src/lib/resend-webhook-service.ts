import { prisma } from "@/lib/db";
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
  svixId?: string;
  emailProviderId?: string | null;
  eventType?: string;
  notificationId?: string | null;
  error?: string;
  statusCode: number;
}

/**
 * Priority mapping to prevent out-of-order webhook delivery from regressing
 * terminal or higher-certainty delivery states.
 */
const DELIVERY_STATUS_RANK: Record<string, number> = {
  PENDING: 0,
  SENT: 1,
  DELAYED: 1,
  DELIVERED: 2,
  BOUNCED: 3,
  COMPLAINED: 3,
};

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
 * Maps Resend event types to internal notification email status values.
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
    default:
      return null;
  }
}

/**
 * Determines whether transitioning from currentStatus to nextStatus is permitted
 * by the monotonic state machine.
 */
export function canTransitionDeliveryStatus(currentStatus: string, nextStatus: string): boolean {
  const currentRank = DELIVERY_STATUS_RANK[currentStatus.toUpperCase()] ?? 0;
  const nextRank = DELIVERY_STATUS_RANK[nextStatus.toUpperCase()] ?? 0;

  // Terminal states (BOUNCED, COMPLAINED) cannot be regressed by DELIVERED or SENT
  if (currentRank >= 3 && nextRank < 3) {
    return false;
  }

  // Confirmed DELIVERED cannot be regressed by delayed SENT or DELAYED
  if (currentStatus.toUpperCase() === "DELIVERED" && nextRank < 2) {
    return false;
  }

  return true;
}

export interface ProcessWebhookOptions {
  webhookSecret?: string;
  prismaClient?: any;
  now?: Date;
  toleranceSeconds?: number;
}

/**
 * Ingests, authenticates, and processes an authentic Resend webhook payload.
 */
export async function processResendWebhook(
  rawBody: Buffer,
  headers: Headers | Record<string, string | string[] | undefined>,
  options?: ProcessWebhookOptions
): Promise<ProcessWebhookResult> {
  const db = options?.prismaClient || prisma;
  const secret = options?.webhookSecret || process.env.RESEND_WEBHOOK_SECRET;

  if (!secret) {
    console.error("[ResendWebhook] RESEND_WEBHOOK_SECRET is not configured.");
    return {
      success: false,
      statusCode: 500,
      error: "Webhook endpoint not configured.",
    };
  }

  const now = options?.now || new Date();
  const nowSeconds = Math.floor(now.getTime() / 1000);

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

  const svixId = authResult.svixId!;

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
  const providerEmailId = payload.data?.email_id || payload.data?.id || null;
  const rawRecipient = Array.isArray(payload.data?.to) ? payload.data.to[0] : null;
  const recipientMasked = maskRecipientEmail(rawRecipient);
  const eventCreatedAt = payload.created_at ? new Date(payload.created_at) : now;

  // 3. Database Idempotency Check (Reject replay duplicates cleanly)
  try {
    if (typeof db.emailWebhookEvent?.findUnique === "function") {
      const existingEvent = await db.emailWebhookEvent.findUnique({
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
        };
      }
    }
  } catch (dbErr: any) {
    console.error("[ResendWebhook] Database error checking event idempotency:", dbErr);
    return {
      success: false,
      statusCode: 500,
      svixId,
      error: "Database error verifying idempotency.",
    };
  }

  // 4. Resolve Correlated Notification
  // Look up by explicit notificationId tag first (opaque cuid), fallback to emailProviderId
  const notificationIdTag = extractTagValue(payload.data?.tags, "notificationId");
  let correlatedNotification: any = null;

  try {
    if (notificationIdTag && typeof db.notification?.findUnique === "function") {
      correlatedNotification = await db.notification.findUnique({
        where: { id: notificationIdTag },
      });
    }

    if (!correlatedNotification && providerEmailId && typeof db.notification?.findFirst === "function") {
      correlatedNotification = await db.notification.findFirst({
        where: { emailProviderId: providerEmailId },
      });
    }
  } catch (lookupErr: any) {
    console.error("[ResendWebhook] Error querying correlated notification:", lookupErr);
  }

  const newStatus = mapEventToDeliveryStatus(eventType);
  const bounceInfo = payload.data?.bounce;
  const bounceMessage = bounceInfo?.message ? String(bounceInfo.message).slice(0, 500) : null;
  const bounceType = bounceInfo?.type ? String(bounceInfo.type).slice(0, 50) : null;

  // 5. Atomic Persistence & Notification State Machine Update
  try {
    let matchedNotificationId: string | null = correlatedNotification?.id || null;

    if (correlatedNotification && newStatus && typeof db.notification?.update === "function") {
      const currentStatus = correlatedNotification.emailStatus || "PENDING";
      const shouldTransition = canTransitionDeliveryStatus(currentStatus, newStatus);

      if (shouldTransition) {
        const updateData: any = {
          emailStatus: newStatus,
        };

        if (!correlatedNotification.emailProviderId && providerEmailId) {
          updateData.emailProviderId = providerEmailId;
        }

        if (newStatus === "DELIVERED") {
          updateData.emailDeliveredAt = eventCreatedAt;
        } else if (newStatus === "BOUNCED") {
          updateData.emailBouncedAt = eventCreatedAt;
          updateData.emailBounceReason = bounceMessage || bounceType || "Bounced";

          // If notification link contains email=sent or email=pending, update to email=failed
          // to notify retry workflows or administrative inspectors
          if (correlatedNotification.link && typeof correlatedNotification.link === "string") {
            if (correlatedNotification.link.includes("email=sent") || correlatedNotification.link.includes("email=pending")) {
              updateData.link = correlatedNotification.link
                .replace("email=sent", "email=failed")
                .replace("email=pending", "email=failed");
            }
          }
        } else if (newStatus === "COMPLAINED") {
          updateData.emailBounceReason = "Spam complaint reported";
        }

        await db.notification.update({
          where: { id: correlatedNotification.id },
          data: updateData,
        });
      }
    }

    // Record Event in EmailWebhookEvent table
    if (typeof db.emailWebhookEvent?.create === "function") {
      await db.emailWebhookEvent.create({
        data: {
          svixId,
          emailProviderId: providerEmailId,
          eventType,
          status: newStatus ? "PROCESSED" : "UNHANDLED_EVENT_TYPE",
          recipientMasked,
          bounceType,
          bounceMessage,
          notificationId: matchedNotificationId,
          eventCreatedAt,
          processedAt: now,
        },
      });
    }

    return {
      success: true,
      statusCode: 200,
      svixId,
      emailProviderId: providerEmailId,
      eventType,
      notificationId: matchedNotificationId,
    };
  } catch (persistErr: any) {
    // Unique constraint violation on svixId handles concurrent deliveries gracefully
    if (persistErr?.code === "P2002") {
      return {
        success: true,
        duplicate: true,
        statusCode: 200,
        svixId,
        emailProviderId: providerEmailId,
        eventType,
      };
    }

    console.error("[ResendWebhook] Fatal database error processing webhook event:", persistErr);
    return {
      success: false,
      statusCode: 500,
      svixId,
      error: "Internal server error persisting webhook event.",
    };
  }
}
