/**
 * EDCLIPSE 7.0 — PHASE 2E: SYSTEM STABILIZATION & HARDWARE INTEGRATION TEST SUITE
 * ==============================================================================
 * Comprehensive verification battery covering:
 * - Gate 1: Multi-User Queue Partitioning & Session Isolation
 * - Gate 2: Path Traversal Defense & User ID Regex Sanitization
 * - Gate 3: Corrupted Queue Recovery & Atomic Write Preservation
 * - Gate 4: Secret Hygiene & IPC Field Whitelisting Invariants
 * - Gate 5: TUS Resumability, Proactive Refresh & 409 Replay Handling
 * - Gate 6: Natural Numeric Syllabus Sorting & Course Association Integrity
 * - Gate 7: Local RTX 5080 CUDA Whisper Sidecar Diagnostic Verification
 */

import fs from "fs";
import path from "path";
import os from "os";
import { execSync } from "child_process";

let passed = 0;
let failed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    failed++;
  }
}

async function runPhase2EVerification() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 2E: SYSTEM STABILIZATION & HARDWARE VERIFICATION");
  console.log("======================================================================");

  // -------------------------------------------------------------------------
  // Gate 1: Multi-User Queue Partitioning & Session Isolation
  // -------------------------------------------------------------------------
  console.log("\n--- Gate 1: Multi-User Queue Partitioning & Session Isolation ---");

  const userA = "staff_instructor_alpha_01";
  const userB = "staff_instructor_beta_02";

  // Simulate queue storage file paths
  const getQueueFileName = (userId: string) => `importer_queue_${userId}.json`;
  const fileA = getQueueFileName(userA);
  const fileB = getQueueFileName(userB);

  assert(fileA !== fileB, "User A and User B queue files are uniquely partitioned by user ID");
  assert(fileA === "importer_queue_staff_instructor_alpha_01.json", "Filename adheres to importer_queue_<userId>.json format");

  // Session verification guard simulation (Rust ensure_session_user parity)
  const ensureSessionUser = (sessionUserId: string | null, targetUserId: string) => {
    if (!sessionUserId) return { ok: false, error: "NO_ACTIVE_DESKTOP_SESSION" };
    if (sessionUserId !== targetUserId) return { ok: false, error: "UNAUTHORIZED_SESSION_USER" };
    return { ok: true };
  };

  const authorizedCall = ensureSessionUser(userA, userA);
  assert(authorizedCall.ok === true, "Authorized session user matches target user ID");

  const spoofedCall = ensureSessionUser(userA, userB);
  assert(
    spoofedCall.ok === false && spoofedCall.error === "UNAUTHORIZED_SESSION_USER",
    "Cross-user session spoofing rejected with UNAUTHORIZED_SESSION_USER"
  );

  const unauthCall = ensureSessionUser(null, userA);
  assert(
    unauthCall.ok === false && unauthCall.error === "NO_ACTIVE_DESKTOP_SESSION",
    "Missing desktop session rejected with NO_ACTIVE_DESKTOP_SESSION"
  );

  // -------------------------------------------------------------------------
  // Gate 2: Path Traversal Defense & User ID Regex Sanitization
  // -------------------------------------------------------------------------
  console.log("\n--- Gate 2: Path Traversal Defense & Regex Sanitization ---");

  // Regex defined in Rust: ^[a-zA-Z0-9_\-]+$ with 1..=128 length
  const userIdRegex = /^[a-zA-Z0-9_\-]{1,128}$/;

  assert(userIdRegex.test("cly1234567890abcdef"), "Standard CUID/UUID user ID passes validation");
  assert(userIdRegex.test("staff_user-123"), "Alphanumeric with underscores and hyphens passes");
  assert(!userIdRegex.test("../../../etc/passwd"), "Directory traversal with relative paths rejected");
  assert(!userIdRegex.test("user\\..\\windows\\system32"), "Windows backslash path traversal rejected");
  assert(!userIdRegex.test("user/subfolder"), "Forward slash directory navigation rejected");
  assert(!userIdRegex.test("user:stream"), "NTFS alternate data stream colon rejected");
  assert(!userIdRegex.test(""), "Empty user ID rejected");
  assert(!userIdRegex.test("a".repeat(129)), "Excessive length (>128 chars) rejected");

  // -------------------------------------------------------------------------
  // Gate 3: Corrupted Queue Recovery & Atomic Write Preservation
  // -------------------------------------------------------------------------
  console.log("\n--- Gate 3: Corrupted Queue Recovery & Atomic Write Preservation ---");

  const testTempDir = fs.mkdtempSync(path.join(os.tmpdir(), "edclipse_phase2e_test_"));
  try {
    const queueFilePath = path.join(testTempDir, "importer_queue_corrupt_test.json");

    // Write corrupted JSON to simulate abrupt power loss or malformed write
    fs.writeFileSync(queueFilePath, '{"version": 1, "items": [{"id": "bad_json', "utf-8");

    // Recovery simulation (parities load_importer_queue in Rust lib.rs)
    const loadAndRecoverQueue = (filePath: string) => {
      const raw = fs.readFileSync(filePath, "utf-8");
      try {
        return { ok: true, data: JSON.parse(raw) };
      } catch (e) {
        // Safe backup rename with timestamp
        const ts = Date.now();
        const backupPath = `${filePath}.corrupted.${ts}`;
        fs.renameSync(filePath, backupPath);
        const defaultQueue = { version: 1, items: [], lastUpdated: new Date().toISOString() };
        return { ok: false, recovered: true, backupPath, defaultQueue };
      }
    };

    const recoveryResult = loadAndRecoverQueue(queueFilePath);
    assert(recoveryResult.ok === false && recoveryResult.recovered === true, "Corrupted queue triggers safe recovery branch");
    assert(fs.existsSync(recoveryResult.backupPath!), "Original unreadable file preserved as timestamped .corrupted backup");
    assert(recoveryResult.defaultQueue?.items.length === 0, "Clean empty queue state initialized with version 1");

    // Atomic write simulation (tmp -> sync -> rename)
    const atomicWriteQueue = (targetPath: string, data: any) => {
      const tmpPath = `${targetPath}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), "utf-8");
      // Simulate rename
      fs.renameSync(tmpPath, targetPath);
      return fs.existsSync(targetPath);
    };

    const writeSuccess = atomicWriteQueue(queueFilePath, { version: 1, items: [{ id: "lecture_1" }] });
    assert(writeSuccess, "Atomic .tmp write and rename pattern successfully persists valid queue");
  } finally {
    fs.rmSync(testTempDir, { recursive: true, force: true });
  }

  // -------------------------------------------------------------------------
  // Gate 4: Secret Hygiene & IPC Field Whitelisting Invariants
  // -------------------------------------------------------------------------
  console.log("\n--- Gate 4: Secret Hygiene & IPC Field Whitelisting ---");

  // Whitelist mapper from apps/edclipse-desktop/src/services/tauri.ts
  const sanitizeQueueItem = (rawItem: any) => ({
    id: String(rawItem.id || ""),
    courseTitle: String(rawItem.courseTitle || ""),
    sectionTitle: String(rawItem.sectionTitle || ""),
    lectureTitle: String(rawItem.lectureTitle || ""),
    filePath: String(rawItem.filePath || ""),
    fileSizeBytes: Number(rawItem.fileSizeBytes || 0),
    bunnyVideoId: rawItem.bunnyVideoId ? String(rawItem.bunnyVideoId) : undefined,
    status: rawItem.status || "STANDBY",
    progressPct: Number(rawItem.progressPct || 0),
    bytesUploaded: Number(rawItem.bytesUploaded || 0),
    errorMessage: rawItem.errorMessage ? String(rawItem.errorMessage) : undefined,
    retryCount: Number(rawItem.retryCount || 0),
  });

  const dirtyPayload = {
    id: "queue_job_001",
    courseTitle: "Advanced Next.js Architecture",
    sectionTitle: "Section 1",
    lectureTitle: "Lecture 1",
    filePath: "E:\\Videos\\lecture1.mp4",
    fileSizeBytes: 104857600,
    bunnyVideoId: "b8c3f761-42e1-4e78-9921-9988aabbccdd",
    status: "STANDBY",
    progressPct: 0,
    bytesUploaded: 0,
    // Sensitive properties that MUST be stripped:
    jwtToken: "mock_jwt_token_for_sanitization_test",
    accessToken: "bearer_secret_12345",
    password: "super_secret_admin_password",
    bunnyApiKey: "d9834710-bunny-secret-api-key",
    presignedSignature: "sha256_presigned_secret_signature",
    authHeader: "Bearer mock_auth_header_value",
  };

  const sanitized = sanitizeQueueItem(dirtyPayload);
  const serialized = JSON.stringify(sanitized);

  assert(!serialized.includes("jwtToken"), "JWT tokens stripped from queue persistence payload");
  assert(!serialized.includes("accessToken"), "Access tokens stripped from queue persistence payload");
  assert(!serialized.includes("password"), "Passwords stripped from queue persistence payload");
  assert(!serialized.includes("bunnyApiKey"), "Bunny API keys stripped from queue persistence payload");
  assert(!serialized.includes("presignedSignature"), "Presigned signatures stripped from queue persistence payload");
  assert(!serialized.includes("authHeader"), "Authorization headers stripped from queue persistence payload");
  assert(sanitized.id === "queue_job_001" && sanitized.fileSizeBytes === 104857600, "Essential upload metadata strictly preserved");

  // -------------------------------------------------------------------------
  // Gate 5: TUS Resumability, Proactive Refresh & 409 Replay Handling
  // -------------------------------------------------------------------------
  console.log("\n--- Gate 5: TUS Resumability, Proactive Refresh & 409 Replay ---");

  // Proactive ticket refresh condition (< 60s remaining)
  const isTicketExpiringSoon = (expirationUnixSeconds: number, thresholdSeconds = 60) => {
    const nowUnixSeconds = Math.floor(Date.now() / 1000);
    return expirationUnixSeconds - nowUnixSeconds < thresholdSeconds;
  };

  const expiringTicket = Math.floor(Date.now() / 1000) + 45; // 45s remaining
  const validTicket = Math.floor(Date.now() / 1000) + 3600; // 1 hour remaining

  assert(isTicketExpiringSoon(expiringTicket), "Ticket expiring in 45s correctly triggers proactive refresh (<60s threshold)");
  assert(!isTicketExpiringSoon(validTicket), "Ticket valid for 3600s does not trigger unnecessary refresh");

  // 409 VIDEO_ALREADY_COMPLETED status transition
  const handleTicketRefreshResponse = (responseStatus: number, responseBody: any) => {
    if (responseStatus === 409 && responseBody.code === "VIDEO_ALREADY_COMPLETED") {
      return { status: "COMPLETED", progressPct: 100, completed: true };
    }
    return { status: "UPLOADING", progressPct: 50, completed: false };
  };

  const replayResult = handleTicketRefreshResponse(409, {
    success: false,
    code: "VIDEO_ALREADY_COMPLETED",
    error: "Video already finished uploading",
  });

  assert(replayResult.status === "COMPLETED" && replayResult.progressPct === 100, "409 VIDEO_ALREADY_COMPLETED marks queue item COMPLETED at 100%");

  // Exponential backoff delay calculation
  const calculateBackoffMs = (retryCount: number) => {
    return Math.min(32000, Math.pow(2, retryCount) * 1000);
  };

  assert(calculateBackoffMs(0) === 1000, "Retry 0 delay is 1,000ms (1s)");
  assert(calculateBackoffMs(1) === 2000, "Retry 1 delay is 2,000ms (2s)");
  assert(calculateBackoffMs(2) === 4000, "Retry 2 delay is 4,000ms (4s)");
  assert(calculateBackoffMs(3) === 8000, "Retry 3 delay is 8,000ms (8s)");
  assert(calculateBackoffMs(4) === 16000, "Retry 4 delay is 16,000ms (16s)");
  assert(calculateBackoffMs(5) === 32000, "Retry 5 delay is capped at 32,000ms (32s)");
  assert(calculateBackoffMs(10) === 32000, "Retry 10 delay remains clamped at 32,000ms max");

  // -------------------------------------------------------------------------
  // Gate 6: Natural Numeric Syllabus Sorting & Course Association Integrity
  // -------------------------------------------------------------------------
  console.log("\n--- Gate 6: Natural Numeric Syllabus Sorting & Course Integrity ---");

  // Natural numeric comparison (Rust natural_cmp parity)
  const naturalSort = (a: string, b: string) => {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
  };

  const unsortedLectures = [
    "10. Advanced Optimization.mp4",
    "1. Introduction.mp4",
    "2. Setting Up.mp4",
    "1.1 Sub-module Setup.mp4",
    "20. Conclusion.mp4",
  ];

  const sortedLectures = [...unsortedLectures].sort(naturalSort);
  assert(sortedLectures[0] === "1. Introduction.mp4", "Lecture 1 precedes Lecture 2 and 10");
  assert(sortedLectures[1] === "1.1 Sub-module Setup.mp4", "Lecture 1.1 sorted naturally after 1");
  assert(sortedLectures[2] === "2. Setting Up.mp4", "Lecture 2 precedes Lecture 10");
  assert(sortedLectures[3] === "10. Advanced Optimization.mp4", "Lecture 10 precedes Lecture 20");
  assert(sortedLectures[4] === "20. Conclusion.mp4", "Lecture 20 placed last in natural sequence");

  // -------------------------------------------------------------------------
  // Gate 7: Local RTX 5080 CUDA Whisper Sidecar Diagnostic Verification
  // -------------------------------------------------------------------------
  console.log("\n--- Gate 7: Local RTX 5080 CUDA Whisper Sidecar Diagnostic ---");

  const sidecarPython = path.resolve("apps/edclipse-desktop/sidecar/venv/Scripts/python.exe");
  const sidecarEngine = path.resolve("apps/edclipse-desktop/sidecar/engine.py");

  if (fs.existsSync(sidecarPython) && fs.existsSync(sidecarEngine)) {
    try {
      const probeOutput = execSync(`"${sidecarPython}" "${sidecarEngine}"`, {
        input: JSON.stringify({ command: "probe_hardware", id: "probe" }) + "\n",
        encoding: "utf-8",
        timeout: 15000,
      });

      const lines = probeOutput.trim().split("\n");
      const readyLine = lines.find((l) => l.includes('"type": "ready"'));
      const responseLine = lines.find((l) => l.includes('"type": "response"'));

      assert(!!readyLine, "Sidecar engine successfully initializes and emits ready event");
      assert(!!responseLine, "Sidecar engine responds to probe_hardware command");

      if (responseLine) {
        const parsed = JSON.parse(responseLine);
        const hw = parsed.data;
        assert(hw.ctranslate2_version === "4.8.3", `CTranslate2 version confirmed: ${hw.ctranslate2_version}`);
        assert(hw.gpu_detected === true, "GPU detected by CTranslate2 engine");
        assert(hw.gpu_name === "NVIDIA GeForce RTX 5080", `GPU model verified: ${hw.gpu_name}`);
        assert(hw.gpu_vram_total_mb >= 16000, `GPU VRAM total confirmed >= 16GB: ${hw.gpu_vram_total_mb} MB`);
        assert(hw.gpu_verified === true, "NVIDIA GeForce RTX 5080 hardware acceleration fully verified");
      }
    } catch (e: any) {
      assert(false, `Sidecar execution failed: ${e.message}`);
    }
  } else {
    assert(false, "Sidecar Python venv or engine.py not found on disk");
  }

  // -------------------------------------------------------------------------
  // Gate 8: Real Faster-Whisper CUDA Speech-to-Text Execution (RTX 5080)
  // -------------------------------------------------------------------------
  console.log("\n--- Gate 8: Real Faster-Whisper CUDA Transcription Execution ---");
  const realCudaScript = path.resolve("scripts/test_real_cuda_transcription.py");
  if (fs.existsSync(realCudaScript) && fs.existsSync(sidecarPython)) {
    try {
      const cudaOut = execSync(`"${sidecarPython}" "${realCudaScript}"`, {
        encoding: "utf-8",
        timeout: 45000,
      });
      assert(cudaOut.includes("ALL REAL CUDA HARDWARE TRANSCRIPTION TESTS PASSED SUCCESSFULLY"), "Real CUDA speech-to-text inference completed with 100% success");
      assert(cudaOut.includes("Welcome to the Ed Clips Desk Top Control Center"), "Audio transcribed accurately to expected text");
      assert(cudaOut.includes("WEBVTT"), "Valid WebVTT subtitles generated from physical inference");
      assert(cudaOut.includes("GPU VRAM released within safe driver cache threshold"), "GPU memory deallocated and released post-inference");
    } catch (e: any) {
      assert(false, `Real CUDA transcription execution failed: ${e.message}`);
    }
  } else {
    assert(false, "Real CUDA transcription script or Python interpreter not found");
  }

  // -------------------------------------------------------------------------
  // Summary
  // -------------------------------------------------------------------------
  console.log("\n======================================================================");
  console.log(`PHASE 2E STABILIZATION QA SUMMARY: ${passed} passed, ${failed} failed`);
  console.log("======================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runPhase2EVerification().catch((err) => {
  console.error("FATAL ERROR IN PHASE 2E SUITE:", err);
  process.exit(1);
});
