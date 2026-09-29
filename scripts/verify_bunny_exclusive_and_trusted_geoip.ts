import assert from "assert";
import fs from "fs";
import path from "path";
import {
  resolvePricingRegionFromCountry,
  normalizeCountryCode,
  formatCountryName,
  maskIpAddress,
  getTrustedClientIp,
  resolveGeoLocation,
} from "../src/lib/geoip";
import {
  detectPricingRegionFromHeaders,
  SUPPORTED_REGIONS,
  normalizePricingRegion,
} from "../src/lib/payments/regional";
import {
  resolveVideoSource,
  extractGoogleDriveId,
} from "../src/lib/video-providers";

console.log("======================================================================");
console.log("EDCLIPSE VERIFICATION: BUNNY-EXCLUSIVE VIDEO & TRUSTED GEOIP SECURITY");
console.log("======================================================================");

// -----------------------------------------------------------------------------
// ASSERTION 1: resolvePricingRegionFromCountry("PK") returns "PK"
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 1] Testing resolvePricingRegionFromCountry('PK')...");
assert.strictEqual(
  resolvePricingRegionFromCountry("PK"),
  "PK",
  "PK country code must resolve strictly to PK pricing region"
);
assert.strictEqual(
  resolvePricingRegionFromCountry("pk"),
  "PK",
  "pk lowercase must normalize and resolve to PK"
);
console.log("✓ PASS: resolvePricingRegionFromCountry('PK') === 'PK'");

// -----------------------------------------------------------------------------
// ASSERTION 2: resolvePricingRegionFromCountry("IN") returns "IN"
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 2] Testing resolvePricingRegionFromCountry('IN')...");
assert.strictEqual(
  resolvePricingRegionFromCountry("IN"),
  "IN",
  "IN country code must resolve strictly to IN pricing region"
);
assert.strictEqual(
  resolvePricingRegionFromCountry("in"),
  "IN",
  "in lowercase must normalize and resolve to IN"
);
console.log("✓ PASS: resolvePricingRegionFromCountry('IN') === 'IN'");

// -----------------------------------------------------------------------------
// ASSERTION 3: resolvePricingRegionFromCountry("US") returns "GLOBAL"
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 3] Testing resolvePricingRegionFromCountry('US')...");
assert.strictEqual(
  resolvePricingRegionFromCountry("US"),
  "GLOBAL",
  "US country code must resolve to GLOBAL pricing region"
);
assert.strictEqual(
  resolvePricingRegionFromCountry("GB"),
  "GLOBAL",
  "GB country code must resolve to GLOBAL pricing region"
);
assert.strictEqual(
  resolvePricingRegionFromCountry("DE"),
  "GLOBAL",
  "DE country code must resolve to GLOBAL pricing region"
);
console.log("✓ PASS: resolvePricingRegionFromCountry('US') === 'GLOBAL'");

// -----------------------------------------------------------------------------
// ASSERTION 4: resolvePricingRegionFromCountry(null) returns "GLOBAL"
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 4] Testing resolvePricingRegionFromCountry(null / undefined / empty)...");
assert.strictEqual(
  resolvePricingRegionFromCountry(null),
  "GLOBAL",
  "null country code must safely default to GLOBAL"
);
assert.strictEqual(
  resolvePricingRegionFromCountry(undefined),
  "GLOBAL",
  "undefined country code must safely default to GLOBAL"
);
assert.strictEqual(
  resolvePricingRegionFromCountry(""),
  "GLOBAL",
  "empty string country code must safely default to GLOBAL"
);
assert.strictEqual(
  resolvePricingRegionFromCountry("UNKNOWN"),
  "GLOBAL",
  "UNKNOWN country code must safely default to GLOBAL"
);
console.log("✓ PASS: resolvePricingRegionFromCountry(null) === 'GLOBAL'");

// -----------------------------------------------------------------------------
// ASSERTION 5: Spoofed headers DO NOT grant PK pricing when GeoIP is untrusted
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 5] Testing resistance against spoofed client headers...");
const spoofedHeaders1 = { "x-country-code": "PK" };
const spoofedHeaders2 = { "cf-ipcountry": "PK" };
const spoofedHeaders3 = { "x-real-ip-country": "PK" };
const spoofedHeaders4 = { "x-vercel-ip-country": "PK" };
const spoofedHeadersCombined = {
  "x-country-code": "PK",
  "cf-ipcountry": "PK",
  "x-real-ip-country": "PK",
  "x-vercel-ip-country": "PK",
  "x-forwarded-for": "127.0.0.1",
};

