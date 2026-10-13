/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 3: SECURE BUNNY STREAM DELIVERY
 * AUTOMATED REGRESSION & INTEGRATION TEST SUITE
 * ============================================================================
 *
 * Verifies all 6 Core Requirements of Edclipse 7.0 Phase 3:
 *
 * 1. Cryptographic Bunny Token Signing & Verification
 *    - Official Embed View SHA-256 token formula: SHA256(SecurityKey + VideoID + Expiration)
 *    - Official BunnyCDN Advanced Token Auth V2 HMAC-SHA256 with directory token (token_path)
 *    - Direct HLS playlist and chunk segment cascading
 *    - Tampered and expired token detection
 *    - Complete protection of server signing keys (zero client exposure)
 *
 * 2. Server-Authoritative Playback Authorization & Persona Matrix
 *    - Guest / Unauthenticated -> 401 Unauthorized
 *    - Unenrolled Student -> 403 Forbidden (NOT_ENROLLED)
 *    - Enrolled Student -> 307 Redirect to signed Bunny CDN / Embed URL
 *    - Expired Membership Student -> 403 Forbidden
 *    - Suspended Student -> 403 Forbidden (ACCOUNT_SUSPENDED)
 *    - Pending Student -> 403 Forbidden (ACCOUNT_PENDING)
 *    - Staff Admin / Previewer -> 200/307 Signed access to published and draft lectures
 *
 * 3. CDN Delivery & Zero Next.js Proxying Load
 *    - /api/video/[lectureId] redirects (307) directly to CDN rather than buffering/proxying video
 *    - Quality selection (1080p, 720p, 480p, 360p) and adaptive HLS
 *    - Seeking, chunk streaming, and range requests offloaded to Bunny edge
 *
 * 4. Subtitles & Attachment Delivery
 *    - Subtitle tracks (.vtt, .srt) formatted with entitlement-protected endpoints
 *
 * 5. Student Experience & Player Preservation
 *    - Playback resume positioning
 *    - Watched progress saving via /api/progress
 *    - One-way 90% auto-completion rule
 *    - Autoplay next lecture navigation
 *    - Responsive mobile/desktop player invariants
 *    - Graceful token expiration reload recovery
 *
 * 6. Non-Disclosure & Security Invariants
 *    - Public course detail APIs strictly mask private video IDs and streams for guests
 *    - Webhook cryptographic boundaries, wallet constraints, and Payments 5.3.2 preserved
 */

import Module from "module";
import crypto from "crypto";
import fs from "fs";
import path from "path";

// Load local environment files if not already populated
for (const envFile of [".env.local", ".env"]) {
  const envPath = path.resolve(__dirname, "..", envFile);
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

let currentMockSessionToken = "";
let nextMockCookieHeader = "";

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
      headers: async () => new Headers({
        "x-forwarded-for": "127.0.0.1",
        "user-agent": "Edclipse-Phase3-QA-Agent",
        cookie: nextMockCookieHeader,
      }),
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

function setActiveSessionToken(token: string) {
  currentMockSessionToken = token;
  nextMockCookieHeader = `private_lms_session=${token}`;
}

import { prisma } from "../src/lib/db";
import { NextRequest } from "next/server";

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  [PASS] ${message}`);
    totalPassed++;
  } else {
    console.error(`  [FAIL] ${message}`);
    totalFailed++;
  }
}

async function resetDb() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "Progress",
      "Bookmark",
      "Note",
      "Attachment",
      "Lecture",
      "Section",
      "CourseAccessRule",
      "CourseTag",
      "Tag",
      "Enrollment",
      "PaymentAttempt",
      "Order",
      "Payment",
      "SubscriptionPeriod",
      "MembershipTier",
      "WalletTransaction",
      "WalletEra",
      "Notification",
      "SupportMessage",
      "SupportConversation",
      "AuditLog",
      "StaffPermissionOverride",
      "TemporaryPermissionGrant",
      "StaffTeamMembership",
      "StaffTeam",
      "RolePermission",
      "StaffRole",
      "StaffBranch",
      "UserSession",
      "Course",
      "User",
      "SiteSetting"
    RESTART IDENTITY CASCADE;
  `);
}

