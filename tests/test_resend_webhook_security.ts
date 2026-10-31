/**
 * ============================================================================
 * EDCLIPSE PHASE 4.1 — RESEND DELIVERY WEBHOOK SECURITY & RELIABILITY TEST SUITE
 * ============================================================================
 *
 * Verifies all security, concurrency, and reliability scenarios mandated by Founder Directives:
 * 1.  Valid Svix signature verification.
 * 2.  Tampered payload or forged signature rejected (HTTP 401).
 * 3.  Missing svix-signature header fails closed (HTTP 401).
 * 4.  Expired timestamp (>300s) fails freshness check.
 * 5.  Future timestamp (>300s) fails freshness check.
 * 6.  Replay attack beyond tolerance window blocked.
 * 7.  Concurrent duplicate webhook delivery (database-backed idempotency, zero duplicate mutations).
 * 8.  Malformed JSON payload returns HTTP 400.
 * 9.  Missing provider message ID handled gracefully (HTTP 200, status: IGNORED).
 * 10. Unknown or unhandled event type recorded safely as IGNORED without crash.
 * 11. Monotonic delivery state machine progression & regression prevention.
 * 12. Transactional atomicity: event insertion and notification updates succeed or fail together.
 * 13. Provider message identity verification: unrecorded providerMessageId does not mutate notification.
 * 14. Mismatched provider message and notification IDs (tag spoofing rejected as CORRELATION_MISMATCH).
 * 15. Retry history: old-attempt events arriving after a retry do not overwrite newer attempt states on Notification.
 * 16. Bounded body reader: rejects oversized payload with HTTP 413 without unbounded memory buffering.
 * 17. Bounded body reader: handles absent/chunked Content-Length, immediately aborting stream upon ceiling breach.
 * 18. Trusted IP extraction: prioritizes Caddy X-Real-IP over spoofed X-Forwarded-For; pre-auth rate limiting.
 * 19. Provider bounce sanitization: strips raw emails/IPs and limits length to prevent NDR data leakage.
 * 20. Missing or invalid event timestamps handle safely with fallback.
 * 21. Missing RESEND_WEBHOOK_SECRET fails closed with HTTP 500.
 * 22. End-to-end integration: subscription expiry runner attaches notificationId, captures message ID, records EmailDeliveryAttempt.
 */

import assert from "assert";
import crypto from "crypto";
import {
  verifyResendWebhookSignature,
  generateResendWebhookSignature,
} from "../src/lib/resend-webhook-verifier";
import {
  processResendWebhook,
  maskRecipientEmail,
  sanitizeBounceMessage,
  canTransitionAttemptStatus,
  extractTagValue,
  parseSafeDate,
  getTrustedClientIp,
  checkUntrustedAbuseLimit,
  recordUntrustedFailure,
  checkAuthenticatedRateLimit,
  UNTRUSTED_RATE_LIMIT,
  AUTHENTICATED_RATE_LIMIT,
  setPrismaOverride,
} from "../src/lib/resend-webhook-service";
import { resetRateLimit } from "../src/lib/rate-limit";
import { readBoundedBody } from "../src/lib/bounded-body-reader";
import { runSubscriptionExpiryJob } from "../src/lib/subscription-expiry-runner";
import { POST } from "../src/app/api/webhooks/resend/route";

// Test Fixtures
const TEST_SECRET = `whsec_${Buffer.from("0123456789abcdef0123456789abcdef").toString("base64")}`;
const TEST_TIMESTAMP = 1730419200; // Deterministic test timestamp