const res1 = detectPricingRegionFromHeaders(spoofedHeaders1);
const res2 = detectPricingRegionFromHeaders(spoofedHeaders2);
const res3 = detectPricingRegionFromHeaders(spoofedHeaders3);
const res4 = detectPricingRegionFromHeaders(spoofedHeaders4);
const resComb = detectPricingRegionFromHeaders(spoofedHeadersCombined);

assert.strictEqual(
  res1.pricingRegion,
  "GLOBAL",
  "x-country-code spoofing must NOT grant PK pricing"
);
assert.strictEqual(
  res2.pricingRegion,
  "GLOBAL",
  "cf-ipcountry spoofing must NOT grant PK pricing"
);
assert.strictEqual(
  res3.pricingRegion,
  "GLOBAL",
  "x-real-ip-country spoofing must NOT grant PK pricing"
);
assert.strictEqual(
  res4.pricingRegion,
  "GLOBAL",
  "x-vercel-ip-country spoofing must NOT grant PK pricing"
);
assert.strictEqual(
  resComb.pricingRegion,
  "GLOBAL",
  "combined spoofed headers must NOT grant PK pricing"
);
assert.strictEqual(
  resComb.detectedCountry,
  null,
  "untrusted detectedCountry must be null"
);
console.log("✓ PASS: Spoofed headers successfully ignored. No unauthorized PK/IN discount granted.");

// -----------------------------------------------------------------------------
// ASSERTION 6: Masked IP produces valid masked format
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 6] Testing IP masking for student privacy...");
const maskedIpv4 = maskIpAddress("192.168.1.105");
assert.strictEqual(
  maskedIpv4,
  "192.168.1.***",
  "IPv4 must be masked at the last octet"
);

const maskedPublicIpv4 = maskIpAddress("178.62.204.42");
assert.strictEqual(
  maskedPublicIpv4,
  "178.62.204.***",
  "Public IPv4 must be masked at the last octet"
);

const maskedIpv6 = maskIpAddress("2001:0db8:85a3:0000:0000:8a2e:0370:7334");
assert.ok(
  maskedIpv6?.startsWith("2001:0db8:85a3:****"),
  "IPv6 must mask trailing segments"
);

assert.strictEqual(maskIpAddress(null), null, "null IP returns null");
console.log("✓ PASS: maskIpAddress produces privacy-safe format.");

// -----------------------------------------------------------------------------
// ASSERTION 7: Country code formatter produces normalized strings
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 7] Testing country code and name normalization...");
const formattedPK = formatCountryName("PK");
assert.ok(
  formattedPK.includes("Pakistan") && formattedPK.includes("PK"),
  `formatCountryName("PK") should contain 'Pakistan' and '(PK)', got '${formattedPK}'`
);

const formattedIN = formatCountryName("IN");
assert.ok(
  formattedIN.includes("India") && formattedIN.includes("IN"),
  `formatCountryName("IN") should contain 'India' and '(IN)', got '${formattedIN}'`
);

const formattedUS = formatCountryName("US");
assert.ok(
  formattedUS.includes("United States") && formattedUS.includes("US"),
  `formatCountryName("US") should contain 'United States' and '(US)', got '${formattedUS}'`
);

assert.strictEqual(
  formatCountryName(null),
  "Unknown",
  "null country should format as 'Unknown'"
);
console.log("✓ PASS: formatCountryName produces expected localized and formatted strings.");

// -----------------------------------------------------------------------------
// ASSERTION 8: Google Drive course video URLs are rejected/invalid
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 8] Testing Google Drive course video retirement in resolveVideoSource...");
const driveUrl1 = "https://drive.google.com/file/d/1a2b3c4d5e6f7g8h9i0j/view?usp=sharing";
const driveUrl2 = "https://drive.google.com/open?id=1a2b3c4d5e6f7g8h9i0j";

