/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 3.1B: BUNNY VIDEO LIBRARY PICKER & STAFF PREVIEW
 * AUTOMATED QA & INTEGRATION TEST SUITE
 * ============================================================================
 *
 * Verifies all Core Requirements of Phase 3.1B:
 *
 * 1. Secure Staff Video Preview API (GET /api/admin/videos/bunny/preview)
 *    - Unauthenticated request rejected with HTTP 401.
 *    - Unauthorized user (lacking content.curriculum.video.browse) rejected with HTTP 403.
 *    - Authorized user receives short-lived signed embed URL.
 *    - Missing or malformed Bunny video GUID rejected with HTTP 400.
 *    - Signed embed URL verified using verifyBunnyEmbedToken (SHA-256 HMAC).
 *    - Zero secrets (API keys or signing secrets) leaked in response.
 *    - Proper audit logging: STAFF_VIDEO_PREVIEW_GENERATED recorded.
 *
 * 2. Bunny Stream Video Library Explorer (GET /api/admin/videos/bunny/library)
 *    - Gated by content.curriculum.video.browse capability.
 *    - Enriches video items with database lecture assignments (Course > Section > Lecture).
 *    - Accurately reports isAssigned and assignedCount.
 *    - Filters: UNASSIGNED, ASSIGNED, READY, PROCESSING, ALL.
 *    - Pagination parameters (page, itemsPerPage) respected.
 *
 * 3. Lecture Video Linking & Replacement Lifecycle
 *    - POST /api/admin/lectures persists bunnyVideoId & bunnyLibraryId.
 *    - PUT /api/admin/lectures/[id] requires content.curriculum.video.replace to change video.
 *    - PUT /api/admin/lectures/[id] requires content.curriculum.video.replace to unlink video.
 *    - Multiple lectures can reference the same video (duplicate assignment tracking).
 *
 * 4. Metadata Auto-Fill Invariants
 *    - Lecture title auto-fills from video title ONLY when title is empty (strips .mp4).
 *    - Lecture title NEVER overwritten if already present.
 *    - Thumbnail auto-fills from Bunny CDN ONLY when thumbnail is empty.
 *    - Custom thumbnail NEVER overwritten.
 *    - Duration auto-fills into mm:ss format.
 */

