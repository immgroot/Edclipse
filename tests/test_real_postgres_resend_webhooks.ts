/**
 * ==============================================================================
 * EDCLIPSE PHASE 4.1: REAL POSTGRESQL 16 RESEND WEBHOOK & TRANSACTION BATTERY
 * ==============================================================================
 *
 * Real PostgreSQL integration tests covering:
 * 1. Concurrent SENT and DELIVERED events (monotonic progression under concurrency).
 * 2. Concurrent DELIVERED and BOUNCED events (terminal state protection under concurrency).
 * 3. Concurrent events for different delivery attempts (per-attempt correlation & isolation).
 * 4. Duplicate events arriving simultaneously (unique svixId race condition defense).
 * 5. Latest-attempt notification synchronization (older attempts do not regress parent state).
 * 6. Authenticated rate-limit rejection without database writes (atomic zero-leak).
 * 7. Legitimate provider traffic exceeding 60 requests/minute where configured policy permits it.
 * 8. Correct HTTP responses after committed webhook processing (complete JSON & status contract).
 */

import crypto from "crypto";
import { prisma } from "../src/lib/db";
import {
  processResendWebhook,
  maskRecipientEmail,
  checkAuthenticatedRateLimit,
} from "../src/lib/resend-webhook-service";
import { generateResendWebhookSignature } from "../src/lib/resend-webhook-verifier";
import { resetRateLimit } from "../src/lib/rate-limit";
import { POST } from "../src/app/api/webhooks/resend/route";

const TEST_SECRET = `whsec_${Buffer.from("0123456789abcdef0123456789abcdef").toString("base64")}`;
const TEST_TIMESTAMP = Math.floor(Date.now() / 1000);

let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    passedTests++;
    console.log(`  ✓ PASS: ${testName}`);
  } else {
    failedTests++;
    console.error(`  ✗ FAIL: ${testName}${detail ? ` (${detail})` : ""}`);
  }
}

