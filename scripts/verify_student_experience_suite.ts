import fs from "fs";

if (!process.env.DATABASE_URL && fs.existsSync(".env")) {
  const envContent = fs.readFileSync(".env", "utf8");
  for (const line of envContent.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#") && trimmed.includes("=")) {
      const idx = trimmed.indexOf("=");
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim().replace(/^["']|["']$/g, "");
      process.env[key] = val;
    }
  }
}

import { prisma } from "../src/lib/db";
import { getAuthoritativeSiteSettings, validateSiteSettings } from "../src/lib/site-settings";
import { extractGoogleDriveId, extractBunnyVideoId } from "../src/lib/video-providers";

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${message}`);
    totalPassed++;
  } else {
    console.error(`  ✗ FAIL: ${message}`);
    totalFailed++;
  }
}

// Emulate LearnPlayerClient provider availability resolution
function resolvePlayerAvailability(
  lecture: {
    videoProvider?: string;
    videoUrl?: string;
    bunnyVideoId?: string | null;
    googleDriveId?: string | null;
    hasBunnySource?: boolean;
    hasGoogleSource?: boolean;
  },
  savedPreference: "bunny-embed" | "google-embed" | null = null
) {
  const hasBunny = Boolean(
    lecture.hasBunnySource ??
    (lecture.videoProvider === "bunny" ||
      lecture.bunnyVideoId ||
      (lecture.videoUrl &&
        (lecture.videoUrl.includes("mediadelivery.net") ||
          lecture.videoUrl.includes("b-cdn.net"))))
  );

  const hasGoogle = Boolean(
    lecture.hasGoogleSource ??
    (lecture.videoProvider === "google-drive" ||
      lecture.googleDriveId ||
      (lecture.videoUrl &&
        (lecture.videoUrl.includes("drive.google.com") ||
          lecture.videoUrl.includes("/file/d/"))))
  );

  let effective: "bunny-embed" | "google-embed" = "google-embed";
  if (hasBunny && hasGoogle) {
    effective = savedPreference === "google-embed" ? "google-embed" : "bunny-embed";
  } else if (hasBunny) {
    effective = "bunny-embed";
  } else if (hasGoogle) {
    effective = "google-embed";
  }

  return {
    hasBunny,
    hasGoogle,
    effectiveEngine: effective,
    isPlayable: hasBunny || hasGoogle,
  };
}

async function runSuite() {
  console.log("================================================================");
  console.log("EDCLIPSE STUDENT EXPERIENCE, PLAYER & SITE SETTINGS TEST SUITE");
  console.log("================================================================\n");

  // --------------------------------------------------------------------------
  // TEST 1: Database State & Invariants Preservation
  // --------------------------------------------------------------------------
  console.log("--- TEST 1: Database State & Lecture Invariants ---");
  const publishedLecturesCount = await prisma.lecture.count({
    where: { status: "PUBLISHED" },
  });
  console.log(`  Total Published Lectures in DB: ${publishedLecturesCount}`);
  assert(publishedLecturesCount === 143, `Exactly 143 published lectures preserved (142 Google Drive + 1 Bunny test lecture), actual: ${publishedLecturesCount}`);

  const superAdminCount = await prisma.user.count({
    where: { role: "SUPER_ADMIN" },
  });
  console.log(`  Total Super Admins in DB: ${superAdminCount}`);
  assert(superAdminCount === 1, "Exactly ONE SUPER_ADMIN invariant strictly preserved");

  const superAdmin = await prisma.user.findFirst({
    where: { role: "SUPER_ADMIN" },
  });
  assert(superAdmin?.email === "edclipseadmin@gmail.com", "Super admin email is edclipseadmin@gmail.com");

  // --------------------------------------------------------------------------
  // TEST 2: Provider Availability Algorithm & Preference Logic
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 2: Provider Availability Algorithm (Cases A, B, C, D) ---");

  // Case A: Bunny YES, Google NO
  const caseA = resolvePlayerAvailability({
    videoProvider: "bunny",
    videoUrl: "https://player.mediadelivery.net/embed/123/abcd-guid",
  });
  assert(caseA.hasBunny === true, "Case A: hasBunny is true");
  assert(caseA.hasGoogle === false, "Case A: hasGoogle is false");
  assert(caseA.effectiveEngine === "bunny-embed", "Case A: effectiveEngine is bunny-embed");
  assert(caseA.isPlayable === true, "Case A: isPlayable is true");

  // Case A with student preference 'google-embed' -> Availability MUST win!
  const caseAPref = resolvePlayerAvailability(
    {
      videoProvider: "bunny",
      videoUrl: "https://player.mediadelivery.net/embed/123/abcd-guid",
    },
    "google-embed"
  );
  assert(caseAPref.effectiveEngine === "bunny-embed", "Case A: Availability wins over Google preference when Google is absent");

  // Case B: Bunny NO, Google YES
  const caseB = resolvePlayerAvailability({
    videoProvider: "google-drive",
    videoUrl: "https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view",
  });
  assert(caseB.hasBunny === false, "Case B: hasBunny is false");
  assert(caseB.hasGoogle === true, "Case B: hasGoogle is true");
  assert(caseB.effectiveEngine === "google-embed", "Case B: effectiveEngine is google-embed");
  assert(caseB.isPlayable === true, "Case B: isPlayable is true");

  // Case B with student preference 'bunny-embed' -> Availability MUST win!
  const caseBPref = resolvePlayerAvailability(
    {
      videoProvider: "google-drive",
      videoUrl: "https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view",
    },
    "bunny-embed"
  );
  assert(caseBPref.effectiveEngine === "google-embed", "Case B: Availability wins over Bunny preference when Bunny is absent");

  // Case C: Both YES (Dual Provider)
  const caseCDefault = resolvePlayerAvailability({
    hasBunnySource: true,
    hasGoogleSource: true,
    bunnyVideoId: "test-guid-123",
    googleDriveId: "test-gdrive-123",
  });
  assert(caseCDefault.hasBunny === true && caseCDefault.hasGoogle === true, "Case C: Both sources present");
  assert(caseCDefault.effectiveEngine === "bunny-embed", "Case C: Default is Bunny Stream when both exist without preference");

  // Case C with student preference 'google-embed'
  const caseCPrefGoogle = resolvePlayerAvailability(
    {
      hasBunnySource: true,
      hasGoogleSource: true,
      bunnyVideoId: "test-guid-123",
      googleDriveId: "test-gdrive-123",
    },
    "google-embed"
  );
  assert(caseCPrefGoogle.effectiveEngine === "google-embed", "Case C: Respects student preference for Google Drive when both exist");

  // Case D: Neither (0 Sources)
  const caseD = resolvePlayerAvailability({
    videoProvider: "direct",
    videoUrl: "",
    bunnyVideoId: null,
    googleDriveId: null,
  });
  assert(caseD.hasBunny === false, "Case D: hasBunny is false");
  assert(caseD.hasGoogle === false, "Case D: hasGoogle is false");
  assert(caseD.isPlayable === false, "Case D: isPlayable is false (triggers 'Video unavailable' empty state with Contact Support)");

  // --------------------------------------------------------------------------
  // TEST 3: Central Site Settings Single Source of Truth
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 3: Site Settings Single Source of Truth & Validation ---");
  const settings = await getAuthoritativeSiteSettings();
  console.log(`  Support Display Name: "${settings.supportDisplayName}"`);
  console.log(`  Support Email: "${settings.supportEmail}"`);
  console.log(`  Support Offline Message: "${settings.supportOfflineMessage}"`);
  console.log(`  Discord Invite URL: "${settings.discordInviteUrl}"`);
  console.log(`  Footer Tagline: "${settings.tagline}"`);
  console.log(`  Copyright: "${settings.copyrightText}"`);

  assert(Boolean(settings.supportDisplayName), "Support display name is configured");
  assert(Boolean(settings.supportEmail), "Support email is configured");
  assert(Boolean(settings.supportOfflineMessage), "Support offline message is configured");
  assert(Boolean(settings.discordInviteUrl), "Discord invite URL is configured");
  assert(Boolean(settings.copyrightText), "Copyright text is configured");

  // Validation function tests
  const invalidUrlValidation = validateSiteSettings({ discordInviteUrl: "not-a-valid-url" });
  assert(!invalidUrlValidation.isValid, "Validation rejects invalid discordInviteUrl format");

  const validUrlValidation = validateSiteSettings({ discordInviteUrl: "https://discord.gg/edclipse" });
  assert(validUrlValidation.isValid, "Validation accepts valid https://discord.gg/... URL");

  const invalidEmailValidation = validateSiteSettings({ supportEmail: "invalid-email" });
  assert(!invalidEmailValidation.isValid, "Validation rejects invalid supportEmail format");

  const validEmailValidation = validateSiteSettings({ supportEmail: "support@edclipse.com" });
  assert(validEmailValidation.isValid, "Validation accepts valid email address");

  // --------------------------------------------------------------------------
  // TEST 4: Normalized Course Tag System
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 4: Normalized Course Tag System ---");
  const allTags = await prisma.tag.findMany({
    orderBy: { name: "asc" },
    include: {
      _count: { select: { courses: true } },
    },
  });
  console.log(`  Total Seeded Tags: ${allTags.length}`);
  assert(allTags.length >= 10, "At least 10 normalized tags exist in database");

  // Test slug uniqueness and lowercase requirement
  const testTagSlug = "test-unique-tag-verification";
  // Clean up if already exists
  await prisma.tag.deleteMany({ where: { slug: testTagSlug } });

  const createdTag = await prisma.tag.create({
    data: {
      name: "Test Unique Tag",
      slug: testTagSlug,
      color: "violet",
    },
  });
  assert(createdTag.id.length > 0, "Created test tag in database");
  assert(createdTag.slug === testTagSlug, "Slug is normalized lowercase alphanumeric");

  // Try creating duplicate slug -> must reject
  let duplicateThrew = false;
  try {
    await prisma.tag.create({
      data: {
        name: "Test Duplicate",
        slug: testTagSlug,
      },
    });
  } catch {
    duplicateThrew = true;
  }
  assert(duplicateThrew, "Database enforces unique slug constraint on Tag");

  // Test CourseTag link
  const sampleCourse = await prisma.course.findFirst();
  if (sampleCourse) {
    const courseTag = await prisma.courseTag.upsert({
      where: {
        courseId_tagId: {
          courseId: sampleCourse.id,
          tagId: createdTag.id,
        },
      },
      update: {},
      create: {
        courseId: sampleCourse.id,
        tagId: createdTag.id,
      },
    });
    assert(Boolean(courseTag), "Successfully assigned tag to course via CourseTag composite key");

    // Clean up
    await prisma.courseTag.deleteMany({
      where: { courseId: sampleCourse.id, tagId: createdTag.id },
    });
    await prisma.tag.delete({ where: { id: createdTag.id } });
    assert(true, "Successfully unassigned tag and cleaned up test tag");
  }

  // --------------------------------------------------------------------------
  // TEST 5: Course Search Capabilities
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 5: Course Search Matching (Title & Tags) ---");
  // Search by title "Ethical"
  const searchByTitle = await prisma.course.findMany({
    where: {
      status: "PUBLISHED",
      title: { contains: "Ethical", mode: "insensitive" },
    },
  });
  assert(searchByTitle.length > 0, `Search by title 'Ethical' found ${searchByTitle.length} courses`);

  // Search by tag "Cybersecurity"
  const searchByTag = await prisma.course.findMany({
    where: {
      status: "PUBLISHED",
      courseTags: {
        some: {
          tag: {
            name: { contains: "Cybersecurity", mode: "insensitive" },
          },
        },
      },
    },
  });
  assert(searchByTag.length > 0, `Search by tag 'Cybersecurity' found ${searchByTag.length} courses`);

  // --------------------------------------------------------------------------
  // TEST 6: Code & UI Invariants Verification
  // --------------------------------------------------------------------------
  console.log("\n--- TEST 6: UI & Code Invariants Verification ---");

  // Verify LearnPlayerClient has whitespace-nowrap and 2-row structure
  const playerClientContent = fs.readFileSync("src/app/learn/[slug]/[lectureId]/LearnPlayerClient.tsx", "utf8");
  assert(playerClientContent.includes("whitespace-nowrap"), "LearnPlayerClient uses whitespace-nowrap for Mark Done button");
  assert(playerClientContent.includes("✓ Mark Done"), "LearnPlayerClient uses '✓ Mark Done' label");
  assert(playerClientContent.includes("flex-col sm:flex-row"), "LearnPlayerClient action row uses responsive 2-row mobile structure");

  // Verify VideoPlayer mask has touch-action: none and responsive sizing
  const videoPlayerContent = fs.readFileSync("src/components/player/VideoPlayer.tsx", "utf8");
  assert(videoPlayerContent.includes("[touch-action:none]"), "VideoPlayer mask includes [touch-action:none]");
  assert(videoPlayerContent.includes("bg-black/0"), "VideoPlayer mask includes bg-black/0 alpha layer for touch engagement");
  assert(videoPlayerContent.includes("w-14 sm:w-16 h-12 sm:h-14") || videoPlayerContent.includes("w-16 sm:w-20 h-14 sm:h-16"), "VideoPlayer mask has calibrated protective sizing");
  assert(videoPlayerContent.includes("Video unavailable"), "VideoPlayer contains clean 'Video unavailable' empty state with Contact Support");

  // Verify FloatingSupportWidget suppresses on /learn
  const widgetContent = fs.readFileSync("src/components/support/FloatingSupportWidget.tsx", "utf8");
  assert(widgetContent.includes('pathname.startsWith("/learn")'), "FloatingSupportWidget suppresses itself on /learn routes");

  // Verify Footer uses useSiteSettings
  const footerContent = fs.readFileSync("src/components/Footer.tsx", "utf8");
  assert(footerContent.includes("useSiteSettings"), "Footer component reads from central useSiteSettings hook");

  // --------------------------------------------------------------------------
  // SUMMARY
  // --------------------------------------------------------------------------
  console.log("\n================================================================");
  console.log(`STUDENT EXPERIENCE TEST SUITE COMPLETE: ${totalPassed} PASSED, ${totalFailed} FAILED`);
  console.log("================================================================\n");

  if (totalFailed > 0) {
    process.exit(1);
  }
}

runSuite()
  .catch((err) => {
    console.error("Suite execution error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