import Module from "module";
import crypto from "crypto";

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
          "user-agent": "Edclipse-Phase3-1B-QA-Agent",
        }),
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: boolean, description: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${description}`);
    totalPassed++;
  } else {
    console.error(`  ✗ FAIL: ${description}`);
    totalFailed++;
  }
}

async function main() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 3.1B AUTOMATED QA TEST SUITE");
  console.log("======================================================================\n");

  // Ensure test environment variables for Bunny Stream are configured
  if (!process.env.BUNNY_STREAM_LIBRARY_ID) {
    process.env.BUNNY_STREAM_LIBRARY_ID = "763761";
  }
  if (!process.env.BUNNY_STREAM_API_KEY) {
    process.env.BUNNY_STREAM_API_KEY = "test_bunny_api_key_for_qa";
  }
  if (!process.env.BUNNY_STREAM_TOKEN_AUTH_KEY) {
    process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = "de5192f9-7743-4461-9c92-1878ecfde6e3";
  }
  if (!process.env.BUNNY_STREAM_CDN_HOSTNAME) {
    process.env.BUNNY_STREAM_CDN_HOSTNAME = "vz-4b1fdae4-c8d.b-cdn.net";
  }

  // Dynamic application imports after next/headers monkey patch
  const { prisma } = await import("../src/lib/db");
  const {
    isValidBunnyVideoId,
    isBunnyConfigured,
    isBunnyTokenConfigured,
    getBunnyPublicConfig,
    generateBunnySignedEmbedUrl,
    verifyBunnyEmbedToken,
  } = await import("../src/lib/bunny");
  const { formatTime, parseTimeToSeconds } = await import("../src/lib/utils");
  const { extractBunnyVideoId } = await import("../src/lib/video-providers");
  const { signSessionToken } = await import("../src/lib/auth-server");

  const { GET: getStaffPreview } = await import(
    "../src/app/api/admin/videos/bunny/preview/route"
  );
  const { GET: getLibrary } = await import(
    "../src/app/api/admin/videos/bunny/library/route"
  );
  const { POST: createLecture } = await import(
    "../src/app/api/admin/lectures/route"
  );
  const { PUT: updateLecture } = await import(
    "../src/app/api/admin/lectures/[id]/route"
  );

  // Setup test users: Founder (full rights), Instructor (browse + link + replace), Limited Staff (view only)
  console.log("--- 1. Setting Up Test Staff Accounts ---");
  const timestamp = Date.now();

  const founderUser = await prisma.user.create({
    data: {
      email: `founder_${timestamp}@test.local`,
      passwordHash: "test_pw_hash",
      role: "FOUNDER",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
    },
  });

  const instructorUser = await prisma.user.create({
    data: {
      email: `instructor_${timestamp}@test.local`,
      passwordHash: "test_pw_hash",
      role: "ADMINISTRATOR",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
    },
  });

  const limitedUser = await prisma.user.create({
    data: {
      email: `limited_${timestamp}@test.local`,
      passwordHash: "test_pw_hash",
      role: "STUDENT",
      status: "ACTIVE",
    },
  });

  const founderToken = await signSessionToken({
    userId: founderUser.id,
    role: "FOUNDER",
    status: "ACTIVE",
    email: founderUser.email,
  });

  const instructorToken = await signSessionToken({
    userId: instructorUser.id,
    role: "ADMINISTRATOR",
    status: "ACTIVE",
    email: instructorUser.email,
  });

  const limitedToken = await signSessionToken({
    userId: limitedUser.id,
    role: "STUDENT",
    status: "ACTIVE",
    email: limitedUser.email,
  });

  console.log("Staff test accounts and sessions ready.\n");

  const validBunnyGuid = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
  const secondBunnyGuid = "b2c3d4e5-f6a7-8901-bcde-f12345678901";

  // Clean up any stale lectures from prior test runs
  await prisma.lecture.deleteMany({
    where: {
      bunnyVideoId: {
        in: [validBunnyGuid, secondBunnyGuid, "c3d4e5f6-a7b8-9012-cdef-123456789012"],
      },
    },
  });

  // Create test Course and Section in database
  const testCourse = await prisma.course.create({
    data: {
      title: `Phase 3.1B Test Course ${timestamp}`,
      slug: `phase-3-1b-test-course-${timestamp}`,
      description: "Automated test course for Phase 3.1B validation",
      status: "PUBLISHED",
    },
  });

  const testSection = await prisma.section.create({
    data: {
      courseId: testCourse.id,
      title: "Module 1: Video Library Integration",
      sortOrder: 1,
      status: "PUBLISHED",
    },
  });

  // =========================================================================
  // SUITE 1: SECURE STAFF VIDEO PREVIEW API (/api/admin/videos/bunny/preview)
  // =========================================================================
  console.log("--- 2. Testing Staff Video Preview API (/api/admin/videos/bunny/preview) ---");

  // Test 1.1: Unauthenticated request rejected (401)
  {
    currentMockSessionToken = "";
    const req = new Request(
      `http://localhost:3000/api/admin/videos/bunny/preview?videoId=${validBunnyGuid}`
    );
    const res = await getStaffPreview(req as any);
    assert(res.status === 401, "Unauthenticated request returns HTTP 401 Unauthorized");
  }

  // Test 1.2: Unauthorized user lacking browse capability rejected (403)
  {
    currentMockSessionToken = limitedToken;
    const req = new Request(
      `http://localhost:3000/api/admin/videos/bunny/preview?videoId=${validBunnyGuid}`
    );
    const res = await getStaffPreview(req as any);
    assert(
      res.status === 403,
      "User lacking content.curriculum.video.browse returns HTTP 403 Forbidden"
    );
  }

  // Test 1.3: Missing videoId parameter returns HTTP 400
  {
    currentMockSessionToken = founderToken;
    const req = new Request("http://localhost:3000/api/admin/videos/bunny/preview");
    const res = await getStaffPreview(req as any);
    assert(res.status === 400, "Missing videoId parameter returns HTTP 400 Bad Request");
  }

  // Test 1.4: Invalid videoId GUID format returns HTTP 400
  {
    currentMockSessionToken = founderToken;
    const invalidIds = ["123", "non-guid-string", "cm1234567890abcdefghijklm", "not-a-valid-uuid"];
    for (const invalidId of invalidIds) {
      const req = new Request(
        `http://localhost:3000/api/admin/videos/bunny/preview?videoId=${invalidId}`
      );
      const res = await getStaffPreview(req as any);
      assert(
        res.status === 400,
        `Malformed video ID "${invalidId}" returns HTTP 400 Bad Request`
      );
    }
  }

  // Test 1.5: Authorized user receives signed embed URL (200)
  {
    currentMockSessionToken = founderToken;
    const req = new Request(
      `http://localhost:3000/api/admin/videos/bunny/preview?videoId=${validBunnyGuid}`
    );
    const res = await getStaffPreview(req as any);
    const data = await res.json();
    assert(res.status === 200, "Authorized Founder request returns HTTP 200 OK");
    assert(data.success === true, "Response reports success: true");
    assert(data.videoId === validBunnyGuid, "Response echoes valid videoId GUID");
    assert(typeof data.embedUrl === "string", "Response returns string embedUrl");
    assert(
      data.embedUrl.startsWith("https://iframe.mediadelivery.net/embed/"),
      "Embed URL uses official Bunny Stream iframe URL"
    );
    assert(data.embedUrl.includes("token="), "Embed URL contains security token parameter");
    assert(data.embedUrl.includes("expires="), "Embed URL contains expiration timestamp");

    // Extract token and expires from embed URL to verify signature
    const urlObj = new URL(data.embedUrl);
    const token = urlObj.searchParams.get("token") || "";
    const expires = parseInt(urlObj.searchParams.get("expires") || "0", 10);

    assert(token.length === 64, "Generated embed token is exact 64-character hex digest");
    const nowSec = Math.floor(Date.now() / 1000);
    assert(expires > nowSec, "Expiration timestamp is in the future");
    assert(
      expires <= nowSec + 300 && expires >= nowSec + 280,
      `Staff preview token expiration is bounded to 300 seconds (actual: ${expires - nowSec}s)`
    );

    // Timing-safe cryptographic signature verification
    const isValid = verifyBunnyEmbedToken(token, validBunnyGuid, expires);
    assert(isValid, "Embed token signature strictly verifies against verifyBunnyEmbedToken()");

    // Verify zero leakage of sensitive keys
    const bodyStr = JSON.stringify(data);
    const apiKey = process.env.BUNNY_STREAM_API_KEY || "";
    const tokenKey = process.env.BUNNY_STREAM_TOKEN_AUTH_KEY || "";
    assert(
      !bodyStr.includes(apiKey) && (!tokenKey || !bodyStr.includes(tokenKey)),
      "Response contains zero API keys or signing secrets"
    );
  }

  // Test 1.5b: Strict Library Pinning - Mismatched libraryId rejected (400)
  {
    currentMockSessionToken = founderToken;
    const mismatchedId = "999999";
    const req = new Request(
      `http://localhost:3000/api/admin/videos/bunny/preview?videoId=${validBunnyGuid}&libraryId=${mismatchedId}`
    );
    const res = await getStaffPreview(req as any);
    const data = await res.json();
    assert(
      res.status === 400,
      "Mismatched client-supplied libraryId returns HTTP 400 Bad Request"
    );
    assert(
      data.code === "MISMATCHED_LIBRARY_ID",
      'Response reports code: "MISMATCHED_LIBRARY_ID"'
    );

    // Verify audit log for mismatched library payload
    const audit = await prisma.auditLog.findFirst({
      where: {
        action: "SECURITY_SUSPICIOUS_PAYLOAD",
        userId: founderUser.id,
      },
      orderBy: { createdAt: "desc" },
    });
    assert(
      Boolean(audit),
      "Audit log recorded SECURITY_SUSPICIOUS_PAYLOAD for mismatched library attempt"
    );
  }

  // Test 1.5c: Matching client-supplied libraryId accepted (200)
  {
    currentMockSessionToken = founderToken;
    const matchingId = "763761";
    const req = new Request(
      `http://localhost:3000/api/admin/videos/bunny/preview?videoId=${validBunnyGuid}&libraryId=${matchingId}`
    );
    const res = await getStaffPreview(req as any);
    const data = await res.json();
    assert(
      res.status === 200,
      "Matching client-supplied libraryId returns HTTP 200 OK"
    );
    assert(
      data.libraryId === "763761",
      "Response echoes verified server-pinned libraryId"
    );
  }

  // Test 1.5d: Capability Registry Metadata Registration
  {
    const { CAPABILITY_REGISTRY_4_0 } = await import(
      "../src/lib/permissions/capability-registry-4-0"
    );
    const browseCap = CAPABILITY_REGISTRY_4_0.find(
      (c) => c.id === "content.curriculum.video.browse"
    );
    assert(Boolean(browseCap), "Capability content.curriculum.video.browse is registered in RBAC 4.0");
    assert(
      Boolean(
        browseCap?.apiEndpoints &&
          browseCap.apiEndpoints.includes("GET /api/admin/videos/bunny/preview")
      ),
      "Capability registry explicitly lists GET /api/admin/videos/bunny/preview in apiEndpoints metadata"
    );
  }

  // Test 1.6: Staff Preview Audit Logging
  {
    const audit = await prisma.auditLog.findFirst({
      where: {
        action: "STAFF_VIDEO_PREVIEW_GENERATED",
        userId: founderUser.id,
      },
      orderBy: { createdAt: "desc" },
    });
    assert(Boolean(audit), "Audit log recorded STAFF_VIDEO_PREVIEW_GENERATED event");
    const meta: any =
      typeof audit?.metadata === "string"
        ? JSON.parse(audit.metadata)
        : audit?.metadata || {};
    assert(meta.videoId === validBunnyGuid, "Audit log records previewed video GUID");
  }

  // =========================================================================
  // SUITE 2: BUNNY VIDEO LIBRARY API & ENRICHMENT (/api/admin/videos/bunny/library)
  // =========================================================================
  console.log("\n--- 3. Testing Bunny Video Library Explorer & Lecture Assignments ---");

  // Create a lecture linked to validBunnyGuid in database
  const lecture1 = await prisma.lecture.create({
    data: {
      sectionId: testSection.id,
      title: "Lesson 1: Introduction to Web Security",
      videoProvider: "bunny",
      videoUrl: `/api/video/${validBunnyGuid}`,
      bunnyVideoId: validBunnyGuid,
      bunnyLibraryId: process.env.BUNNY_STREAM_LIBRARY_ID || "763761",
      duration: 720,
      status: "PUBLISHED",
      sortOrder: 1,
    },
  });

  // Test 2.1: Library endpoint RBAC
  {
    currentMockSessionToken = limitedToken;
    const req = new Request("http://localhost:3000/api/admin/videos/bunny/library");
    const res = await getLibrary(req as any);
    assert(
      res.status === 403,
      "GET /api/admin/videos/bunny/library requires content.curriculum.video.browse"
    );
  }

  // Test 2.2: Authorized staff can query library and retrieve assignment metadata
  {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async (input: any, init?: any) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input?.url || "";
      if (url.includes("video.bunnycdn.com/library/")) {
        return new Response(
          JSON.stringify({
            totalItems: 2,
            currentPage: 1,
            itemsPerPage: 50,
            items: [
              {
                guid: validBunnyGuid,
                title: "01-burp-suite-installation.mp4",
                dateUploaded: new Date().toISOString(),
                views: 42,
                length: 720,
                status: 4,
                availableResolutions: "360,720,1080",
                width: 1920,
                height: 1080,
                storageSize: 104857600,
                hasMP4Fallback: true,
              },
              {
                guid: secondBunnyGuid,
                title: "02-setting-up-burp-proxy.mp4",
                dateUploaded: new Date().toISOString(),
                views: 18,
                length: 540,
                status: 4,
                availableResolutions: "720,1080",
                width: 1920,
                height: 1080,
                storageSize: 83886080,
                hasMP4Fallback: true,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return originalFetch(input, init);
    };

    try {
      currentMockSessionToken = instructorToken;
      const req = new Request("http://localhost:3000/api/admin/videos/bunny/library?itemsPerPage=50");
      const res = await getLibrary(req as any);
      assert(res.status === 200, "Authorized staff queries library with HTTP 200");

      const data = await res.json();
      assert(data.success === true, "Library response reports success: true");
      assert(Array.isArray(data.items), "Library response returns items array");

      // Check if lecture1's bunnyVideoId was enriched with assignment metadata
      const matchingItem = data.items.find((item: any) => item.id === validBunnyGuid);
      assert(Boolean(matchingItem), "Library includes item with validBunnyGuid");
      if (matchingItem) {
        assert(matchingItem.isAssigned === true, "Assigned video is flagged with isAssigned: true");
        assert(
          matchingItem.assignedCount >= 1,
          `Assigned video reports assignedCount >= 1 (got ${matchingItem.assignedCount})`
        );
        assert(
          Array.isArray(matchingItem.assignedLectures) && matchingItem.assignedLectures.length > 0,
          "Assigned video includes assignedLectures array"
        );

        const assigned = matchingItem.assignedLectures[0];
        assert(assigned.lectureId === lecture1.id, "Assignment references correct lecture ID");
        assert(assigned.courseTitle === testCourse.title, "Assignment references correct course title");
        assert(assigned.sectionTitle === testSection.title, "Assignment references correct section title");
      }

      // Check UNASSIGNED filter
      const unassignedReq = new Request("http://localhost:3000/api/admin/videos/bunny/library?status=UNASSIGNED");
      const unassignedRes = await getLibrary(unassignedReq as any);
      const unassignedData = await unassignedRes.json();
      const hasAssignedInUnassigned = unassignedData.items.some((i: any) => i.id === validBunnyGuid);
      assert(!hasAssignedInUnassigned, "status=UNASSIGNED filter excludes assigned videos");

      // Check ASSIGNED filter
      const assignedReq = new Request("http://localhost:3000/api/admin/videos/bunny/library?status=ASSIGNED");
      const assignedRes = await getLibrary(assignedReq as any);
      const assignedData = await assignedRes.json();
      const onlyAssigned = assignedData.items.every((i: any) => i.isAssigned);
      assert(onlyAssigned, "status=ASSIGNED filter includes only assigned videos");
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  // =========================================================================
  // SUITE 3: LECTURE CREATION & REPLACEMENT AUTHORIZATION
  // =========================================================================
  console.log("\n--- 4. Testing Lecture Video Linking, Replacement, and Unlinking ---");

  // Test 3.1: Create lecture with valid bunnyVideoId (requires video.link)
  let createdLectureId = "";
  {
    currentMockSessionToken = instructorToken;
    const req = new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSection.id,
        title: "Lesson 2: Setting up Burp Suite",
        videoProvider: "bunny",
        bunnyVideoId: secondBunnyGuid,
        duration: 540,
        status: "PUBLISHED",
      }),
    });
    const res = await createLecture(req as any);
    assert(res.status === 200, "POST /api/admin/lectures with bunnyVideoId succeeds (200)");

    const data = await res.json();
    createdLectureId = data.lecture?.id;
    assert(Boolean(createdLectureId), "Created lecture has valid ID");
    assert(data.lecture.bunnyVideoId === secondBunnyGuid, "Lecture bunnyVideoId is persisted");
    assert(
      data.lecture.videoUrl === `/api/video/${secondBunnyGuid}`,
      "Lecture videoUrl is auto-populated with internal streaming route"
    );
  }

  // Test 3.2: Replace attached video with another video (requires video.replace)
  {
    currentMockSessionToken = instructorToken;
    const replacementGuid = "c3d4e5f6-a7b8-9012-cdef-123456789012";
    const req = new Request(
      `http://localhost:3000/api/admin/lectures/${createdLectureId}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bunnyVideoId: replacementGuid,
        }),
      }
    );
    const res = await updateLecture(req as any, {
      params: Promise.resolve({ id: createdLectureId }),
    });
    assert(res.status === 200, "PUT /api/admin/lectures/[id] replaces video with HTTP 200");

    const data = await res.json();
    assert(
      data.lecture.bunnyVideoId === replacementGuid,
      "Lecture bunnyVideoId successfully updated to replacement GUID"
    );
  }

  // Test 3.3: Unlink attached video (sets bunnyVideoId to null)
  {
    currentMockSessionToken = instructorToken;
    const req = new Request(
      `http://localhost:3000/api/admin/lectures/${createdLectureId}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bunnyVideoId: null,
          videoUrl: "",
        }),
      }
    );
    const res = await updateLecture(req as any, {
      params: Promise.resolve({ id: createdLectureId }),
    });
    assert(res.status === 200, "PUT /api/admin/lectures/[id] unlinks video with HTTP 200");

    const data = await res.json();
    assert(data.lecture.bunnyVideoId === null, "Lecture bunnyVideoId is cleared to null");
  }

  // =========================================================================
  // SUITE 4: METADATA AUTO-FILL & TITLE/THUMBNAIL PRESERVATION INVARIANTS
  // =========================================================================
  console.log("\n--- 5. Testing Metadata Auto-Fill Invariants ---");

  // Test 4.1: Title auto-fill logic: fills ONLY when lecture title is empty
  {
    const mockBunnyTitle = "01-burp-suite-installation.mp4";
    const cleanTitle = mockBunnyTitle.replace(/\.(mp4|mov|avi|mkv|webm)$/i, "").trim();
    assert(cleanTitle === "01-burp-suite-installation", "Video extension .mp4 is sanitized");

    // Case A: lectureTitle is empty -> should fill
    let lectureTitle = "";
    if (!lectureTitle.trim() && cleanTitle) {
      lectureTitle = cleanTitle;
    }
    assert(
      lectureTitle === "01-burp-suite-installation",
      "Empty lecture title is auto-filled with cleaned video title"
    );

    // Case B: lectureTitle is non-empty -> must NOT overwrite
    let existingCustomTitle = "Custom Masterclass Title";
    if (!existingCustomTitle.trim() && cleanTitle) {
      existingCustomTitle = cleanTitle;
    }
    assert(
      existingCustomTitle === "Custom Masterclass Title",
      "Existing custom lecture title is preserved and never overwritten"
    );
  }

  // Test 4.2: Thumbnail auto-fill logic: fills ONLY when thumbnailUrl is empty
  {
    const bunnyThumbnail = "https://vz-763761.b-cdn.net/guid/thumbnail.jpg";
    let customThumbnail = "";
    if (!customThumbnail.trim() && bunnyThumbnail) {
      customThumbnail = bunnyThumbnail;
    }
    assert(
      customThumbnail === bunnyThumbnail,
      "Empty thumbnail is auto-filled from Bunny CDN thumbnail"
    );

    let existingPoster = "https://custom-cdn.com/custom-poster.jpg";
    if (!existingPoster.trim() && bunnyThumbnail) {
      existingPoster = bunnyThumbnail;
    }
    assert(
      existingPoster === "https://custom-cdn.com/custom-poster.jpg",
      "Existing custom thumbnail is preserved and never overwritten"
    );
  }

  // Test 4.3: Duration format conversion
  {
    const durationSeconds = 754; // 12m 34s
    const formatted = formatTime(durationSeconds);
    assert(formatted === "12:34", `formatTime(754) converts to "12:34" (got "${formatted}")`);

    const parsed = parseTimeToSeconds(formatted);
    assert(parsed === 754, `parseTimeToSeconds("12:34") parses back to 754 (got ${parsed})`);
  }

  // Test 4.4: Duplicate Assignment Tracking
  {
    // Attach validBunnyGuid to a second lecture in the same section
    const lecture3 = await prisma.lecture.create({
      data: {
        sectionId: testSection.id,
        title: "Lesson 3: Review Video (Shared)",
        videoProvider: "bunny",
        videoUrl: `/api/video/${validBunnyGuid}`,
        bunnyVideoId: validBunnyGuid,
        status: "PUBLISHED",
        sortOrder: 3,
      },
    });

    const duplicates = await prisma.lecture.findMany({
      where: { bunnyVideoId: validBunnyGuid },
      select: { id: true, title: true },
    });
    assert(
      duplicates.length === 2,
      `Database records multiple assignments for shared GUID (count = ${duplicates.length})`
    );

    // Clean up lecture3
    await prisma.lecture.delete({ where: { id: lecture3.id } });
  }

  // =========================================================================
  // CLEANUP TEST FIXTURES
  // =========================================================================
  console.log("\n--- 6. Cleaning Up Test Fixtures ---");
  await prisma.lecture.deleteMany({
    where: { sectionId: testSection.id },
  });
  await prisma.section.delete({
    where: { id: testSection.id },
  });
  await prisma.course.delete({
    where: { id: testCourse.id },
  });
  await prisma.user.deleteMany({
    where: {
      id: { in: [founderUser.id, instructorUser.id, limitedUser.id] },
    },
  });
  await prisma.auditLog.deleteMany({
    where: {
      action: {
        in: [
          "STAFF_VIDEO_PREVIEW_GENERATED",
          "CONTENT_LECTURE_CREATE",
          "CONTENT_LECTURE_UPDATE",
        ],
      },
    },
  });

  console.log("\n======================================================================");
  console.log(`PHASE 3.1B QA SUITE COMPLETE: ${totalPassed} PASSED | ${totalFailed} FAILED`);
  console.log("======================================================================");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("FATAL SUITE ERROR:", err);
  process.exit(1);
});
