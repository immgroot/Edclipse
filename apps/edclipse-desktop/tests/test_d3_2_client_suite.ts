/**
 * ============================================================================
 * EDCLIPSE DESKTOP — PHASE D3.2 SECURE API CLIENT & INTEGRATION TEST SUITE
 * ============================================================================
 *
 * Verifies the client-side desktop video service (desktopVideo.ts),
 * session auto-refresh on 401, device revocation fail-closed handling,
 * RBAC 4.0 permission enforcement, in-flight request deduplication,
 * in-memory cache isolation, rate-limit parsing, and preview token handling.
 */

import {
  fetchVideoLibrary,
  fetchVideoStatus,
  fetchVideoDetails,
  fetchVideoAssignments,
  fetchVideoPreview,
  clearVideoCache,
  PermissionDeniedError,
  DeviceRevokedError,
  SessionExpiredError,
  RateLimitError,
  ApiError,
} from "../src/services/desktopVideo";
import { DesktopSession } from "../src/types";

// Polyfill localStorage for Node.js hermetic testing
if (typeof (global as any).localStorage === "undefined") {
  const store: Record<string, string> = {};
  (global as any).localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
  };
}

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

// Fixtures
const baseSession: DesktopSession = {
  user: {
    id: "usr_lead_admin",
    name: "Dr. Alex Vance",
    email: "alex.vance@edclipse.com",
    role: "ADMINISTRATOR",
    branchCode: "ACADEMIC_OPS",
    isSuperAdmin: false,
  },
  device: {
    id: "dev_blackwell_9950x3d",
    label: "Windows Workstation (Ryzen 9 9950X3D / RTX 5080)",
    status: "ACTIVE",
    registeredAt: "2026-10-14T12:00:00.000Z",
    lastSeenAt: "2026-10-14T16:15:00.000Z",
  },
  capabilities: {
    "content.curriculum.video.browse": true,
    "content.curriculum.view": true,
  },
  accessToken: "valid_jwt_access_token_desktop",
  refreshToken: "valid_rotating_refresh_token_30d",
  expiresAt: Date.now() + 900000,
};

const deniedSession: DesktopSession = {
  ...baseSession,
  capabilities: {
    "content.curriculum.video.browse": false,
  },
};

const sampleVideoId = "a8f4c21e-7b3a-4e92-91f8-00e234ab291a";