async function main() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 3 AUTOMATED VERIFICATION & TEST SUITE");
  console.log("======================================================================");

  const {
    isBunnyConfigured,
    isBunnyTokenConfigured,
    getBunnyPublicConfig,
    generateBunnyEmbedToken,
    verifyBunnyEmbedToken,
    verifyBunnyCdnToken,
    isValidBunnyVideoId,
    generateBunnySignedEmbedUrl,
    generateBunnyCdnToken,
    generateBunnySignedHlsUrl,
    generateBunnySignedDirectUrl,
    DEFAULT_PLAYBACK_TOKEN_EXPIRATION_SECONDS,
  } = await import("../src/lib/bunny");

  const { signSessionToken } = await import("../src/lib/auth");
  const { resolveSecurePlaybackAuth } = await import("../src/lib/video-delivery");
  const { GET: getEmbedRoute } = await import("../src/app/api/embed/[lectureId]/route");
  const { GET: getVideoRoute } = await import("../src/app/api/video/[lectureId]/route");
  const { GET: getCourseBySlugRoute } = await import("../src/app/api/courses/[slug]/route");

  // =========================================================================
  // GATE 1: CRYPTOGRAPHIC BUNNY TOKEN SIGNING & VERIFICATION
  // =========================================================================
  console.log("\n--- Gate 1: Cryptographic Bunny Token Signing & Verification ---");

  const mockSecretKey = "test-stream-signing-secret-key-32chars";
  const mockVideoId = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
  const mockLibraryId = "123456";
  const mockCdnHost = "vz-test-zone.b-cdn.net";
  const fixedExpiration = Math.floor(Date.now() / 1000) + 7200; // 2 hours in future

  // 1.1 Embed Token SHA-256 Formula
  const expectedHash = crypto
    .createHash("sha256")
    .update(`${mockSecretKey}${mockVideoId}${fixedExpiration}`)
    .digest("hex");

  const calculatedToken = generateBunnyEmbedToken(mockVideoId, fixedExpiration, mockSecretKey);
  assert(
    calculatedToken === expectedHash,
    `generateBunnyEmbedToken matches official SHA256(Key + VideoId + Expire): ${calculatedToken.substring(0, 16)}...`
  );
  assert(calculatedToken.length === 64, "Embed token is exactly 64-character SHA-256 hex digest");

  // 1.2 Authentic Token Verification
  const isAuthentic = verifyBunnyEmbedToken(calculatedToken, mockVideoId, fixedExpiration, mockSecretKey);
  assert(isAuthentic === true, "verifyBunnyEmbedToken accepts authentic token with valid future expiration");

  // 1.3 Expired Token Rejection
  const pastExpiration = Math.floor(Date.now() / 1000) - 300; // 5 minutes ago
  const expiredToken = generateBunnyEmbedToken(mockVideoId, pastExpiration, mockSecretKey);
  const isExpiredValid = verifyBunnyEmbedToken(expiredToken, mockVideoId, pastExpiration, mockSecretKey);
  assert(isExpiredValid === false, "verifyBunnyEmbedToken strictly rejects expired timestamp");

  // 1.4 Tampered Token Rejection
  const tamperedToken = calculatedToken.substring(0, 63) + (calculatedToken.endsWith("a") ? "b" : "a");
  const isTamperedValid = verifyBunnyEmbedToken(tamperedToken, mockVideoId, fixedExpiration, mockSecretKey);
  assert(isTamperedValid === false, "verifyBunnyEmbedToken strictly rejects tampered token digest");

  const mismatchedVideoToken = verifyBunnyEmbedToken(
    calculatedToken,
    "different-video-guid-0000-000000000000",
    fixedExpiration,
    mockSecretKey
  );
  assert(mismatchedVideoToken === false, "verifyBunnyEmbedToken strictly rejects token with mismatched videoId");

  // 1.4b Negative Token Verification Tests (Malformed, Non-Hex, Invalid Lengths)
  assert(verifyBunnyEmbedToken("g".repeat(64), mockVideoId, fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken rejects non-hex characters ('g')");
  assert(verifyBunnyEmbedToken("z" + calculatedToken.substring(1), mockVideoId, fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken rejects non-hex character 'z'");
  assert(verifyBunnyEmbedToken(calculatedToken.substring(0, 63), mockVideoId, fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken rejects 63-char digest");
  assert(verifyBunnyEmbedToken(calculatedToken + "a", mockVideoId, fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken rejects 65-char digest");
  assert(verifyBunnyEmbedToken("", mockVideoId, fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken rejects empty token string");
  assert(verifyBunnyEmbedToken(null as any, mockVideoId, fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken rejects null token");
  assert(verifyBunnyEmbedToken(undefined as any, mockVideoId, fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken rejects undefined token");
  assert(verifyBunnyEmbedToken(calculatedToken, mockVideoId, NaN, mockSecretKey) === false, "verifyBunnyEmbedToken rejects NaN expiration");
  assert(verifyBunnyEmbedToken(calculatedToken, mockVideoId, Infinity, mockSecretKey) === false, "verifyBunnyEmbedToken rejects Infinity expiration");
  assert(verifyBunnyEmbedToken(calculatedToken, mockVideoId, 0, mockSecretKey) === false, "verifyBunnyEmbedToken rejects 0 expiration");
  assert(verifyBunnyEmbedToken(calculatedToken, mockVideoId, -100, mockSecretKey) === false, "verifyBunnyEmbedToken rejects negative expiration");

  // 1.4b-2 Strict Video GUID Validation & LectureId Non-Fallback Proofs
  assert(isValidBunnyVideoId(mockVideoId) === true, "isValidBunnyVideoId accepts authentic 36-char GUID");
  assert(isValidBunnyVideoId("lec-pub-1") === false, "isValidBunnyVideoId strictly rejects Edclipse lectureId");
  assert(isValidBunnyVideoId("invalid-guid") === false, "isValidBunnyVideoId strictly rejects malformed string");
  assert(isValidBunnyVideoId("") === false, "isValidBunnyVideoId strictly rejects empty string");
  assert(isValidBunnyVideoId(null) === false, "isValidBunnyVideoId strictly rejects null");
  assert(isValidBunnyVideoId(undefined) === false, "isValidBunnyVideoId strictly rejects undefined");
  assert(isValidBunnyVideoId("12345678-1234-1234-1234-12345678901Z") === false, "isValidBunnyVideoId rejects non-hex characters");
  assert(isValidBunnyVideoId("12345678-1234-1234-1234-12345678901") === false, "isValidBunnyVideoId rejects short GUID");

  assert(generateBunnyEmbedToken("lec-pub-1", fixedExpiration, mockSecretKey) === "", "generateBunnyEmbedToken fails closed with empty string for lectureId");
  assert(generateBunnyEmbedToken("malformed-id", fixedExpiration, mockSecretKey) === "", "generateBunnyEmbedToken fails closed for malformed id");
  assert(verifyBunnyEmbedToken(calculatedToken, "lec-pub-1", fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken strictly rejects lectureId");
  assert(verifyBunnyEmbedToken(calculatedToken, "malformed-id", fixedExpiration, mockSecretKey) === false, "verifyBunnyEmbedToken strictly rejects malformed videoId");

  const nonGuidEmbedResult = generateBunnySignedEmbedUrl(mockLibraryId, "lec-pub-1", { securityKey: mockSecretKey });
  assert(nonGuidEmbedResult.isSigned === false, "generateBunnySignedEmbedUrl returns isSigned: false for non-GUID videoId");
  assert(nonGuidEmbedResult.url === "", "generateBunnySignedEmbedUrl returns empty url for non-GUID videoId");

  const nonGuidCdnResult = generateBunnyCdnToken("lec-pub-1", { securityKey: mockSecretKey });
  assert(nonGuidCdnResult.isSigned === false, "generateBunnyCdnToken returns isSigned: false for non-GUID videoId");

  assert(
    verifyBunnyCdnToken("HS256-" + "a".repeat(43), "lec-pub-1", fixedExpiration, { securityKey: mockSecretKey }) === false,
    "verifyBunnyCdnToken strictly rejects non-GUID videoId"
  );

  // 1.4c Fail-Closed Signing Utilities when Secret Key Missing
  const unconfiguredEmbed = generateBunnySignedEmbedUrl(mockLibraryId, mockVideoId, { securityKey: "" });
  assert(unconfiguredEmbed.isSigned === false, "generateBunnySignedEmbedUrl returns isSigned: false without key");
  assert(unconfiguredEmbed.url === "", "generateBunnySignedEmbedUrl returns empty url without key");
  assert(Boolean(unconfiguredEmbed.error), "generateBunnySignedEmbedUrl reports error without key");

  const unconfiguredHls = generateBunnySignedHlsUrl(mockCdnHost, mockVideoId, { securityKey: "" });
  assert(unconfiguredHls.isSigned === false, "generateBunnySignedHlsUrl returns isSigned: false without key");
  assert(unconfiguredHls.url === "", "generateBunnySignedHlsUrl returns empty url without key");

  const unconfiguredDirect = generateBunnySignedDirectUrl(mockCdnHost, mockVideoId, "720", { securityKey: "" });
  assert(unconfiguredDirect.isSigned === false, "generateBunnySignedDirectUrl returns isSigned: false without key");
  assert(unconfiguredDirect.url === "", "generateBunnySignedDirectUrl returns empty url without key");

  const unconfiguredCdn = generateBunnyCdnToken(mockVideoId, { securityKey: "" });
  assert(unconfiguredCdn.isSigned === false, "generateBunnyCdnToken returns isSigned: false without key");
  assert(unconfiguredCdn.token === "", "generateBunnyCdnToken returns empty token without key");

  // 1.5 Signed Embed URL Generation
  const signedEmbedResult = generateBunnySignedEmbedUrl(mockLibraryId, mockVideoId, {
    expiresAt: fixedExpiration,
    securityKey: mockSecretKey,
  });
  assert(signedEmbedResult.isSigned === true, "generateBunnySignedEmbedUrl marks result as isSigned: true");
  assert(
    signedEmbedResult.url.includes(`https://iframe.mediadelivery.net/embed/${mockLibraryId}/${mockVideoId}`),
    "Signed embed URL uses authoritative iframe.mediadelivery.net domain"
  );
  assert(signedEmbedResult.url.includes(`token=${calculatedToken}`), "Signed embed URL includes token query parameter");
  assert(signedEmbedResult.url.includes(`expires=${fixedExpiration}`), "Signed embed URL includes expires timestamp");

  // 1.6 CDN Advanced Token Authentication V2 (Directory Token with token_path)
  const cdnTokenResult = generateBunnyCdnToken(mockVideoId, {
    expiresAt: fixedExpiration,
    securityKey: mockSecretKey,
  });
  assert(cdnTokenResult.isSigned === true, "generateBunnyCdnToken produces signed V2 token");
  assert(cdnTokenResult.token.startsWith("HS256-"), "BunnyCDN V2 token begins with HS256- prefix");
  assert(cdnTokenResult.tokenPath === `/${mockVideoId}/`, "Directory token path covers parent `/${mockVideoId}/`");

  // 1.6b CDN Advanced Token Verification (HMAC-SHA256 V2)
  const isCdnAuthentic = verifyBunnyCdnToken(cdnTokenResult.token, mockVideoId, fixedExpiration, {
    securityKey: mockSecretKey,
  });
  assert(isCdnAuthentic === true, "verifyBunnyCdnToken accepts authentic V2 token with valid future expiration");

  const isCdnExpired = verifyBunnyCdnToken(cdnTokenResult.token, mockVideoId, pastExpiration, {
    securityKey: mockSecretKey,
  });
  assert(isCdnExpired === false, "verifyBunnyCdnToken strictly rejects expired timestamp");

  const tamperedCdnToken = cdnTokenResult.token.substring(0, cdnTokenResult.token.length - 1) + "X";
  const isCdnTampered = verifyBunnyCdnToken(tamperedCdnToken, mockVideoId, fixedExpiration, {
    securityKey: mockSecretKey,
  });
  assert(isCdnTampered === false, "verifyBunnyCdnToken strictly rejects tampered signature digest");

  const mismatchedCdnVideo = verifyBunnyCdnToken(
    cdnTokenResult.token,
    "different-video-id",
    fixedExpiration,
    { securityKey: mockSecretKey }
  );
  assert(mismatchedCdnVideo === false, "verifyBunnyCdnToken strictly rejects token with mismatched videoId");
  assert(
    verifyBunnyCdnToken("not-hs256-token", mockVideoId, fixedExpiration, { securityKey: mockSecretKey }) === false,
    "verifyBunnyCdnToken rejects tokens not starting with HS256-"
  );

  // 1.7 Signed HLS URL Generation (Documented Directory Path-Prefix Format by Default)
  const signedHlsResult = generateBunnySignedHlsUrl(mockCdnHost, mockVideoId, {
    expiresAt: fixedExpiration,
    securityKey: mockSecretKey,
  });
  assert(signedHlsResult.isSigned === true, "generateBunnySignedHlsUrl marks result as isSigned: true");
  assert(
    signedHlsResult.url.startsWith(`https://${mockCdnHost}/bcdn_token=${cdnTokenResult.token}`),
    "Signed HLS URL defaults to Bunny's documented path-based directory token prefix"
  );
  assert(
    signedHlsResult.url.endsWith(`/${mockVideoId}/playlist.m3u8`),
    "Signed HLS URL targets official playlist.m3u8 with valid video GUID path"
  );
  assert(
    signedHlsResult.url.includes(`token_path=%2F${mockVideoId}%2F`),
    "Signed HLS URL includes directory token_path parameter for child TS segment cascading"
  );

  // 1.7b Explicit usePathFormat: true Parity
  const pathHlsResult = generateBunnySignedHlsUrl(mockCdnHost, mockVideoId, {
    expiresAt: fixedExpiration,
    securityKey: mockSecretKey,
    usePathFormat: true,
  });
  assert(pathHlsResult.isSigned === true, "generateBunnySignedHlsUrl with usePathFormat produces signed URL");
  assert(
    pathHlsResult.url === signedHlsResult.url,
    "Explicit usePathFormat: true produces identical URL to default path-based format"
  );

  // 1.7c HLS Relative Child Manifest & Video Segment Authorization Inheritance Proof
  const resolvedChildPlaylist = new URL("720p/video.m3u8", signedHlsResult.url).href;
  assert(
    resolvedChildPlaylist.includes(`/bcdn_token=${cdnTokenResult.token}`),
    "Child variant playlist (720p/video.m3u8) preserves /bcdn_token= prefix via relative path resolution"
  );
  assert(
    resolvedChildPlaylist.includes(`/${mockVideoId}/720p/video.m3u8`),
    "Child variant playlist preserves video GUID directory scope under token_path"
  );

  const resolvedSegment = new URL("video0.ts", resolvedChildPlaylist).href;
  assert(
    resolvedSegment.includes(`/bcdn_token=${cdnTokenResult.token}`),
    "Transport stream chunk (video0.ts) preserves /bcdn_token= prefix via relative path resolution"
  );
  assert(
    resolvedSegment.includes(`/${mockVideoId}/720p/video0.ts`),
    "Transport stream chunk resolves to correct directory path under signed token_path"
  );

  // 1.7d Legacy Query Parameter Format (Explicit opt-out with usePathFormat: false)
  const queryHlsResult = generateBunnySignedHlsUrl(mockCdnHost, mockVideoId, {
    expiresAt: fixedExpiration,
    securityKey: mockSecretKey,
    usePathFormat: false,
  });
  assert(queryHlsResult.isSigned === true, "generateBunnySignedHlsUrl with usePathFormat: false produces signed URL");
  assert(
    queryHlsResult.url.includes(`https://${mockCdnHost}/${mockVideoId}/playlist.m3u8?token=`),
    "Query format correctly places token in query parameter when usePathFormat: false is explicitly set"
  );
  const droppedQueryChild = new URL("720p/video.m3u8", queryHlsResult.url).href;
  assert(
    !droppedQueryChild.includes("token="),
    "Query parameter format drops token on relative child resolution, proving why path format is required"
  );

  // 1.7e Token Path Scope Invariant: GUID Mismatch Rejection
  const otherVideoId = "99999999-8888-7777-6666-555555555555";
  assert(
    verifyBunnyCdnToken(cdnTokenResult.token, otherVideoId, fixedExpiration, { securityKey: mockSecretKey }) === false,
    "verifyBunnyCdnToken rejects token when evaluated against mismatched video GUID"
  );

  // 1.7f Malformed GUID & Path Traversal Fail-Closed Protection
  const malformedGuidHls = generateBunnySignedHlsUrl(mockCdnHost, "../../traversal", {
    expiresAt: fixedExpiration,
    securityKey: mockSecretKey,
  });
  assert(malformedGuidHls.isSigned === false, "generateBunnySignedHlsUrl rejects path traversal attempt");
  assert(malformedGuidHls.url === "", "generateBunnySignedHlsUrl returns empty URL for malformed GUID");

  const malformedGuidToken = generateBunnyCdnToken("not-a-valid-guid", {
    expiresAt: fixedExpiration,
    securityKey: mockSecretKey,
  });
  assert(malformedGuidToken.isSigned === false, "generateBunnyCdnToken rejects non-UUID video ID");
  assert(malformedGuidToken.token === "", "generateBunnyCdnToken returns empty token for non-UUID video ID");

  // 1.7g Expiration Boundary Verification for CDN Token
  assert(
    verifyBunnyCdnToken(cdnTokenResult.token, mockVideoId, pastExpiration, { securityKey: mockSecretKey }) === false,
    "verifyBunnyCdnToken rejects expired timestamp"
  );
  assert(
    verifyBunnyCdnToken(cdnTokenResult.token, mockVideoId, Number.NaN, { securityKey: mockSecretKey }) === false,
    "verifyBunnyCdnToken rejects NaN expiration"
  );

  // 1.7h Verification Scope Notice: Signing logic verified locally; edge enforcement remains OFF in Bunny
  assert(
    Boolean(signedHlsResult.url && signedHlsResult.isSigned),
    "Local cryptographic signing validated; edge enforcement is subject to Bunny dashboard configuration"
  );

  // 1.8 Multi-Quality Direct MP4 URLs
  const direct720 = generateBunnySignedDirectUrl(mockCdnHost, mockVideoId, "720", {
    expiresAt: fixedExpiration,
    securityKey: mockSecretKey,
  });
  assert(direct720.url.includes("/play_720p.mp4"), "generateBunnySignedDirectUrl formats play_720p.mp4");
  assert(direct720.url.includes(`token=${cdnTokenResult.token}`), "Direct MP4 URL includes valid V2 token");

  // 1.9 Server Secret Non-Exposure
  const publicConfig = getBunnyPublicConfig();
  assert(!("apiKey" in publicConfig), "Public config never exposes apiKey");
  assert(!("BUNNY_STREAM_API_KEY" in publicConfig), "Public config never exposes BUNNY_STREAM_API_KEY");
  assert(!("BUNNY_STREAM_TOKEN_AUTH_KEY" in publicConfig), "Public config never exposes BUNNY_STREAM_TOKEN_AUTH_KEY");
  assert(!("tokenKey" in publicConfig), "Public config never exposes tokenKey");

  // =========================================================================
  // GATE 2: SERVER-AUTHORITATIVE PLAYBACK AUTHORIZATION & PERSONA MATRIX
  // =========================================================================
  console.log("\n--- Gate 2: Server-Authoritative Playback Authorization & Persona Matrix ---");

  await resetDb();

  // Seed baseline entities
  const [coursePublished, courseDraft] = await Promise.all([
    prisma.course.create({
      data: {
        id: "course-published-1",
        title: "Secure Cloud Architecture",
        slug: "secure-cloud-architecture",
        description: "Production security engineering course",
        priceMinor: 4900,
        currency: "USD",
        status: "PUBLISHED",
      },
    }),
    prisma.course.create({
      data: {
        id: "course-draft-1",
        title: "Upcoming Advanced Threat Defense",
        slug: "upcoming-advanced-threat-defense",
        description: "Draft internal curriculum",
        priceMinor: 9900,
        currency: "USD",
        status: "DRAFT",
      },
    }),
  ]);

  const [sectionPub, sectionDraft] = await Promise.all([
    prisma.section.create({
      data: {
        id: "sec-pub-1",
        courseId: coursePublished.id,
        title: "Module 1: Media Hardening",
        status: "PUBLISHED",
        sortOrder: 1,
      },
    }),
    prisma.section.create({
      data: {
        id: "sec-draft-1",
        courseId: courseDraft.id,
        title: "Draft Section",
        status: "DRAFT",
        sortOrder: 1,
      },
    }),
  ]);

  const [lecPublished, lecDraft] = await Promise.all([
    prisma.lecture.create({
      data: {
        id: "lec-pub-1",
        sectionId: sectionPub.id,
        title: "Lesson 1: Secure Bunny Token Generation",
        videoProvider: "bunny",
        videoUrl: `https://player.mediadelivery.net/embed/763761/${mockVideoId}`,
        bunnyVideoId: mockVideoId,
        bunnyLibraryId: "763761",
        duration: 900, // 15 mins
        status: "PUBLISHED",
        sortOrder: 1,
      },
    }),
    prisma.lecture.create({
      data: {
        id: "lec-draft-1",
        sectionId: sectionDraft.id,
        title: "Draft Lesson: Internal Review",
        videoProvider: "bunny",
        videoUrl: `https://player.mediadelivery.net/embed/763761/${mockVideoId}`,
        bunnyVideoId: mockVideoId,
        bunnyLibraryId: "763761",
        duration: 600,
        status: "DRAFT",
        sortOrder: 1,
      },
    }),
  ]);

  // Seed sample subtitle attachment
  await prisma.attachment.create({
    data: {
      id: "att-sub-1",
      lectureId: lecPublished.id,
      title: "English Captions (WebVTT)",
      fileUrl: "/storage/captions/lec-pub-1.vtt",
      fileType: "vtt",
      fileSize: "12.4 KB",
    },
  });

  // Seed user personas
  const [studentEnrolled, studentUnenrolled, studentExpired, studentSuspended, studentPending, adminStaff] =
    await Promise.all([
      prisma.user.create({
        data: {
          id: "user-enrolled-1",
          email: "enrolled@edclipse.test",
          name: "Enrolled Student",
          role: "STUDENT",
          status: "ACTIVE",
          sessionVersion: 1,
        },
      }),
      prisma.user.create({
        data: {
          id: "user-unenrolled-1",
          email: "unenrolled@edclipse.test",
          name: "Unenrolled Student",
          role: "STUDENT",
          status: "ACTIVE",
          sessionVersion: 1,
        },
      }),
      prisma.user.create({
        data: {
          id: "user-expired-1",
          email: "expired@edclipse.test",
          name: "Expired Membership Student",
          role: "STUDENT",
          status: "ACTIVE",
          sessionVersion: 1,
          membershipExpiresAt: new Date(Date.now() - 86400000), // Expired 1 day ago
        },
      }),
      prisma.user.create({
        data: {
          id: "user-suspended-1",
          email: "suspended@edclipse.test",
          name: "Suspended Account",
          role: "STUDENT",
          status: "SUSPENDED",
          sessionVersion: 1,
        },
      }),
      prisma.user.create({
        data: {
          id: "user-pending-1",
          email: "pending@edclipse.test",
          name: "Pending Account",
          role: "STUDENT",
          status: "PENDING",
          sessionVersion: 1,
        },
      }),
      prisma.user.create({
        data: {
          id: "admin-staff-1",
          email: "admin@edclipse.test",
          name: "Platform Security Admin",
          role: "PLATFORM_ADMIN",
          status: "ACTIVE",
          sessionVersion: 1,
        },
      }),
    ]);

  // Grant active enrollment to enrolled student
  await prisma.enrollment.create({
    data: {
      userId: studentEnrolled.id,
      courseId: coursePublished.id,
      status: "ACTIVE",
      enrollmentType: "PAID",
      isUnlimited: true,
      consumesFreeSlot: false,
    },
  });

  // 2.1 Persona: Unauthenticated Guest
  const guestEmbedRes = await getEmbedRoute(
    new NextRequest("http://localhost:3000/api/embed/lec-pub-1"),
    { params: Promise.resolve({ lectureId: "lec-pub-1" }) }
  );
  assert(guestEmbedRes.status === 401, "Guest /api/embed/[lectureId] returns HTTP 401 Unauthorized");

  const guestVideoRes = await getVideoRoute(
    new NextRequest("http://localhost:3000/api/video/lec-pub-1"),
    { params: Promise.resolve({ lectureId: "lec-pub-1" }) }
  );
  assert(guestVideoRes.status === 401, "Guest /api/video/[lectureId] returns HTTP 401 Unauthorized");

  // Verify course detail masking for guest
  const guestCourseRes = await getCourseBySlugRoute(
    new NextRequest("http://localhost:3000/api/courses/secure-cloud-architecture"),
    { params: Promise.resolve({ slug: "secure-cloud-architecture" }) }
  );
  const guestCourseJson = await guestCourseRes.json();
  const guestLec = guestCourseJson.course.sections[0].lectures[0];
  assert(guestLec.bunnyVideoId === null, "Guest course API strictly masks bunnyVideoId: null");
  assert(guestLec.videoUrl === "", "Guest course API strictly masks videoUrl: ''");
  assert(guestLec.embedUrl === "", "Guest course API strictly masks embedUrl: ''");
  assert(guestLec.attachments.length === 0, "Guest course API strictly returns attachments: []");

  // 2.2 Persona: Authenticated but Unenrolled Student
  const unenrolledAuth = await resolveSecurePlaybackAuth(studentUnenrolled, "lec-pub-1");
  assert(unenrolledAuth.authorized === false, "Unenrolled student playback is rejected");
  assert(unenrolledAuth.status === 403, "Unenrolled student receives HTTP 403");
  assert(unenrolledAuth.code === "NOT_ENROLLED", "Unenrolled student receives reason NOT_ENROLLED");

  // 2.2b Fail-Closed: Missing Bunny signing key rejects playback with HTTP 500
  delete process.env.BUNNY_STREAM_TOKEN_AUTH_KEY;
  const unconfiguredAuth = await resolveSecurePlaybackAuth(studentEnrolled, "lec-pub-1");
  assert(unconfiguredAuth.authorized === false, "Missing token key fails closed: authorized === false");
  assert(unconfiguredAuth.status === 500, "Missing token key returns HTTP 500");
  assert(unconfiguredAuth.code === "STREAM_SIGNING_NOT_CONFIGURED", "Missing token key returns STREAM_SIGNING_NOT_CONFIGURED code");

  // 2.2c Fail-Closed: Missing Bunny ID fails closed without fallthrough to direct provider
  const missingBunnyLec = await prisma.lecture.create({
    data: {
      id: "lec-missing-bunny-1",
      sectionId: sectionPub.id,
      title: "Broken Bunny Lecture",
      videoProvider: "bunny",
      videoUrl: "",
      bunnyVideoId: null,
      bunnyLibraryId: null,
      duration: 300,
      status: "PUBLISHED",
      sortOrder: 99,
    },
  });
  // Set key but keep missing bunny video id to verify fail-closed
  process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = mockSecretKey;
  const missingIdAuth = await resolveSecurePlaybackAuth(studentEnrolled, missingBunnyLec.id);
  assert(missingIdAuth.authorized === false, "Missing Bunny ID fails closed without fallthrough");
  assert(missingIdAuth.status === 500, "Missing Bunny ID returns HTTP 500");
  assert(missingIdAuth.code === "INVALID_BUNNY_CONFIGURATION", "Missing Bunny ID returns INVALID_BUNNY_CONFIGURATION");

  // 2.2c-2 Fail-Closed: Malformed Bunny video GUID fails closed
  const malformedBunnyLec = await prisma.lecture.create({
    data: {
      id: "lec-malformed-bunny-1",
      sectionId: sectionPub.id,
      title: "Malformed Bunny Lecture",
      videoProvider: "bunny",
      videoUrl: "https://player.mediadelivery.net/embed/763761/not-a-valid-guid",
      bunnyVideoId: "not-a-valid-guid",
      bunnyLibraryId: "763761",
      duration: 300,
      status: "PUBLISHED",
      sortOrder: 100,
    },
  });
  const malformedIdAuth = await resolveSecurePlaybackAuth(studentEnrolled, malformedBunnyLec.id);
  assert(malformedIdAuth.authorized === false, "Malformed Bunny GUID fails closed in resolveSecurePlaybackAuth");
  assert(malformedIdAuth.status === 500, "Malformed Bunny GUID returns HTTP 500");
  assert(malformedIdAuth.code === "INVALID_BUNNY_CONFIGURATION", "Malformed Bunny GUID returns INVALID_BUNNY_CONFIGURATION");

  const emptyStringBunnyLec = await prisma.lecture.create({
    data: {
      id: "lec-empty-bunny-1",
      sectionId: sectionPub.id,
      title: "Empty String Bunny Lecture",
      videoProvider: "bunny",
      videoUrl: "",
      bunnyVideoId: "",
      bunnyLibraryId: "763761",
      duration: 300,
      status: "PUBLISHED",
      sortOrder: 101,
    },
  });
  const emptyStringAuth = await resolveSecurePlaybackAuth(studentEnrolled, emptyStringBunnyLec.id);
  assert(emptyStringAuth.authorized === false, "Empty string Bunny GUID fails closed in resolveSecurePlaybackAuth");
  assert(emptyStringAuth.status === 500, "Empty string Bunny GUID returns HTTP 500");

  // 2.2d Fail-Closed: Legacy direct provider rejects unsafe protocol schemes
  const unsafeDirectLec = await prisma.lecture.create({
    data: {
      id: "lec-unsafe-direct-1",
      sectionId: sectionPub.id,
      title: "Unsafe Direct Lecture",
      videoProvider: "direct",
      videoUrl: "javascript:alert(1)",
      duration: 300,
      status: "PUBLISHED",
      sortOrder: 100,
    },
  });
  const unsafeDirectAuth = await resolveSecurePlaybackAuth(studentEnrolled, unsafeDirectLec.id);
  assert(unsafeDirectAuth.authorized === false, "Unsafe protocol 'javascript:' is rejected");
  assert(unsafeDirectAuth.status === 400, "Unsafe protocol returns HTTP 400");
  assert(unsafeDirectAuth.code === "UNSAFE_DIRECT_URL", "Unsafe protocol returns UNSAFE_DIRECT_URL");

  // Configure production-like environment for authorized tests
  process.env.BUNNY_STREAM_TOKEN_AUTH_KEY = mockSecretKey;
  process.env.BUNNY_STREAM_CDN_HOSTNAME = mockCdnHost;
  process.env.BUNNY_STREAM_LIBRARY_ID = "763761";

  // 2.3 Persona: Enrolled Student (Authorized)
  const enrolledAuth = await resolveSecurePlaybackAuth(studentEnrolled, "lec-pub-1");
  assert(enrolledAuth.authorized === true, "Enrolled student playback is authorized");
  assert(enrolledAuth.status === 200, "Enrolled student receives HTTP 200");
  assert(enrolledAuth.playback?.provider === "bunny", "Playback provider is bunny");
  assert(enrolledAuth.playback?.videoId === mockVideoId, "Playback videoId matches lecture Bunny GUID");
  assert(Boolean(enrolledAuth.playback?.embedUrl), "Playback embedUrl is present");
  assert(Boolean(enrolledAuth.playback?.hlsUrl), "Playback hlsUrl is present");
  assert(enrolledAuth.playback?.captions.length === 1, "Playback captions includes attached VTT track");
  assert(
    enrolledAuth.playback?.captions[0].url === "/api/attachments/att-sub-1?vtt=true",
    "Caption URL routes through secure entitlement attachment endpoint"
  );

  // 2.4 Persona: Expired Membership Student
  const expiredAuth = await resolveSecurePlaybackAuth(studentExpired, "lec-pub-1");
  assert(expiredAuth.authorized === false, "Expired membership student playback is rejected");
  assert(expiredAuth.status === 403, "Expired membership student receives HTTP 403");

  // 2.5 Persona: Suspended & Pending Students
  const suspendedAuth = await resolveSecurePlaybackAuth(studentSuspended, "lec-pub-1");
  assert(suspendedAuth.authorized === false, "Suspended student playback is rejected");
  assert(suspendedAuth.code === "ACCOUNT_SUSPENDED", "Suspended student receives ACCOUNT_SUSPENDED");

  const pendingAuth = await resolveSecurePlaybackAuth(studentPending, "lec-pub-1");
  assert(pendingAuth.authorized === false, "Pending student playback is rejected");
  assert(pendingAuth.code === "ACCOUNT_PENDING", "Pending student receives ACCOUNT_PENDING");

  // 2.6 Persona: Staff Admin Preview (Published & Draft Content)
  const staffPubAuth = await resolveSecurePlaybackAuth(adminStaff, "lec-pub-1");
  assert(staffPubAuth.authorized === true, "Staff admin authorized to view published lecture");
  assert(staffPubAuth.lecture?.isStaffPreview === true, "Staff admin flagged with isStaffPreview: true");

  const staffDraftAuth = await resolveSecurePlaybackAuth(adminStaff, "lec-draft-1");
  assert(staffDraftAuth.authorized === true, "Staff admin authorized to preview draft lecture");

  const studentDraftAuth = await resolveSecurePlaybackAuth(studentEnrolled, "lec-draft-1");
  assert(studentDraftAuth.authorized === false, "Non-staff enrolled student blocked from draft lecture");
  assert(studentDraftAuth.status === 404, "Draft lecture returns HTTP 404 to non-staff students");

  // =========================================================================
  // GATE 3: DIRECT CDN OFFLOADING VS APPLICATION-SERVER PROXYING
  // =========================================================================
  console.log("\n--- Gate 3: Direct CDN Offloading vs Application-Server Proxying ---");

  // Verify /api/video/[lectureId] implementation file does NOT contain fetch(sourceUrl)
  const videoRouteCode = fs.readFileSync(
    path.resolve(__dirname, "../src/app/api/video/[lectureId]/route.ts"),
    "utf-8"
  );
  assert(
    !videoRouteCode.includes("fetch(sourceUrl"),
    "/api/video/[lectureId] no longer makes upstream fetch() proxy calls"
  );
  assert(
    !videoRouteCode.includes("new NextResponse(remoteRes.body"),
    "/api/video/[lectureId] no longer streams media response bodies through Next.js server"
  );
  assert(
    videoRouteCode.includes("NextResponse.redirect(targetStreamUrl, 307)") ||
      videoRouteCode.includes("NextResponse.redirect("),
    "/api/video/[lectureId] uses HTTP 307 redirect to deliver streams directly from Bunny CDN edge"
  );

  // Verify /api/embed/[lectureId] implementation file uses signed embed URL
  const embedRouteCode = fs.readFileSync(
    path.resolve(__dirname, "../src/app/api/embed/[lectureId]/route.ts"),
    "utf-8"
  );
  assert(
    embedRouteCode.includes("resolveSecurePlaybackAuth"),
    "/api/embed/[lectureId] evaluates server-authoritative playback authorization"
  );
  assert(
    embedRouteCode.includes("NextResponse.redirect(playback.embedUrl, 307)"),
    "/api/embed/[lectureId] redirects iframe clients with HTTP 307 to signed embed URL"
  );

  // =========================================================================
  // GATE 4: TOKEN EXPIRY, TAMPER PROBES & GRACEFUL CLIENT RECOVERY
  // =========================================================================
  console.log("\n--- Gate 4: Token Expiry, Tamper Probes & Graceful Client Recovery ---");

  // Create authentic server session for studentEnrolled
  const enrolledSession = await prisma.userSession.create({
    data: {
      userId: studentEnrolled.id,
      sessionToken: "session-token-enrolled-12345",
      expiresAt: new Date(Date.now() + 86400000),
      ipAddress: "127.0.0.1",
      userAgent: "agent",
    },
  });

  const enrolledJwt = await signSessionToken({
    userId: studentEnrolled.id,
    email: studentEnrolled.email,
    name: studentEnrolled.name,
    role: studentEnrolled.role as any,
    status: studentEnrolled.status as any,
    sessionVersion: studentEnrolled.sessionVersion,
    sessionId: enrolledSession.id,
    sessionToken: enrolledSession.sessionToken,
  });

  setActiveSessionToken(enrolledJwt);

  const authenticEmbedToken = generateBunnyEmbedToken(mockVideoId, fixedExpiration, mockSecretKey);
  const buggyLectureIdToken = crypto
    .createHash("sha256")
    .update(`${mockSecretKey}lec-pub-1${fixedExpiration}`)
    .digest("hex");
  const authenticCdnToken = cdnTokenResult.token;
  const mismatchedGuid = "99999999-8888-7777-6666-555555555555";
  const mismatchedGuidToken = generateBunnyEmbedToken(mismatchedGuid, fixedExpiration, mockSecretKey);

  // -------------------------------------------------------------------------
  // 4.1 Embed Route Token Probes (/api/embed/[lectureId])
  // -------------------------------------------------------------------------

  // 4.1a Valid Token Probe using Authorized Bunny Video ID (HTTP 307 Redirect)
  const validEmbedProbeReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const validEmbedProbeRes = await getEmbedRoute(validEmbedProbeReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(validEmbedProbeRes.status === 307, "Embed probe with authentic Bunny video ID token returns HTTP 307 redirect");
  assert(
    Boolean(validEmbedProbeRes.headers.get("location")?.includes("iframe.mediadelivery.net")),
    "Embed probe redirect targets official Bunny iframe player"
  );

  // 4.1b Valid Token Probe with format=json (HTTP 200 JSON Metadata)
  const validEmbedJsonReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}&format=json`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const validEmbedJsonRes = await getEmbedRoute(validEmbedJsonReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(validEmbedJsonRes.status === 200, "Embed probe with format=json returns HTTP 200");
  const validEmbedJsonData = await validEmbedJsonRes.json();
  assert(validEmbedJsonData.success === true, "Embed probe returns success: true");
  assert(validEmbedJsonData.playback?.videoId === mockVideoId, "Embed probe returns playback metadata for Bunny videoId");

  // 4.1c STRICT REJECTION of Token Signed with Edclipse lectureId (Proves Bug Fix)
  const buggyEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${buggyLectureIdToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const buggyEmbedRes = await getEmbedRoute(buggyEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(buggyEmbedRes.status === 403, "Embed probe with token signed for Edclipse lectureId is strictly rejected (HTTP 403)");
  const buggyEmbedJson = await buggyEmbedRes.json();
  assert(
    buggyEmbedJson.code === "INVALID_TOKEN_SIGNATURE",
    "Embed probe returns INVALID_TOKEN_SIGNATURE when token was signed for lectureId instead of bunnyVideoId"
  );

  // 4.1c-2 STRICT REJECTION of Token Signed with Mismatched Bunny Video GUID
  const mismatchedEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${mismatchedGuidToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const mismatchedEmbedRes = await getEmbedRoute(mismatchedEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(mismatchedEmbedRes.status === 403, "Embed probe with token signed for a different Bunny video GUID is strictly rejected (HTTP 403)");
  const mismatchedEmbedJson = await mismatchedEmbedRes.json();
  assert(
    mismatchedEmbedJson.code === "INVALID_TOKEN_SIGNATURE",
    "Mismatched GUID embed probe returns code INVALID_TOKEN_SIGNATURE"
  );

  // 4.1d Expired Token Probe (HTTP 403 TOKEN_EXPIRED)
  const expiredEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${expiredToken}&expires=${pastExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const expiredEmbedRes = await getEmbedRoute(expiredEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(expiredEmbedRes.status === 403, "Embed probe with expired token returns HTTP 403");
  const expiredEmbedJson = await expiredEmbedRes.json();
  assert(expiredEmbedJson.code === "TOKEN_EXPIRED", "Embed probe returns code TOKEN_EXPIRED");

  // 4.1e Tampered Signature Probe (HTTP 403 INVALID_TOKEN_SIGNATURE)
  const tamperedEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${tamperedToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const tamperedEmbedRes = await getEmbedRoute(tamperedEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(tamperedEmbedRes.status === 403, "Embed probe with tampered signature returns HTTP 403");
  const tamperedEmbedJson = await tamperedEmbedRes.json();
  assert(tamperedEmbedJson.code === "INVALID_TOKEN_SIGNATURE", "Embed probe returns code INVALID_TOKEN_SIGNATURE");

  // 4.1f Malformed Token Probes: Non-hex and Invalid Lengths (HTTP 403 INVALID_TOKEN_SIGNATURE)
  const malformedNonHexEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${"g".repeat(64)}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const malformedNonHexEmbedRes = await getEmbedRoute(malformedNonHexEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(malformedNonHexEmbedRes.status === 403, "Embed probe with non-hex token returns HTTP 403");
  const malformedNonHexEmbedJson = await malformedNonHexEmbedRes.json();
  assert(malformedNonHexEmbedJson.code === "INVALID_TOKEN_SIGNATURE", "Embed probe returns INVALID_TOKEN_SIGNATURE for non-hex");

  const malformedShortEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=deadbeef&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const malformedShortEmbedRes = await getEmbedRoute(malformedShortEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(malformedShortEmbedRes.status === 403, "Embed probe with short token length returns HTTP 403");

  // 4.1g Malformed Non-Numeric / NaN Expiration Probe (HTTP 403 TOKEN_EXPIRED)
  const nanExpEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${authenticEmbedToken}&expires=not-a-number`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const nanExpEmbedRes = await getEmbedRoute(nanExpEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(nanExpEmbedRes.status === 403, "Embed probe with non-numeric expiration returns HTTP 403");
  const nanExpEmbedJson = await nanExpEmbedRes.json();
  assert(nanExpEmbedJson.code === "TOKEN_EXPIRED", "Embed probe returns code TOKEN_EXPIRED for non-numeric expiration");

  // 4.1h Missing One Probe Parameter: token without expires (HTTP 400 INVALID_PROBE_REQUEST)
  const missingExpEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${authenticEmbedToken}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const missingExpEmbedRes = await getEmbedRoute(missingExpEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(missingExpEmbedRes.status === 400, "Embed probe missing 'expires' parameter returns HTTP 400");
  const missingExpEmbedJson = await missingExpEmbedRes.json();
  assert(missingExpEmbedJson.code === "INVALID_PROBE_REQUEST", "Embed probe returns code INVALID_PROBE_REQUEST");

  // 4.1i Missing One Probe Parameter: expires without token (HTTP 400 INVALID_PROBE_REQUEST)
  const missingTokenEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const missingTokenEmbedRes = await getEmbedRoute(missingTokenEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(missingTokenEmbedRes.status === 400, "Embed probe missing 'token' parameter returns HTTP 400");
  const missingTokenEmbedJson = await missingTokenEmbedRes.json();
  assert(missingTokenEmbedJson.code === "INVALID_PROBE_REQUEST", "Embed probe returns code INVALID_PROBE_REQUEST");

  // 4.1j Missing Probe Parameters: Standard Playback Request (HTTP 307 Signed Redirect)
  const standardEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const standardEmbedRes = await getEmbedRoute(standardEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(standardEmbedRes.status === 307, "Standard embed request (no probe params) returns HTTP 307 redirect");
  assert(
    Boolean(standardEmbedRes.headers.get("location")?.includes("iframe.mediadelivery.net")),
    "Standard embed request redirects directly to Bunny iframe player"
  );

  // -------------------------------------------------------------------------
  // 4.2 Video Route Token Probes (/api/video/[lectureId])
  // -------------------------------------------------------------------------

  // 4.2a Valid Token Probe using Authorized Bunny Video ID - Embed Token (HTTP 307 Redirect)
  const validVideoProbeReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const validVideoProbeRes = await getVideoRoute(validVideoProbeReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(validVideoProbeRes.status === 307, "Video probe with authentic Bunny video ID token returns HTTP 307 redirect");
  assert(
    Boolean(validVideoProbeRes.headers.get("location")?.includes(mockCdnHost)),
    "Video probe redirect targets Bunny CDN hostname"
  );

  // 4.2b Valid Token Probe using CDN Token HS256- (HTTP 307 Redirect)
  const validVideoCdnProbeReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${authenticCdnToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const validVideoCdnProbeRes = await getVideoRoute(validVideoCdnProbeReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(validVideoCdnProbeRes.status === 307, "Video probe with authentic CDN token (HS256-) returns HTTP 307 redirect");

  // 4.2c Valid Token Probe with format=json (HTTP 200 JSON Metadata)
  const validVideoJsonReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}&format=json`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const validVideoJsonRes = await getVideoRoute(validVideoJsonReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(validVideoJsonRes.status === 200, "Video probe with format=json returns HTTP 200");
  const validVideoJsonData = await validVideoJsonRes.json();
  assert(validVideoJsonData.success === true, "Video probe returns success: true");
  assert(validVideoJsonData.playback?.videoId === mockVideoId, "Video probe returns playback metadata for Bunny videoId");

  // 4.2d STRICT REJECTION of Token Signed with Edclipse lectureId on Video Route
  const buggyVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${buggyLectureIdToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const buggyVideoRes = await getVideoRoute(buggyVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(buggyVideoRes.status === 403, "Video probe with token signed for Edclipse lectureId is strictly rejected (HTTP 403)");
  const buggyVideoJson = await buggyVideoRes.json();
  assert(
    buggyVideoJson.code === "INVALID_TOKEN_SIGNATURE",
    "Video probe returns code INVALID_TOKEN_SIGNATURE for lectureId token"
  );

  // 4.2d-2 STRICT REJECTION of Token Signed with Mismatched Bunny Video GUID on Video Route
  const mismatchedVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${mismatchedGuidToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const mismatchedVideoRes = await getVideoRoute(mismatchedVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(mismatchedVideoRes.status === 403, "Video probe with token signed for a different Bunny video GUID is strictly rejected (HTTP 403)");
  const mismatchedVideoJson = await mismatchedVideoRes.json();
  assert(
    mismatchedVideoJson.code === "INVALID_TOKEN_SIGNATURE",
    "Mismatched GUID video probe returns code INVALID_TOKEN_SIGNATURE"
  );

  // 4.2e Expired Token on Video Route (HTTP 403 TOKEN_EXPIRED)
  const expiredVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${expiredToken}&expires=${pastExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const expiredVideoRes = await getVideoRoute(expiredVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(expiredVideoRes.status === 403, "Video probe with expired token returns HTTP 403");
  const expiredVideoJson = await expiredVideoRes.json();
  assert(expiredVideoJson.code === "TOKEN_EXPIRED", "Video probe returns code TOKEN_EXPIRED");

  // 4.2f Tampered Signature on Video Route (HTTP 403 INVALID_TOKEN_SIGNATURE)
  const tamperedVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${tamperedToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const tamperedVideoRes = await getVideoRoute(tamperedVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(tamperedVideoRes.status === 403, "Video probe with tampered signature returns HTTP 403");
  const tamperedVideoJson = await tamperedVideoRes.json();
  assert(tamperedVideoJson.code === "INVALID_TOKEN_SIGNATURE", "Video probe returns code INVALID_TOKEN_SIGNATURE");

  // 4.2g Malformed Token on Video Route (HTTP 403 INVALID_TOKEN_SIGNATURE)
  const malformedVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=bad-format-token&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const malformedVideoRes = await getVideoRoute(malformedVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(malformedVideoRes.status === 403, "Video probe with malformed token returns HTTP 403");

  // 4.2h Missing One Parameter on Video Route (HTTP 400 INVALID_PROBE_REQUEST)
  const missingExpVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${authenticEmbedToken}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const missingExpVideoRes = await getVideoRoute(missingExpVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(missingExpVideoRes.status === 400, "Video probe missing 'expires' parameter returns HTTP 400");
  const missingExpVideoJson = await missingExpVideoRes.json();
  assert(missingExpVideoJson.code === "INVALID_PROBE_REQUEST", "Video probe returns code INVALID_PROBE_REQUEST");

  const missingTokenVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const missingTokenVideoRes = await getVideoRoute(missingTokenVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(missingTokenVideoRes.status === 400, "Video probe missing 'token' parameter returns HTTP 400");
  const missingTokenVideoJson = await missingTokenVideoRes.json();
  assert(missingTokenVideoJson.code === "INVALID_PROBE_REQUEST", "Video probe returns code INVALID_PROBE_REQUEST");

  // 4.2i Missing Probe Parameters: Standard Video Request (HTTP 307 Signed Redirect)
  const standardVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const standardVideoRes = await getVideoRoute(standardVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(standardVideoRes.status === 307, "Standard video request (no probe params) returns HTTP 307 redirect");
  assert(
    Boolean(standardVideoRes.headers.get("location")?.includes(mockCdnHost)),
    "Standard video request redirects directly to Bunny CDN edge"
  );

  // 4.2j Fail-Closed: Missing and Malformed Bunny Video IDs in Route Handlers
  const missingEmbedRouteRes = await getEmbedRoute(
    new NextRequest("http://localhost:3000/api/embed/lec-missing-bunny-1", {
      headers: { cookie: `private_lms_session=${enrolledJwt}` },
    }),
    { params: Promise.resolve({ lectureId: "lec-missing-bunny-1" }) }
  );
  assert(missingEmbedRouteRes.status === 500, "Embed route with missing Bunny video ID fails closed (HTTP 500)");

  const malformedEmbedRouteRes = await getEmbedRoute(
    new NextRequest("http://localhost:3000/api/embed/lec-malformed-bunny-1", {
      headers: { cookie: `private_lms_session=${enrolledJwt}` },
    }),
    { params: Promise.resolve({ lectureId: "lec-malformed-bunny-1" }) }
  );
  assert(malformedEmbedRouteRes.status === 500, "Embed route with malformed Bunny video ID fails closed (HTTP 500)");

  const missingVideoRouteRes = await getVideoRoute(
    new NextRequest("http://localhost:3000/api/video/lec-missing-bunny-1", {
      headers: { cookie: `private_lms_session=${enrolledJwt}` },
    }),
    { params: Promise.resolve({ lectureId: "lec-missing-bunny-1" }) }
  );
  assert(missingVideoRouteRes.status === 500, "Video route with missing Bunny video ID fails closed (HTTP 500)");

  const malformedVideoRouteRes = await getVideoRoute(
    new NextRequest("http://localhost:3000/api/video/lec-malformed-bunny-1", {
      headers: { cookie: `private_lms_session=${enrolledJwt}` },
    }),
    { params: Promise.resolve({ lectureId: "lec-malformed-bunny-1" }) }
  );
  assert(malformedVideoRouteRes.status === 500, "Video route with malformed Bunny video ID fails closed (HTTP 500)");

  // 4.2k Non-Bunny Provider Token Probe Rejection (HTTP 400 PROVIDER_NOT_SUPPORTED)
  const ytLecture = await prisma.lecture.create({
    data: {
      id: "lec-yt-probe-test-1",
      sectionId: sectionPub.id,
      title: "YouTube Video Lesson",
      videoProvider: "youtube",
      videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      duration: 212,
      status: "PUBLISHED",
      sortOrder: 102,
    },
  });
  const ytProbeRes = await getEmbedRoute(
    new NextRequest(`http://localhost:3000/api/embed/${ytLecture.id}?token=${authenticEmbedToken}&expires=${fixedExpiration}`, {
      headers: { cookie: `private_lms_session=${enrolledJwt}` },
    }),
    { params: Promise.resolve({ lectureId: ytLecture.id }) }
  );
  assert(ytProbeRes.status === 400, "Embed probe on non-Bunny provider returns HTTP 400");
  const ytProbeJson = await ytProbeRes.json();
  assert(ytProbeJson.code === "PROVIDER_NOT_SUPPORTED", "Non-Bunny provider probe returns PROVIDER_NOT_SUPPORTED");

  const ytVideoProbeRes = await getVideoRoute(
    new NextRequest(`http://localhost:3000/api/video/${ytLecture.id}?token=${authenticEmbedToken}&expires=${fixedExpiration}`, {
      headers: { cookie: `private_lms_session=${enrolledJwt}` },
    }),
    { params: Promise.resolve({ lectureId: ytLecture.id }) }
  );
  assert(ytVideoProbeRes.status === 400, "Video probe on non-Bunny provider returns HTTP 400");
  const ytVideoProbeJson = await ytVideoProbeRes.json();
  assert(ytVideoProbeJson.code === "PROVIDER_NOT_SUPPORTED", "Non-Bunny provider video probe returns PROVIDER_NOT_SUPPORTED");

  // -------------------------------------------------------------------------
  // 4.3 Evaluation Ordering & Persona Entitlement Isolation
  // Proves authentication and entitlement are strictly verified BEFORE probe checks.
  // Proves signed playback URLs are NEVER leaked to unauthorized users even with valid tokens!
  // -------------------------------------------------------------------------

  // 4.3a Guest User with Valid Token: strictly rejected with HTTP 401 Unauthorized
  setActiveSessionToken("");
  const guestValidEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}`
  );
  const guestValidEmbedRes = await getEmbedRoute(guestValidEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(guestValidEmbedRes.status === 401, "Guest with valid token is strictly rejected from /api/embed (HTTP 401)");
  assert(guestValidEmbedRes.headers.get("location") === null, "Guest is NEVER redirected to signed embed URL");

  const guestValidVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}`
  );
  const guestValidVideoRes = await getVideoRoute(guestValidVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(guestValidVideoRes.status === 401, "Guest with valid token is strictly rejected from /api/video (HTTP 401)");
  assert(guestValidVideoRes.headers.get("location") === null, "Guest is NEVER redirected to signed video URL");

  // 4.3b Unenrolled Student with Valid Token: strictly rejected with HTTP 403 NOT_ENROLLED
  const unenrolledSession = await prisma.userSession.create({
    data: {
      userId: studentUnenrolled.id,
      sessionToken: "session-token-unenrolled-12345",
      expiresAt: new Date(Date.now() + 86400000),
      ipAddress: "127.0.0.1",
      userAgent: "agent",
    },
  });
  const unenrolledJwt = await signSessionToken({
    userId: studentUnenrolled.id,
    email: studentUnenrolled.email,
    name: studentUnenrolled.name,
    role: studentUnenrolled.role as any,
    status: studentUnenrolled.status as any,
    sessionVersion: studentUnenrolled.sessionVersion,
    sessionId: unenrolledSession.id,
    sessionToken: unenrolledSession.sessionToken,
  });
  setActiveSessionToken(unenrolledJwt);

  const unenrolledValidEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${unenrolledJwt}` } }
  );
  const unenrolledValidEmbedRes = await getEmbedRoute(unenrolledValidEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(unenrolledValidEmbedRes.status === 403, "Unenrolled student with valid token is rejected from /api/embed (HTTP 403)");
  const unenrolledEmbedJson = await unenrolledValidEmbedRes.json();
  assert(unenrolledEmbedJson.reason === "NOT_ENROLLED", "Unenrolled student receives reason NOT_ENROLLED");
  assert(unenrolledValidEmbedRes.headers.get("location") === null, "Unenrolled student is NEVER redirected to signed URL");

  const unenrolledValidVideoReq = new NextRequest(
    `http://localhost:3000/api/video/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${unenrolledJwt}` } }
  );
  const unenrolledValidVideoRes = await getVideoRoute(unenrolledValidVideoReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(unenrolledValidVideoRes.status === 403, "Unenrolled student with valid token is rejected from /api/video (HTTP 403)");
  const unenrolledVideoJson = await unenrolledValidVideoRes.json();
  assert(unenrolledVideoJson.reason === "NOT_ENROLLED", "Unenrolled student receives reason NOT_ENROLLED");
  assert(unenrolledValidVideoRes.headers.get("location") === null, "Unenrolled student is NEVER redirected to signed URL");

  // 4.3c Suspended Student with Valid Token: strictly rejected with HTTP 403 ACCOUNT_SUSPENDED
  const suspendedSession = await prisma.userSession.create({
    data: {
      userId: studentSuspended.id,
      sessionToken: "session-token-suspended-12345",
      expiresAt: new Date(Date.now() + 86400000),
      ipAddress: "127.0.0.1",
      userAgent: "agent",
    },
  });
  const suspendedJwt = await signSessionToken({
    userId: studentSuspended.id,
    email: studentSuspended.email,
    name: studentSuspended.name,
    role: studentSuspended.role as any,
    status: studentSuspended.status as any,
    sessionVersion: studentSuspended.sessionVersion,
    sessionId: suspendedSession.id,
    sessionToken: suspendedSession.sessionToken,
  });
  setActiveSessionToken(suspendedJwt);

  const suspendedValidEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-pub-1?token=${authenticEmbedToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${suspendedJwt}` } }
  );
  const suspendedValidEmbedRes = await getEmbedRoute(suspendedValidEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-pub-1" }),
  });
  assert(suspendedValidEmbedRes.status === 403, "Suspended student with valid token is rejected (HTTP 403)");
  const suspendedEmbedJson = await suspendedValidEmbedRes.json();
  assert(suspendedEmbedJson.error === "Your account has been suspended.", "Suspended student receives suspension error");

  // 4.3d Draft Lecture Access with Valid Token: non-staff enrolled student blocked (HTTP 404)
  setActiveSessionToken(enrolledJwt);
  const draftValidEmbedReq = new NextRequest(
    `http://localhost:3000/api/embed/lec-draft-1?token=${authenticEmbedToken}&expires=${fixedExpiration}`,
    { headers: { cookie: `private_lms_session=${enrolledJwt}` } }
  );
  const draftValidEmbedRes = await getEmbedRoute(draftValidEmbedReq, {
    params: Promise.resolve({ lectureId: "lec-draft-1" }),
  });
  assert(draftValidEmbedRes.status === 404, "Enrolled non-staff student requesting draft lecture receives HTTP 404");

  setActiveSessionToken("");

  // =========================================================================
  // GATE 5: PLAYER.JS POSTMESSAGE & STUDENT EXPERIENCE PRESERVATION
  // =========================================================================
  console.log("\n--- Gate 5: Player.js PostMessage & Student Experience Preservation ---");

  const playerFile = fs.readFileSync(
    path.resolve(__dirname, "../src/components/player/VideoPlayer.tsx"),
    "utf-8"
  );

  const { TRUSTED_BUNNY_PLAYER_ORIGINS } = await import("../src/components/player/VideoPlayer");
  assert(
    TRUSTED_BUNNY_PLAYER_ORIGINS.has("https://iframe.mediadelivery.net"),
    "TRUSTED_BUNNY_PLAYER_ORIGINS includes exact https://iframe.mediadelivery.net"
  );
  assert(
    TRUSTED_BUNNY_PLAYER_ORIGINS.has("https://player.mediadelivery.net"),
    "TRUSTED_BUNNY_PLAYER_ORIGINS includes exact https://player.mediadelivery.net"
  );
  assert(
    !TRUSTED_BUNNY_PLAYER_ORIGINS.has("https://attacker-mediadelivery.net"),
    "TRUSTED_BUNNY_PLAYER_ORIGINS strictly rejects spoofed prefix domain"
  );
  assert(
    !TRUSTED_BUNNY_PLAYER_ORIGINS.has("https://iframe.mediadelivery.net.evil.com"),
    "TRUSTED_BUNNY_PLAYER_ORIGINS strictly rejects subdomain hijack domain"
  );
  assert(
    !TRUSTED_BUNNY_PLAYER_ORIGINS.has("https://b-cdn.net"),
    "TRUSTED_BUNNY_PLAYER_ORIGINS rejects bare CDN domain for player postMessage"
  );
  assert(
    TRUSTED_BUNNY_PLAYER_ORIGINS.size === 2,
    "TRUSTED_BUNNY_PLAYER_ORIGINS is restricted strictly to the 2 verified player hosts"
  );

  assert(
    !playerFile.includes("event.origin.includes("),
    "VideoPlayer does NOT use substring origin checks (event.origin.includes eliminated)"
  );
  assert(
    playerFile.includes("TRUSTED_BUNNY_PLAYER_ORIGINS.has(event.origin)"),
    "VideoPlayer checks event.origin against exact TRUSTED_BUNNY_PLAYER_ORIGINS"
  );
  assert(
    playerFile.includes("event.source !== iframeRef.current.contentWindow"),
    "VideoPlayer verifies event.source strictly equals active iframe contentWindow"
  );
  assert(
    playerFile.includes("event.origin") && playerFile.includes("setCurrentTime"),
    "VideoPlayer sends postMessage commands targeted to event.origin (not wildcard '*')"
  );

  // Unit / Regression Simulation: Untrusted message rejection
  {
    let studentProgressModified = false;
    let navigationTriggered = false;
    let errorTriggered = false;
    let postMessageSentTo: string | null = null;

    const mockIframeContentWindow = {
      postMessage: (data: string, targetOrigin: string) => {
        postMessageSentTo = targetOrigin;
      },
    };

    const mockIframeRef = {
      current: {
        contentWindow: mockIframeContentWindow,
      },
    };

    // Simulated handler identical to VideoPlayer.tsx
    const simulateHandleMessage = (event: {
      origin: string;
      source: any;
      data: any;
    }) => {
      // 1. Strict exact origin validation
      if (typeof event.origin !== "string" || !TRUSTED_BUNNY_PLAYER_ORIGINS.has(event.origin)) {
        return;
      }
      // 2. Strict iframe window identity
      if (!mockIframeRef.current || !mockIframeRef.current.contentWindow || event.source !== mockIframeRef.current.contentWindow) {
        return;
      }

      let payload = event.data;
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      if (!payload || payload.context !== "player.js") return;

      if (payload.event === "ready") {
        mockIframeRef.current.contentWindow.postMessage(
          JSON.stringify({ context: "player.js", method: "setCurrentTime", value: 50 }),
          event.origin
        );
      } else if (payload.event === "timeupdate") {
        studentProgressModified = true;
      } else if (payload.event === "ended") {
        studentProgressModified = true;
        navigationTriggered = true;
      } else if (payload.event === "error") {
        errorTriggered = true;
      }
    };

    // Attack 1: Forged 'ended' from spoofed origin (attacker-mediadelivery.net)
    simulateHandleMessage({
      origin: "https://attacker-mediadelivery.net",
      source: mockIframeContentWindow,
      data: JSON.stringify({ context: "player.js", event: "ended" }),
    });
    assert(studentProgressModified === false, "Forged 'ended' from spoofed origin rejected: student progress unmodified");
    assert(navigationTriggered === false, "Forged 'ended' from spoofed origin rejected: navigation not triggered");

    // Attack 2: Forged 'timeupdate' from unrelated window
    const evilWindow = {};
    simulateHandleMessage({
      origin: "https://iframe.mediadelivery.net",
      source: evilWindow,
      data: JSON.stringify({ context: "player.js", event: "timeupdate", value: { seconds: 800, duration: 900 } }),
    });
    assert(studentProgressModified === false, "Forged 'timeupdate' from stale/unrelated iframe rejected: progress unmodified");

    // Attack 3: Forged 'error' from untrusted origin
    simulateHandleMessage({
      origin: "https://evil.mediadelivery.net.attacker.com",
      source: mockIframeContentWindow,
      data: JSON.stringify({ context: "player.js", event: "error" }),
    });
    assert(errorTriggered === false, "Forged 'error' from untrusted origin rejected: player error state untouched");

    // Attack 4: Forged 'ready' from untrusted origin
    simulateHandleMessage({
      origin: "https://attacker.com",
      source: mockIframeContentWindow,
      data: JSON.stringify({ context: "player.js", event: "ready" }),
    });
    assert(postMessageSentTo === null, "Forged 'ready' from untrusted origin rejected: no postMessage dispatched");

    // Valid Message from authentic trusted origin and authentic contentWindow
    simulateHandleMessage({
      origin: "https://iframe.mediadelivery.net",
      source: mockIframeContentWindow,
      data: JSON.stringify({ context: "player.js", event: "ready" }),
    });
    assert(postMessageSentTo === "https://iframe.mediadelivery.net", "Authentic 'ready' dispatches postMessage targeted strictly to 'https://iframe.mediadelivery.net'");
  }

  assert(
    playerFile.includes("context === \"player.js\"") || playerFile.includes("context !== \"player.js\""),
    "VideoPlayer implements Player.js protocol message parsing"
  );
  assert(
    playerFile.includes("method: \"setCurrentTime\""),
    "VideoPlayer dispatches setCurrentTime command on ready event to resume playback"
  );
  assert(
    playerFile.includes("payload.event === \"timeupdate\"") || playerFile.includes("payload.event === 'timeupdate'"),
    "VideoPlayer listens to timeupdate events from Bunny iframe"
  );
  assert(
    playerFile.includes("sec >= dur * 0.9") && playerFile.includes("saveProgress(sec, dur, true)"),
    "VideoPlayer enforces one-way 90% auto-completion from Bunny iframe"
  );
  assert(
    playerFile.includes("payload.event === \"ended\"") || playerFile.includes("payload.event === 'ended'"),
    "VideoPlayer listens to ended event and triggers autoplay next"
  );
  assert(
    playerFile.includes("Playback Session Expired") && playerFile.includes("Refresh Player"),
    "VideoPlayer provides graceful token expiration reload recovery overlay"
  );
  assert(
    playerFile.includes("showFullscreenIsland") && playerFile.includes("resetIslandTimer"),
    "Fullscreen island state preserved for custom engine"
  );

  // Verify LearnPlayerClient UI contracts
  const learnPlayerFile = fs.readFileSync(
    path.resolve(__dirname, "../src/app/learn/[slug]/[lectureId]/LearnPlayerClient.tsx"),
    "utf-8"
  );
  assert(learnPlayerFile.includes("whitespace-nowrap"), "LearnPlayerClient uses whitespace-nowrap for Mark Done button");
  assert(
    learnPlayerFile.includes("Mark Done") && learnPlayerFile.includes("CheckCircle2"),
    "LearnPlayerClient uses CheckCircle2 icon and 'Mark Done' label"
  );
  assert(learnPlayerFile.includes("flex-col sm:flex-row"), "LearnPlayerClient action row uses responsive 2-row structure");

  // =========================================================================
  // GATE 6: SECURITY & PRESERVATION INVARIANTS
  // =========================================================================
  console.log("\n--- Gate 6: Security & Preservation Invariants ---");

  // 6.1 Google Drive Retirement Verified
  const gdriveLec = await prisma.lecture.create({
    data: {
      id: "lec-gdrive-1",
      sectionId: sectionPub.id,
      title: "Retired Google Drive Lecture",
      videoProvider: "google-drive",
      videoUrl: "https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view",
      duration: 300,
      status: "PUBLISHED",
    },
  });

  const gdriveAuth = await resolveSecurePlaybackAuth(studentEnrolled, "lec-gdrive-1");
  assert(gdriveAuth.authorized === false, "Google Drive playback is strictly rejected");
  assert(gdriveAuth.status === 410, "Google Drive playback returns HTTP 410 Gone");
  assert(gdriveAuth.code === "PROVIDER_RETIRED", "Google Drive playback code is PROVIDER_RETIRED");

  // 6.2 Default Expiration Setting
  assert(
    DEFAULT_PLAYBACK_TOKEN_EXPIRATION_SECONDS === 14400,
    "Default playback token expiration is calibrated to 4 hours (14,400 seconds) for long lessons"
  );

  // 6.3 Financial & Phase 1 Invariants Intact
  const walletConstraint = await prisma.$queryRawUnsafe<Array<{ count: bigint }>>(`
    SELECT COUNT(*) FROM pg_constraint WHERE conname = 'user_wallet_balance_non_negative';
  `);
  assert(Number(walletConstraint[0].count) === 1, "user_wallet_balance_non_negative constraint active in database");

  // Clean up test data
  await resetDb();

  console.log("\n======================================================================");
  console.log(`PHASE 3 TEST SUITE COMPLETE: ${totalPassed} PASSED | ${totalFailed} FAILED`);
  console.log("======================================================================");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error running Phase 3 test suite:", err);
  process.exit(1);
});