const resDrive1 = resolveVideoSource("google-drive" as any, driveUrl1);
assert.strictEqual(
  resDrive1.isValid,
  false,
  "Google Drive provider must return isValid = false"
);
assert.ok(
  resDrive1.errorMessage?.includes("retired"),
  "Google Drive error message must state it has been retired"
);

// Verify extractGoogleDriveId is retained exclusively for documents/attachments
const extractedDocId = extractGoogleDriveId(driveUrl1);
assert.strictEqual(
  extractedDocId,
  "1a2b3c4d5e6f7g8h9i0j",
  "extractGoogleDriveId should still extract ID for document attachments"
);
console.log("✓ PASS: Google Drive course video playback cleanly rejected with retirement error.");

// -----------------------------------------------------------------------------
// ASSERTION 9: Google Drive video embed route returns 410 Gone
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 9] Verifying /api/embed/[lectureId] code handles Google Drive with HTTP 410...");
const embedRoutePath = path.join(process.cwd(), "src/app/api/embed/[lectureId]/route.ts");
const embedRouteCode = fs.readFileSync(embedRoutePath, "utf-8");

assert.ok(
  embedRouteCode.includes('requestedProvider === "google-drive"'),
  "Embed route must detect requestedProvider === 'google-drive'"
);
assert.ok(
  embedRouteCode.includes("{ status: 410 }"),
  "Embed route must return HTTP 410 for Google Drive"
);
assert.ok(
  embedRouteCode.includes("Google Drive course video playback has been retired"),
  "Embed route must include retirement message in 410 response"
);
console.log("✓ PASS: /api/embed/[lectureId] explicitly returns HTTP 410 Gone for Google Drive.");

// -----------------------------------------------------------------------------
// ASSERTION 10: Course-video playback components do not instantiate Drive iframes
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 10] Auditing player components for Google Drive retirement...");
const videoPlayerPath = path.join(process.cwd(), "src/components/player/VideoPlayer.tsx");
const videoPlayerCode = fs.readFileSync(videoPlayerPath, "utf-8");

assert.ok(
  !videoPlayerCode.includes("https://drive.google.com"),
  "VideoPlayer.tsx must NOT contain any https://drive.google.com stream references"
);

const googleDrivePlayerPath = path.join(process.cwd(), "src/components/player/GoogleDrivePlayer.tsx");
const googleDrivePlayerCode = fs.readFileSync(googleDrivePlayerPath, "utf-8");

assert.ok(
  googleDrivePlayerCode.includes("Google Drive Video Playback Retired"),
  "GoogleDrivePlayer.tsx must render retirement banner"
);
assert.ok(
  !googleDrivePlayerCode.includes("<iframe"),
  "GoogleDrivePlayer.tsx must NOT contain active video <iframe>"
);

const learnPlayerPath = path.join(process.cwd(), "src/app/learn/[slug]/[lectureId]/LearnPlayerClient.tsx");
const learnPlayerCode = fs.readFileSync(learnPlayerPath, "utf-8");
assert.ok(
  !learnPlayerCode.includes('"google-drive" as PlayerEngineType'),
  "LearnPlayerClient must not have google-drive player engine"
);
assert.ok(
  learnPlayerCode.includes('effectiveEngine: "bunny-embed"'),
  "LearnPlayerClient must default strictly to bunny-embed"
);
console.log("✓ PASS: Player components do not render Google Drive video streaming iframes.");

// -----------------------------------------------------------------------------
// ASSERTION 11: Google Docs viewer embeds remain allowed by CSP (drive.google.com removed)
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 11] Checking next.config.mjs CSP frame-src directives...");
const nextConfigPath = path.join(process.cwd(), "next.config.mjs");
const nextConfigCode = fs.readFileSync(nextConfigPath, "utf-8");

assert.ok(
  nextConfigCode.includes("https://docs.google.com"),
  "CSP frame-src must allow https://docs.google.com for document attachments"
);
assert.ok(
  !nextConfigCode.includes("https://drive.google.com"),
  "CSP frame-src must NOT contain https://drive.google.com"
);
assert.ok(
  nextConfigCode.includes("https://player.mediadelivery.net"),
  "CSP frame-src must allow Bunny player.mediadelivery.net"
);
console.log("✓ PASS: CSP frame-src allows docs.google.com and Bunny while removing drive.google.com.");

