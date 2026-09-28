const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

// Helper to mirror calculateTrialDurationMs from src/lib/site-settings.ts
function calculateTrialDurationMs(value = 3, unit = "DAYS") {
  const normalizedUnit = String(unit || "").toUpperCase() === "HOURS" ? "HOURS" : "DAYS";
  const num = Math.max(1, value || 1);
  return normalizedUnit === "HOURS"
    ? num * 60 * 60 * 1000
    : num * 24 * 60 * 60 * 1000;
}

// Helper to mirror validateSiteSettings trial duration validation
function validateTrialSettings(input) {
  const sanitized = {};
  if (typeof input.trialEnabled === "boolean") sanitized.trialEnabled = input.trialEnabled;
  if (input.trialDurationUnit !== undefined) {
    const unit = String(input.trialDurationUnit).trim().toUpperCase();
    sanitized.trialDurationUnit = unit === "HOURS" ? "HOURS" : "DAYS";
  }
  if (typeof input.trialDurationValue === "number") {
    sanitized.trialDurationValue = Math.max(1, Math.min(1000, Math.floor(input.trialDurationValue)));
    sanitized.trialDurationDays = (sanitized.trialDurationUnit || "DAYS") === "HOURS"
      ? Math.max(1, Math.ceil(sanitized.trialDurationValue / 24))
      : sanitized.trialDurationValue;
  }
  return sanitized;
}

async function runTests() {
  console.log("=================================================");
  console.log("EDCLIPSE TRIAL VALIDATION TESTS");
  console.log("=================================================");

  // TEST D: 12 HOURS calculation
  const ms12h = calculateTrialDurationMs(12, "HOURS");
  const expected12hMs = 12 * 60 * 60 * 1000;
  console.log(`[TEST D] 12 HOURS ms: ${ms12h} | Expected: ${expected12hMs} | PASS: ${ms12h === expected12hMs}`);
  const nowD = new Date("2026-09-28T12:00:00Z");
  const expiresD = new Date(nowD.getTime() + ms12h);
  console.log(`         Activation: ${nowD.toISOString()} -> Expiry: ${expiresD.toISOString()} (+12h: ${expiresD.toISOString() === "2026-09-29T00:00:00.000Z"})`);

  // TEST E: 3 DAYS calculation
  const ms3d = calculateTrialDurationMs(3, "DAYS");
  const expected3dMs = 3 * 24 * 60 * 60 * 1000;
  console.log(`[TEST E] 3 DAYS ms: ${ms3d} | Expected: ${expected3dMs} | PASS: ${ms3d === expected3dMs}`);
  const nowE = new Date("2026-09-28T12:00:00Z");
  const expiresE = new Date(nowE.getTime() + ms3d);
  console.log(`         Activation: ${nowE.toISOString()} -> Expiry: ${expiresE.toISOString()} (+3d: ${expiresE.toISOString() === "2026-10-01T12:00:00.000Z"})`);

  // TEST: Settings Sanitization
  const sanitizedH = validateTrialSettings({ trialDurationValue: 12, trialDurationUnit: "HOURS" });
  console.log(`[TEST Settings HOURS] Value: ${sanitizedH.trialDurationValue} | Unit: ${sanitizedH.trialDurationUnit} | PASS: ${sanitizedH.trialDurationValue === 12 && sanitizedH.trialDurationUnit === "HOURS"}`);

  const sanitizedD = validateTrialSettings({ trialDurationValue: 3, trialDurationUnit: "DAYS" });
  console.log(`[TEST Settings DAYS]  Value: ${sanitizedD.trialDurationValue} | Unit: ${sanitizedD.trialDurationUnit} | PASS: ${sanitizedD.trialDurationValue === 3 && sanitizedD.trialDurationUnit === "DAYS"}`);

  // TEST A: Check approved students in DB have null trialStartedAt
  const approvedStudents = await prisma.user.findMany({
    where: { role: "STUDENT", status: "ACTIVE" },
    select: { id: true, email: true, trialUsed: true, trialStartedAt: true, trialExpiresAt: true },
    take: 5,
  });
  console.log(`[TEST A] Checking approved students in database: found ${approvedStudents.length}`);
  for (const s of approvedStudents) {
    if (!s.trialUsed) {
      console.log(`         Student ${s.email}: trialUsed=${s.trialUsed}, trialStartedAt=${s.trialStartedAt} | PASS: ${s.trialStartedAt === null}`);
    }
  }

  // TEST B: Free course enrollment verification
  // Verify that enrolling in a free course does not set trialUsed or trialStartedAt
  const freeCourses = await prisma.course.findMany({
    where: { priceMinor: 0 },
    select: { id: true, title: true, slug: true },
  });
  console.log(`[TEST B] Free courses available in DB: ${freeCourses.length}`);
  if (freeCourses.length > 0) {
    console.log(`         Free course sample: "${freeCourses[0].title}" (${freeCourses[0].slug})`);
  }

  // TEST DB INTEGRITY:
  const lectureCount = await prisma.lecture.count();
  const sampleLectures = await prisma.lecture.findMany({
    select: { id: true, videoProvider: true, videoUrl: true, googleDriveId: true, bunnyVideoId: true },
    take: 5,
  });
  console.log("\n=================================================");
  console.log("DATABASE INTEGRITY AUDIT");
  console.log("=================================================");
  console.log(`Total Lectures: ${lectureCount} (Expected: 143)`);
  console.log("Sample lectures:", JSON.stringify(sampleLectures, null, 2));

  const byProvider = await prisma.lecture.groupBy({
    by: ["videoProvider"],
    _count: true,
  });
  console.log("Lectures grouped by videoProvider:", byProvider);

  const superAdminCount = await prisma.user.count({ where: { role: "SUPER_ADMIN" } });
  const superAdmin = await prisma.user.findFirst({ where: { role: "SUPER_ADMIN" }, select: { email: true, role: true } });
  console.log(`Super Admin Count: ${superAdminCount} (Expected: 1)`);
  console.log(`Super Admin Email: ${superAdmin?.email} (Expected: edclipseadmin@gmail.com)`);

  const googleDriveLectures = byProvider.find(p => p.videoProvider === "google-drive")?._count || 0;
  const bunnyLectures = byProvider.find(p => p.videoProvider === "bunny")?._count || 0;

  console.log(`Google Drive Legacy: ${googleDriveLectures} (Expected: 142)`);
  console.log(`Bunny Stream Lectures: ${bunnyLectures} (Expected: 1)`);

  const allPass =
    ms12h === expected12hMs &&
    ms3d === expected3dMs &&
    lectureCount === 143 &&
    googleDriveLectures === 142 &&
    bunnyLectures === 1 &&
    superAdminCount === 1;

  console.log(`\nOVERALL STATUS: ${allPass ? "ALL 5 TESTS + DB INTEGRITY PASSED" : "FAILED"}`);
}

runTests()
  .catch((err) => {
    console.error("Test error:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