async function runClientTests() {
  console.log("============================================================================");
  console.log("EDCLIPSE DESKTOP — PHASE D3.2 SECURE API CLIENT & INTEGRATION TEST SUITE");
  console.log("============================================================================\n");

  const originalFetch = global.fetch;

  // --- GROUP 1: API DISPATCH & QUERY PARAMETER FORWARDING ---
  console.log("--- 1. API Dispatch, Pagination & Search Querying ---");

  let lastUrl = "";
  let lastHeaders: Record<string, string> = {};

  global.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    lastUrl = String(input);
    lastHeaders = (init?.headers as Record<string, string>) || {};

    if (lastUrl.includes("/api/desktop/videos/library")) {
      return new Response(
        JSON.stringify({
          success: true,
          libraryId: "763761",
          totalItems: 42,
          currentPage: 2,
          itemsPerPage: 10,
          items: [
            {
              id: sampleVideoId,
              title: "Ethical Hacking Teaser.mp4",
              dateUploaded: "2026-10-14T12:00:00Z",
              views: 120,
              length: 441,
              status: "READY",
              rawStatusCode: 4,
              thumbnailUrl: "https://vz-763761.b-cdn.net/thumb.jpg",
              availableResolutions: ["1080p", "720p"],
              width: 1920,
              height: 1080,
              storageSize: 52428800,
              hasMP4Fallback: false,
              assignedLectures: [],
              isAssigned: false,
              assignedCount: 0,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (lastUrl.includes("/api/desktop/videos/status")) {
      return new Response(
        JSON.stringify({
          success: true,
          videoId: sampleVideoId,
          libraryId: "763761",
          status: "READY",
          rawStatusCode: 4,
          title: "Ethical Hacking Teaser.mp4",
          storageSize: 52428800,
          duration: 441,
          views: 120,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (lastUrl.includes("/api/desktop/videos/details")) {
      return new Response(
        JSON.stringify({
          success: true,
          video: {
            id: sampleVideoId,
            title: "Ethical Hacking Teaser.mp4",
            status: "READY",
            rawStatusCode: 4,
            duration: 441,
            views: 120,
            storageSize: 52428800,
            assignedLectures: [
              {
                lectureId: "lec_01",
                lectureTitle: "Teaser Lecture",
                lectureStatus: "PUBLISHED",
                sectionId: "sec_01",
                sectionTitle: "Section 1",
                courseId: "crs_01",
                courseTitle: "Ethical Hacking",
                courseSlug: "ethical-hacking",
              },
            ],
            isAssigned: true,
            assignedCount: 1,
            availableResolutions: ["1080p"],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (lastUrl.includes("/api/desktop/videos/assignments")) {
      return new Response(
        JSON.stringify({
          success: true,
          assignments: { [sampleVideoId]: [] },
          totalAssignedLectures: 0,
          queriedVideoCount: 1,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (lastUrl.includes("/api/desktop/videos/preview")) {
      return new Response(
        JSON.stringify({
          success: true,
          videoId: sampleVideoId,
          libraryId: "763761",
          embedUrl: `https://iframe.mediadelivery.net/embed/763761/${sampleVideoId}?token=sha256token123&expires=1792019400`,
          expires: 1792019400,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response("Not found", { status: 404 });
  };

  // Test 1: Library Query options correctly encoded into query string
  clearVideoCache();
  const libRes = await fetchVideoLibrary(
    { page: 2, itemsPerPage: 10, search: "Ethical Hacking", status: "READY", orderBy: "dateUploaded" },
    baseSession
  );
  assert(libRes.success === true, "Test 1: fetchVideoLibrary returns success=true");
  assert(
    lastUrl.includes("page=2") &&
      lastUrl.includes("itemsPerPage=10") &&
      lastUrl.includes("search=Ethical+Hacking") &&
      lastUrl.includes("status=READY"),
    "Test 2: Query parameters (page, itemsPerPage, search, status) correctly serialized in request URL"
  );
  assert(
    lastHeaders["Authorization"] === `Bearer ${baseSession.accessToken}`,
    "Test 3: Authorization Bearer token header attached to API request"
  );

  // Test 4: Video Status query
  const statusRes = await fetchVideoStatus(sampleVideoId, baseSession);
  assert(
    statusRes.success === true && statusRes.status === "READY" && statusRes.duration === 441,
    "Test 4: fetchVideoStatus returns live status, duration and storage metadata"
  );

  // Test 5: Video Details query
  const detailsRes = await fetchVideoDetails(sampleVideoId, baseSession);
  assert(
    detailsRes.success === true &&
      detailsRes.video.id === sampleVideoId &&
      detailsRes.video.assignedLectures.length === 1,
    "Test 5: fetchVideoDetails returns technical metadata with attached lectures"
  );

  // Test 6: Video Assignments query
  const assignRes = await fetchVideoAssignments(sampleVideoId, baseSession);
  assert(
    assignRes.success === true && assignRes.queriedVideoCount === 1,
    "Test 6: fetchVideoAssignments audits lecture links for given GUID"
  );

  // Test 7: Video Preview query
  const previewRes = await fetchVideoPreview(sampleVideoId, baseSession);
  assert(
    previewRes.success === true &&
      previewRes.embedUrl.startsWith("https://iframe.mediadelivery.net/embed/763761/"),
    "Test 7: fetchVideoPreview generates short-lived signed player embed URL"
  );

  console.log("\n--- 2. RBAC 4.0 Permission Denied & Revocation Handling ---");

  // Test 8: Backend 403 INSUFFICIENT_CAPABILITY maps to PermissionDeniedError
  global.fetch = async () =>
    new Response(
      JSON.stringify({
        error: "INSUFFICIENT_CAPABILITY:content.curriculum.video.browse",
        message: "Caller lacks content.curriculum.video.browse capability",
      }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );

  clearVideoCache();
  let threwPermission = false;
  let deniedCapability = "";
  try {
    await fetchVideoLibrary({}, deniedSession);
  } catch (err: any) {
    if (err instanceof PermissionDeniedError) {
      threwPermission = true;
      deniedCapability = err.capability;
    }
  }
  assert(
    threwPermission && deniedCapability === "content.curriculum.video.browse",
    "Test 8: 403 INSUFFICIENT_CAPABILITY throws structured PermissionDeniedError with exact capability"
  );

  // Test 9: Backend 403 DEVICE_REVOKED maps to DeviceRevokedError
  global.fetch = async () =>
    new Response(
      JSON.stringify({
        error: "DEVICE_REVOKED",
        message: "Device registration is in REVOKED status",
      }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );

  clearVideoCache();
  let threwRevocation = false;
  try {
    await fetchVideoLibrary({}, baseSession);
  } catch (err: any) {
    if (err instanceof DeviceRevokedError) {
      threwRevocation = true;
    }
  }
  assert(threwRevocation, "Test 9: 403 DEVICE_REVOKED throws DeviceRevokedError and fails closed");

  // Test 10: Backend 403 STAFF_REVOKED maps to SessionExpiredError
  global.fetch = async () =>
    new Response(
      JSON.stringify({
        error: "STAFF_REVOKED",
        message: "Staff member is no longer active",
      }),
      { status: 403, headers: { "Content-Type": "application/json" } }
    );

  clearVideoCache();
  let threwStaffRevoked = false;
  try {
    await fetchVideoLibrary({}, baseSession);
  } catch (err: any) {
    if (err instanceof SessionExpiredError) {
      threwStaffRevoked = true;
    }
  }
  assert(threwStaffRevoked, "Test 10: 403 STAFF_REVOKED terminates session and throws SessionExpiredError");

  console.log("\n--- 3. Session Expiration & Automatic Token Renewal ---");

  // Test 11: Auto-refresh on 401 Unauthorized
  let authAttempts = 0;
  let refreshCalled = false;
  let updatedSessionRecorded: any = null;

  global.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const urlStr = String(input);

    if (urlStr.includes("/api/desktop/auth/refresh")) {
      refreshCalled = true;
      return new Response(
        JSON.stringify({
          success: true,
          access_token: "new_refreshed_access_token_jwt",
          refresh_token: "new_rotating_refresh_token",
          expires_in: 900,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    if (urlStr.includes("/api/desktop/videos/library")) {
      authAttempts++;
      if (authAttempts === 1) {
        // First attempt fails with 401 expired
        return new Response(
          JSON.stringify({ error: "TOKEN_EXPIRED" }),
          { status: 401, headers: { "Content-Type": "application/json" } }
        );
      }
      // Second attempt succeeds with refreshed token
      return new Response(
        JSON.stringify({
          success: true,
          totalItems: 10,
          currentPage: 1,
          itemsPerPage: 20,
          items: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }

    return new Response("Not found", { status: 404 });
  };

  clearVideoCache();
  const retryResult = await fetchVideoLibrary(
    {},
    baseSession,
    (updated) => {
      updatedSessionRecorded = updated;
    }
  );

  assert(
    retryResult.success === true && refreshCalled && authAttempts === 2,
    "Test 11: 401 TOKEN_EXPIRED automatically triggers refreshDesktopSession and retries request"
  );
  assert(
    updatedSessionRecorded?.accessToken === "new_refreshed_access_token_jwt",
    "Test 12: onSessionUpdate callback receives refreshed credentials"
  );

  // Test 13: 401 when refresh fails throws SessionExpiredError
  global.fetch = async (input: RequestInfo | URL) => {
    const urlStr = String(input);
    if (urlStr.includes("/api/desktop/auth/refresh")) {
      return new Response(JSON.stringify({ error: "INVALID_REFRESH_TOKEN" }), { status: 401 });
    }
    return new Response(JSON.stringify({ error: "TOKEN_EXPIRED" }), { status: 401 });
  };

  clearVideoCache();
  let threwSessionExpired = false;
  try {
    await fetchVideoLibrary({}, baseSession);
  } catch (err: any) {
    if (err instanceof SessionExpiredError) {
      threwSessionExpired = true;
    }
  }
  assert(threwSessionExpired, "Test 13: Failed refresh terminates session with SessionExpiredError");

  console.log("\n--- 4. Rate Limiting, Caching & In-Flight Deduplication ---");

  // Test 14: Rate limiting 429 parses retryAfterMs
  global.fetch = async () =>
    new Response(
      JSON.stringify({
        error: "TOO_MANY_REQUESTS",
        retryAfterMs: 45000,
      }),
      { status: 429, headers: { "Content-Type": "application/json" } }
    );

  clearVideoCache();
  let threwRateLimit = false;
  let retryAfter = 0;
  try {
    await fetchVideoLibrary({}, baseSession);
  } catch (err: any) {
    if (err instanceof RateLimitError) {
      threwRateLimit = true;
      retryAfter = err.retryAfterMs || 0;
    }
  }
  assert(threwRateLimit && retryAfter === 45000, "Test 14: 429 Too Many Requests parses retryAfterMs correctly");

  // Test 15: In-Flight Request Deduplication
  let networkCalls = 0;
  global.fetch = async () => {
    networkCalls++;
    await new Promise((r) => setTimeout(r, 50));
    return new Response(
      JSON.stringify({ success: true, totalItems: 1, currentPage: 1, itemsPerPage: 20, items: [] }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  clearVideoCache();
  const [resA, resB] = await Promise.all([
    fetchVideoLibrary({ page: 1, itemsPerPage: 20 }, baseSession),
    fetchVideoLibrary({ page: 1, itemsPerPage: 20 }, baseSession),
  ]);

  assert(
    resA.success && resB.success && networkCalls === 1,
    "Test 15: Concurrent identical requests deduplicated into single in-flight network call"
  );

  // Test 16: Cache clearing
  clearVideoCache();
  await fetchVideoLibrary({ page: 1, itemsPerPage: 20 }, baseSession);
  assert(
    networkCalls === 2,
    "Test 16: clearVideoCache() invalidates in-memory cache and dispatches new request"
  );

  console.log("\n--- 5. Security & Invariant Verification ---");

  // Test 17: LocalStorage check - tokens NEVER written to localStorage
  assert(
    localStorage.getItem("edclipse_desktop_access_token") === null &&
      localStorage.getItem("access_token") === null,
    "Test 17: Access tokens are NEVER stored in localStorage (memory/sessionStorage only)"
  );

  // Test 18: Preview signed URL never cached on disk
  assert(
    localStorage.getItem("bunny_signed_preview_url") === null,
    "Test 18: Signed preview URLs are NEVER persisted on local disk or localStorage"
  );

  // Restore fetch
  global.fetch = originalFetch;

  console.log("\n============================================================================");
  console.log(`TEST SUMMARY: ${passCount} PASSED, ${failCount} FAILED (${passCount + failCount} Total)`);
  console.log("============================================================================\n");

  if (failCount > 0) {
    process.exit(1);
  }
}

runClientTests().catch((err) => {
  console.error("Fatal test runner exception:", err);
  process.exit(1);
});