// -----------------------------------------------------------------------------
// ASSERTION 12: Admin region change requires mandatory reason and generates audit log
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 12] Auditing admin user endpoint for mandatory reason and audit log...");
const adminUserRoutePath = path.join(process.cwd(), "src/app/api/admin/users/[id]/route.ts");
const adminUserRouteCode = fs.readFileSync(adminUserRoutePath, "utf-8");

assert.ok(
  adminUserRouteCode.includes("if (!reason || typeof reason !== \"string\" || !reason.trim())"),
  "Admin user route must require mandatory non-empty reason for region change"
);
assert.ok(
  adminUserRouteCode.includes("action: \"PRICING_REGION_UPDATED\""),
  "Admin user route must record PRICING_REGION_UPDATED action"
);
assert.ok(
  adminUserRouteCode.includes("prisma.auditLog.create"),
  "Admin user route must create immutable AuditLog entry"
);
assert.ok(
  adminUserRouteCode.includes("prisma.accountAction.create"),
  "Admin user route must create student-visible AccountAction entry"
);
console.log("✓ PASS: Admin region change requires mandatory reason and writes AuditLog & AccountAction.");

// -----------------------------------------------------------------------------
// ASSERTION 13: MaxMind GeoLite2 integration & graceful unconfigured fallback
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 13] Auditing MaxMind GeoLite2 City integration in geoip.ts...");
const geoipPath = path.join(process.cwd(), "src/lib/geoip.ts");
const geoipCode = fs.readFileSync(geoipPath, "utf-8");

assert.ok(
  geoipCode.includes('from "maxmind"'),
  "geoip.ts must import Reader/CityResponse from 'maxmind'"
);
assert.ok(
  geoipCode.includes("getCandidateGeoIpPaths"),
  "geoip.ts must expose or use candidate paths for GeoLite2-City.mmdb"
);
assert.ok(
  geoipCode.includes("GeoLite2-City.mmdb"),
  "geoip.ts must reference GeoLite2-City.mmdb"
);

// Verify safe unverified fallback when DB is missing
const unverifiedGeo = resolveGeoLocation("203.0.113.195");
assert.strictEqual(
  unverifiedGeo.isTrusted,
  false,
  "Missing DB must safely return isTrusted = false"
);
assert.strictEqual(
  unverifiedGeo.countryCode,
  null,
  "Missing DB must safely return countryCode = null"
);
console.log("✓ PASS: MaxMind GeoLite2 integration verified with safe offline fallbacks.");

// -----------------------------------------------------------------------------
// ASSERTION 14: SQL Cleanup Script Bunny Video Protection Guard
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 14] Auditing scripts/cleanup_legacy_google_drive_lectures.sql for Bunny protection...");
const sqlPath = path.join(process.cwd(), "scripts/cleanup_legacy_google_drive_lectures.sql");
const sqlCode = fs.readFileSync(sqlPath, "utf-8");

assert.ok(
  sqlCode.includes('"bunnyVideoId" IS NULL'),
  "SQL cleanup script must include bunnyVideoId IS NULL guard"
);
assert.ok(
  !sqlCode.includes("DELETE FROM"),
  "SQL cleanup script must NOT contain any DELETE statements"
);
assert.ok(
  !sqlCode.includes("DROP TABLE"),
  "SQL cleanup script must NOT contain any DROP TABLE statements"
);
console.log("✓ PASS: SQL cleanup script safely protects active Bunny Stream lectures.");

// -----------------------------------------------------------------------------
// ASSERTION 15: Gitignore protects .mmdb database files
// -----------------------------------------------------------------------------
console.log("\n[ASSERTION 15] Checking .gitignore for *.mmdb exclusions...");
const gitignorePath = path.join(process.cwd(), ".gitignore");
const gitignoreCode = fs.readFileSync(gitignorePath, "utf-8");

assert.ok(
  gitignoreCode.includes("*.mmdb"),
  ".gitignore must exclude *.mmdb files from being committed"
);
console.log("✓ PASS: .gitignore excludes MaxMind binary database files.");

console.log("\n======================================================================");
console.log("ALL 15 PRE-DEPLOYMENT ASSERTIONS PASSED SUCCESSFULLY!");
console.log("======================================================================\n");

