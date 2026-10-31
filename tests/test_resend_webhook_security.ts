/**
 * ============================================================================
 * EDCLIPSE PHASE 4.1 — RESEND DELIVERY WEBHOOK SECURITY TEST SUITE
 * ============================================================================
 *
 * Verifies all 15 security and reliability scenarios mandated by Founder Authorization:
 * 1.  Valid signature
 * 2.  Invalid signature
 * 3.  Missing signature
 * 4.  Expired timestamp (>300s)
 * 5.  Replay attempts
 * 6.  Duplicate event ID
 * 7.  Malformed JSON
 * 8.  Unsupported event type
 * 9.  Out-of-order events (monotonic delivery state protection)
 * 10. Missing provider message ID
 * 11. Database failure handling (fail-closed HTTP 500)
 * 12. Concurrent duplicate delivery (race-condition protection)
 * 13. PII redaction (zero unmasked recipient email in database/logs)
 * 14. Missing webhook secret configuration
 * 15. Regression against existing Phase 3.2 notification dispatch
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
  canTransitionDeliveryStatus,
  extractTagValue,
} from "../src/lib/resend-webhook-service";
import { runSubscriptionExpiryJob } from "../src/lib/subscription-expiry-runner";

// Test Fixtures
const TEST_SECRET = `whsec_${Buffer.from("0123456789abcdef0123456789abcdef").toString("base64")}`;
const TEST_TIMESTAMP = 1730419200; // Deterministic test timestamp

function createMockPrisma() {
  const events: any[] = [];
  const notifications: any[] = [];

  return {
    events,
    notifications,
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
      update: async ({ where, data }: { where: { id: string }; data: any }) => {
        const idx = notifications.findIndex((n) => n.id === where.id);
        if (idx === -1) throw new Error("Notification not found");
        notifications[idx] = { ...notifications[idx], ...data };
        return notifications[idx];
      },
    },
  };
}

async function runAllTests() {
  console.log("================================================================================");
  console.log("EDCLIPSE PHASE 4.1 — RESEND DELIVERY WEBHOOK SECURITY VERIFICATION BATTERY");
  console.log("================================================================================\n");

  let passed = 0;
  let failed = 0;

  function test(name: string, fn: () => void | Promise<void>) {
    return (async () => {
      try {
        await fn();
        console.log(`[PASS] ${name}`);
        passed++;
      } catch (err: any) {
        console.error(`[FAIL] ${name}`);
        console.error(`       Error: ${err?.message || err}`);
        failed++;
      }
    })();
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

  // 2. Invalid signature
  await test("Scenario 2: Tampered payload or forged signature is rejected (HTTP 401)", async () => {
    const rawPayload = JSON.stringify({ type: "email.delivered", data: { id: "msg_test_2" } });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "msg_valid_2",
    });

    // Tamper with payload
    const tamperedPayload = JSON.stringify({ type: "email.bounced", data: { id: "msg_test_2" } });
    const res = verifyResendWebhookSignature(tamperedPayload, headers, TEST_SECRET, {
      now: TEST_TIMESTAMP,
    });
    assert.strictEqual(res.valid, false);
    assert.strictEqual(res.reason, "SIGNATURE_MISMATCH");

    // Also verify processResendWebhook returns 401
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
    const oldTimestamp = TEST_TIMESTAMP - 305; // 305s in the past (> 300s tolerance)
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

  // 5. Replay attempts
  await test("Scenario 5: Replay of an identical old request beyond tolerance window is blocked", async () => {
    const rawPayload = JSON.stringify({ type: "email.delivered" });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP - 600, // 10 minutes old
      svixId: "msg_replay_1",
    });

    const proc = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(proc.success, false);
    assert.strictEqual(proc.statusCode, 401);
    assert.ok(proc.error?.includes("TIMESTAMP_EXPIRED"));
  });

  // 6. Duplicate event ID
  await test("Scenario 6: Duplicate event ID recognized idempotently (HTTP 200 duplicate: true)", async () => {
    const mockDb = createMockPrisma();
    const rawPayload = JSON.stringify({
      type: "email.delivered",
      created_at: new Date(TEST_TIMESTAMP * 1000).toISOString(),
      data: { id: "resend_dup_msg" },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_dup_test_1",
    });

    // First delivery
    const res1 = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockDb,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(res1.success, true);
    assert.strictEqual(res1.statusCode, 200);
    assert.strictEqual(res1.duplicate, undefined);
    assert.strictEqual(mockDb.events.length, 1);

    // Duplicate delivery with identical svixId
    const res2 = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockDb,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(res2.success, true);
    assert.strictEqual(res2.statusCode, 200);
    assert.strictEqual(res2.duplicate, true);
    assert.strictEqual(mockDb.events.length, 1); // Zero additional DB records created
  });

  // 7. Malformed JSON
  await test("Scenario 7: Malformed JSON payload returns HTTP 400 with clean error", async () => {
    const malformedRaw = "NOT_VALID_JSON{:::";
    const headers = generateResendWebhookSignature(malformedRaw, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_malformed_1",
    });

    const res = await processResendWebhook(Buffer.from(malformedRaw), headers, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.statusCode, 400);
    assert.strictEqual(res.error, "Malformed JSON payload.");
  });

  // 8. Unsupported event type
  await test("Scenario 8: Unsupported or unknown event type is recorded safely without crash", async () => {
    const mockDb = createMockPrisma();
    const rawPayload = JSON.stringify({
      type: "email.custom_unknown_action",
      created_at: new Date(TEST_TIMESTAMP * 1000).toISOString(),
      data: { id: "resend_unknown_msg" },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_unknown_type_1",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockDb,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(mockDb.events.length, 1);
    assert.strictEqual(mockDb.events[0].status, "UNHANDLED_EVENT_TYPE");
  });

  // 9. Out-of-order events
  await test("Scenario 9: Monotonic delivery state machine prevents out-of-order regression", async () => {
    assert.strictEqual(canTransitionDeliveryStatus("SENT", "DELIVERED"), true);
    assert.strictEqual(canTransitionDeliveryStatus("SENT", "BOUNCED"), true);
    assert.strictEqual(canTransitionDeliveryStatus("DELIVERED", "BOUNCED"), true);
    assert.strictEqual(canTransitionDeliveryStatus("DELIVERED", "SENT"), false); // Regression blocked!
    assert.strictEqual(canTransitionDeliveryStatus("BOUNCED", "DELIVERED"), false); // Terminal state regression blocked!
    assert.strictEqual(canTransitionDeliveryStatus("COMPLAINED", "SENT"), false); // Terminal state regression blocked!

    // Verify against simulated notification
    const mockDb = createMockPrisma();
    mockDb.notifications.push({
      id: "notif_order_1",
      emailStatus: "DELIVERED",
      emailProviderId: "msg_out_of_order",
    });

    // Delayed "email.sent" arrives after "DELIVERED"
    const rawSentPayload = JSON.stringify({
      type: "email.sent",
      data: { email_id: "msg_out_of_order" },
    });
    const headers = generateResendWebhookSignature(rawSentPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_delayed_sent_1",
    });

    await processResendWebhook(Buffer.from(rawSentPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockDb,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    // Notification must remain DELIVERED, not regressed to SENT
    assert.strictEqual(mockDb.notifications[0].emailStatus, "DELIVERED");
  });

  // 10. Missing provider message ID
  await test("Scenario 10: Missing provider message ID in event payload handles gracefully", async () => {
    const mockDb = createMockPrisma();
    const rawPayload = JSON.stringify({
      type: "email.delivered",
      created_at: new Date(TEST_TIMESTAMP * 1000).toISOString(),
      data: {
        to: ["student@example.com"],
        // Notice: no id or email_id
      },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_no_msg_id_1",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockDb,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(res.success, true);
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.emailProviderId, null);
    assert.strictEqual(mockDb.events[0].emailProviderId, null);
  });

  // 11. Database failure
  await test("Scenario 11: Database failure returns HTTP 500 to signal retry to provider", async () => {
    const brokenDb = {
      emailWebhookEvent: {
        findUnique: async () => {
          throw new Error("PostgreSQL connection refused (ECONNREFUSED)");
        },
      },
    };

    const rawPayload = JSON.stringify({ type: "email.delivered" });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_db_err_1",
    });

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: brokenDb,
      now: new Date(TEST_TIMESTAMP * 1000),
    });
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.statusCode, 500);
    assert.strictEqual(res.error, "Database error verifying idempotency.");
  });

  // 12. Concurrent duplicate delivery
  await test("Scenario 12: Concurrent duplicate deliveries handle race conditions via unique constraint (P2002)", async () => {
    const mockDb = createMockPrisma();
    const rawPayload = JSON.stringify({
      type: "email.delivered",
      data: { id: "msg_race_1" },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_race_1",
    });

    // Simulate 5 concurrent deliveries of the exact same event
    const results = await Promise.all([
      processResendWebhook(Buffer.from(rawPayload), headers, { webhookSecret: TEST_SECRET, prismaClient: mockDb, now: new Date(TEST_TIMESTAMP * 1000) }),
      processResendWebhook(Buffer.from(rawPayload), headers, { webhookSecret: TEST_SECRET, prismaClient: mockDb, now: new Date(TEST_TIMESTAMP * 1000) }),
      processResendWebhook(Buffer.from(rawPayload), headers, { webhookSecret: TEST_SECRET, prismaClient: mockDb, now: new Date(TEST_TIMESTAMP * 1000) }),
      processResendWebhook(Buffer.from(rawPayload), headers, { webhookSecret: TEST_SECRET, prismaClient: mockDb, now: new Date(TEST_TIMESTAMP * 1000) }),
      processResendWebhook(Buffer.from(rawPayload), headers, { webhookSecret: TEST_SECRET, prismaClient: mockDb, now: new Date(TEST_TIMESTAMP * 1000) }),
    ]);

    // All must return HTTP 200
    for (const r of results) {
      assert.strictEqual(r.statusCode, 200);
      assert.strictEqual(r.success, true);
    }
    // Exactly 1 record in database
    assert.strictEqual(mockDb.events.length, 1);
  });

  // 13. PII redaction
  await test("Scenario 13: Recipient email is strictly masked; zero raw PII stored in event table", async () => {
    assert.strictEqual(maskRecipientEmail("student@gmail.com"), "s***t@gmail.com");
    assert.strictEqual(maskRecipientEmail("al@domain.com"), "a***@domain.com");
    assert.strictEqual(maskRecipientEmail(""), null);

    const mockDb = createMockPrisma();
    const rawPayload = JSON.stringify({
      type: "email.delivered",
      data: {
        id: "msg_pii_1",
        to: ["secret_student_name@example.com"],
      },
    });
    const headers = generateResendWebhookSignature(rawPayload, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: "svix_pii_1",
    });

    await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: TEST_SECRET,
      prismaClient: mockDb,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    assert.strictEqual(mockDb.events[0].recipientMasked, "s***e@example.com");
    // Verify raw email does NOT appear in stored record
    assert.strictEqual(JSON.stringify(mockDb.events[0]).includes("secret_student_name"), false);
  });

  // 14. Missing webhook secret
  await test("Scenario 14: Missing RESEND_WEBHOOK_SECRET fails closed with HTTP 500", async () => {
    const rawPayload = JSON.stringify({ type: "email.delivered" });
    const headers = { "svix-id": "1", "svix-timestamp": "1", "svix-signature": "v1,abc" };

    const res = await processResendWebhook(Buffer.from(rawPayload), headers, {
      webhookSecret: "", // Unconfigured
    });
    assert.strictEqual(res.success, false);
    assert.strictEqual(res.statusCode, 500);
    assert.strictEqual(res.error, "Webhook endpoint not configured.");
  });

  // 15. Regression against existing notification dispatch
  await test("Scenario 15: Expiry notification runner successfully attaches notificationId and saves emailProviderId", async () => {
    const mockDb: any = {
      subscriptionPeriod: {
        findMany: async () => [
          {
            id: "sub_reg_1",
            userId: "usr_reg_1",
            status: "ACTIVE",
            expiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000), // 2 days left
            tierNameSnapshot: "Pro Pass",
            user: { id: "usr_reg_1", email: "learner@edclipse.com", name: "Alice", status: "ACTIVE" },
            tier: { id: "tier_1", name: "Pro Pass" },
          },
        ],
        findUnique: async () => ({
          id: "sub_reg_1",
          userId: "usr_reg_1",
          status: "ACTIVE",
          expiresAt: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000),
          tierNameSnapshot: "Pro Pass",
          user: { id: "usr_reg_1", email: "learner@edclipse.com", name: "Alice", status: "ACTIVE" },
          tier: { id: "tier_1", name: "Pro Pass" },
        }),
        findFirst: async () => null,
      },
      notification: {
        findFirst: async () => null,
        create: async ({ data }: any) => ({
          id: "notif_created_reg_1",
          ...data,
        }),
        update: async ({ where, data }: any) => {
          assert.strictEqual(data.emailStatus, "SENT");
          assert.strictEqual(data.emailProviderId, "msg_synthetic_provider_42");
          return { id: where.id, ...data };
        },
      },
      $queryRaw: async () => [{ granted: true, locked: true }],
      $executeRaw: async () => 1,
    };

    let capturedNotificationId: string | undefined;

    const mockEmailFn = async (args: any) => {
      capturedNotificationId = args.notificationId;
      return { success: true, id: "msg_synthetic_provider_42" };
    };

    const runnerRes = await runSubscriptionExpiryJob({
      prismaClient: mockDb,
      sendEmailFn: mockEmailFn as any,
      skipAdvisoryLock: true,
    });

    assert.strictEqual(runnerRes.success, true);
    assert.strictEqual(runnerRes.summary.dispatchedCount, 1);
    assert.strictEqual(capturedNotificationId, "notif_created_reg_1");
  });

  console.log("\n================================================================================");
  console.log(`TEST RESULTS: ${passed} PASSED / ${failed} FAILED (${passed + failed} TOTAL)`);
  console.log("================================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error("Unhandled test execution error:", err);
  process.exit(1);
});