async function runTestSuite() {
  console.log("\n==============================================================================");
  console.log("STARTING PHASE 4.1 REAL POSTGRESQL 16 RESEND WEBHOOK CONCURRENCY BATTERY");
  console.log("==============================================================================\n");

  // Safety Guard: Verify test/local database
  const dbUrl = process.env.DATABASE_URL || "";
  let isLocalOrTest = false;
  try {
    const u = new URL(dbUrl);
    const dbName = u.pathname.replace(/^\//, "");
    isLocalOrTest =
      ["localhost", "127.0.0.1"].includes(u.hostname) ||
      /(^|_)(test|local_qa)(_|$)/i.test(dbName);
  } catch {
    isLocalOrTest = false;
  }

  const isExplicitAllow = process.env.ALLOW_TEST_DB_WRITES === "1";
  if (!isLocalOrTest && !isExplicitAllow) {
    throw new Error(
      `[SAFETY GUARD] Refusing to run test battery against non-test database. Must be localhost or set ALLOW_TEST_DB_WRITES=1.`
    );
  }

  // Connectivity probe
  try {
    await prisma.$queryRaw`SELECT 1 as connected`;
  } catch (connErr: any) {
    console.log(
      `[SKIP] PostgreSQL not reachable on ${dbUrl.replace(/:[^:@]+@/, ":***@")} (${connErr?.message || connErr}).`
    );
    console.log("[INFO] Real PostgreSQL concurrency battery will execute in GitHub Actions CI with active PostgreSQL 16 service.\n");
    return;
  }

  console.log("Connected to PostgreSQL successfully. Executing 8-part concurrency battery...\n");

  const runId = `pg_conc_${Date.now()}`;
  let testUser: any = null;
  process.env.RESEND_WEBHOOK_SECRET = TEST_SECRET;

  try {
    // Global test student setup
    testUser = await prisma.user.create({
      data: {
        email: `${runId}@example.com`,
        name: "PostgreSQL Concurrency Test Student",
        role: "STUDENT",
        status: "ACTIVE",
      },
    });

    // -------------------------------------------------------------------------
    // Test 1: Concurrent SENT and DELIVERED events (Monotonic Progression)
    // -------------------------------------------------------------------------
    console.log("--- 1. Concurrent SENT and DELIVERED events ---");
    const notif1 = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Subscription Expiry 1",
        message: "Your subscription expires soon.",
        emailStatus: "PENDING",
      },
    });
    const attempt1 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif1.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t1`,
        status: "PENDING",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    const payloadSent1 = JSON.stringify({
      type: "email.sent",
      data: { id: attempt1.providerMessageId, tags: { notificationId: notif1.id } },
    });
    const headersSent1 = generateResendWebhookSignature(payloadSent1, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t1_sent`,
    });

    const payloadDeliv1 = JSON.stringify({
      type: "email.delivered",
      data: { id: attempt1.providerMessageId, tags: { notificationId: notif1.id } },
    });
    const headersDeliv1 = generateResendWebhookSignature(payloadDeliv1, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t1_deliv`,
    });

    // Fire concurrently via Promise.all
    const [resSent1, resDeliv1] = await Promise.all([
      processResendWebhook(Buffer.from(payloadSent1), headersSent1, { webhookSecret: TEST_SECRET }),
      processResendWebhook(Buffer.from(payloadDeliv1), headersDeliv1, { webhookSecret: TEST_SECRET }),
    ]);

    assert(resSent1.success && resSent1.statusCode === 200, "Test 1: Concurrent SENT event processed HTTP 200");
    assert(resDeliv1.success && resDeliv1.statusCode === 200, "Test 1: Concurrent DELIVERED event processed HTTP 200");

    const finalAttempt1 = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt1.id } });
    assert(finalAttempt1?.status === "DELIVERED", "Test 1: Final attempt status is DELIVERED (never regressed by SENT)");

    const finalNotif1 = await prisma.notification.findUnique({ where: { id: notif1.id } });
    assert(finalNotif1?.emailStatus === "DELIVERED", "Test 1: Final notification emailStatus is DELIVERED");

    // -------------------------------------------------------------------------
    // Test 2: Concurrent DELIVERED and BOUNCED events (Terminal State Protection)
    // -------------------------------------------------------------------------
    console.log("\n--- 2. Concurrent DELIVERED and BOUNCED events ---");
    const notif2 = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Subscription Expiry 2",
        message: "Your subscription expires soon.",
        emailStatus: "SENT",
      },
    });
    const attempt2 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif2.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t2`,
        status: "SENT",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    const payloadDeliv2 = JSON.stringify({
      type: "email.delivered",
      data: { id: attempt2.providerMessageId, tags: { notificationId: notif2.id } },
    });
    const headersDeliv2 = generateResendWebhookSignature(payloadDeliv2, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t2_deliv`,
    });

    const payloadBounce2 = JSON.stringify({
      type: "email.bounced",
      data: {
        id: attempt2.providerMessageId,
        tags: { notificationId: notif2.id },
        bounce: { message: "550 User mailbox not found", type: "permanent" },
      },
    });
    const headersBounce2 = generateResendWebhookSignature(payloadBounce2, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t2_bounce`,
    });

    const [resDeliv2, resBounce2] = await Promise.all([
      processResendWebhook(Buffer.from(payloadDeliv2), headersDeliv2, { webhookSecret: TEST_SECRET }),
      processResendWebhook(Buffer.from(payloadBounce2), headersBounce2, { webhookSecret: TEST_SECRET }),
    ]);

    assert(resDeliv2.success && resDeliv2.statusCode === 200, "Test 2: DELIVERED event succeeded");
    assert(resBounce2.success && resBounce2.statusCode === 200, "Test 2: BOUNCED event succeeded");

    const finalAttempt2 = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt2.id } });
    assert(finalAttempt2?.status === "BOUNCED", "Test 2: Attempt terminal status BOUNCED is strictly protected");

    const finalNotif2 = await prisma.notification.findUnique({ where: { id: notif2.id } });
    assert(finalNotif2?.emailStatus === "BOUNCED", "Test 2: Notification terminal status BOUNCED is strictly protected");

    // -------------------------------------------------------------------------
    // Test 3: Concurrent events for different delivery attempts
    // -------------------------------------------------------------------------
    console.log("\n--- 3. Concurrent events for different delivery attempts ---");
    const notif3 = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Subscription Expiry 3",
        message: "Your subscription expires soon.",
        emailStatus: "SENT",
        emailProviderId: `msg_${runId}_t3_att2`,
      },
    });
    const attempt3a = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif3.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t3_att1`,
        status: "SENT",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });
    const attempt3b = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif3.id,
        attemptNumber: 2,
        providerMessageId: `msg_${runId}_t3_att2`,
        status: "SENT",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    const payloadAtt1 = JSON.stringify({
      type: "email.bounced",
      data: {
        id: attempt3a.providerMessageId,
        bounce: { message: "554 Relay rejected", type: "transient" },
      },
    });
    const headersAtt1 = generateResendWebhookSignature(payloadAtt1, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t3_att1_b`,
    });

    const payloadAtt2 = JSON.stringify({
      type: "email.delivered",
      data: { id: attempt3b.providerMessageId },
    });
    const headersAtt2 = generateResendWebhookSignature(payloadAtt2, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t3_att2_d`,
    });

    const [resDiff1, resDiff2] = await Promise.all([
      processResendWebhook(Buffer.from(payloadAtt1), headersAtt1, { webhookSecret: TEST_SECRET }),
      processResendWebhook(Buffer.from(payloadAtt2), headersAtt2, { webhookSecret: TEST_SECRET }),
    ]);

    assert(resDiff1.success && resDiff2.success, "Test 3: Both concurrent attempt events processed");

    const checkAtt1 = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt3a.id } });
    assert(checkAtt1?.status === "BOUNCED", "Test 3: Attempt 1 transitioned to BOUNCED");

    const checkAtt2 = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt3b.id } });
    assert(checkAtt2?.status === "DELIVERED", "Test 3: Attempt 2 transitioned to DELIVERED");

    const checkNotif3 = await prisma.notification.findUnique({ where: { id: notif3.id } });
    assert(
      checkNotif3?.emailStatus === "DELIVERED",
      "Test 3: Notification reflects latest attempt status (DELIVERED, not overwritten by Attempt 1 BOUNCED)"
    );

    // -------------------------------------------------------------------------
    // Test 4: Duplicate events arriving simultaneously
    // -------------------------------------------------------------------------
    console.log("\n--- 4. Duplicate events arriving simultaneously ---");
    const notif4 = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Subscription Expiry 4",
        message: "Your subscription expires soon.",
        emailStatus: "SENT",
      },
    });
    const attempt4 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif4.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t4`,
        status: "SENT",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    const raceSvixId = `svix_${runId}_t4_race`;
    const payloadRace = JSON.stringify({
      type: "email.delivered",
      data: { id: attempt4.providerMessageId },
    });
    const headersRace = generateResendWebhookSignature(payloadRace, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: raceSvixId,
    });

    // Fire 5 identical requests simultaneously
    const raceResults = await Promise.all([
      processResendWebhook(Buffer.from(payloadRace), headersRace, { webhookSecret: TEST_SECRET }),
      processResendWebhook(Buffer.from(payloadRace), headersRace, { webhookSecret: TEST_SECRET }),
      processResendWebhook(Buffer.from(payloadRace), headersRace, { webhookSecret: TEST_SECRET }),
      processResendWebhook(Buffer.from(payloadRace), headersRace, { webhookSecret: TEST_SECRET }),
      processResendWebhook(Buffer.from(payloadRace), headersRace, { webhookSecret: TEST_SECRET }),
    ]);

    const allSucceeded = raceResults.every((r) => r.success && r.statusCode === 200);
    assert(allSucceeded, "Test 4: All 5 concurrent duplicate requests returned HTTP 200");

    const duplicateFlags = raceResults.map((r) => Boolean(r.duplicate));
    const duplicateCount = duplicateFlags.filter((d) => d === true).length;
    const initialCount = duplicateFlags.filter((d) => d === false).length;
    assert(initialCount === 1, "Test 4: Exactly 1 request executed initial processing");
    assert(duplicateCount === 4, "Test 4: Exactly 4 requests recognized as idempotent duplicates");

    const eventRecordCount = await prisma.emailWebhookEvent.count({ where: { svixId: raceSvixId } });
    assert(eventRecordCount === 1, "Test 4: Exactly 1 EmailWebhookEvent record persisted in PostgreSQL");

    // -------------------------------------------------------------------------
    // Test 5: Latest-attempt notification synchronization & attempt isolation
    // -------------------------------------------------------------------------
    console.log("\n--- 5. Latest-attempt notification synchronization & attempt isolation ---");

    // 5A (Test 1): Attempt #1 BOUNCED -> Attempt #2 DELIVERED -> Notification DELIVERED
    console.log("  - 5A: Attempt #1 BOUNCED -> Attempt #2 DELIVERED -> Notification DELIVERED");
    const notif5A = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Sync 5A",
        message: "Your subscription expires soon.",
        emailStatus: "SENT",
        emailProviderId: `msg_${runId}_t5a_att1`,
        link: "/subscribe?exp=123&email=sent",
      },
    });
    const attempt5A_1 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif5A.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t5a_att1`,
        status: "SENT",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    // Ingest bounce for Attempt 1
    const pBounce5A = JSON.stringify({
      type: "email.bounced",
      data: { id: attempt5A_1.providerMessageId, bounce: { message: "550 Mailbox not found" } },
    });
    const hBounce5A = generateResendWebhookSignature(pBounce5A, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t5a_b1`,
    });
    await processResendWebhook(Buffer.from(pBounce5A), hBounce5A, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    const notifAfterBounce = await prisma.notification.findUnique({ where: { id: notif5A.id } });
    assert(notifAfterBounce?.emailStatus === "BOUNCED", "Test 5A: Notification updated to BOUNCED from Attempt 1");
    assert(notifAfterBounce?.link?.includes("email=failed") === true, "Test 5A: Notification link updated to email=failed");

    // Create and deliver Attempt 2
    const attempt5A_2 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif5A.id,
        attemptNumber: 2,
        providerMessageId: `msg_${runId}_t5a_att2`,
        status: "PENDING",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });
    const pDeliv5A = JSON.stringify({
      type: "email.delivered",
      data: { id: attempt5A_2.providerMessageId },
    });
    const hDeliv5A = generateResendWebhookSignature(pDeliv5A, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t5a_d2`,
    });
    await processResendWebhook(Buffer.from(pDeliv5A), hDeliv5A, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    const finalAtt1_5A = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt5A_1.id } });
    const finalAtt2_5A = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt5A_2.id } });
    const finalNotif_5A = await prisma.notification.findUnique({ where: { id: notif5A.id } });

    assert(finalAtt1_5A?.status === "BOUNCED", "Test 5A: Attempt 1 terminal status remains BOUNCED");
    assert(finalAtt2_5A?.status === "DELIVERED", "Test 5A: Attempt 2 status is DELIVERED");
    assert(
      finalNotif_5A?.emailStatus === "DELIVERED",
      "Test 5A: Notification summary updated to DELIVERED (superseding Attempt 1 terminal BOUNCED)"
    );
    assert(finalNotif_5A?.link?.includes("email=sent") === true, "Test 5A: Notification link restored to email=sent");

    // 5B (Test 2): Attempt #1 COMPLAINED -> Attempt #2 SENT -> Notification SENT
    console.log("  - 5B: Attempt #1 COMPLAINED -> Attempt #2 SENT -> Notification SENT");
    const notif5B = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Sync 5B",
        message: "Your subscription expires soon.",
        emailStatus: "SENT",
        emailProviderId: `msg_${runId}_t5b_att1`,
        link: "/subscribe?exp=123&email=sent",
      },
    });
    const attempt5B_1 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif5B.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t5b_att1`,
        status: "SENT",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    const pComp5B = JSON.stringify({
      type: "email.complained",
      data: { id: attempt5B_1.providerMessageId },
    });
    const hComp5B = generateResendWebhookSignature(pComp5B, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t5b_c1`,
    });
    await processResendWebhook(Buffer.from(pComp5B), hComp5B, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    const attempt5B_2 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif5B.id,
        attemptNumber: 2,
        providerMessageId: `msg_${runId}_t5b_att2`,
        status: "PENDING",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });
    const pSent5B = JSON.stringify({
      type: "email.sent",
      data: { id: attempt5B_2.providerMessageId },
    });
    const hSent5B = generateResendWebhookSignature(pSent5B, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t5b_s2`,
    });
    await processResendWebhook(Buffer.from(pSent5B), hSent5B, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    const finalAtt1_5B = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt5B_1.id } });
    const finalAtt2_5B = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt5B_2.id } });
    const finalNotif_5B = await prisma.notification.findUnique({ where: { id: notif5B.id } });

    assert(finalAtt1_5B?.status === "COMPLAINED", "Test 5B: Attempt 1 remains COMPLAINED");
    assert(finalAtt2_5B?.status === "SENT", "Test 5B: Attempt 2 is SENT");
    assert(finalNotif_5B?.emailStatus === "SENT", "Test 5B: Notification summary is SENT");

    // 5C (Test 3): Attempt #1 DELIVERED -> Attempt #2 FAILED -> Notification reflects latest attempt policy (FAILED)
    console.log("  - 5C: Attempt #1 DELIVERED -> Attempt #2 FAILED -> Notification FAILED");
    const notif5C = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Sync 5C",
        message: "Your subscription expires soon.",
        emailStatus: "DELIVERED",
        emailProviderId: `msg_${runId}_t5c_att1`,
        link: "/subscribe?exp=123&email=sent",
      },
    });
    const attempt5C_1 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif5C.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t5c_att1`,
        status: "DELIVERED",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });
    const attempt5C_2 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif5C.id,
        attemptNumber: 2,
        providerMessageId: `msg_${runId}_t5c_att2`,
        status: "PENDING",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    const pFail5C = JSON.stringify({
      type: "email.failed",
      data: { id: attempt5C_2.providerMessageId, bounce: { message: "Internal delivery error" } },
    });
    const hFail5C = generateResendWebhookSignature(pFail5C, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t5c_f2`,
    });
    await processResendWebhook(Buffer.from(pFail5C), hFail5C, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    const finalAtt1_5C = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt5C_1.id } });
    const finalAtt2_5C = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt5C_2.id } });
    const finalNotif_5C = await prisma.notification.findUnique({ where: { id: notif5C.id } });

    assert(finalAtt1_5C?.status === "DELIVERED", "Test 5C: Attempt 1 remains DELIVERED");
    assert(finalAtt2_5C?.status === "FAILED", "Test 5C: Attempt 2 transitioned to FAILED");
    assert(finalNotif_5C?.emailStatus === "FAILED", "Test 5C: Notification summary reflects latest attempt FAILED");
    assert(finalNotif_5C?.link?.includes("email=failed") === true, "Test 5C: Link updated to email=failed");

    // 5D (Test 4): Late webhook from Attempt #1 must not overwrite Attempt #2
    console.log("  - 5D: Late webhook from Attempt #1 does not overwrite Attempt #2");
    const pLate5D = JSON.stringify({
      type: "email.bounced",
      data: { id: attempt5C_1.providerMessageId, bounce: { message: "Late bounce" } },
    });
    const hLate5D = generateResendWebhookSignature(pLate5D, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: `svix_${runId}_t5d_late`,
    });
    await processResendWebhook(Buffer.from(pLate5D), hLate5D, {
      webhookSecret: TEST_SECRET,
      now: new Date(TEST_TIMESTAMP * 1000),
    });

    const notifAfterLate = await prisma.notification.findUnique({ where: { id: notif5C.id } });
    assert(
      notifAfterLate?.emailProviderId === attempt5C_2.providerMessageId,
      "Test 5D: Notification providerId remains Attempt 2 (not overwritten by late Attempt 1)"
    );
    assert(
      notifAfterLate?.emailStatus === "FAILED",
      "Test 5D: Notification emailStatus remains latest attempt status (FAILED)"
    );

    // -------------------------------------------------------------------------
    // Test 6: Authenticated rate-limit rejection without database writes
    // -------------------------------------------------------------------------
    console.log("\n--- 6. Authenticated rate-limit rejection without database writes ---");
    const testIpRate = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
    await resetRateLimit(`webhook:resend:auth:${testIpRate}`);
    await resetRateLimit(`webhook:untrusted:${testIpRate}`);

    const notif6 = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Rate Limit Rejection",
        message: "Message",
        emailStatus: "SENT",
      },
    });
    const attempt6 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif6.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t6`,
        status: "SENT",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    // Saturate the authenticated rate limit for this IP up to 600 requests
    for (let i = 0; i < 600; i++) {
      await checkAuthenticatedRateLimit(testIpRate);
    }

    const payloadRateReject = JSON.stringify({
      type: "email.delivered",
      data: { id: attempt6.providerMessageId },
    });
    const rejectedSvixId = `svix_${runId}_t6_rejected`;
    const headersRateReject = generateResendWebhookSignature(payloadRateReject, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: rejectedSvixId,
    });

    const mockReqRateReject = new Request("http://localhost:3000/api/webhooks/resend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": testIpRate,
        ...headersRateReject,
      },
      body: payloadRateReject,
    });

    const resRouteRateReject = await POST(mockReqRateReject);
    assert(resRouteRateReject.status === 429, "Test 6: Route returned HTTP 429 on authenticated rate limit breach");
    const bodyRateReject = await resRouteRateReject.json();
    assert(
      bodyRateReject.error.includes("Provider delivery rate ceiling reached"),
      "Test 6: Returns provider delivery rate ceiling error message"
    );

    // Verify ZERO database writes occurred
    const eventRecordRejected = await prisma.emailWebhookEvent.findUnique({ where: { svixId: rejectedSvixId } });
    assert(eventRecordRejected === null, "Test 6: ZERO EmailWebhookEvent records written on rate limit rejection");

    const attemptAfterRateReject = await prisma.emailDeliveryAttempt.findUnique({ where: { id: attempt6.id } });
    assert(attemptAfterRateReject?.status === "SENT", "Test 6: Attempt status remains untouched (SENT)");

    // -------------------------------------------------------------------------
    // Test 7: Legitimate provider traffic exceeding 60 requests/minute where configured policy permits it
    // -------------------------------------------------------------------------
    console.log("\n--- 7. Legitimate provider traffic exceeding 60 req/min ---");
    const testIpBurst = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
    await resetRateLimit(`webhook:resend:auth:${testIpBurst}`);
    await resetRateLimit(`webhook:untrusted:${testIpBurst}`);

    let burstSuccessCount = 0;
    // Send 65 legitimate requests with valid signatures
    for (let i = 1; i <= 65; i++) {
      const p = JSON.stringify({
        type: "email.delivered",
        data: { id: `msg_${runId}_burst_${i}` },
      });
      const h = generateResendWebhookSignature(p, TEST_SECRET, {
        timestamp: TEST_TIMESTAMP,
        svixId: `svix_${runId}_burst_${i}`,
      });

      const reqBurst = new Request("http://localhost:3000/api/webhooks/resend", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-real-ip": testIpBurst,
          ...h,
        },
        body: p,
      });

      const resBurst = await POST(reqBurst);
      if (resBurst.status === 200) {
        burstSuccessCount++;
      }
    }

    assert(
      burstSuccessCount === 65,
      `Test 7: All 65 legitimate authenticated provider requests succeeded with HTTP 200 (${burstSuccessCount}/65)`
    );

    // -------------------------------------------------------------------------
    // Test 8: Correct HTTP responses after committed webhook processing
    // -------------------------------------------------------------------------
    console.log("\n--- 8. Correct HTTP responses after committed webhook processing ---");
    const notif8 = await prisma.notification.create({
      data: {
        userId: testUser.id,
        title: "Test Response Contract",
        message: "Message",
        emailStatus: "SENT",
      },
    });
    const attempt8 = await prisma.emailDeliveryAttempt.create({
      data: {
        notificationId: notif8.id,
        attemptNumber: 1,
        providerMessageId: `msg_${runId}_t8`,
        status: "SENT",
        recipientMasked: maskRecipientEmail(testUser.email),
      },
    });

    const svixId8 = `svix_${runId}_t8_committed`;
    const payload8 = JSON.stringify({
      type: "email.delivered",
      data: { id: attempt8.providerMessageId },
    });
    const headers8 = generateResendWebhookSignature(payload8, TEST_SECRET, {
      timestamp: TEST_TIMESTAMP,
      svixId: svixId8,
    });

    const req8 = new Request("http://localhost:3000/api/webhooks/resend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "198.51.100.55",
        ...headers8,
      },
      body: payload8,
    });

    const res8 = await POST(req8);
    assert(res8.status === 200, "Test 8: Committed webhook returns HTTP 200");
    const json8 = await res8.json();
    assert(json8.received === true, "Test 8: Response has received: true");
    assert(json8.duplicate === false, "Test 8: Response has duplicate: false");
    assert(json8.svixId === svixId8, "Test 8: Response contains svixId");
    assert(json8.eventType === "email.delivered", "Test 8: Response contains eventType");
    assert(json8.attemptId === attempt8.id, "Test 8: Response contains attemptId");

    // Replay duplicate
    const req8Dup = new Request("http://localhost:3000/api/webhooks/resend", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-real-ip": "198.51.100.55",
        ...headers8,
      },
      body: payload8,
    });
    const res8Dup = await POST(req8Dup);
    assert(res8Dup.status === 200, "Test 8: Replay duplicate returns HTTP 200");
    const json8Dup = await res8Dup.json();
    assert(json8Dup.received === true, "Test 8: Duplicate response has received: true");
    assert(json8Dup.duplicate === true, "Test 8: Duplicate response has duplicate: true");

  } finally {
    // Teardown test records
    try {
      if (testUser) {
        await prisma.user.delete({ where: { id: testUser.id } });
      }
      await prisma.emailWebhookEvent.deleteMany({
        where: { svixId: { startsWith: `svix_${runId}` } },
      });
    } catch {
      // Ignore cleanup error
    }
  }

  console.log("\n==============================================================================");
  console.log(`REAL POSTGRESQL CONCURRENCY BATTERY FINISHED: ${passedTests} PASSED / ${failedTests} FAILED`);
  console.log("==============================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error("Real PostgreSQL test suite fatal error:", err);
  process.exit(1);
});
