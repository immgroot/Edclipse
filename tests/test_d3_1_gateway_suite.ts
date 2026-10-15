/**
 * ============================================================================
 * EDCLIPSE DESKTOP — PHASE D3.1 SECURE VIDEO API GATEWAY TEST SUITE
 * ============================================================================
 *
 * Verifies server-authoritative video gateway endpoints under /api/desktop/videos/
 * including library browsing, video status, single details, lecture assignments,
 * signed embed previews, strict library pinning, RBAC 4.0 capability resolution,
 * device trust, rate limiting, and zero credential leakage.
 */

import Module from "module";
import crypto from "crypto";
import { NextRequest } from "next/server";
import { SignJWT } from "jose";

// Setup hermetic test environment variables
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "edclipse_staging_development_session_secret_32_chars_long_minimum";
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
  staffBranchId?: string | null;
  staffBranch?: any;
  staffRoleId?: string | null;
  staffRole?: any;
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
    id: "usr_instructor_01",
    name: "Marcus Sterling",
    email: "instructor@edclipse.com",
    role: "INSTRUCTOR",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    sessionVersion: 1,
  },
  {
    id: "usr_denied_staff_01",
    name: "Restricted Staff",
    email: "restricted@edclipse.com",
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

const mockLectures = [
  {
    id: "lec_eth_01",
    title: "001 Teaser - Hacking Windows 11 & Accessing the Webcam",
    status: "PUBLISHED",
    duration: 441,
    bunnyVideoId: "a8f4c21e-7b3a-4e92-91f8-00e234ab291a",
    section: {
      id: "sec_eth_01",
      title: "1-01 - Course Introduction",
      course: {
        id: "crs_eth_01",
        title: "Learn Ethical Hacking From Scratch",
        slug: "learn-ethical-hacking-from-scratch",
      },
    },
  },
  {
    id: "lec_eth_02",
    title: "002 Course Overview & Lab Architecture",
    status: "PUBLISHED",
    duration: 620,
    bunnyVideoId: "b9c5d32f-8c4b-5f03-a2e9-11f345bc302b",
    section: {
      id: "sec_eth_01",
      title: "1-01 - Course Introduction",
      course: {
        id: "crs_eth_01",
        title: "Learn Ethical Hacking From Scratch",
        slug: "learn-ethical-hacking-from-scratch",
      },
    },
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
    findMany: async ({ where, select }: any) => {
      let filtered = [...mockLectures];
      if (where?.bunnyVideoId) {
        if (typeof where.bunnyVideoId === "string") {
          filtered = filtered.filter((l) => l.bunnyVideoId === where.bunnyVideoId);
        } else if (where.bunnyVideoId.in) {
          filtered = filtered.filter((l) => where.bunnyVideoId.in.includes(l.bunnyVideoId));
        }
      }
      return filtered;
    },
  },
  auditLog: {
    create: async ({ data }: any) => {
      mockAuditLogs.push(data);
      return data;
    },
  },
  rolePermission: { findMany: async () => [] },
  staffPermissionOverride: {
    findMany: async ({ where }: any) => {
      // Simulate DENY override on usr_denied_staff_01
      if (where?.userId === "usr_denied_staff_01") {
        return [
          {
            permission: "content.curriculum.video.browse",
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

// Module interception for hermetic staging execution
const originalLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "@/lib/db" || request.includes("/db") || request.endsWith("/db")) {
    return { prisma: mockPrisma };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

// Mock fetch for Bunny Stream REST API
const originalFetch = global.fetch;
global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const urlStr = String(input);

  // Bunny Stream List Videos
  if (urlStr.includes("video.bunnycdn.com/library/763761/videos?")) {
    const parsed = new URL(urlStr);
    const search = parsed.searchParams.get("search");
    const page = parseInt(parsed.searchParams.get("page") || "1", 10);
    const itemsPerPage = parseInt(parsed.searchParams.get("itemsPerPage") || "20", 10);

    let items = [
      {
        guid: "a8f4c21e-7b3a-4e92-91f8-00e234ab291a",
        title: "001 Teaser - Hacking Windows 11 & Accessing the Webcam.mp4",
        dateUploaded: "2026-10-14T10:00:00Z",
        views: 142,
        length: 441,
        status: 4, // Finished / READY
        storageSize: 52428800,
        availableResolutions: "1080p,720p,480p",
      },
      {
        guid: "b9c5d32f-8c4b-5f03-a2e9-11f345bc302b",
        title: "002 Course Overview & Lab Architecture.mp4",
        dateUploaded: "2026-10-14T11:00:00Z",
        views: 89,
        length: 620,
        status: 4, // Finished / READY
        storageSize: 73400320,
        availableResolutions: "1080p,720p,480p",
      },
      {
        guid: "c1a2b3c4-d5e6-4a5b-8c9d-0e1f2a3b4c5d",
        title: "Unassigned Buffer Overflow Deep Dive.mp4",
        dateUploaded: "2026-10-14T12:00:00Z",
        views: 12,
        length: 890,
        status: 2, // Processing
        storageSize: 104857600,
        availableResolutions: "720p",
      },
    ];

    if (search) {
      items = items.filter((i) => i.title.toLowerCase().includes(search.toLowerCase()));
    }

    return new Response(
      JSON.stringify({
        totalItems: items.length,
        currentPage: page,
        itemsPerPage,
        items,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  // Bunny Stream Single Video Status / Details
  if (urlStr.includes("video.bunnycdn.com/library/763761/videos/")) {
    const videoId = urlStr.split("/").pop()?.split("?")[0];
    if (videoId === "00000000-0000-0000-0000-000000000404") {
      return new Response(JSON.stringify({ message: "Video not found" }), { status: 404 });
    }

    return new Response(
      JSON.stringify({
        guid: videoId,
        title: "001 Teaser - Hacking Windows 11 & Accessing the Webcam.mp4",
        status: 4,
        length: 441,
        views: 142,
        storageSize: 52428800,
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  return originalFetch(input, init);
};

let passCount = 0;
let failCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    passCount++;
    console.log(`  [PASS] ${testName}`);
  } else {
    failCount++;
    console.error(`  [FAIL] ${testName} ${detail ? "— " + detail : ""}`);
  }
}

async function signTestToken(payload: {
  userId: string;
  role: string;
  deviceId: string;
  clientDeviceId: string;
  sessionVersion?: number;
  expiresIn?: string;
}): Promise<string> {
  const { getJwtSecret } = await import("@/lib/auth-secrets");
  return await new SignJWT({
    userId: payload.userId,
    role: payload.role,
    deviceId: payload.deviceId,
    clientDeviceId: payload.clientDeviceId,
    sessionVersion: payload.sessionVersion || 1,
    tokenType: "DESKTOP_ACCESS",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(payload.expiresIn || "15m")
    .sign(getJwtSecret());
}

async function runVideoGatewayTests() {
  console.log("============================================================================");
  console.log("EDCLIPSE DESKTOP — PHASE D3.1 SECURE VIDEO API GATEWAY TEST SUITE");
  console.log("============================================================================\n");

  const {
    deriveCodeChallenge,
    createDesktopAuthCode,
    exchangeDesktopAuthCode,
    revokeDesktopDevice,
  } = await import("@/lib/desktop-auth");
  const { GET: getLibrary } = await import("@/app/api/desktop/videos/library/route");
  const { GET: getStatus } = await import("@/app/api/desktop/videos/status/route");
  const { GET: getDetails } = await import("@/app/api/desktop/videos/details/route");
  const { GET: getAssignments } = await import("@/app/api/desktop/videos/assignments/route");
  const { GET: getPreview } = await import("@/app/api/desktop/videos/preview/route");

  async function enrollTestDevice(userId: string, clientDeviceId: string, label: string) {
    const verifier = "A".repeat(64);
    const challenge = deriveCodeChallenge(verifier);
    const code = await createDesktopAuthCode({
      userId,
      codeChallenge: challenge,
      redirectUri: "http://127.0.0.1:48201/callback",
      clientDeviceId,
      deviceLabel: label,
    });
    return await exchangeDesktopAuthCode({
      code,
      codeVerifier: verifier,
      clientDeviceId,
      deviceLabel: label,
    });
  }

  // Device registration fixtures
  const clientDeviceId = "test-win11-rtx5080-device-001";
  const founderEnroll = await enrollTestDevice("usr_founder_01", clientDeviceId, "Founder Workstation");
  const instructorEnroll = await enrollTestDevice("usr_instructor_01", "test-instructor-device-002", "Instructor Laptop");
  const deniedEnroll = await enrollTestDevice("usr_denied_staff_01", "test-denied-device-003", "Restricted Station");

  const validFounderToken = founderEnroll.accessToken!;
  const validInstructorToken = instructorEnroll.accessToken!;
  const deniedStaffToken = deniedEnroll.accessToken!;

  console.log("--- GROUP 1: AUTHENTICATION & SESSION VERIFICATION ---");

  // Test 1: Unauthenticated request
  const unauthRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library")
  );
  assert(unauthRes.status === 401, "Test 1: Unauthenticated request rejected with HTTP 401");

  // Test 2: Invalid authorization format
  const badHeaderRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: "Basic not_a_bearer_token" },
    })
  );
  assert(badHeaderRes.status === 401, "Test 2: Non-Bearer authorization rejected with HTTP 401");

  // Test 3: Tampered token signature
  const tamperedRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${validFounderToken.slice(0, -5)}abcde` },
    })
  );
  assert(tamperedRes.status === 401, "Test 3: Tampered JWT signature rejected with HTTP 401");

  // Test 4: Expired token
  const expiredToken = await signTestToken({
    userId: "usr_founder_01",
    role: "FOUNDER",
    deviceId: founderEnroll.device!.id,
    clientDeviceId,
    expiresIn: "-1s",
  });
  const expiredRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${expiredToken}` },
    })
  );
  assert(expiredRes.status === 401, "Test 4: Expired access token rejected with HTTP 401");

  // Test 5: Revoked device
  const toRevokeEnroll = await enrollTestDevice("usr_founder_01", "to-revoke-device-999", "Compromised Laptop");
  const revokingToken = toRevokeEnroll.accessToken!;
  await revokeDesktopDevice("usr_founder_01", "to-revoke-device-999", "TEST_SECURITY_REVOCATION");
  const revokedRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${revokingToken}` },
    })
  );
  assert(revokedRes.status === 403, "Test 5: Revoked device rejected with HTTP 403 DEVICE_REVOKED");

  // Test 6: Suspended staff user
  const suspendedToken = await signTestToken({
    userId: "usr_suspended_staff_01",
    role: "ADMINISTRATOR",
    deviceId: "dev_suspended",
    clientDeviceId: "suspended-device-001",
  });
  const suspendedRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${suspendedToken}` },
    })
  );
  assert(suspendedRes.status === 403, "Test 6: Suspended staff rejected with HTTP 403 STAFF_REVOKED");

  // Test 7: Non-staff account (Student)
  const studentToken = await signTestToken({
    userId: "usr_student_01",
    role: "STUDENT",
    deviceId: "dev_student",
    clientDeviceId: "student-device-001",
  });
  const studentRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${studentToken}` },
    })
  );
  assert(studentRes.status === 403, "Test 7: Student account rejected with HTTP 403 NOT_STAFF");

  // Test 8: Valid authenticated founder request
  const validRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${validFounderToken}` },
    })
  );
  assert(validRes.status === 200, "Test 8: Valid authenticated staff returns HTTP 200 OK");

  console.log("\n--- GROUP 2: RBAC 4.0 CAPABILITY ENFORCEMENT & BOUNDARIES ---");

  // Test 9: Denied staff override on content.curriculum.video.browse
  const deniedOverrideRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${deniedStaffToken}` },
    })
  );
  assert(
    deniedOverrideRes.status === 403,
    "Test 9: Personal DENY override blocks access with HTTP 403 INSUFFICIENT_CAPABILITY"
  );

  // Test 10: Founder unconditionally bypasses branch ceiling and access granted
  const founderCapRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${validFounderToken}` },
    })
  );
  const founderCapData = await founderCapRes.json();
  assert(
    founderCapRes.status === 200 && founderCapData.success === true,
    "Test 10: Founder absolute authority grants access to video library"
  );

  console.log("\n--- GROUP 3: LIBRARY BROWSER ENDPOINT (/api/desktop/videos/library) ---");

  // Test 11: Correct payload structure
  const libData = await (
    await getLibrary(
      new NextRequest("http://localhost:3000/api/desktop/videos/library", {
        headers: { authorization: `Bearer ${validFounderToken}` },
      })
    )
  ).json();

  assert(
    libData.success === true &&
      libData.libraryId === "763761" &&
      Array.isArray(libData.items) &&
      libData.totalItems >= 3,
    "Test 11: Library browser returns correct schema and total items count"
  );

  // Test 12: Pagination clamping (page < 1 -> 1, itemsPerPage > 100 -> 100)
  const clampedData = await (
    await getLibrary(
      new NextRequest("http://localhost:3000/api/desktop/videos/library?page=-5&itemsPerPage=999", {
        headers: { authorization: `Bearer ${validFounderToken}` },
      })
    )
  ).json();
  assert(
    clampedData.currentPage === 1 && clampedData.itemsPerPage === 100,
    "Test 12: Pagination boundaries clamped safely (page=1, itemsPerPage=100)"
  );

  // Test 13: Cross-referencing lectures and assignment enrichment
  const assignedItem = libData.items.find(
    (i: any) => i.id === "a8f4c21e-7b3a-4e92-91f8-00e234ab291a"
  );
  assert(
    assignedItem &&
      assignedItem.isAssigned === true &&
      assignedItem.assignedCount === 1 &&
      assignedItem.assignedLectures[0].lectureTitle.includes("001 Teaser"),
    "Test 13: Video GUIDs successfully cross-referenced against lecture database"
  );

  // Test 14: Filter by ASSIGNED
  const assignedOnlyData = await (
    await getLibrary(
      new NextRequest("http://localhost:3000/api/desktop/videos/library?status=ASSIGNED", {
        headers: { authorization: `Bearer ${validFounderToken}` },
      })
    )
  ).json();
  const allAssigned = assignedOnlyData.items.every((i: any) => i.isAssigned === true);
  assert(
    allAssigned && assignedOnlyData.items.length === 2,
    "Test 14: Filtering by status=ASSIGNED returns only linked videos"
  );

  // Test 15: Filter by UNASSIGNED
  const unassignedOnlyData = await (
    await getLibrary(
      new NextRequest("http://localhost:3000/api/desktop/videos/library?status=UNASSIGNED", {
        headers: { authorization: `Bearer ${validFounderToken}` },
      })
    )
  ).json();
  const allUnassigned = unassignedOnlyData.items.every((i: any) => !i.isAssigned);
  assert(
    allUnassigned && unassignedOnlyData.items.length === 1,
    "Test 15: Filtering by status=UNASSIGNED returns only unlinked videos"
  );

  // Test 16: Search filtering
  const searchData = await (
    await getLibrary(
      new NextRequest("http://localhost:3000/api/desktop/videos/library?search=Overview", {
        headers: { authorization: `Bearer ${validFounderToken}` },
      })
    )
  ).json();
  assert(
    searchData.items.length === 1 && searchData.items[0].title.includes("002 Course Overview"),
    "Test 16: Search querying filters video collection by title keyword"
  );

  console.log("\n--- GROUP 4: VIDEO STATUS & DETAILS ENDPOINTS ---");

  // Test 17: Status with invalid GUID format
  const invalidStatusRes = await getStatus(
    new NextRequest("http://localhost:3000/api/desktop/videos/status?videoId=invalid_uuid_string", {
      headers: { authorization: `Bearer ${validFounderToken}` },
    })
  );
  assert(
    invalidStatusRes.status === 400,
    "Test 17: Non-UUID video identifier rejected with HTTP 400 INVALID_VIDEO_ID"
  );

  // Test 18: Status with missing videoId
  const missingStatusRes = await getStatus(
    new NextRequest("http://localhost:3000/api/desktop/videos/status", {
      headers: { authorization: `Bearer ${validFounderToken}` },
    })
  );
  assert(missingStatusRes.status === 400, "Test 18: Missing videoId query param rejected with HTTP 400");

  // Test 19: Valid status query
  const validStatusRes = await getStatus(
    new NextRequest(
      "http://localhost:3000/api/desktop/videos/status?videoId=a8f4c21e-7b3a-4e92-91f8-00e234ab291a",
      {
        headers: { authorization: `Bearer ${validFounderToken}` },
      }
    )
  );
  const validStatusData = await validStatusRes.json();
  assert(
    validStatusRes.status === 200 &&
      validStatusData.success === true &&
      validStatusData.status === "READY" &&
      validStatusData.duration === 441,
    "Test 19: Real-time video processing status retrieved correctly"
  );

  // Test 20: Details endpoint returns full metadata and lecture linkage
  const detailsRes = await getDetails(
    new NextRequest(
      "http://localhost:3000/api/desktop/videos/details?videoId=a8f4c21e-7b3a-4e92-91f8-00e234ab291a",
      {
        headers: { authorization: `Bearer ${validFounderToken}` },
      }
    )
  );
  const detailsData = await detailsRes.json();
  assert(
    detailsRes.status === 200 &&
      detailsData.success === true &&
      detailsData.video.id === "a8f4c21e-7b3a-4e92-91f8-00e234ab291a" &&
      detailsData.video.isAssigned === true &&
      detailsData.video.assignedLectures.length === 1,
    "Test 20: Video details endpoint returns complete metadata and lecture assignments"
  );

  // Test 21: Details endpoint 404 for nonexistent video
  const notFoundDetailsRes = await getDetails(
    new NextRequest(
      "http://localhost:3000/api/desktop/videos/details?videoId=00000000-0000-0000-0000-000000000404",
      {
        headers: { authorization: `Bearer ${validFounderToken}` },
      }
    )
  );
  assert(
    notFoundDetailsRes.status === 404,
    "Test 21: Nonexistent video GUID returns HTTP 404 VIDEO_NOT_FOUND"
  );

  console.log("\n--- GROUP 5: LECTURE ASSIGNMENTS AUDIT ENDPOINT ---");

  // Test 22: Single videoId assignments query
  const assignRes = await getAssignments(
    new NextRequest(
      "http://localhost:3000/api/desktop/videos/assignments?videoId=a8f4c21e-7b3a-4e92-91f8-00e234ab291a",
      {
        headers: { authorization: `Bearer ${validFounderToken}` },
      }
    )
  );
  const assignData = await assignRes.json();
  assert(
    assignRes.status === 200 &&
      assignData.success === true &&
      assignData.assignments["a8f4c21e-7b3a-4e92-91f8-00e234ab291a"].length === 1,
    "Test 22: Assignments query by single videoId succeeds"
  );

  // Test 23: Batch videoIds assignments query
  const batchAssignRes = await getAssignments(
    new NextRequest(
      "http://localhost:3000/api/desktop/videos/assignments?videoIds=a8f4c21e-7b3a-4e92-91f8-00e234ab291a,b9c5d32f-8c4b-5f03-a2e9-11f345bc302b",
      {
        headers: { authorization: `Bearer ${validFounderToken}` },
      }
    )
  );
  const batchAssignData = await batchAssignRes.json();
  assert(
    batchAssignRes.status === 200 &&
      batchAssignData.queriedVideoCount === 2 &&
      batchAssignData.totalAssignedLectures === 2,
    "Test 23: Batch video assignments audit succeeds across multiple GUIDs"
  );

  // Test 24: Missing/invalid IDs on assignments endpoint
  const emptyAssignRes = await getAssignments(
    new NextRequest("http://localhost:3000/api/desktop/videos/assignments", {
      headers: { authorization: `Bearer ${validFounderToken}` },
    })
  );
  assert(
    emptyAssignRes.status === 400,
    "Test 24: Missing video IDs returns HTTP 400 INVALID_VIDEO_ID"
  );

  console.log("\n--- GROUP 6: SIGNED VIDEO PREVIEW ENDPOINT (/api/desktop/videos/preview) ---");

  // Test 25: Valid signed preview embed generation
  const previewRes = await getPreview(
    new NextRequest(
      "http://localhost:3000/api/desktop/videos/preview?videoId=a8f4c21e-7b3a-4e92-91f8-00e234ab291a",
      {
        headers: { authorization: `Bearer ${validFounderToken}` },
      }
    )
  );
  const previewData = await previewRes.json();
  assert(
    previewRes.status === 200 &&
      previewData.success === true &&
      previewData.embedUrl.startsWith("https://iframe.mediadelivery.net/embed/763761/a8f4c21e-7b3a-4e92-91f8-00e234ab291a?token=") &&
      typeof previewData.expires === "number",
    "Test 25: Signed preview URL generated with official Bunny iframe format and token"
  );

  // Test 26: Preview token formula verification
  const tokenMatch = previewData.embedUrl.match(/token=([a-f0-9]{64})/i);
  const expiresMatch = previewData.embedUrl.match(/expires=(\d+)/);
  if (tokenMatch && expiresMatch) {
    const extractedToken = tokenMatch[1];
    const extractedExpires = parseInt(expiresMatch[1], 10);
    const expectedHash = crypto
      .createHash("sha256")
      .update(
        `${process.env.BUNNY_STREAM_TOKEN_AUTH_KEY}a8f4c21e-7b3a-4e92-91f8-00e234ab291a${extractedExpires}`
      )
      .digest("hex");
    assert(
      extractedToken === expectedHash,
      "Test 26: Embed token cryptographically matches SHA256(Key + GUID + Expires)"
    );
  } else {
    assert(false, "Test 26: Failed to extract token or expires from preview embedUrl");
  }

  // Test 27: Strict Library Pinning - mismatched libraryId rejection
  const mismatchedLibRes = await getPreview(
    new NextRequest(
      "http://localhost:3000/api/desktop/videos/preview?videoId=a8f4c21e-7b3a-4e92-91f8-00e234ab291a&libraryId=999999",
      {
        headers: { authorization: `Bearer ${validFounderToken}` },
      }
    )
  );
  assert(
    mismatchedLibRes.status === 400,
    "Test 27: Strict library pinning rejects mismatched client libraryId with HTTP 400"
  );

  // Test 28: Preview audit log creation
  const previewAudit = mockAuditLogs.find(
    (log) => log.action === "STAFF_DESKTOP_VIDEO_PREVIEW_GENERATED"
  );
  assert(
    previewAudit !== undefined && previewAudit.userId === "usr_founder_01",
    "Test 28: STAFF_DESKTOP_VIDEO_PREVIEW_GENERATED audit log successfully recorded"
  );

  console.log("\n--- GROUP 7: RATE LIMITING & CREDENTIAL LEAKAGE PREVENTION ---");

  // Test 29: Bunny API key leak test across all endpoint responses
  const responsesToCheck = [
    JSON.stringify(libData),
    JSON.stringify(validStatusData),
    JSON.stringify(detailsData),
    JSON.stringify(batchAssignData),
    JSON.stringify(previewData),
  ];

  const leaksApiKey = responsesToCheck.some((payload) =>
    payload.includes(process.env.BUNNY_STREAM_API_KEY!)
  );
  assert(!leaksApiKey, "Test 29: ZERO leakage of BUNNY_STREAM_API_KEY in any JSON response");

  // Test 30: Bunny Token Auth Key leak test
  const leaksTokenKey = responsesToCheck.some((payload) =>
    payload.includes(process.env.BUNNY_STREAM_TOKEN_AUTH_KEY!)
  );
  assert(!leaksTokenKey, "Test 30: ZERO leakage of BUNNY_STREAM_TOKEN_AUTH_KEY in any JSON response");

  // Test 31: Session secret leak test
  const leaksSessionSecret = responsesToCheck.some((payload) =>
    payload.includes(process.env.SESSION_SECRET!)
  );
  assert(!leaksSessionSecret, "Test 31: ZERO leakage of SESSION_SECRET in any JSON response");

  // Test 32: Rate limit threshold enforcement
  const spamIp = "192.168.100.42";
  let rateLimited = false;
  for (let i = 0; i < 70; i++) {
    const res = await getLibrary(
      new NextRequest("http://localhost:3000/api/desktop/videos/library", {
        headers: {
          authorization: `Bearer ${validFounderToken}`,
          "x-forwarded-for": spamIp,
        },
      })
    );
    if (res.status === 429) {
      rateLimited = true;
      break;
    }
  }
  assert(rateLimited, "Test 32: Rate limiting strictly enforces 429 Too Many Requests when threshold exceeded");

  console.log("\n--- GROUP 8: REGRESSION & CONFIGURATION SAFETY ---");

  // Test 33: Unconfigured library ID handling
  const originalLib = process.env.BUNNY_STREAM_LIBRARY_ID;
  process.env.BUNNY_STREAM_LIBRARY_ID = "";
  const unconfiguredRes = await getLibrary(
    new NextRequest("http://localhost:3000/api/desktop/videos/library", {
      headers: { authorization: `Bearer ${validFounderToken}` },
    })
  );
  const unconfiguredData = await unconfiguredRes.json();
  assert(
    unconfiguredRes.status === 200 && unconfiguredData.isConfigured === false,
    "Test 33: Unconfigured Bunny state returns safe isConfigured=false without crash"
  );
  process.env.BUNNY_STREAM_LIBRARY_ID = originalLib;

  // Test 34: Safe error responses (no stack trace)
  const errRes = await getStatus(
    new NextRequest("http://localhost:3000/api/desktop/videos/status?videoId=invalid", {
      headers: { authorization: `Bearer ${validFounderToken}` },
    })
  );
  const errData = await errRes.json();
  assert(
    errData.stack === undefined && errData.error !== undefined,
    "Test 34: Error responses contain sanitized error codes and zero stack traces"
  );

  console.log("\n============================================================================");
  console.log(`TEST SUMMARY: ${passCount} PASSED, ${failCount} FAILED (${passCount + failCount} Total)`);
  console.log("============================================================================\n");

  if (failCount > 0) {
    process.exit(1);
  }
}

runVideoGatewayTests().catch((err) => {
  console.error("Fatal test runner exception:", err);
  process.exit(1);
});
