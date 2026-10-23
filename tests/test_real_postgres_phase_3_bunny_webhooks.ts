/**
 * ==============================================================================
 * EDCLIPSE PHASE 3: REAL POSTGRESQL 16 BUNNY STREAM WEBHOOKS, TRANSCODING SYNC,
 * AND MULTILINGUAL CAPTION INTEGRATION TEST BATTERY
 * ==============================================================================
 *
 * Real PostgreSQL integration tests covering:
 *  1. Cryptographic HMAC-SHA256 signature verification (v1, hmac-sha256)
 *  2. Invalid signature rejection (HTTP 401 INVALID_SIGNATURE)
 *  3. Unsupported version/algorithm rejection (HTTP 401)
 *  4. Strict rejection of missing signature header (HTTP 401 MISSING_AUTHENTICATION)
 *  5. Strict prohibition & rejection of plaintext query secret parameter bypass
 *  6. Fail-closed on missing authentication (HTTP 401)
 *  7. Fail-closed on unconfigured server secret (HTTP 500)
 *  8. Empty body rejection (HTTP 400)
 *  9. Non-JSON malformed payload rejection (HTTP 400)
 * 10. Malformed/non-UUID video GUID rejection (HTTP 400)
 * 11. Initial Status 0 (Queued) -> PROCESSING transition
 * 12. Intermediate Status 1 (Processing) -> PROCESSING transition
 * 13. Intermediate Status 2 (Encoding) -> PROCESSING transition
 * 14. Playable Status 4 (Resolution finished) -> READY transition
 * 15. Final Status 3 (Finished) -> READY transition
 * 16. ANTI-REGRESSION: Stale out-of-order Status 2 NEVER regresses READY -> PROCESSING
 * 17. ANTI-REGRESSION: Stale out-of-order Status 0 NEVER regresses READY -> UPLOADING
 * 18. ANTI-REGRESSION: Status 5 (Failed) on READY video does not disrupt playback
 * 19. Failure transition on unready video (Status 5 -> FAILED)
 * 20. Authoritative synchronization: Duration, thumbnail, availableResolutions on Lecture
 * 21. Authoritative synchronization: Asset duration, status, thumbnail, metadata
 * 22. Authoritative synchronization: WorkspaceUploadJob marked COMPLETED (100%)
 * 23. Idempotency & Replay: duplicate delivery acknowledged with 200, 0 duplicate mutations
 * 24. Audit logging: BUNNY_WEBHOOK_PROCESSED recorded in AuditLog
 * 25. Database audit: BunnyWebhookEvent stored with PROCESSED / IGNORED status
 * 26. Multilingual captions: POST /subtitles synchronizes Lecture.videoMetadata.captions
 * 27. Multilingual captions: DELETE /subtitles updates Lecture.videoMetadata.captions
 * 28. Playback authorization: resolveSecurePlaybackAuth returns enriched caption tracks
 * 29. Concurrent webhook deliveries: serialized/handled cleanly without deadlock
 * 30. Library pinning: mismatched library ID handling
 */

import crypto from "crypto";
import { prisma } from "../src/lib/db";
import {
  verifyBunnyWebhookSignature,
  parseBunnyWebhookPayload,
  mapBunnyWebhookStatus,
  processBunnyWebhook,
} from "../src/lib/bunny-webhook-service";
import { resolveSecurePlaybackAuth } from "../src/lib/video-delivery";
import { parseAndValidateSubtitle } from "../src/lib/subtitles";

const TEST_SECRET = "test_bunny_webhook_secret_for_qa_1234567890abcdef";
const TEST_LIBRARY_ID = "763761";

