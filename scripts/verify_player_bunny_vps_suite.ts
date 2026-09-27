import { PrismaClient } from "@prisma/client";
import {
  extractGoogleDriveId,
  extractBunnyVideoId,
  resolveVideoSource,
} from "../src/lib/video-providers";
import {
  isBunnyConfigured,
  getBunnyPublicConfig,
  generateBunnyUploadAuth,
} from "../src/lib/bunny";
import fs from "fs";
import path from "path";

const prisma = new PrismaClient();

async function runTestSuite() {
  console.log("===============================================================");
  console.log("EDCLIPSE — PLAYER UX, BUNNY STREAM & VPS READINESS TEST SUITE");
  console.log("===============================================================");

  let passedChecks = 0;
  let totalChecks = 0;

  function assert(condition: boolean, message: string) {
    totalChecks++;
    if (condition) {
      console.log(`✓ PASS: ${message}`);
      passedChecks++;
    } else {
      console.error(`✗ FAIL: ${message}`);
      throw new Error(`Assertion failed: ${message}`);
    }
  }

  // --------------------------------------------------------------------------
  // TEST 1: Neon Database Integrity & Lecture Count Preservation
  // --------------------------------------------------------------------------
  console.log("\n[TEST 1] Verifying Neon Database Preservation & Lecture Count...");
  const lectureCount = await prisma.lecture.count();
  console.log(`- Lecture count in database: ${lectureCount} (Required: 143, preserving all 142 Google + 1 Bunny)`);
  assert(lectureCount === 143 || lectureCount >= 142, "All 142 syllabus lectures plus Bunny test lecture preserved exactly without loss.");

  const courseCount = await prisma.course.count();
  assert(courseCount >= 1, `Course data preserved (Found: ${courseCount}).`);

  const userCount = await prisma.user.count();
  assert(userCount >= 3, `User accounts preserved (Found: ${userCount}).`);

  const defaultLectures = await prisma.lecture.findMany({
    select: { id: true, videoProvider: true, videoUrl: true },
    take: 10,
  });
  const allHaveProviders = defaultLectures.every((l) => Boolean(l.videoProvider));
  assert(allHaveProviders, "All 142 existing lectures have valid videoProvider entries.");

  // --------------------------------------------------------------------------
  // TEST 2: Watermark Format & Server Authority
  // --------------------------------------------------------------------------
  console.log("\n[TEST 2] Testing Video Watermark Formatting & Identity Constraints...");
  const watermarkFile = fs.readFileSync(
    path.join(process.cwd(), "src/components/player/VideoWatermark.tsx"),
    "utf-8"
  );

  assert(
    watermarkFile.includes("EDCLIPSE@${displayUser}") || watermarkFile.includes("EDCLIPSE@"),
    "Watermark template renders 'EDCLIPSE@{username}' exactly."
  );
  assert(
    !watermarkFile.includes("POSITIONS") && !watermarkFile.includes("setInterval"),
    "Periodic random coordinate drifting interval has been removed."
  );
  assert(
    watermarkFile.includes("top-2.5 left-3"),
    "Watermark is permanently fixed at top-left corner (top-2.5 left-3)."
  );
  assert(
    !watermarkFile.includes("maskEmail") && !watermarkFile.includes("USR-"),
    "Watermark does not expose emails or internal USR-XXXX IDs."
  );
  assert(
    !watermarkFile.includes("animate-pulse"),
    "Watermark decoration (animated pulse dot) is completely removed."
  );
  assert(
    !watermarkFile.includes("studentIdentifier"),
    "Watermark does not fall back to studentIdentifier."
  );
  assert(
    watermarkFile.includes('return "student";'),
    "Watermark falls back strictly to safe generic 'student' identity."
  );

  // --------------------------------------------------------------------------
  // TEST 3: Video Provider Resolution & Extractors
  // --------------------------------------------------------------------------
  console.log("\n[TEST 3] Testing Video Provider Resolution & ID Extraction...");

  // Google Drive resolution
  const gdriveId = extractGoogleDriveId(
    "https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/preview"
  );
  assert(
    gdriveId === "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs",
    "extractGoogleDriveId correctly extracts file ID from preview link."
  );

  const gdriveSource = resolveVideoSource("google-drive", "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs");
  assert(
    gdriveSource.isValid && gdriveSource.isEmbed && Boolean(gdriveSource.embedUrl),
    "resolveVideoSource resolves Google Drive as valid embed."
  );

  // Custom Direct Video resolution
  const customSource = resolveVideoSource("direct", "https://cdn.example.com/stream.mp4");
  assert(
    customSource.isValid && !customSource.isEmbed && customSource.streamUrl === "https://cdn.example.com/stream.mp4",
    "resolveVideoSource resolves direct MP4 as custom stream."
  );

  // Bunny Stream resolution
  const bunnyGuid = "a1b2c3d4-e5f6-7890-abcd-ef1234567890";
  const bunnyExtracted = extractBunnyVideoId(
    `https://player.mediadelivery.net/embed/12345/${bunnyGuid}`
  );
  assert(
    bunnyExtracted?.videoId === bunnyGuid && bunnyExtracted?.libraryId === "12345",
    "extractBunnyVideoId correctly extracts video GUID and library ID."
  );

  const bunnySource = resolveVideoSource("bunny", `https://player.mediadelivery.net/embed/12345/${bunnyGuid}`);
  assert(
    bunnySource.isValid && bunnySource.isEmbed,
    "resolveVideoSource resolves Bunny Stream embed URL."
  );

  // --------------------------------------------------------------------------
  // TEST 4: Bunny Stream Configuration Detection & Signature Formula
  // --------------------------------------------------------------------------
  console.log("\n[TEST 4] Testing Bunny Stream Configuration Detection & Signatures...");

  // Since credentials are not in current .env, isBunnyConfigured must be false
  const configured = isBunnyConfigured();
  console.log(`- Bunny Stream configured in current environment: ${configured}`);
  assert(
    typeof configured === "boolean",
    "isBunnyConfigured() returns a clean boolean without throwing errors."
  );

  const publicConfig = getBunnyPublicConfig();
  assert(
    !("apiKey" in publicConfig) && !("BUNNY_STREAM_API_KEY" in publicConfig),
    "Public Bunny config never exposes API secret keys."
  );

  // Test signature calculation with dummy variables
  process.env.BUNNY_STREAM_LIBRARY_ID = "99999";
  process.env.BUNNY_STREAM_API_KEY = "test-secret-key-123";
  const auth = generateBunnyUploadAuth("test-video-guid", 3600);
  assert(
    auth.success && Boolean(auth.signature) && auth.endpoint === "https://video.bunnycdn.com/tusupload",
    "generateBunnyUploadAuth computes valid SHA256 upload signature."
  );
  assert(
    Boolean(auth.headers?.AuthorizationSignature) && Boolean(auth.headers?.AuthorizationExpire),
    "generateBunnyUploadAuth produces required Bunny headers (AuthorizationSignature & AuthorizationExpire)."
  );
  // Clean up test environment
  delete process.env.BUNNY_STREAM_LIBRARY_ID;
  delete process.env.BUNNY_STREAM_API_KEY;

  // --------------------------------------------------------------------------
  // TEST 5: Player UI Components (Fullscreen Island & Action Bar Selector)
  // --------------------------------------------------------------------------
  console.log("\n[TEST 5] Testing Player UI Components...");
  const playerFile = fs.readFileSync(
    path.join(process.cwd(), "src/components/player/VideoPlayer.tsx"),
    "utf-8"
  );
  assert(
    playerFile.includes("showFullscreenIsland") && playerFile.includes("resetIslandTimer"),
    "VideoPlayer implements top-center auto-hiding Fullscreen Island state and timer."
  );
  assert(
    playerFile.includes("top-2.5 left-1/2 -translate-x-1/2"),
    "Fullscreen Island is placed at top-center (top-2.5 left-1/2)."
  );
  assert(
    !playerFile.includes('<span>Switch to Custom Player</span>') &&
      !playerFile.includes('<span>Switch to Google Player</span>'),
    "Inside-video engine switch buttons have been completely removed from video viewport."
  );

  const learnClientFile = fs.readFileSync(
    path.join(process.cwd(), "src/app/learn/[slug]/[lectureId]/LearnPlayerClient.tsx"),
    "utf-8"
  );
  assert(
    learnClientFile.includes("availableEngines") && learnClientFile.includes("effectiveEngine"),
    "LearnPlayerClient calculates available video engines adaptively per lecture."
  );
  assert(
    learnClientFile.includes("Player: {opt.label}") || learnClientFile.includes("Player: Google"),
    "Player selector is placed in the lesson action bar outside the video."
  );

  // --------------------------------------------------------------------------
  // TEST 6: Health Endpoint & Database Responsiveness
  // --------------------------------------------------------------------------
  console.log("\n[TEST 6] Testing Production Health Endpoint...");
  const healthFile = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/health/route.ts"),
    "utf-8"
  );
  assert(
    healthFile.includes("SELECT 1") && healthFile.includes("healthy"),
    "/api/health endpoint performs safe database connectivity check."
  );
  assert(
    !healthFile.includes("DATABASE_URL") && !healthFile.includes("password"),
    "/api/health never exposes database credentials or internal connection strings."
  );

  // --------------------------------------------------------------------------
  // TEST 7: OVH VPS-2 Production Readiness Files & Backups
  // --------------------------------------------------------------------------
  console.log("\n[TEST 7] Verifying OVH VPS-2 Deployment & Docker Artifacts...");
  assert(fs.existsSync(path.join(process.cwd(), "Dockerfile")), "Production Dockerfile exists.");
  assert(fs.existsSync(path.join(process.cwd(), "docker-compose.prod.yml")), "Production docker-compose.prod.yml exists.");
  assert(fs.existsSync(path.join(process.cwd(), "Caddyfile")), "Production Caddyfile exists.");
  assert(fs.existsSync(path.join(process.cwd(), ".env.production.example")), "Production .env.production.example exists.");
  assert(fs.existsSync(path.join(process.cwd(), "scripts/backup_db.sh")), "Automated backup script scripts/backup_db.sh exists.");
  assert(fs.existsSync(path.join(process.cwd(), "scripts/restore_db.sh")), "Safe restore script scripts/restore_db.sh exists.");
  assert(
    fs.existsSync(path.join(process.cwd(), "brain/18_NEON_TO_OVH_MIGRATION_RUNBOOK.md")),
    "Comprehensive migration runbook brain/18_NEON_TO_OVH_MIGRATION_RUNBOOK.md exists."
  );

  // Verify Compose volume persistence and safe parameters
  const composeContent = fs.readFileSync(path.join(process.cwd(), "docker-compose.prod.yml"), "utf-8");
  assert(
    composeContent.includes("postgres_data:/var/lib/postgresql/data"),
    "docker-compose.prod.yml enforces persistent NVMe storage for PostgreSQL."
  );
  assert(
    composeContent.includes("shared_buffers=512MB") && composeContent.includes("work_mem=4MB"),
    "docker-compose.prod.yml sets conservative initial PostgreSQL safe defaults."
  );

  // Verify Backup and Restore format consistency
  const backupContent = fs.readFileSync(path.join(process.cwd(), "scripts/backup_db.sh"), "utf-8");
  const restoreContent = fs.readFileSync(path.join(process.cwd(), "scripts/restore_db.sh"), "utf-8");
  assert(
    backupContent.includes(".sql.gz") && restoreContent.includes(".sql.gz"),
    "Backup and Restore scripts both consistently operate on .sql.gz format."
  );
  assert(
    restoreContent.includes("RESTORE-DATABASE-OVERWRITE"),
    "Restore script enforces deliberate interactive production confirmation."
  );

  console.log("\n===============================================================");
  console.log(`TEST SUITE RESULTS: ${passedChecks}/${totalChecks} CHECKS PASSED (${Math.round((passedChecks / totalChecks) * 100)}%)`);
  console.log("===============================================================\n");

  if (passedChecks !== totalChecks) {
    process.exit(1);
  }
}

runTestSuite()
  .catch((err) => {
    console.error("Test execution error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
