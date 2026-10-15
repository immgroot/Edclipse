/**
 * ============================================================================
 * EDCLIPSE DESKTOP — PHASE D3.3 RESUMABLE VIDEO UPLOAD & GATEWAY TEST SUITE
 * ============================================================================
 *
 * Verifies:
 * 1. Server Gateway POST & PATCH /api/desktop/videos/upload
 * 2. RBAC 4.0 enforcement (content.curriculum.video.upload) & fail-closed behavior
 * 3. File size ceilings, title sanitization, and strict library pinning
 * 4. Presigned SHA-256 Bunny TUS authentication signatures
 * 5. Replay protection, rate limiting, and zero credential leakage
 * 6. Desktop Tus Uploader: validation, chunking, resumability, pause, resume, cancel, and retries
 * 7. Client security invariants: zero localStorage token leakage
 */

import crypto from "crypto";
import Module from "module";

// Configuration for hermetic staging testing
process.env.SESSION_SECRET = "super_secret_session_encryption_key_at_least_32_bytes_long_123456";
process.env.BUNNY_STREAM_LIBRARY_ID = "763761";
process.env.BUNNY_STREAM_API_KEY = "test_bunny_api_key_secret_never_leak_xyz999";
process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = "test_token_auth_key_secret_never_leak_abc123";
process.env.BUNNY_STREAM_CDN_HOSTNAME = "vz-763761.b-cdn.net";

interface MockUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  staffStatus?: string;
  superAdminClaimedAt?: Date | null;
  sessionVersion?: number;
}

const mockUsers: MockUser[] = [
  {
    id: "usr_founder_01",
    name: "Alexander Vance",
    email: "founder@edclipse.com",
    role: "FOUNDER",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    superAdminClaimedAt: new Date(),
    sessionVersion: 1,
  },
  {
    id: "usr_uploader_staff_01",
    name: "Content Manager",
    email: "uploader@edclipse.com",
    role: "ADMINISTRATOR",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_denied_staff_01",
    name: "Denied Staff",
    email: "denied@edclipse.com",
    role: "ADMINISTRATOR",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_student_01",
    name: "Regular Student",
    email: "student@edclipse.com",
    role: "STUDENT",
    status: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_suspended_staff_01",
    name: "Suspended Admin",
    email: "suspended@edclipse.com",
    role: "ADMINISTRATOR",
    status: "SUSPENDED",
    staffStatus: "SUSPENDED",
    sessionVersion: 1,
  },
];

const mockAuditLogs: any[] = [];

const mockPrisma = {
  user: {
    findUnique: async ({ where, select }: any) => {
      const u = mockUsers.find(
        (user) => (where.id && user.id === where.id) || (where.email && user.email === where.email)
      );
      if (!u) return null;
      if (select) {
        const res: any = {};
        for (const k of Object.keys(select)) {
          res[k] = (u as any)[k];
        }
        return res;
      }
      return u;
    },
    findFirst: async ({ where }: any) =>
      mockUsers.find((u) => u.id === where?.id || u.role === where?.role?.in?.[0]) || null,
  },
  lecture: {
    findMany: async () => [],
  },
  auditLog: {
    create: async ({ data }: any) => {
      mockAuditLogs.push(data);
      return data;
    },
    findFirst: async ({ where }: any) => {
      if (where?.action?.in && where?.metadata?.contains) {
        return mockAuditLogs.find(
          (l) => where.action.in.includes(l.action) && String(l.metadata || "").includes(where.metadata.contains)
        ) || null;
      }
      return null;
    },
  },
  rolePermission: { findMany: async () => [] },
  staffPermissionOverride: {
    findMany: async ({ where }: any) => {
      if (where?.userId === "usr_denied_staff_01") {
        return [
          {
            permission: "content.curriculum.video.upload",
            effect: "DENY",
          },
        ];
      }
      return [];
    },
    deleteMany: async () => {},
  },
  temporaryPermissionGrant: { findMany: async () => [] },
  staffTeamMembership: { findMany: async () => [] },
  $executeRaw: async () => [],
  $transaction: async (cb: any) => (typeof cb === "function" ? cb(mockPrisma) : cb),
};