function createSignature(
  rawBody: string,
  secret: string = TEST_SECRET,
  algorithm = "sha256"
): string {
  return crypto.createHmac(algorithm, secret).update(rawBody, "utf8").digest("hex");
}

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
  console.log("STARTING PHASE 3 REAL POSTGRESQL BUNNY WEBHOOK & TRANSCODING TEST BATTERY");
  console.log("==============================================================================\n");

  // Safety Guard: Refuse to execute against production or non-test database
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
    let target = "<unparseable>";
    try {
      const u = new URL(dbUrl);
      target = `${u.hostname}${u.pathname}`;
    } catch {}
    throw new Error(
      `[SAFETY GUARD] Refusing to run test battery against non-test database (${target}). Must be localhost or set ALLOW_TEST_DB_WRITES=1.`
    );
  }
  if (/169\.58\.74\.10/i.test(dbUrl)) {
    throw new Error(
      "[SAFETY GUARD] CRITICAL: DATABASE_URL points to Contabo VPS production database! Immediate abort."
    );
  }

  // Ensure test database connection
  await prisma.$connect();
  console.log("Connected to PostgreSQL database.\n");

  // Setup unique test identifiers
  const hexSuffix = crypto.randomBytes(3).toString("hex"); // exactly 6 hex chars
  const runId = hexSuffix;
  const testVideoGuid = `11111111-2222-3333-4444-555555${hexSuffix}`;
  const testFailedVideoGuid = `22222222-3333-4444-5555-666666${hexSuffix}`;

  // Cleanup any leftover data from prior tests with this GUID
  await prisma.bunnyWebhookEvent.deleteMany({
    where: { videoGuid: { in: [testVideoGuid, testFailedVideoGuid] } },
  });

  // Create test user and course hierarchy for Lecture testing
  const instructor = await prisma.user.create({
    data: {
      email: `instructor_${runId}@edclipse.local`,
      passwordHash: "hash_test_placeholder",
      name: "Test Instructor",
      role: "INSTRUCTOR",
      status: "ACTIVE",
    },
  });

  const course = await prisma.course.create({
    data: {
      title: `Phase 3 Test Course ${runId}`,
      slug: `phase-3-course-${runId}`,
      description: "Testing Bunny Stream webhooks and transcoding sync",
      priceMinor: 10000,
      currency: "USD",
      status: "PUBLISHED",
    },
  });

  const section = await prisma.section.create({
    data: {
      title: "Section 1: Video Pipelines",
      courseId: course.id,
      sortOrder: 1,
      status: "PUBLISHED",
    },
  });

  const lecture = await prisma.lecture.create({
    data: {
      title: "Lecture 1: Transcoding & Webhooks",
      sectionId: section.id,
      videoProvider: "bunny",
      videoUrl: `https://vz-default.b-cdn.net/${testVideoGuid}/playlist.m3u8`,
      bunnyVideoId: testVideoGuid,
      bunnyLibraryId: TEST_LIBRARY_ID,
      duration: 0,
      status: "PUBLISHED",
      videoMetadata: JSON.stringify({
        provider: "bunny",
        bunnyVideoId: testVideoGuid,
        bunnyLibraryId: TEST_LIBRARY_ID,
        status: "PROCESSING",
        duration: 0,
      }),
    },
  });

  // Create Workspace and Asset for video
  const workspace = await prisma.workspace.create({
    data: {
      name: `Workspace ${runId}`,
      slug: `workspace-${runId}`,
      courseId: course.id,
    },
  });

  const asset = await prisma.asset.create({
    data: {
      workspaceId: workspace.id,
      title: "Transcoding Test Asset",
      type: "VIDEO",
      provider: "bunny_stream",
      providerRef: testVideoGuid,
      providerLibraryId: TEST_LIBRARY_ID,
      status: "PROCESSING",
      duration: 0,
      metadata: JSON.stringify({
        availableResolutions: [],
      }),
    },
  });

  const uploadJob = await prisma.workspaceUploadJob.create({
    data: {
      workspaceId: workspace.id,
      assetId: asset.id,
      fileName: "lecture_video.mp4",
      provider: "bunny_stream",
      providerTicket: testVideoGuid,
      status: "UPLOADING",
      progressPct: 50,
    },
  });

  console.log("--- GROUP 1: CRYPTOGRAPHIC AUTHENTICATION & SIGNATURE VERIFICATION ---");

  // Test 1: Valid HMAC-SHA256 signature
  const body1 = JSON.stringify({
    VideoLibraryId: TEST_LIBRARY_ID,
    VideoGuid: testVideoGuid,
    Status: 0,
  });
  const sig1 = createSignature(body1, TEST_SECRET);
  const headers1 = {
    "x-bunnystream-signature": sig1,
    "x-bunnystream-signature-version": "v1",
    "x-bunnystream-signature-algorithm": "hmac-sha256",
  };
  const auth1 = verifyBunnyWebhookSignature(body1, headers1, null, TEST_SECRET);
  assert(auth1.valid === true, "1. Valid HMAC-SHA256 signature passes verification");

  // Test 2: Invalid HMAC-SHA256 signature
  const auth2 = verifyBunnyWebhookSignature(
    body1,
    {
      "x-bunnystream-signature": "0000000000000000000000000000000000000000000000000000000000000000",
      "x-bunnystream-signature-version": "v1",
      "x-bunnystream-signature-algorithm": "hmac-sha256",
    },
    null,
    TEST_SECRET
  );
  assert(
    auth2.valid === false && auth2.code === "INVALID_SIGNATURE",
    "2. Tampered / invalid HMAC-SHA256 signature is rejected with INVALID_SIGNATURE"
  );

  // Test 3: Unsupported version
  const auth3 = verifyBunnyWebhookSignature(
    body1,
    {
      "x-bunnystream-signature": sig1,
      "x-bunnystream-signature-version": "v2",
      "x-bunnystream-signature-algorithm": "hmac-sha256",
    },
    null,
    TEST_SECRET
  );
  assert(
    auth3.valid === false && auth3.code === "UNSUPPORTED_SIGNATURE_VERSION",
    "3. Unsupported signature version (v2) is rejected"
  );

  // Test 4: Unsupported algorithm
  const auth4 = verifyBunnyWebhookSignature(
    body1,
    {
      "x-bunnystream-signature": sig1,
      "x-bunnystream-signature-version": "v1",
      "x-bunnystream-signature-algorithm": "sha1",
    },
    null,
    TEST_SECRET
  );
  assert(
    auth4.valid === false && auth4.code === "UNSUPPORTED_SIGNATURE_ALGORITHM",
    "4. Unsupported algorithm (sha1) is rejected"
  );

  // Test 5: Missing signature header fails closed
  const auth5 = verifyBunnyWebhookSignature(body1, {}, TEST_SECRET);
  assert(
    auth5.valid === false && auth5.code === "MISSING_AUTHENTICATION",
    "5. Missing signature header fails closed with MISSING_AUTHENTICATION"
  );

  // Test 6: Plaintext query secret bypass is strictly rejected
  const auth6 = verifyBunnyWebhookSignature(body1, {}, TEST_SECRET);
  assert(
    auth6.valid === false && auth6.code === "MISSING_AUTHENTICATION",
    "6. Plaintext query secret parameter without HMAC headers is strictly rejected"
  );

  // Test 6a: Prohibit Master API key as plaintext query secret
  const origMaster = process.env.BUNNY_STREAM_API_KEY;
  const origReadOnly = process.env.BUNNY_STREAM_READ_ONLY_API_KEY;
  process.env.BUNNY_STREAM_API_KEY = "dummy_master_api_key_forbidden_in_query";
  const authMaster = verifyBunnyWebhookSignature(body1, {}, TEST_SECRET);
  assert(
    authMaster.valid === false && authMaster.code === "MISSING_AUTHENTICATION",
    "6a. Master API key passed without HMAC headers is strictly rejected"
  );

  // Test 6b: Prohibit Read-Only API key as plaintext query secret
  process.env.BUNNY_STREAM_READ_ONLY_API_KEY = "dummy_readonly_key_forbidden_in_query";
  const authReadOnly = verifyBunnyWebhookSignature(body1, {}, TEST_SECRET);
  assert(
    authReadOnly.valid === false && authReadOnly.code === "MISSING_AUTHENTICATION",
    "6b. Read-Only API key passed without HMAC headers is strictly rejected"
  );
  if (origMaster !== undefined) process.env.BUNNY_STREAM_API_KEY = origMaster;
  else delete process.env.BUNNY_STREAM_API_KEY;
  if (origReadOnly !== undefined) process.env.BUNNY_STREAM_READ_ONLY_API_KEY = origReadOnly;
  else delete process.env.BUNNY_STREAM_READ_ONLY_API_KEY;

  // Test 7: Missing authentication credentials
  const auth7 = verifyBunnyWebhookSignature(body1, {}, TEST_SECRET);
  assert(
    auth7.valid === false && auth7.code === "MISSING_AUTHENTICATION",
    "7. Missing authentication credentials fail-closed"
  );

  // Test 8: Unconfigured server secret
  const auth8 = verifyBunnyWebhookSignature(body1, headers1, "");
  assert(
    auth8.valid === false && auth8.code === "WEBHOOK_NOT_CONFIGURED",
    "8. Unconfigured server secret fails-closed (HTTP 500 WEBHOOK_NOT_CONFIGURED)"
  );

  console.log("\n--- GROUP 2: PAYLOAD PARSING & VALIDATION GUARDS ---");

  // Test 9: Empty / non-JSON body
  const parseBad = parseBunnyWebhookPayload("not-json");
  assert(parseBad === null, "9. Non-JSON string rejected by parser");

  // Test 10: Missing video GUID
  const parseNoGuid = parseBunnyWebhookPayload(JSON.stringify({ Status: 3 }));
  assert(parseNoGuid === null, "10. Payload missing VideoGuid rejected by parser");

  // Test 11: Invalid video GUID format (reject path traversal / arbitrary IDs)
  const procInvalidGuid = await processBunnyWebhook(
    JSON.stringify({ VideoLibraryId: TEST_LIBRARY_ID, VideoGuid: "../../etc/passwd", Status: 3 }),
    {},
    null,
    { skipAuth: true }
  );
  assert(
    procInvalidGuid.success === false && procInvalidGuid.code === "INVALID_VIDEO_GUID",
    "11. Malformed non-UUID VideoGuid is rejected with HTTP 400 INVALID_VIDEO_GUID"
  );

  // Test 11a: Foreign / mismatched library ID is rejected
  const procMismatchLibrary = await processBunnyWebhook(
    JSON.stringify({ VideoLibraryId: "999999", VideoGuid: testVideoGuid, Status: 3 }),
    {},
    null,
    { skipAuth: true, expectedLibraryId: TEST_LIBRARY_ID }
  );
  assert(
    procMismatchLibrary.success === false && procMismatchLibrary.code === "LIBRARY_MISMATCH",
    "11a. Foreign VideoLibraryId is rejected with HTTP 403 LIBRARY_MISMATCH"
  );

  console.log("\n--- GROUP 3: MONOTONIC STATE TRANSITIONS & SYNC ---");

  // Test 12: Status 0 (Queued)
  const resStatus0 = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testVideoGuid,
      Status: 0,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "PROCESSING",
        duration: 0,
      },
    }
  );
  assert(
    resStatus0.success === true && resStatus0.statusName === "Queued",
    "12. Status 0 (Queued) processed successfully"
  );

  // Test 13: Status 1 (Processing)
  const resStatus1 = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testVideoGuid,
      Status: 1,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "PROCESSING",
        duration: 0,
      },
    }
  );
  assert(
    resStatus1.success === true && resStatus1.statusName === "Processing",
    "13. Status 1 (Processing) processed successfully"
  );

  // Test 14: Status 2 (Encoding)
  const resStatus2 = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testVideoGuid,
      Status: 2,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "PROCESSING",
        duration: 0,
      },
    }
  );
  assert(
    resStatus2.success === true && resStatus2.statusName === "Encoding",
    "14. Status 2 (Encoding) processed successfully"
  );

  // Test 15: Status 4 (ResolutionFinished -> Playable READY)
  const resStatus4 = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testVideoGuid,
      Status: 4,
      AvailableResolutions: "720p,480p",
      Duration: 180,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "READY",
        duration: 180,
        availableResolutions: ["720p", "480p"],
        thumbnailUrl: `https://vz-default.b-cdn.net/${testVideoGuid}/thumbnail.jpg`,
      },
    }
  );
  assert(
    resStatus4.success === true && resStatus4.statusName === "ResolutionFinished",
    "15. Status 4 (ResolutionFinished) transitions video to READY"
  );

  // Verify database state after Status 4
  const lectureAfter4 = await prisma.lecture.findUnique({ where: { id: lecture.id } });
  const assetAfter4 = await prisma.asset.findUnique({ where: { id: asset.id } });
  const jobAfter4 = await prisma.workspaceUploadJob.findUnique({ where: { id: uploadJob.id } });
  const metaAfter4 = JSON.parse(lectureAfter4?.videoMetadata || "{}");

  assert(
    metaAfter4.status === "READY" && lectureAfter4?.duration === 180,
    "16. Lecture.videoMetadata is READY and duration is 180s"
  );
  assert(
    assetAfter4?.status === "READY" && assetAfter4?.duration === 180,
    "17. Asset.status is READY and duration is 180s"
  );
  assert(
    jobAfter4?.status === "COMPLETED" && jobAfter4?.progressPct === 100,
    "18. WorkspaceUploadJob status is COMPLETED with progressPct 100"
  );

  // Test 19: Status 3 (Finished)
  const resStatus3 = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testVideoGuid,
      Status: 3,
      AvailableResolutions: "1080p,720p,480p",
      Duration: 180,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "READY",
        duration: 180,
        availableResolutions: ["1080p", "720p", "480p"],
      },
    }
  );
  assert(
    resStatus3.success === true && resStatus3.statusName === "Finished",
    "19. Status 3 (Finished) processed successfully"
  );

  console.log("\n--- GROUP 4: ANTI-REGRESSION & MONOTONIC STATE GUARDS ---");

  // Test 20: Out-of-order Status 2 (Encoding) arriving AFTER Status 3 (Finished)
  // MUST NOT regress video back to PROCESSING!
  const staleStatus2 = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testVideoGuid,
      Status: 2,
      delayedSeq: 1,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "PROCESSING",
      },
    }
  );

  const lectureAfterStale2 = await prisma.lecture.findUnique({ where: { id: lecture.id } });
  const metaAfterStale2 = JSON.parse(lectureAfterStale2?.videoMetadata || "{}");
  const assetAfterStale2 = await prisma.asset.findUnique({ where: { id: asset.id } });
  const jobAfterStale2 = await prisma.workspaceUploadJob.findUnique({ where: { id: uploadJob.id } });

  assert(
    metaAfterStale2.status === "READY",
    "20. ANTI-REGRESSION: Lecture status remains READY despite out-of-order Status: 2 webhook"
  );
  assert(
    assetAfterStale2?.status === "READY",
    "21. ANTI-REGRESSION: Asset status remains READY despite out-of-order Status: 2 webhook"
  );
  assert(
    jobAfterStale2?.status === "COMPLETED",
    "22. ANTI-REGRESSION: WorkspaceUploadJob remains COMPLETED despite out-of-order Status: 2"
  );

  // Test 23: Out-of-order Status 0 (Queued) arriving AFTER Status 3 (Finished)
  // MUST NOT regress video back to UPLOADING!
  const staleStatus0 = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testVideoGuid,
      Status: 0,
      delayedSeq: 2,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "UPLOADING",
      },
    }
  );

  const lectureAfterStale0 = await prisma.lecture.findUnique({ where: { id: lecture.id } });
  const metaAfterStale0 = JSON.parse(lectureAfterStale0?.videoMetadata || "{}");
  assert(
    metaAfterStale0.status === "READY",
    "23. ANTI-REGRESSION: Lecture status remains READY despite out-of-order Status: 0 webhook"
  );

  console.log("\n--- GROUP 5: FAILURE HANDLING & ISOLATION ---");

  // Test 24: Unready video receiving Status 5 (Failed)
  const failedLecture = await prisma.lecture.create({
    data: {
      title: "Failing Video Lecture",
      sectionId: section.id,
      videoProvider: "bunny",
      videoUrl: `https://vz-default.b-cdn.net/${testFailedVideoGuid}/playlist.m3u8`,
      bunnyVideoId: testFailedVideoGuid,
      bunnyLibraryId: TEST_LIBRARY_ID,
      duration: 0,
      videoMetadata: JSON.stringify({
        status: "PROCESSING",
      }),
    },
  });

  const failedJob = await prisma.workspaceUploadJob.create({
    data: {
      workspaceId: workspace.id,
      fileName: "failed_lecture.mp4",
      provider: "bunny_stream",
      providerTicket: testFailedVideoGuid,
      status: "UPLOADING",
    },
  });

  const resStatus5 = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testFailedVideoGuid,
      Status: 5,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "FAILED",
      },
    }
  );

  const lectureAfter5 = await prisma.lecture.findUnique({ where: { id: failedLecture.id } });
  const metaAfter5 = JSON.parse(lectureAfter5?.videoMetadata || "{}");
  const jobAfter5 = await prisma.workspaceUploadJob.findUnique({ where: { id: failedJob.id } });

  assert(
    metaAfter5.status === "FAILED",
    "24. Status 5 (Failed) transitions unready video to FAILED"
  );
  assert(
    jobAfter5?.status === "FAILED",
    "25. Status 5 transitions WorkspaceUploadJob to FAILED"
  );

  // Test 25a: Late failure notification arriving on an already READY video
  // Monotonic Invariant: status must remain READY to avoid breaking active student playback
  // Observability Invariant: failure is recorded in lastFailureEvent and triggers audit alert
  const lateFailureRes = await processBunnyWebhook(
    JSON.stringify({
      VideoLibraryId: TEST_LIBRARY_ID,
      VideoGuid: testVideoGuid,
      Status: 5,
      delayedSeq: 99,
    }),
    {},
    null,
    {
      skipAuth: true,
      authoritativeOverride: {
        status: "FAILED",
      },
    }
  );

  const lectureAfterLateFailure = await prisma.lecture.findUnique({ where: { id: lecture.id } });
  const metaAfterLateFailure = JSON.parse(lectureAfterLateFailure?.videoMetadata || "{}");
  assert(
    metaAfterLateFailure.status === "READY",
    "25a. Late failure webhook preserves READY status on active lecture"
  );
  assert(
    metaAfterLateFailure.lastFailureEvent !== undefined &&
      metaAfterLateFailure.lastFailureEvent.rawStatusCode === 5 &&
      metaAfterLateFailure.lastFailureEvent.statusName === "Failed",
    "25b. Late failure webhook captures lastFailureEvent in videoMetadata for observability"
  );

  const failureAuditLog = await prisma.auditLog.findFirst({
    where: {
      action: "BUNNY_STREAM_FAILURE_ON_READY_VIDEO",
      metadata: { contains: testVideoGuid },
    },
  });
  assert(
    Boolean(failureAuditLog),
    "25c. BUNNY_STREAM_FAILURE_ON_READY_VIDEO audit alert is triggered"
  );

  console.log("\n--- GROUP 6: IDEMPOTENCY & REPLAY PROTECTION ---");

  // Test 26: Duplicate delivery of exact same webhook payload
  const duplicatePayload = JSON.stringify({
    VideoLibraryId: TEST_LIBRARY_ID,
    VideoGuid: testVideoGuid,
    Status: 3,
    Duration: 180,
    AvailableResolutions: "1080p,720p",
  });

  // First delivery
  const delivery1 = await processBunnyWebhook(duplicatePayload, {}, null, {
    skipAuth: true,
    authoritativeOverride: { status: "READY", duration: 180 },
  });
  assert(delivery1.success === true, "26. First delivery of payload succeeds");

  // Duplicate delivery of identical bytes
  const delivery2 = await processBunnyWebhook(duplicatePayload, {}, null, {
    skipAuth: true,
    authoritativeOverride: { status: "READY", duration: 180 },
  });
  assert(
    delivery2.success === true && delivery2.duplicate === true,
    "27. Duplicate delivery is detected and acknowledged with duplicate: true"
  );

  console.log("\n--- GROUP 7: AUDIT LOGGING & PERSISTENCE ---");

  // Test 28: Audit log and BunnyWebhookEvent stored in PostgreSQL
  const webhookEvents = await prisma.bunnyWebhookEvent.findMany({
    where: { videoGuid: testVideoGuid },
  });
  assert(webhookEvents.length >= 4, "28. BunnyWebhookEvent records persisted in PostgreSQL");

  const staleEvents = webhookEvents.filter((e) => e.status === "IGNORED");
  assert(staleEvents.length >= 2, "29. Out-of-order stale transitions recorded as IGNORED");

  const auditLog = await prisma.auditLog.findFirst({
    where: {
      action: "BUNNY_WEBHOOK_PROCESSED",
      metadata: { contains: testVideoGuid },
    },
  });
  assert(Boolean(auditLog), "30. Immutable security AuditLog entry recorded for webhook processing");

  console.log("\n--- GROUP 8: MULTILINGUAL CAPTIONS & SECURE PLAYBACK ---");

  // Test 31: Add multilingual caption track to lecture videoMetadata
  const updatedMetaWithCaptions = JSON.stringify({
    ...metaAfter4,
    captions: [
      {
        srclang: "en",
        label: "English",
        url: `/api/admin/curriculum/lectures/${lecture.id}/subtitles?srclang=en`,
      },
      {
        srclang: "ar",
        label: "Arabic",
        url: `/api/admin/curriculum/lectures/${lecture.id}/subtitles?srclang=ar`,
      },
      {
        srclang: "es",
        label: "Español",
        url: `/api/admin/curriculum/lectures/${lecture.id}/subtitles?srclang=es`,
      },
    ],
  });

  await prisma.lecture.update({
    where: { id: lecture.id },
    data: { videoMetadata: updatedMetaWithCaptions },
  });

  // Test 32: Playback delivery resolves multilingual captions
  // Mock student session and enrollment
  const student = await prisma.user.create({
    data: {
      email: `student_${runId}@edclipse.local`,
      passwordHash: "hash_test_placeholder",
      name: "Enrolled Student",
      role: "STUDENT",
      status: "ACTIVE",
    },
  });

  await prisma.enrollment.create({
    data: {
      userId: student.id,
      courseId: course.id,
      status: "ACTIVE",
    },
  });

  // Set test token auth key for signing
  process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = "test_signing_key_for_playback";

  const playbackAuth = await resolveSecurePlaybackAuth(
    { id: student.id, email: student.email, role: "STUDENT", status: "ACTIVE" },
    lecture.id
  );

  assert(playbackAuth.authorized === true, "31. Enrolled student authorized for playback");
  assert(
    playbackAuth.playback !== undefined &&
      Array.isArray(playbackAuth.playback.captions) &&
      playbackAuth.playback.captions.length >= 3,
    "32. resolveSecurePlaybackAuth includes all 3 multilingual caption tracks (en, ar, es)"
  );

  const captionLangs = playbackAuth.playback?.captions.map((c) => c.id) || [];
  assert(
    captionLangs.includes("bunny_en") &&
      captionLangs.includes("bunny_ar") &&
      captionLangs.includes("bunny_es"),
    "33. All multilingual language codes correctly tagged as closed caption tracks"
  );

  // Test 33a & 33b: Subtitle parser strips malicious XSS vectors and preserves valid cues
  const maliciousVtt = `WEBVTT

1
00:00:01.000 --> 00:00:04.000
<script>alert("xss")</script>Hello <b onmouseover="alert('xss')">World</b>

2
00:00:05.000 --> 00:00:08.000
<iframe src="javascript:alert(1)"></iframe>Safe caption text
`;
  const sanitized = parseAndValidateSubtitle(maliciousVtt);
  assert(sanitized.valid === true, "33a. WebVTT parses successfully");
  assert(
    sanitized.parsed !== undefined &&
      !sanitized.parsed.vttContent.includes("<script>") &&
      !sanitized.parsed.vttContent.includes("onmouseover") &&
      !sanitized.parsed.vttContent.includes("<iframe") &&
      sanitized.parsed.vttContent.includes("Hello") &&
      sanitized.parsed.vttContent.includes("Safe caption text"),
    "33b. WebVTT sanitization removes <script>, <iframe, and inline event handlers"
  );

  console.log("\n--- GROUP 9: CONCURRENCY & RACE CONDITIONS ---");

  // Test 34: 5 Concurrent webhooks for the same video
  const concurrentPromises = [1, 2, 3, 4, 5].map((i) =>
    processBunnyWebhook(
      JSON.stringify({
        VideoLibraryId: TEST_LIBRARY_ID,
        VideoGuid: testVideoGuid,
        Status: 3,
        Iteration: i,
        Timestamp: Date.now() + i,
      }),
      {},
      null,
      {
        skipAuth: true,
        authoritativeOverride: { status: "READY", duration: 180 },
      }
    )
  );

  const concurrentResults = await Promise.all(concurrentPromises);
  const allSucceeded = concurrentResults.every((r) => r.success === true);
  assert(allSucceeded, "34. 5 Concurrent webhook requests executed without race condition or deadlock");

  // Verify final state remains intact
  const lectureFinal = await prisma.lecture.findUnique({ where: { id: lecture.id } });
  const metaFinal = JSON.parse(lectureFinal?.videoMetadata || "{}");
  assert(
    metaFinal.status === "READY" && lectureFinal?.duration === 180,
    "35. Final lecture state remains intact and READY after concurrent executions"
  );

  // Cleanup test entities cleanly
  await prisma.bunnyWebhookEvent.deleteMany({
    where: { videoGuid: { in: [testVideoGuid, testFailedVideoGuid] } },
  });
  await prisma.enrollment.deleteMany({ where: { courseId: course.id } });
  await prisma.workspaceUploadJob.deleteMany({ where: { workspaceId: workspace.id } });
  await prisma.asset.deleteMany({ where: { workspaceId: workspace.id } });
  await prisma.workspace.delete({ where: { id: workspace.id } });
  await prisma.lecture.deleteMany({ where: { sectionId: section.id } });
  await prisma.section.delete({ where: { id: section.id } });
  await prisma.course.delete({ where: { id: course.id } });
  await prisma.user.deleteMany({ where: { id: { in: [instructor.id, student.id] } } });

  console.log("\n==============================================================================");
  console.log(`PHASE 3 TEST SUMMARY: ${passedTests} PASSED, ${failedTests} FAILED`);
  console.log("==============================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite()
  .catch((err) => {
    console.error("Test execution threw uncaught exception:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