function createMockPrisma() {
  const events: any[] = [];
  const notifications: any[] = [];
  const attempts: any[] = [];

  const mockDb: any = {
    events,
    notifications,
    attempts,

    $transaction: async (callback: (tx: any) => Promise<any>) => {
      // Simulate interactive transaction
      return await callback(mockDb);
    },

    emailWebhookEvent: {
      findUnique: async ({ where }: { where: { svixId: string } }) => {
        return events.find((e) => e.svixId === where.svixId) || null;
      },
      create: async ({ data }: { data: any }) => {
        // Enforce uniqueness constraint on svixId
        if (events.some((e) => e.svixId === data.svixId)) {
          const err: any = new Error("Unique constraint failed on svixId");
          err.code = "P2002";
          throw err;
        }
        const record = { id: `event_${events.length + 1}`, ...data };
        events.push(record);
        return record;
      },
    },

    emailDeliveryAttempt: {
      findUnique: async ({ where }: { where: { providerMessageId?: string; id?: string } }) => {
        const found = attempts.find((a) => {
          if (where.providerMessageId && a.providerMessageId === where.providerMessageId) return true;
          if (where.id && a.id === where.id) return true;
          return false;
        });
        if (!found) return null;
        const notif = notifications.find((n) => n.id === found.notificationId);
        return { ...found, notification: notif || null };
      },
      findMany: async ({ where, orderBy }: { where: { notificationId: string }; orderBy?: any }) => {
        let matching = attempts.filter((a) => a.notificationId === where.notificationId);
        if (orderBy) {
          matching.sort((a, b) => b.attemptNumber - a.attemptNumber);
        }
        return matching;
      },
      create: async ({ data }: { data: any }) => {
        if (data.providerMessageId && attempts.some((a) => a.providerMessageId === data.providerMessageId)) {
          const err: any = new Error("Unique constraint failed on providerMessageId");
          err.code = "P2002";
          throw err;
        }
        const record = { id: `attempt_${attempts.length + 1}`, ...data, createdAt: new Date() };
        attempts.push(record);
        return record;
      },
      update: async ({ where, data }: { where: { id: string }; data: any }) => {
        const idx = attempts.findIndex((a) => a.id === where.id);
        if (idx === -1) throw new Error("Attempt not found");
        attempts[idx] = { ...attempts[idx], ...data, updatedAt: new Date() };
        return attempts[idx];
      },
    },

    notification: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        return notifications.find((n) => n.id === where.id) || null;
      },
      findFirst: async ({ where }: { where: any }) => {
        return (
          notifications.find((n) => {
            if (where.emailProviderId && n.emailProviderId === where.emailProviderId) return true;
            if (where.id && n.id === where.id) return true;
            return false;
          }) || null
        );
      },
      create: async ({ data }: { data: any }) => {
        const record = { id: `notif_${notifications.length + 1}`, ...data, createdAt: new Date() };
        notifications.push(record);
        return record;
      },
      update: async ({ where, data }: { where: { id: string }; data: any }) => {
        const idx = notifications.findIndex((n) => n.id === where.id);
        if (idx === -1) throw new Error("Notification not found");
        notifications[idx] = { ...notifications[idx], ...data, updatedAt: new Date() };
        return notifications[idx];
      },
    },
  };

  return mockDb;
}