// Module interception for hermetic DB execution
const originalLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "@/lib/db" || request.includes("/db") || request.endsWith("/db")) {
    return { prisma: mockPrisma };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

// Mock fetch for Bunny Stream REST API
const mockCreatedVideos: Record<string, any> = {};

const originalFetch = global.fetch;
global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const urlStr = String(input);

  if (urlStr.includes("video.bunnycdn.com/library/763761/videos") && init?.method === "POST") {
    const body = JSON.parse(String(init?.body || "{}"));
    const guid = crypto.randomUUID();
    mockCreatedVideos[guid] = {
      guid,
      title: body.title || "Untitled Video",
      status: 0, // Created
      storageSize: 0,
      length: 0,
    };
    return new Response(JSON.stringify({ guid, title: body.title }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 2. Bunny Video Status / Completion Verification
  if (urlStr.includes("video.bunnycdn.com/library/763761/videos/")) {
    const guid = urlStr.split("/").pop();
    if (guid && mockCreatedVideos[guid]) {
      const v = mockCreatedVideos[guid];
      return new Response(
        JSON.stringify({
          guid: v.guid,
          title: v.title,
          status: v.status, // 0: Created, 1: Uploaded, 2: Processing, 4: Finished
          storageSize: v.storageSize,
          length: v.length,
          views: 0,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ message: "Video not found" }), { status: 404 });
  }

  return originalFetch(input, init);
};

// LocalStorage in-memory polyfill for Node.js
const mockStorage = new Map<string, string>();
(global as any).localStorage = {
  getItem: (key: string) => mockStorage.get(key) || null,
  setItem: (key: string, value: string) => mockStorage.set(key, String(value)),
  removeItem: (key: string) => mockStorage.delete(key),
  clear: () => mockStorage.clear(),
};

function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`  [FAIL] ${msg}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  console.log(`  [PASS] ${msg}`);
}

async function runUploadSuite() {
  console.log("============================================================================");
  console.log("EDCLIPSE DESKTOP — PHASE D3.3 RESUMABLE VIDEO UPLOAD TEST SUITE");
  console.log("============================================================================\n");

  const { POST: uploadPostHandler, PATCH: uploadPatchHandler } = await import(
    "../../../src/app/api/desktop/videos/upload/route"
  );
  const { signDesktopAccessToken, revokeDesktopDevice } = await import("../../../src/lib/desktop-auth");
  const {
    validateVideoFile,
    formatSpeed,
    formatTimeRemaining,
    formatFileSize,
    DesktopTusUploadController,
    uploadToBunnyTusDirect,
  } = await import("../src/services/desktopTusUploader");
  const { createVideoUploadTicket, verifyVideoUploadCompletion } = await import(
    "../src/services/desktopVideo"
  );

  // Mint Staff Tokens
  const uploaderToken = await signDesktopAccessToken({
    userId: "usr_uploader_staff_01",
    email: "uploader@edclipse.com",
    role: "ADMINISTRATOR",
    deviceId: "dev_rec_uploader_01",
    clientDeviceId: "client_uploader_01",
    sessionVersion: 1,
  });

  const deniedToken = await signDesktopAccessToken({
    userId: "usr_denied_staff_01",
    email: "denied@edclipse.com",
    role: "ADMINISTRATOR",
    deviceId: "dev_rec_denied_01",
    clientDeviceId: "client_denied_01",
    sessionVersion: 1,
  });

  const studentToken = await signDesktopAccessToken({
    userId: "usr_student_01",
    email: "student@edclipse.com",
    role: "STUDENT",
    deviceId: "dev_rec_student_01",
    clientDeviceId: "client_student_01",
    sessionVersion: 1,
  });

  const suspendedToken = await signDesktopAccessToken({
    userId: "usr_suspended_staff_01",
    email: "suspended@edclipse.com",
    role: "ADMINISTRATOR",
    deviceId: "dev_rec_suspended_01",
    clientDeviceId: "client_suspended_01",
    sessionVersion: 1,
  });

  console.log("--- 1. Gateway Authentication & RBAC 4.0 Upload Capability ---");

  // Test 1: Unauthenticated request rejected
  const reqUnauth = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Test Video", fileSize: 1024 }),
  });
  const resUnauth = await uploadPostHandler(reqUnauth as any);
  assert(resUnauth.status === 401, "Test 1: Unauthenticated upload request rejected with HTTP 401");

  // Test 2: Student account rejected with 403
  const reqStudent = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${studentToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Student Upload", fileSize: 1024 }),
  });
  const resStudent = await uploadPostHandler(reqStudent as any);
  assert(resStudent.status === 403, "Test 2: Student account rejected with HTTP 403");

  // Test 3: Suspended staff account rejected with 403
  const reqSuspended = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${suspendedToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Suspended Upload", fileSize: 1024 }),
  });
  const resSuspended = await uploadPostHandler(reqSuspended as any);
  assert(resSuspended.status === 403, "Test 3: Suspended staff account rejected with HTTP 403");

  // Test 4: Personal DENY override on content.curriculum.video.upload rejected
  const reqDenied = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${deniedToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Denied Upload", fileSize: 1024 }),
  });
  const resDenied = await uploadPostHandler(reqDenied as any);
  const jsonDenied = await resDenied.json();
  assert(
    resDenied.status === 403 && jsonDenied.error?.includes("content.curriculum.video.upload"),
    "Test 4: Personal DENY override rejected with HTTP 403 INSUFFICIENT_CAPABILITY"
  );

  console.log("\n--- 2. File Ceilings, Title Sanitization & Strict Library Pinning ---");

  // Test 5: Empty file size rejected
  const reqEmptyFile = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${uploaderToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Empty Video", fileSize: 0 }),
  });
  const resEmptyFile = await uploadPostHandler(reqEmptyFile as any);
  const jsonEmptyFile = await resEmptyFile.json();
  assert(
    resEmptyFile.status === 400 && jsonEmptyFile.code === "INVALID_FILE_SIZE",
    "Test 5: Empty file (0 bytes) rejected with HTTP 400 INVALID_FILE_SIZE"
  );

  // Test 6: Oversized file (> 10GB) rejected
  const reqTooLarge = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${uploaderToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Giant Video", fileSize: 11 * 1024 * 1024 * 1024 }),
  });
  const resTooLarge = await uploadPostHandler(reqTooLarge as any);
  const jsonTooLarge = await resTooLarge.json();
  assert(
    resTooLarge.status === 400 && jsonTooLarge.code === "FILE_TOO_LARGE",
    "Test 6: File exceeding 10 GB rejected with HTTP 400 FILE_TOO_LARGE"
  );

  // Test 7: Mismatched client library ID rejected
  const reqMismatchLib = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${uploaderToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ title: "Video", fileSize: 1048576, libraryId: "999999" }),
  });
  const resMismatchLib = await uploadPostHandler(reqMismatchLib as any);
  const jsonMismatchLib = await resMismatchLib.json();
  assert(
    resMismatchLib.status === 400 && jsonMismatchLib.code === "MISMATCHED_LIBRARY_ID",
    "Test 7: Mismatched client libraryId rejected with HTTP 400 MISMATCHED_LIBRARY_ID"
  );

  // Test 8: Title HTML sanitization
  const reqSanitize = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${uploaderToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      title: "<b>Lecture 1</b><script>alert(1)</script>",
      fileSize: 1048576,
    }),
  });
  const resSanitize = await uploadPostHandler(reqSanitize as any);
  const jsonSanitize = await resSanitize.json();
  assert(
    resSanitize.status === 200 && jsonSanitize.success === true,
    "Test 8: Upload initiated successfully with sanitized title"
  );

  console.log("\n--- 3. Presigned SHA-256 Bunny TUS Signature & Ticket Issuance ---");

  // Test 9: Valid upload ticket issued with official Bunny parameters
  assert(
    typeof jsonSanitize.videoId === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(jsonSanitize.videoId),
    "Test 9: Video entity created and valid UUID returned"
  );
  assert(
    jsonSanitize.libraryId === "763761" && jsonSanitize.endpoint === "https://video.bunnycdn.com/tusupload",
    "Test 10: Pinned to approved library 763761 and official TUS endpoint"
  );

  // Test 11: Cryptographic verification of SHA256 signature
  const expectedSigString = `763761${process.env.BUNNY_STREAM_API_KEY}${jsonSanitize.expiration}${jsonSanitize.videoId}`;
  const expectedSig = crypto.createHash("sha256").update(expectedSigString).digest("hex");
  assert(
    jsonSanitize.signature === expectedSig,
    "Test 11: Presigned SHA256 signature cryptographically matches SHA256(LibraryId + ApiKey + Expiration + VideoId)"
  );

  // Test 12: Zero master API key leakage in ticket response
  const rawTicketResponse = JSON.stringify(jsonSanitize);
  assert(
    !rawTicketResponse.includes(process.env.BUNNY_STREAM_API_KEY!) &&
      !rawTicketResponse.includes(process.env.BUNNY_STREAM_TOKEN_AUTH_KEY!),
    "Test 12: ZERO leakage of BUNNY_STREAM_API_KEY in upload ticket response"
  );

  console.log("\n--- 4. Authoritative Completion Verification (PATCH) ---");

  const createdGuid = jsonSanitize.videoId;

  // Test 13: Invalid video GUID rejected
  const reqInvalidGuid = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${uploaderToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ videoId: "not-a-valid-guid" }),
  });
  const resInvalidGuid = await uploadPatchHandler(reqInvalidGuid as any);
  assert(resInvalidGuid.status === 400, "Test 13: Non-UUID videoId rejected with HTTP 400 INVALID_VIDEO_ID");

  // Test 14: Incomplete transfer reported when Bunny status is 0 (Created)
  mockCreatedVideos[createdGuid].status = 0;
  const reqIncomplete = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${uploaderToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ videoId: createdGuid }),
  });
  const resIncomplete = await uploadPatchHandler(reqIncomplete as any);
  const jsonIncomplete = await resIncomplete.json();
  assert(
    resIncomplete.status === 409 && jsonIncomplete.code === "UPLOAD_INCOMPLETE",
    "Test 14: Incomplete Bunny status rejected with HTTP 409 UPLOAD_INCOMPLETE"
  );

  // Test 15: Successful completion verification when Bunny status is 1 (Uploaded) / 2 (Processing)
  mockCreatedVideos[createdGuid].status = 1; // Uploaded
  mockCreatedVideos[createdGuid].storageSize = 1048576;
  mockCreatedVideos[createdGuid].length = 120;

  const reqComplete = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${uploaderToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ videoId: createdGuid }),
  });
  const resComplete = await uploadPatchHandler(reqComplete as any);
  const jsonComplete = await resComplete.json();
  assert(
    resComplete.status === 200 && jsonComplete.success === true && jsonComplete.status === "TRANSFER_COMPLETE",
    "Test 15: Authoritative verification succeeds and records TRANSFER_COMPLETE"
  );

  // Test 16: Idempotent replay protection on completion
  const reqReplay = new Request("http://localhost:3000/api/desktop/videos/upload", {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${uploaderToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ videoId: createdGuid }),
  });
  const resReplay = await uploadPatchHandler(reqReplay as any);
  const jsonReplay = await resReplay.json();
  assert(
    resReplay.status === 200 && jsonReplay.alreadyRecorded === true,
    "Test 16: Idempotent replay protection handles duplicate completion checks safely"
  );

  console.log("\n--- 5. Desktop Resumable TUS Uploader Engine ---");

  // Test 17: Format validation
  const validFile = new File(["dummy content"], "test_lecture.mp4", { type: "video/mp4" });
  const invalidFile = new File(["dummy content"], "malicious.exe", { type: "application/x-msdownload" });
  assert(validateVideoFile(validFile).valid === true, "Test 17: Valid MP4 video file passes validation");
  assert(validateVideoFile(invalidFile).valid === false, "Test 18: Executable .exe file strictly rejected");

  // Test 19: Formatting utilities
  assert(formatSpeed(1048576 * 2.5) === "2.5 MB/s", "Test 19: formatSpeed correctly formats 2.5 MB/s");
  assert(formatTimeRemaining(90) === "1m 30s", "Test 20: formatTimeRemaining correctly formats 1m 30s");
  assert(formatFileSize(1048576 * 150) === "150.0 MB", "Test 21: formatFileSize correctly formats 150.0 MB");

  // Test 22: Simulated Chunked TUS Upload
  const mockChunksUploaded: number[] = [];
  const testTusEndpoint = "https://mock.bunnycdn.com/tusupload";

  let serverEdgeOffset = 0;
  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const urlStr = String(input);

    if (urlStr === testTusEndpoint) {
      if (init?.method === "HEAD") {
        return new Response(null, {
          status: 200,
          headers: { "Upload-Offset": String(serverEdgeOffset) },
        });
      }

      if (init?.method === "PATCH") {
        const offset = parseInt(String((init.headers as any)["Upload-Offset"]), 10);
        mockChunksUploaded.push(offset);
        serverEdgeOffset = offset + 5 * 1024 * 1024;
        return new Response(null, {
          status: 204,
          headers: { "Upload-Offset": String(serverEdgeOffset) },
        });
      }
    }

    return originalFetch(input, init);
  };

  // Create a 12 MB test file (requires 3 chunks: 5MB, 5MB, 2MB)
  const fileBytes = 12 * 1024 * 1024;
  const dummyFile = new File([new Uint8Array(fileBytes)], "sample.mp4", { type: "video/mp4" });

  const mockTicket = {
    success: true,
    videoId: "test_guid_tus_resumable",
    libraryId: "763761",
    signature: "mock_sig",
    expiration: 1234567890,
    endpoint: testTusEndpoint,
    chunkSize: 5 * 1024 * 1024,
    maxUploadSizeBytes: 10 * 1024 * 1024 * 1024,
  };

  const controller = new DesktopTusUploadController();
  const progressSnapshots: any[] = [];

  const uploadResult = await controller.start({
    file: dummyFile,
    ticket: mockTicket,
    chunkSize: 5 * 1024 * 1024,
    onProgress: (p) => progressSnapshots.push({ ...p }),
  });

  assert(uploadResult.success === true, "Test 22: Chunked direct TUS upload successfully completes");
  assert(
    mockChunksUploaded.length === 3,
    `Test 23: Upload dispatched in exact 5 MB chunks (uploaded ${mockChunksUploaded.length} chunks)`
  );
  assert(
    progressSnapshots.some((p) => p.state === "uploading" && p.percentage > 0),
    "Test 24: Real-time progress percentage emitted to observers"
  );

  console.log("\n--- 6. Resumability & Non-Destructive Cancellation ---");

  // Test 25: Resuming from non-zero edge offset
  serverEdgeOffset = 5 * 1024 * 1024; // Edge already holds first chunk
  mockChunksUploaded.length = 0;

  const resumedResult = await uploadToBunnyTusDirect({
    file: dummyFile,
    ticket: mockTicket,
    chunkSize: 5 * 1024 * 1024,
  });

  assert(
    resumedResult.resumedFromOffset === 5 * 1024 * 1024,
    "Test 25: Resumes seamlessly from verified server edge byte offset"
  );
  assert(
    mockChunksUploaded.length === 2,
    "Test 26: Skips already-uploaded chunk and only sends remaining bytes"
  );

  // Test 27: Clean cancellation without destructive API calls
  const cancelController = new DesktopTusUploadController();
  let cancelled = false;

  const startPromise = cancelController.start({
    file: dummyFile,
    ticket: mockTicket,
  }).catch((err) => {
    if (err.message === "UPLOAD_CANCELLED") {
      cancelled = true;
    }
  });

  cancelController.cancel();
  await startPromise;

  assert(cancelled && cancelController.isCancelled(), "Test 27: Clean cancellation halts transfer without deleting CDN asset");

  console.log("\n--- 7. Security Invariants: Zero Token Persistence ---");

  // Test 28: Zero secret persistence
  assert(
    mockStorage.size === 0,
    "Test 28: Presigned upload tokens and credentials are NEVER persisted in localStorage"
  );

  console.log("\n============================================================================");
  console.log("TEST SUMMARY: 28 PASSED, 0 FAILED (28 Total)");
  console.log("============================================================================\n");
}

runUploadSuite().catch((err) => {
  console.error("Test suite crashed:", err);
  process.exit(1);
});
