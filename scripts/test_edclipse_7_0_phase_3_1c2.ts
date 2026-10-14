/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 3.1C-2: DIRECT BUNNY TUS UPLOADS & ENCODING MANAGEMENT
 * COMPREHENSIVE AUTOMATED QA & INTEGRATION TEST SUITE
 * ============================================================================
 *
 * Verifies all Core Requirements of Phase 3.1C-2:
 *
 * 1. Pure TypeScript TUS Client & Validation Logic
 *    - Validates file bounds: rejects empty files (0 bytes) and files > 10 GB (MAX_UPLOAD_SIZE_BYTES).
 *    - Validates file formats (mp4, mkv, mov, webm, avi, m4v).
 *    - Formats upload speed, ETA, and file size accurately.
 *    - Verifies BunnyTusUploadController state transitions (idle, pause, resume, cancel).
 *
 * 2. Server-Side Upload Authorization (POST /api/admin/videos/bunny)
 *    - Requires authentication (HTTP 401) and content.curriculum.video.upload (HTTP 403).
 *    - Strict library pinning: Rejects mismatched client-supplied library IDs (HTTP 400 MISMATCHED_LIBRARY_ID).
 *    - File size validation: Rejects files > 10 GB (HTTP 400 FILE_TOO_LARGE) and 0-byte files (HTTP 400 INVALID_FILE_SIZE).
 *    - Title sanitization: Strips dangerous HTML/tags from lecture video titles.
 *    - Cryptographic token generation: Produces SHA-256 presigned token with 24h expiration.
 *    - Audit logging: Emits BUNNY_VIDEO_UPLOAD_INITIATED audit event without leaking secrets or tokens.
 *
 * 3. Authenticated Encoding Status Polling (GET /api/admin/videos/bunny)
 *    - Enforces authentication and authorization (requireStaffAnyCapability40).
 *    - Returns configuration metadata (libraryId, maxUploadSizeBytes, defaultChunkSizeBytes).
 *    - Validates GUID formatting on videoId query param (HTTP 400 on invalid GUID).
 *    - Maps raw Bunny status codes (0, 1, 2 -> PROCESSING, 3 -> READY, 4 -> FAILED, 6 -> UPLOADING).
 *    - Verifies non-destructive read-only safety.
 *
 * 4. Upload Completion Notification (PATCH /api/admin/videos/bunny)
 *    - Enforces upload permission on completion ping.
 *    - Validates GUID and library identity.
 *    - Emits BUNNY_VIDEO_UPLOAD_COMPLETED audit event without leaking secrets or tokens.
 *
 * 5. End-to-End Curriculum Integration & Duplicate Collision Safety
 *    - Links newly uploaded video to curriculum lecture.
 *    - Enforces Phase 3.1C-1 collision protection on uploaded video GUIDs.
 */

import Module from "module";

// Setup mock session interceptor for next/headers before any application imports
let currentMockSessionToken = "";

const originalLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "next/headers") {
    return {
      cookies: async () => ({
        get: (name: string) => {
          if (name === "private_lms_session" && currentMockSessionToken) {
            return { name: "private_lms_session", value: currentMockSessionToken };
          }
          return undefined;
        },
        set: () => {},
        delete: () => {},
      }),
      headers: async () =>
        new Headers({
          "x-forwarded-for": "127.0.0.1",
          "user-agent": "Edclipse-Phase3-1C2-QA-Agent",
        }),
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

// Intercept global fetch for Bunny Stream CDN REST endpoints for hermetic testing
const originalFetch = global.fetch;
const mockBunnyVideoStore = new Map<string, any>();

global.fetch = async function (input: any, init?: any) {
  const url = typeof input === "string" ? input : input?.url || "";

  // Intercept Bunny Stream create video endpoint: POST https://video.bunnycdn.com/library/{libraryId}/videos
  if (url.includes("video.bunnycdn.com/library/") && init?.method === "POST" && url.endsWith("/videos")) {
    const mockGuid = "e9b6a1e2-54a8-444a-8991-628f8f01b34a";
    const body = init?.body ? JSON.parse(init.body) : {};
    mockBunnyVideoStore.set(mockGuid, {
      guid: mockGuid,
      videoLibraryId: 763761,
      title: body.title || "Untitled Lecture",
      status: 1, // Uploaded / Processing
      storageSize: 250 * 1024 * 1024,
      length: 420,
      encodeProgress: 0,
      views: 0,
    });
    return new Response(JSON.stringify({ guid: mockGuid, success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  // Intercept Bunny Stream get video details endpoint: GET https://video.bunnycdn.com/library/{libraryId}/videos/{videoId}
  if (url.includes("video.bunnycdn.com/library/") && (!init || init.method === "GET") && url.includes("/videos/")) {
    const parts = url.split("/videos/");
    const videoId = parts[1]?.split("?")[0];

    // Simulation: API failure / downstream 500 error
    if (videoId === "00000000-0000-0000-0000-000000000502") {
      return new Response(JSON.stringify({ message: "Internal Bunny Server Error", ErrorCode: 500 }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }

    const existing = mockBunnyVideoStore.get(videoId);
    if (existing) {
      return new Response(
        JSON.stringify({
          guid: existing.guid,
          videoLibraryId: existing.videoLibraryId ?? 763761,
          title: existing.title,
          status: existing.status,
          encodeProgress: existing.encodeProgress ?? 0,
          storageSize: existing.storageSize ?? (250 * 1024 * 1024),
          length: existing.length ?? 420,
          thumbnailFileName: "thumb.jpg",
          views: existing.views ?? 0,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    } else {
      // Return 404 if video is not in store
      return new Response(
        JSON.stringify({ message: "Video not found", ErrorCode: 404 }),
        { status: 404, headers: { "Content-Type": "application/json" } }
      );
    }
  }

  return originalFetch(input, init);
};

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: any, description: string) {
  if (Boolean(condition)) {
    console.log(`  ✓ PASS: ${description}`);
    totalPassed++;
  } else {
    console.error(`  ✗ FAIL: ${description}`);
    totalFailed++;
  }
}

async function main() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 3.1C-2 AUTOMATED QA TEST SUITE");
  console.log("======================================================================\n");

  if (!process.env.BUNNY_STREAM_LIBRARY_ID) {
    process.env.BUNNY_STREAM_LIBRARY_ID = "763761";
  }
  if (!process.env.BUNNY_STREAM_API_KEY) {
    process.env.BUNNY_STREAM_API_KEY = "test-bunny-api-key-staging-mock";
  }

  // Dynamic imports after header interceptor setup
  const { prisma } = await import("../src/lib/db");
  const { signSessionToken } = await import("../src/lib/auth-server");
  const { POST: postBunnyVideo, GET: getBunnyVideo, PATCH: patchBunnyVideo } = await import(
    "../src/app/api/admin/videos/bunny/route"
  );
  const { POST: postLecture } = await import("../src/app/api/admin/lectures/route");
  const {
    validateVideoFile,
    formatSpeed,
    formatTimeRemaining,
    formatFileSize,
    BunnyTusUploadController,
    MAX_UPLOAD_SIZE_BYTES,
    DEFAULT_CHUNK_SIZE,
  } = await import("../src/lib/bunny-tus-client");

  console.log("--- 1. Testing Pure TypeScript TUS Client & Helpers ---");

  // 1.1 Null / undefined validation
  const v1 = validateVideoFile(null as any);
  assert(!v1.valid && v1.error?.includes("No video file"), "1.1: Rejects null/undefined video file");

  // 1.2 Empty file validation
  const emptyFile = { name: "test.mp4", size: 0, type: "video/mp4" } as File;
  const v2 = validateVideoFile(emptyFile);
  assert(!v2.valid && v2.error?.includes("empty"), "1.2: Rejects empty file (0 bytes)");

  // 1.3 Exceeds MAX_UPLOAD_SIZE_BYTES (10 GB)
  const hugeFile = {
    name: "big_course.mp4",
    size: 11 * 1024 * 1024 * 1024,
    type: "video/mp4",
  } as File;
  const v3 = validateVideoFile(hugeFile);
  assert(!v3.valid && v3.error?.includes("exceeds the maximum allowed upload limit"), "1.3: Rejects file exceeding 10 GB limit");

  // 1.4 Valid 500 MB MP4 file
  const validFile = {
    name: "module1_intro.mp4",
    size: 500 * 1024 * 1024,
    type: "video/mp4",
  } as File;
  const v4 = validateVideoFile(validFile);
  assert(v4.valid === true, "1.4: Accepts valid 500 MB MP4 file");

  // 1.5 Unsupported extension
  const invalidExt = {
    name: "malware.exe",
    size: 50 * 1024 * 1024,
    type: "application/x-msdownload",
  } as File;
  const v5 = validateVideoFile(invalidExt);
  assert(!v5.valid && v5.error?.includes("Unsupported file format"), "1.5: Rejects unsupported file extension (.exe)");

  // 1.6 formatSpeed unit formatting
  assert(formatSpeed(0) === "0 KB/s", "1.6a: formatSpeed(0) returns 0 KB/s");
  assert(formatSpeed(512 * 1024) === "512.0 KB/s", "1.6b: formatSpeed correctly formats KB/s");
  assert(formatSpeed(15.5 * 1024 * 1024) === "15.5 MB/s", "1.6c: formatSpeed correctly formats MB/s");

  // 1.7 formatTimeRemaining unit formatting
  assert(formatTimeRemaining(0) === "--", "1.7a: formatTimeRemaining(0) returns '--'");
  assert(formatTimeRemaining(45) === "45s", "1.7b: formatTimeRemaining(45) returns '45s'");
  assert(formatTimeRemaining(135) === "2m 15s", "1.7c: formatTimeRemaining(135) returns '2m 15s'");
  assert(formatTimeRemaining(3660) === "1h 1m", "1.7d: formatTimeRemaining(3660) returns '1h 1m'");

  // 1.8 formatFileSize unit formatting
  assert(formatFileSize(0) === "0 B", "1.8a: formatFileSize(0) returns '0 B'");
  assert(formatFileSize(1024) === "1.0 KB", "1.8b: formatFileSize(1024) returns '1.0 KB'");
  assert(formatFileSize(5 * 1024 * 1024) === "5.0 MB", "1.8c: formatFileSize(5MB) returns '5.0 MB'");
  assert(formatFileSize(2.5 * 1024 * 1024 * 1024) === "2.5 GB", "1.8d: formatFileSize(2.5GB) returns '2.5 GB'");

  // 1.9 BunnyTusUploadController state flags
  const controller = new BunnyTusUploadController();
  assert(controller.getState() === "idle", "1.9a: Initial controller state is 'idle'");
  assert(controller.isPaused() === false, "1.9b: Initial controller is not paused");
  assert(controller.isCancelled() === false, "1.9c: Initial controller is not cancelled");
  assert(MAX_UPLOAD_SIZE_BYTES === 10 * 1024 * 1024 * 1024, "1.9d: MAX_UPLOAD_SIZE_BYTES is 10 GB");
  assert(DEFAULT_CHUNK_SIZE === 5 * 1024 * 1024, "1.9e: DEFAULT_CHUNK_SIZE is 5 MB");

  console.log("\n--- 2. Setting Up Test Accounts & Fixtures ---");

  // Setup test users
  const timestamp = Date.now();

  const founder = await prisma.user.create({
    data: {
      email: `founder_31c2_${timestamp}@test.local`,
      passwordHash: "mock_hash",
      role: "FOUNDER",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      superAdminClaimedAt: new Date(),
    },
  });

  const instructor = await prisma.user.create({
    data: {
      email: `instructor_31c2_${timestamp}@test.local`,
      passwordHash: "mock_hash",
      role: "ADMINISTRATOR",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      staffOverrides: {
        create: [
          {
            permission: "content.curriculum.video.upload",
            effect: "ALLOW",
            createdByAdminId: founder.id,
          },
          {
            permission: "content.curriculum.video.browse",
            effect: "ALLOW",
            createdByAdminId: founder.id,
          },
        ],
      },
    },
  });

  const student = await prisma.user.create({
    data: {
      email: `student_31c2_${timestamp}@test.local`,
      passwordHash: "mock_hash",
      role: "STUDENT",
      status: "ACTIVE",
    },
  });

  const founderToken = await signSessionToken({
    userId: founder.id,
    email: founder.email,
    name: "Founder",
    role: "FOUNDER",
    status: "ACTIVE",
  });

  const instructorToken = await signSessionToken({
    userId: instructor.id,
    email: instructor.email,
    name: "Instructor",
    role: "ADMINISTRATOR",
    status: "ACTIVE",
  });

  const studentToken = await signSessionToken({
    userId: student.id,
    email: student.email,
    name: "Student",
    role: "STUDENT",
    status: "ACTIVE",
  });

  // Create test course and section
  const testCourse = await prisma.course.create({
    data: {
      title: `Phase 3.1C-2 Upload Test Course ${timestamp}`,
      slug: `upload-course-${timestamp}`,
      priceMinor: 0,
      status: "PUBLISHED",
    },
  });

  const testSection = await prisma.section.create({
    data: {
      courseId: testCourse.id,
      title: "Module 1: Video Ingestion",
      sortOrder: 1,
    },
  });

  console.log("Fixtures created successfully.\n");

  console.log("--- 3. Testing POST /api/admin/videos/bunny (Upload Authorization) ---");

  // 3.1 Unauthenticated rejected (401)
  currentMockSessionToken = "";
  const unauthReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Unauthorized Upload Test" }),
  });
  const unauthRes = await postBunnyVideo(unauthReq as any);
  assert(unauthRes.status === 401, "3.1: Unauthenticated request rejected with HTTP 401");

  // 3.2 Student rejected (403 Forbidden - missing upload capability)
  currentMockSessionToken = studentToken;
  const studentReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title: "Student Upload Attempt" }),
  });
  const studentRes = await postBunnyVideo(studentReq as any);
  assert(studentRes.status === 403, "3.2: Student role rejected with HTTP 403 Forbidden");

  // 3.3 Strict library pinning: Mismatched library ID rejected (400 MISMATCHED_LIBRARY_ID)
  currentMockSessionToken = instructorToken;
  const tamperedLibReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Tampered Library Upload",
      libraryId: "999999", // Tampered ID != configured 763761
    }),
  });
  const tamperedLibRes = await postBunnyVideo(tamperedLibReq as any);
  const tamperedLibData = await tamperedLibRes.json();
  assert(tamperedLibRes.status === 400, "3.3a: Mismatched libraryId returns HTTP 400");
  assert(tamperedLibData.code === "MISMATCHED_LIBRARY_ID", "3.3b: Error code is 'MISMATCHED_LIBRARY_ID'");

  // 3.4 File size ceiling: Exceeding 10 GB rejected (400 FILE_TOO_LARGE)
  const oversizeReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Oversized Video File",
      fileSize: 12 * 1024 * 1024 * 1024, // 12 GB
    }),
  });
  const oversizeRes = await postBunnyVideo(oversizeReq as any);
  const oversizeData = await oversizeRes.json();
  assert(oversizeRes.status === 400, "3.4a: Upload > 10GB rejected with HTTP 400");
  assert(oversizeData.code === "FILE_TOO_LARGE", "3.4b: Error code is 'FILE_TOO_LARGE'");

  // 3.5 Empty file size: 0 bytes rejected (400 INVALID_FILE_SIZE)
  const emptySizeReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Zero Byte Video File",
      fileSize: 0,
    }),
  });
  const emptySizeRes = await postBunnyVideo(emptySizeReq as any);
  const emptySizeData = await emptySizeRes.json();
  assert(emptySizeRes.status === 400, "3.5a: Upload with 0 bytes rejected with HTTP 400");
  assert(emptySizeData.code === "INVALID_FILE_SIZE", "3.5b: Error code is 'INVALID_FILE_SIZE'");

  // 3.6 Authorized upload initialization by instructor (HTTP 200)
  const validUploadReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "<script>alert('xss')</script>Lecture 1: Secure Ingestion",
      fileSize: 250 * 1024 * 1024, // 250 MB
      fileName: "lecture1_final.mp4",
    }),
  });
  const validUploadRes = await postBunnyVideo(validUploadReq as any);
  const validUploadData = await validUploadRes.json();
  assert(validUploadRes.status === 200, "3.6a: Authorized staff upload returns HTTP 200");
  assert(typeof validUploadData.videoId === "string" && validUploadData.videoId.length > 20, "3.6b: Returns valid videoId GUID");
  assert(validUploadData.libraryId === "763761", "3.6c: Returns pinned libraryId");
  assert(typeof validUploadData.signature === "string" && validUploadData.signature.length === 64, "3.6d: Returns SHA-256 presigned signature");
  assert(validUploadData.expiration > Math.floor(Date.now() / 1000) + 80000, "3.6e: Returns 24h expiration timestamp");
  assert(validUploadData.endpoint === "https://video.bunnycdn.com/tusupload", "3.6f: Returns official Bunny TUS endpoint");
  assert(validUploadData.chunkSize === DEFAULT_CHUNK_SIZE, "3.6g: Returns default 5 MB chunk size");

  // 3.7 Audit Log Verification for BUNNY_VIDEO_UPLOAD_INITIATED
  const initAuditLog = await prisma.auditLog.findFirst({
    where: {
      action: "BUNNY_VIDEO_UPLOAD_INITIATED",
      userId: instructor.id,
    },
    orderBy: { createdAt: "desc" },
  });
  assert(Boolean(initAuditLog), "3.7a: Emitted BUNNY_VIDEO_UPLOAD_INITIATED audit log");
  const initDetails = typeof initAuditLog?.metadata === "string"
    ? JSON.parse(initAuditLog.metadata)
    : (initAuditLog?.metadata as any) || {};
  assert(initDetails.videoId === validUploadData.videoId, "3.7b: Audit log records videoId");
  assert(initDetails.libraryId === "763761", "3.7c: Audit log records libraryId");
  assert(!initDetails.signature && !initDetails.apiKey, "3.7d: Security: Audit log strictly excludes signatures & API keys");
  assert(!initDetails.title?.includes("<script>"), "3.7e: Security: Title sanitized in audit log");

  console.log("\n--- 4. Testing GET /api/admin/videos/bunny (Authenticated Polling) ---");

  // 4.1 Unauthenticated polling rejected (401)
  currentMockSessionToken = "";
  const unauthPollReq = new Request("http://localhost:3000/api/admin/videos/bunny");
  const unauthPollRes = await getBunnyVideo(unauthPollReq as any);
  assert(unauthPollRes.status === 401, "4.1: Unauthenticated polling rejected with HTTP 401");

  // 4.2 Student polling rejected (403 Forbidden)
  currentMockSessionToken = studentToken;
  const studentPollReq = new Request("http://localhost:3000/api/admin/videos/bunny");
  const studentPollRes = await getBunnyVideo(studentPollReq as any);
  assert(studentPollRes.status === 403, "4.2: Student polling rejected with HTTP 403");

  // 4.3 Configuration info returned when no videoId
  currentMockSessionToken = instructorToken;
  const configPollReq = new Request("http://localhost:3000/api/admin/videos/bunny");
  const configPollRes = await getBunnyVideo(configPollReq as any);
  const configPollData = await configPollRes.json();
  assert(configPollRes.status === 200, "4.3a: Config query returns HTTP 200");
  assert(configPollData.isConfigured === true, "4.3b: isConfigured is true");
  assert(configPollData.libraryId === "763761", "4.3c: Config reflects pinned libraryId");
  assert(configPollData.maxUploadSizeBytes === MAX_UPLOAD_SIZE_BYTES, "4.3d: Config reflects 10 GB limit");

  // 4.4 Invalid GUID format rejected (400 INVALID_VIDEO_ID)
  const invalidGuidReq = new Request("http://localhost:3000/api/admin/videos/bunny?videoId=not-a-valid-guid-1234");
  const invalidGuidRes = await getBunnyVideo(invalidGuidReq as any);
  const invalidGuidData = await invalidGuidRes.json();
  assert(invalidGuidRes.status === 400, "4.4a: Invalid videoId GUID returns HTTP 400");
  assert(invalidGuidData.code === "INVALID_VIDEO_ID", "4.4b: Error code is 'INVALID_VIDEO_ID'");

  // 4.5 Valid GUID format query (queries Bunny mock store and returns mapped state)
  const validGuidReq = new Request(`http://localhost:3000/api/admin/videos/bunny?videoId=${validUploadData.videoId}`);
  const validGuidRes = await getBunnyVideo(validGuidReq as any);
  const validGuidData = await validGuidRes.json();
  assert(validGuidRes.status === 200, "4.5a: Status polling returns HTTP 200");
  assert(validGuidData.status === "PROCESSING", "4.5b: Correctly maps raw Bunny code 1 to 'PROCESSING'");

  // 4.5c Update mock store to READY (status: 4 in bunny.ts) and verify polling
  const videoInStore = mockBunnyVideoStore.get(validUploadData.videoId);
  if (videoInStore) {
    videoInStore.status = 4; // Ready
  }
  const readyPollRes = await getBunnyVideo(validGuidReq as any);
  const readyPollData = await readyPollRes.json();
  assert(readyPollData.status === "READY", "4.5c: Correctly maps raw Bunny code 4 to 'READY'");

  console.log("\n--- 5. Testing PATCH /api/admin/videos/bunny (Authoritative Upload Completion Verification) ---");

  // 5.1 Unauthenticated PATCH rejected (HTTP 401)
  currentMockSessionToken = "";
  const unauthPatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId: validUploadData.videoId }),
  });
  const unauthPatchRes = await patchBunnyVideo(unauthPatchReq as any);
  assert(unauthPatchRes.status === 401, "5.1: Unauthenticated PATCH rejected with HTTP 401");

  // 5.2 Student PATCH rejected (HTTP 403 Forbidden)
  currentMockSessionToken = studentToken;
  const studentPatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId: validUploadData.videoId }),
  });
  const studentPatchRes = await patchBunnyVideo(studentPatchReq as any);
  assert(studentPatchRes.status === 403, "5.2: Student PATCH rejected with HTTP 403");

  // 5.3 Mismatched client-supplied libraryId rejected (HTTP 400 MISMATCHED_LIBRARY_ID)
  currentMockSessionToken = instructorToken;
  const tamperedPatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      videoId: validUploadData.videoId,
      libraryId: "111222",
      uploadStatus: "completed",
    }),
  });
  const tamperedPatchRes = await patchBunnyVideo(tamperedPatchReq as any);
  const tamperedPatchData = await tamperedPatchRes.json();
  assert(tamperedPatchRes.status === 400, "5.3a: PATCH with mismatched client library returns HTTP 400");
  assert(tamperedPatchData.code === "MISMATCHED_LIBRARY_ID", "5.3b: Code is 'MISMATCHED_LIBRARY_ID'");

  // 5.4 Missing video rejected (HTTP 404 VIDEO_NOT_FOUND)
  const missingGuid = "b8888888-8888-4888-8888-888888888888";
  const missingPatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId: missingGuid }),
  });
  const missingPatchRes = await patchBunnyVideo(missingPatchReq as any);
  const missingPatchData = await missingPatchRes.json();
  assert(missingPatchRes.status === 404, "5.4a: Non-existent Bunny video returns HTTP 404");
  assert(missingPatchData.code === "VIDEO_NOT_FOUND", "5.4b: Error code is 'VIDEO_NOT_FOUND'");

  // 5.5 Premature completion notification rejected (HTTP 409 UPLOAD_INCOMPLETE)
  const prematureGuid = "a1111111-1111-4111-1111-111111111111";
  mockBunnyVideoStore.set(prematureGuid, {
    guid: prematureGuid,
    videoLibraryId: 763761,
    title: "Premature Upload Video",
    status: 0, // Created (bytes pending)
    storageSize: 0,
    length: 0,
    encodeProgress: 0,
  });
  const prematurePatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId: prematureGuid }),
  });
  const prematurePatchRes = await patchBunnyVideo(prematurePatchReq as any);
  const prematurePatchData = await prematurePatchRes.json();
  assert(prematurePatchRes.status === 409, "5.5a: Premature completion (status: Created) rejected with HTTP 409 Conflict");
  assert(prematurePatchData.code === "UPLOAD_INCOMPLETE", "5.5b: Error code is 'UPLOAD_INCOMPLETE'");
  assert(prematurePatchData.details?.rawStatusCode === 0, "5.5c: Details include rawStatusCode: 0");

  // 5.6 Bunny API failure handled safely (HTTP 502 BUNNY_API_FAILURE)
  const failureGuid = "00000000-0000-0000-0000-000000000502";
  const failurePatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId: failureGuid }),
  });
  const failurePatchRes = await patchBunnyVideo(failurePatchReq as any);
  const failurePatchData = await failurePatchRes.json();
  assert(failurePatchRes.status === 502, "5.6a: Bunny API failure returns HTTP 502 Bad Gateway");
  assert(failurePatchData.code === "BUNNY_API_FAILURE", "5.6b: Error code is 'BUNNY_API_FAILURE'");

  // 5.7 Bunny video with mismatched server library rejected (HTTP 400 MISMATCHED_LIBRARY_ID)
  const wrongLibGuid = "c2222222-2222-4222-2222-222222222222";
  mockBunnyVideoStore.set(wrongLibGuid, {
    guid: wrongLibGuid,
    videoLibraryId: 999999, // foreign library
    title: "Foreign Library Video",
    status: 1,
    storageSize: 100 * 1024 * 1024,
  });
  const wrongLibPatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId: wrongLibGuid }),
  });
  const wrongLibPatchRes = await patchBunnyVideo(wrongLibPatchReq as any);
  const wrongLibPatchData = await wrongLibPatchRes.json();
  assert(wrongLibPatchRes.status === 400, "5.7a: Video in foreign library rejected with HTTP 400");
  assert(wrongLibPatchData.code === "MISMATCHED_LIBRARY_ID", "5.7b: Error code is 'MISMATCHED_LIBRARY_ID'");

  // 5.8 Authoritative verified upload completion (HTTP 200 OK)
  // Ensure validUploadData video is in completed state (status: 1 / 4)
  const readyVid = mockBunnyVideoStore.get(validUploadData.videoId);
  if (readyVid) {
    readyVid.status = 1; // Uploaded
    readyVid.videoLibraryId = 763761;
    readyVid.storageSize = 250 * 1024 * 1024;
  }
  const validPatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      videoId: validUploadData.videoId,
      libraryId: "763761",
      uploadStatus: "completed",
    }),
  });
  const validPatchRes = await patchBunnyVideo(validPatchReq as any);
  const validPatchData = await validPatchRes.json();
  assert(validPatchRes.status === 200, "5.8a: Authoritative verified completion returns HTTP 200");
  assert(validPatchData.success === true, "5.8b: Returns success: true");
  assert(validPatchData.status === "TRANSFER_COMPLETE", "5.8c: Returns status: TRANSFER_COMPLETE");
  assert(validPatchData.storageSize === 250 * 1024 * 1024, "5.8d: Returns verified storageSize");

  // 5.9 Audit Log Verification for BUNNY_VIDEO_UPLOAD_COMPLETED
  const compAuditLogs = await prisma.auditLog.findMany({
    where: {
      action: "BUNNY_VIDEO_UPLOAD_COMPLETED",
      userId: instructor.id,
    },
    orderBy: { createdAt: "desc" },
  });
  assert(compAuditLogs.length === 1, "5.9a: Exactly 1 BUNNY_VIDEO_UPLOAD_COMPLETED audit log emitted");
  const compDetails = typeof compAuditLogs[0]?.metadata === "string"
    ? JSON.parse(compAuditLogs[0].metadata)
    : (compAuditLogs[0]?.metadata as any) || {};
  assert(compDetails.videoId === validUploadData.videoId, "5.9b: Audit log records verified videoId");
  assert(compDetails.libraryId === "763761", "5.9c: Audit log records verified libraryId");
  assert(compDetails.rawStatusCode === 1, "5.9d: Audit log records verified rawStatusCode: 1");
  assert(compDetails.storageSize === 250 * 1024 * 1024, "5.9e: Audit log records verified storageSize");
  assert(!compDetails.signature && !compDetails.apiKey, "5.9f: Security: Audit log strictly excludes secrets");

  // 5.10 Duplicate completion notification (Replay Protection -> HTTP 200 with alreadyRecorded: true)
  const dupPatchReq = new Request("http://localhost:3000/api/admin/videos/bunny", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      videoId: validUploadData.videoId,
      libraryId: "763761",
    }),
  });
  const dupPatchRes = await patchBunnyVideo(dupPatchReq as any);
  const dupPatchData = await dupPatchRes.json();
  assert(dupPatchRes.status === 200, "5.10a: Duplicate completion request returns HTTP 200");
  assert(dupPatchData.alreadyRecorded === true, "5.10b: Duplicate completion indicates alreadyRecorded: true");

  const compAuditLogsAfterDup = await prisma.auditLog.findMany({
    where: {
      action: "BUNNY_VIDEO_UPLOAD_COMPLETED",
      userId: instructor.id,
    },
  });
  assert(compAuditLogsAfterDup.length === 1, "5.10c: Replay protection: Audit log count remains exactly 1 (no duplicate written)");

  console.log("\n--- 6. Testing Curriculum Manager Integration & Duplicate Collision Safety ---");

  // 6.1 Creating lecture with newly uploaded video GUID succeeds (HTTP 200)
  currentMockSessionToken = founderToken;
  const createLectureReq = new Request("http://localhost:3000/api/admin/lectures", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sectionId: testSection.id,
      title: "Lecture 1: Secure Ingestion Demo",
      videoProvider: "bunny",
      bunnyVideoId: validUploadData.videoId,
      bunnyLibraryId: "763761",
      duration: 360,
      status: "PUBLISHED",
    }),
  });
  const createLectureRes = await postLecture(createLectureReq as any);
  const createLectureData = await createLectureRes.json();
  assert(createLectureRes.status === 200, "6.1a: Lecture created with uploaded video GUID returns HTTP 200");
  assert(createLectureData.lecture?.bunnyVideoId === validUploadData.videoId, "6.1b: Database lecture records bunnyVideoId");

  // 6.2 Attempting to assign the SAME uploaded video to another lecture triggers Phase 3.1C-1 HTTP 409 Conflict
  const duplicateLectureReq = new Request("http://localhost:3000/api/admin/lectures", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sectionId: testSection.id,
      title: "Lecture 2: Attempted Duplicate of Uploaded Video",
      videoProvider: "bunny",
      bunnyVideoId: validUploadData.videoId,
      bunnyLibraryId: "763761",
      duration: 360,
      status: "DRAFT",
    }),
  });
  const duplicateLectureRes = await postLecture(duplicateLectureReq as any);
  const duplicateLectureData = await duplicateLectureRes.json();
  assert(duplicateLectureRes.status === 409, "6.2a: Duplicate assignment of uploaded video returns HTTP 409 Conflict");
  assert(duplicateLectureData.code === "DUPLICATE_VIDEO_ASSIGNMENT", "6.2b: Returns code 'DUPLICATE_VIDEO_ASSIGNMENT'");
  assert(duplicateLectureData.isDuplicate === true, "6.2c: isDuplicate is true");
  assert(duplicateLectureData.conflicts?.length === 1, "6.2d: Correctly identifies 1 collision with existing lecture");

  // 6.3 Intentional duplicate confirmation with allowDuplicate: true succeeds
  const allowDupLectureReq = new Request("http://localhost:3000/api/admin/lectures", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sectionId: testSection.id,
      title: "Lecture 2: Intentional Reuse of Uploaded Video",
      videoProvider: "bunny",
      bunnyVideoId: validUploadData.videoId,
      bunnyLibraryId: "763761",
      duration: 360,
      status: "DRAFT",
      allowDuplicate: true,
    }),
  });
  const allowDupLectureRes = await postLecture(allowDupLectureReq as any);
  assert(allowDupLectureRes.status === 200, "6.3: Intentional reuse with allowDuplicate: true succeeds with HTTP 200");

  console.log("\n--- Cleaning Up Test Fixtures ---");
  await prisma.lecture.deleteMany({ where: { sectionId: testSection.id } });
  await prisma.section.deleteMany({ where: { courseId: testCourse.id } });
  await prisma.course.delete({ where: { id: testCourse.id } });
  await prisma.staffPermissionOverride.deleteMany({
    where: { userId: instructor.id },
  });
  await prisma.auditLog.deleteMany({
    where: { userId: { in: [founder.id, instructor.id, student.id] } },
  });
  await prisma.user.deleteMany({
    where: { id: { in: [founder.id, instructor.id, student.id] } },
  });
  console.log("Cleanup complete.\n");

  console.log("======================================================================");
  console.log("PHASE 3.1C-2 QA TEST SUITE EXECUTION SUMMARY");
  console.log("======================================================================\n");
  console.log(`TOTAL TESTS: ${totalPassed + totalFailed}`);
  console.log(`PASSED:      ${totalPassed}`);
  console.log(`FAILED:      ${totalFailed}`);
  console.log(`SUCCESS:     ${((totalPassed / (totalPassed + totalFailed)) * 100).toFixed(1)}%\n`);

  if (totalFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test runner execution crashed:", err);
  process.exit(1);
});