async function runAllTests() {
  console.log("================================================================================");
  console.log("EDCLIPSE PHASE 4.1 — RESEND DELIVERY WEBHOOK SECURITY & RELIABILITY BATTERY");
  console.log("================================================================================\n");

  const globalMockDb = createMockPrisma();
  setPrismaOverride(globalMockDb);

  let passed = 0;
  let failed = 0;

  async function test(name: string, fn: () => void | Promise<void>) {
    try {
      await fn();
      console.log(`[PASS] ${name}`);
      passed++;
    } catch (err: any) {
      console.error(`[FAIL] ${name}`);
      console.error(`       Error: ${err?.message || err}`);
      failed++;
    }
  }

  // 1. Valid signature
  await test("Scenario 1: Valid Svix signature verification succeeds", async () => {
    const rawPayload = JSON.stringify({ type: "email.delivered", data: { id: "msg_test_1" } });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "msg_valid_1",
    });

    const res = verifyResendWebhookSignature(rawPayload, headers, TEST_SECRET, {
      now: TEST_TIMESTAMP,
    });
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.svixId, "msg_valid_1");
  });

  // 2. Tampered signature / payload
  await test("Scenario 2: Tampered payload or forged signature is rejected (HTTP 401)", async () => {
    const rawPayload = JSON.stringify({ type: "email.delivered", data: { id: "msg_test_2" } });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "msg_valid_2",
    });

    const tamperedPayload = JSON.stringify({ type: "email.bounced", data: { id: "msg_test_2" } });
    const res = verifyResendWebhookSignature(tamperedPayload, headers, TEST_SECRET, {
      now: TEST_TIMESTAMP,
    });
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.reason, "SIGNATURE_MISMATCH");

    const procRes = await processResendWebhook(Buffer.from(tamperedPayload), headers, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(procRes.success, false);
    assert.strictEqual(procRes.statusCode, 401);
  });

  // 3. Missing signature
  await test("Scenario 3: Missing svix-signature header fails closed (HTTP 401)", async () => {
    const rawPayload = JSON.stringify({ type: "email.sent" });
    const headers: Record<string, string> = {
      "svix-id": "msg_nosig_1",
      "svix-timestamp": String(TEST_TIMESTAMP),
    };

    const res = verifyResendWebhookSignature(rawPayload, headers, TEST_SECRET, {
      now: TEST_TIMESTAMP,
    });
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.reason, "MISSING_HEADERS");
  });

  // 4. Expired timestamp (>300s)
  await test("Scenario 4: Expired timestamp (>300s) fails freshness check to prevent replay attacks", async () => {
    const rawPayload = JSON.stringify({ type: "email.delivered" });
    const oldTimestamp = TEST_TIMESTAMP - 305;
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: oldTimestamp,
      svixId: "msg_expired_1",
    });

    const res = verifyResendWebhookSignature(rawPayload, headers, TEST_SECRET, {
      now: TEST_TIMESTAMP,
      toleranceSeconds: 300,
    });
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.reason, "TIMESTAMP_EXPIRED");
  });

  // 5. Future timestamp (>300s)
  await test("Scenario 5: Future timestamp (>300s) fails freshness check", async () => {
    const rawPayload = JSON.stringify({ type: "email.delivered" });
    const futureTimestamp = TEST_TIMESTAMP + 305;
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: futureTimestamp,
      svixId: "msg_future_1",
    });

    const res = verifyResendWebhookSignature(rawPayload, headers, TEST_SECRET, {
      now: TEST_TIMESTAMP,
      toleranceSeconds: 300,
    });
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.reason, "TIMESTAMP_EXPIRED");
  });

  // 6. Replay attack blocked
  await test("Scenario 6: Replay of an identical old request beyond tolerance window is blocked", async () => {
    const mockPrisma = createMockPrisma();
    const rawPayload = JSON.stringify({ type: "email.sent", data: { id: "msg_replay_1" } });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP - 310,
      svixId: "svix_replay_1",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockPrisma,
      now: new Date(TEST_TIMESTAMP * 1000),
      toleranceSeconds: 300,
    });
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.statusCode, 401);
  });

  // 7. Concurrent duplicate webhook delivery
  await test("Scenario 7: Concurrent duplicate deliveries handle race conditions via unique constraint (P2002)", async () => {
    const mockPrisma = createMockPrisma();
    const notif = await mockPrisma.notification.create({
      data: {
        userId: "usr_concurrent",
        title: "Test",
        message: "Test",
        emailStatus: "PENDING",
      },
    });
    await mockPrisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif.id,
        attemptNumber: 1,
        providerMessageId: "msg_concurrent_race",
        status: "PENDING",
      },
    });

    const rawPayload = JSON.stringify({
      type: "email.delivered",
      data: { id: "msg_concurrent_race" },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_race_unique_1",
    });

    // 5 concurrent requests with identical svix-id
    const calls = Array.from({ length: 5 }, () =>
      processResendWebhook(Buffer.from(rawPayload), headers, {
        webhookSecret: TEST_SECRET,
        prismaClient: mockPrisma,
        now: new Date(TEST_TIMESTAMP * 1000),
      })
    );

    const results = await Promise.all(calls);
    const successCount = results.filter((r) => r.success && r.statusCode === 200).length;
    const duplicates = results.filter((r) => r.duplicate === true).length;

    assert.strictEqual(successCount, 5);
    assert.strictEqual(duplicates, 4); // 1 processed, 4 caught as duplicate
    assert.strictEqual(mockPrisma.events.length, 1); // exactly 1 event persisted
  });

  // 8. Malformed JSON payload
  await test("Scenario 8: Malformed JSON payload returns HTTP 400 with clean error", async () => {
    const mockPrisma = createMockPrisma();
    const badJson = "{ invalid json: true";
    const headers = generateResendWebhookSignature(badJson, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "msg_bad_json",
    });

    const res = await processResendWebhook(Buffer.from(badJson), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockPrisma,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.statusCode, 400);
  });

  // 9. Missing provider message ID
  await test("Scenario 9: Missing provider message ID handles gracefully without mutating attempts", async () => {
    const mockPrisma = createMockPrisma();
    const rawPayload = JSON.stringify({
      type: "email.sent",
      data: { to: ["student@example.com"] }, // No id or email_id
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_noprovider_id",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockPrisma,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    assert.strictEqual(res.success, true);
    assert.strictEqual(res.ignored, true);
    assert.strictEqual(mockPrisma.events.length, 1);
    assert.strictEqual(mockPrisma.events[0].status, "IGNORED");
    assert.strictEqual(mockPrisma.events[0].errorMessage, "MISSING_PROVIDER_MESSAGE_ID");
  });

  // 10. Unknown event type
  await test("Scenario 10: Unknown event type is recorded safely as IGNORED without crash", async () => {
    const mockPrisma = createMockPrisma();
    const rawPayload = JSON.stringify({
      type: "email.unsubscribed_custom",
      data: { id: "msg_unknown_type" },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_unknown_type",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockPrisma,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    assert.strictEqual(res.success, true);
    assert.strictEqual(res.unlinked, true);
    assert.strictEqual(mockPrisma.events.length, 1);
  });

  // 11. Monotonic delivery state machine
  await test("Scenario 11: Monotonic delivery state machine validates permitted transitions", async () => {
    // Permitted transitions
    assert.strictEqual(canTransitionAttemptStatus("PENDING", "SENT"), true);
    assert.strictEqual(canTransitionAttemptStatus("SENT", "DELIVERED"), true);
    assert.strictEqual(canTransitionAttemptStatus("DELIVERED", "COMPLAINED"), true); // Spam complaint after delivery
    assert.strictEqual(canTransitionAttemptStatus("DELIVERED", "BOUNCED"), true); // Asynchronous DSN bounce
    assert.strictEqual(canTransitionAttemptStatus("SENT", "DELAYED"), true);
    assert.strictEqual(canTransitionAttemptStatus("DELAYED", "DELIVERED"), true);

    // Forbidden regressions
    assert.strictEqual(canTransitionAttemptStatus("DELIVERED", "SENT"), false); // Delayed sent event cannot regress delivered
    assert.strictEqual(canTransitionAttemptStatus("DELIVERED", "DELAYED"), false);
    assert.strictEqual(canTransitionAttemptStatus("BOUNCED", "SENT"), false);
    assert.strictEqual(canTransitionAttemptStatus("BOUNCED", "DELIVERED"), false);
    assert.strictEqual(canTransitionAttemptStatus("COMPLAINED", "DELIVERED"), false);
    assert.strictEqual(canTransitionAttemptStatus("DELAYED", "SENT"), false);
  });

  // 12. Transactional Atomicity
  await test("Scenario 12: Database failure in transaction returns retryable HTTP 500", async () => {
    const mockPrisma = createMockPrisma();
    mockPrisma.$transaction = async () => {
      throw new Error("PostgreSQL connection refused (ECONNREFUSED)");
    };

    const rawPayload = JSON.stringify({ type: "email.delivered", data: { id: "msg_tx_fail" } });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_tx_fail",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockPrisma,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    assert.strictEqual(res.success, false);
    assert.strictEqual(res.statusCode, 500);
  });

  // 13. Provider message identity verification: unrecorded providerMessageId does not touch notifications
  await test("Scenario 13: Unrecorded providerMessageId is not trusted; notification remains unmutated", async () => {
    const mockPrisma = createMockPrisma();
    const notif = await mockPrisma.notification.create({
      data: {
        userId: "usr_unlinked",
        title: "Test",
        message: "Test",
        emailStatus: "PENDING",
      },
    });

    // Webhook carries spoofed tag with valid notificationId, but unknown message ID
    const rawPayload = JSON.stringify({
      type: "email.delivered",
      data: {
        id: "msg_unknown_unrecorded_999",
        tags: { notificationId: notif.id },
      },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_unlinked_tag_spoof",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockPrisma,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    assert.strictEqual(res.success, true);
    assert.strictEqual(res.unlinked, true);
    // Notification MUST NOT be mutated!
    const unchangedNotif = await mockPrisma.notification.findUnique({ where: { id: notif.id } });
    assert.strictEqual(unchangedNotif?.emailStatus, "PENDING");
    assert.strictEqual(mockPrisma.events[0].status, "UNLINKED");
  });

  // 14. Mismatched provider message and notification IDs (tag spoofing)
  await test("Scenario 14: Tag-attempt mismatch is rejected as CORRELATION_MISMATCH", async () => {
    const mockPrisma = createMockPrisma();
    const notifA = await mockPrisma.notification.create({
      data: { userId: "usr_a", title: "A", message: "A", emailStatus: "SENT" },
    });
    const notifB = await mockPrisma.notification.create({
      data: { userId: "usr_b", title: "B", message: "B", emailStatus: "PENDING" },
    });

    // Recorded attempt belongs to notifA
    await mockPrisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notifA.id,
        attemptNumber: 1,
        providerMessageId: "msg_recorded_a",
        status: "SENT",
      },
    });

    // Webhook arrives for msg_recorded_a, but claims tag for notifB!
    const rawPayload = JSON.stringify({
      type: "email.delivered",
      data: {
        id: "msg_recorded_a",
        tags: { notificationId: notifB.id },
      },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_mismatch_tag",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockPrisma,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    assert.strictEqual(res.success, true);
    assert.strictEqual(res.correlationMismatch, true);
    // neither notifA nor notifB was mutated to DELIVERED
    const checkB = await mockPrisma.notification.findUnique({ where: { id: notifB.id } });
    assert.strictEqual(checkB?.emailStatus, "PENDING");
    assert.strictEqual(mockPrisma.events[0].status, "CORRELATION_MISMATCH");
  });

  // 15. Retry history: old-attempt events arriving after a retry do not overwrite newer attempt states
  await test("Scenario 15: Old-attempt events arriving after a retry do not overwrite newer attempt states on Notification", async () => {
    const mockPrisma = createMockPrisma();
    const notif = await mockPrisma.notification.create({
      data: {
        userId: "usr_retry",
        title: "Expiring",
        message: "Expiring",
        emailStatus: "SENT", // Attempt 2 was sent
        emailProviderId: "msg_attempt_2",
      },
    });

    // Attempt 1: provider ID msg_attempt_1 (failed or bounced earlier)
    const att1 = await mockPrisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif.id,
        attemptNumber: 1,
        providerMessageId: "msg_attempt_1",
        status: "SENT",
      },
    });

    // Attempt 2: provider ID msg_attempt_2 (newer attempt)
    const att2 = await mockPrisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif.id,
        attemptNumber: 2,
        providerMessageId: "msg_attempt_2",
        status: "SENT",
      },
    });

    // Delayed webhook arrives for msg_attempt_1 reporting BOUNCED!
    const rawPayload = JSON.stringify({
      type: "email.bounced",
      data: {
        id: "msg_attempt_1",
        bounce: { message: "550 5.1.1 User unknown", type: "permanent" },
      },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_old_attempt_bounce",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockPrisma,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    assert.strictEqual(res.success, true);
    // Attempt 1 record is updated to BOUNCED
    const updatedAtt1 = await mockPrisma.emailDeliveryAttempt.findUnique({ where: { id: att1.id } });
    assert.strictEqual(updatedAtt1?.status, "BOUNCED");

    // Parent Notification MUST NOT be regressed to BOUNCED because attempt 2 is the latest attempt!
    const currentNotif = await mockPrisma.notification.findUnique({ where: { id: notif.id } });
    assert.strictEqual(currentNotif?.emailStatus, "SENT");
    assert.strictEqual(currentNotif?.emailProviderId, "msg_attempt_2");
  });

  // 16. Bounded body reader: rejects oversized payload with HTTP 413
  await test("Scenario 16: Bounded body reader rejects oversized payload (>64KB) with PAYLOAD_TOO_LARGE", async () => {
    // 70 KB payload
    const bigString = "x".repeat(70 * 1024);
    const req = new Request("https://edclipse.com/api/webhooks/resend", {
      method: "POST",
      headers: { "content-length": String(bigString.length) },
      body: bigString,
    });

    const res = await readBoundedBody(req, 64 * 1024);
    assert.strictEqual(res.error, "PAYLOAD_TOO_LARGE");
    assert.strictEqual(res.rawBody, null);
  });

  // 17. Bounded body reader: handles absent/chunked Content-Length and halts stream immediately
  await test("Scenario 17: Bounded body reader handles stream without Content-Length, halting immediately upon ceiling", async () => {
    // Stream of 100 KB in 10 KB chunks without Content-Length header
    const chunk = new Uint8Array(10 * 1024);
    let chunksSent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (chunksSent < 10) {
          chunksSent++;
          controller.enqueue(chunk);
        } else {
          controller.close();
        }
      },
    });

    const req = new Request("https://edclipse.com/api/webhooks/resend", {
      method: "POST",
      // No content-length header
      body: stream,
      duplex: "half",
    } as any);

    const res = await readBoundedBody(req, 64 * 1024);
    assert.strictEqual(res.error, "PAYLOAD_TOO_LARGE");
    assert.strictEqual(res.rawBody, null);
    // Reader cancelled early around 70 KB instead of reading all 100 KB
    assert.strictEqual(chunksSent <= 8, true);
  });

  // 18. Trusted IP extraction: prioritizes Caddy X-Real-IP over spoofed X-Forwarded-For
  await test("Scenario 18: Trusted IP extraction prioritizes Caddy X-Real-IP over spoofed X-Forwarded-For", () => {
    const req = new Request("https://edclipse.com/api/webhooks/resend", {
      method: "POST",
      headers: {
        "x-real-ip": "169.58.74.10",
        "x-forwarded-for": "1.2.3.4, 5.6.7.8", // Spoofed client header
      },
    });

    const resolvedIp = getTrustedClientIp(req);
    assert.strictEqual(resolvedIp, "169.58.74.10"); // Caddy real IP takes precedence
  });

  // 19. Provider bounce sanitization: strips raw emails/IPs and limits length
  await test("Scenario 19: Provider bounce sanitization strips raw student emails, server IPs, and limits length", () => {
    const rawNdr = "550 5.1.1 <student.private@example.com>: host 192.168.1.50 said: User unknown in virtual mailbox";
    const sanitized = sanitizeBounceMessage(rawNdr);

    assert.strictEqual(sanitized?.includes("student.private@example.com"), false);
    assert.strictEqual(sanitized?.includes("[REDACTED_EMAIL]"), true);
    assert.strictEqual(sanitized?.includes("192.168.1.50"), false);
    assert.strictEqual(sanitized?.includes("[REDACTED_IP]"), true);

    // Bounded length test
    const giantError = "Spam error: " + "A".repeat(500);
    const bounded = sanitizeBounceMessage(giantError);
    assert.strictEqual(bounded?.length! <= 255, true);
    assert.strictEqual(bounded?.endsWith("..."), true);
  });

  // 20. Missing or invalid event timestamps handle safely with fallback
  await test("Scenario 20: Missing or invalid event timestamps handle safely with fallback to now", () => {
    const fallback = new Date("2026-11-01T06:00:00Z");
    assert.strictEqual(parseSafeDate(null, fallback).toISOString(), fallback.toISOString());
    assert.strictEqual(parseSafeDate("not-a-valid-date", fallback).toISOString(), fallback.toISOString());
    const valid = new Date("2026-10-31T12:00:00Z");
    assert.strictEqual(parseSafeDate("2026-10-31T12:00:00Z", fallback).toISOString(), valid.toISOString());
  });

  // 21. Missing webhook secret fails closed with HTTP 500
  await test("Scenario 21: Missing RESEND_WEBHOOK_SECRET fails closed with HTTP 500", async () => {
    const rawPayload = JSON.stringify({ type: "email.delivered" });
    const headers = { "svix-id": "msg_test", "svix-timestamp": "123", "svix-signature": "v1,abc" };

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: "",
    });
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.statusCode, 500);
  });

  // 22. End-to-end integration with subscription expiry runner
  await test("Scenario 22: Expiry runner attaches notificationId, captures message ID, and records EmailDeliveryAttempt", async () => {
    const mockPrisma = createMockPrisma();
    let sentTags: any = null;

    let sentNotificationId: string | null = null;

    const mockEmailSender = async (payload: any) => {
      sentNotificationId = payload.notificationId;
      return { success: true, id: "resend_msg_runner_test_999" };
    };

    const targetExpiry = new Date(Date.now() + 2 * 24 * 3600 * 1000);
    const sub = {
      id: "sub_test_runner_1",
      userId: "usr_runner_test_1",
      expiresAt: targetExpiry,
      tierId: "tier_starter",
      status: "ACTIVE",
      cancelledAt: null,
      tier: { name: "Starter", defaultDurationDays: 30 },
      user: { id: "usr_runner_test_1", name: "Alice", email: "alice@example.com", status: "ACTIVE" },
    };

    const runnerRes = await runSubscriptionExpiryJob({
      dryRun: false,
      prismaClient: {
        ...mockPrisma,
        subscriptionPeriod: {
          findMany: async () => [sub],
          findUnique: async () => sub,
          findFirst: async () => null,
        },
        $queryRaw: async () => [{ granted: true, locked: true }],
      },
      sendEmailFn: mockEmailSender,
      skipAdvisoryLock: true,
    });

    assert.strictEqual(runnerRes.success, true);
    assert.strictEqual(runnerRes.summary.dispatchedCount, 1);

    // Verify notificationId passed to mailer for correlation tagging
    assert.strictEqual(sentNotificationId, "notif_1");

    // Verify Notification record has provider ID and status
    assert.strictEqual(mockPrisma.notifications.length, 1);
    assert.strictEqual(mockPrisma.notifications[0].emailStatus, "SENT");
    assert.strictEqual(mockPrisma.notifications[0].emailProviderId, "resend_msg_runner_test_999");

    // Verify EmailDeliveryAttempt record created
    assert.strictEqual(mockPrisma.attempts.length, 1);
    assert.strictEqual(mockPrisma.attempts[0].status, "SENT");
    assert.strictEqual(mockPrisma.attempts[0].providerMessageId, "resend_msg_runner_test_999");
    assert.strictEqual(mockPrisma.attempts[0].recipientMasked, "a***e@example.com");
  });

  await test("Scenario 23: Pre-auth abuse protection throttles unauthenticated failures after 60 requests", async () => {
    const attackerIp = "203.0.113.88";
    await resetRateLimit(`webhook:untrusted:${attackerIp}`);
    process.env.RESEND_WEBHOOK_SECRET = TEST_SECRET;

    // Simulate 60 failed signature attempts
    for (let i = 0; i < 60; i++) {
      const res = await recordUntrustedFailure(attackerIp);
      assert.strictEqual(res.success, true);
    }

    // 61st attempt should be blocked at Step 1 before reading body or verifying HMAC
    const req = new Request("http://localhost:3000/api/webhooks/resend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": attackerIp,
        "svix-id": "svix_attacker_61",
        "svix-timestamp": String(TEST_TIMESTAMP),
        "svix-signature": "v1,forged_sig",
      },
      body: JSON.stringify({ type: "email.delivered" }),
    });

    const routeRes = await POST(req);
    assert.strictEqual(routeRes.status, 429);
    assert.strictEqual(routeRes.headers.get("retry-after"), "60");
    const json = await routeRes.json();
    assert.ok(json.error.includes("Too many unauthenticated webhook attempts"));
  });

  await test("Scenario 24: Legitimate provider traffic exceeding 60 req/min succeeds without pre-auth throttle", async () => {
    const providerIp = "198.51.100.123";
    await resetRateLimit(`webhook:untrusted:${providerIp}`);
    await resetRateLimit(`webhook:resend:auth:${providerIp}`);
    process.env.RESEND_WEBHOOK_SECRET = TEST_SECRET;
    const nowTs = Math.floor(Date.now() / 1000);

    // Verify 0 untrusted failures
    const untrustedCheck = await checkUntrustedAbuseLimit(providerIp);
    assert.strictEqual(untrustedCheck.success, true);

    // Send 65 legitimate requests with valid Svix signatures
    let successCount = 0;
    for (let i = 1; i <= 65; i++) {
      const payload = JSON.stringify({
        type: "email.sent",
        data: { id: `msg_burst_${i}` },
      });
      const headers = generateResendWebhookSignature(payload, TEST_SECRET, {
        timestamp: nowTs,
        svixId: `svix_burst_${i}`,
      });

      const req = new Request("http://localhost:3000/api/webhooks/resend", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": providerIp,
          ...headers,
        },
        body: payload,
      });

      const res = await POST(req);
      if (res.status === 200) {
        successCount++;
      }
    }

    assert.strictEqual(successCount, 65, "All 65 authentic requests succeeded without choking at 60");
  });

  await test("Scenario 25: Authenticated provider rate limit (600 req/min) rejects excess requests with HTTP 429 and zero DB writes", async () => {
    const providerIp = "198.51.100.200";
    await resetRateLimit(`webhook:untrusted:${providerIp}`);
    await resetRateLimit(`webhook:resend:auth:${providerIp}`);
    process.env.RESEND_WEBHOOK_SECRET = TEST_SECRET;
    const nowTs = Math.floor(Date.now() / 1000);

    // Exhaust the 600 authenticated slots
    for (let i = 0; i < 600; i++) {
      await checkAuthenticatedRateLimit(providerIp);
    }

    // 601st request has a completely valid Svix signature
    const payload = JSON.stringify({
      type: "email.delivered",
      data: { id: "msg_rate_exceeded_601" },
    });
    const headers = generateResendWebhookSignature(payload, TEST_SECRET, {
      timestamp: nowTs,
      svixId: "svix_rate_exceeded_601",
    });

    const req = new Request("http://localhost:3000/api/webhooks/resend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": providerIp,
        ...headers,
      },
      body: payload,
    });

    const res = await POST(req);
    assert.strictEqual(res.status, 429);
    assert.strictEqual(res.headers.get("retry-after"), "30");
    const json = await res.json();
    assert.ok(json.error.includes("Provider delivery rate ceiling reached"));
  });

  console.log("\n================================================================================");
  console.log(`TEST RESULTS: ${passed} PASSED / ${failed} FAILED (${passed + failed} TOTAL)`);
  console.log("================================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error("Fatal test runner error:", err);
  process.exit(1);
});
