const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

async function main() {
  console.log("=== EDCLIPSE: SAFE CLEANUP OF LEGACY GOOGLE DRIVE COURSE-VIDEO RECORDS ===");

  const targetCount = await prisma.lecture.count({
    where: {
      OR: [
        { videoProvider: "google-drive" },
        { googleDriveId: { not: null } },
        { videoUrl: { contains: "drive.google.com" } },
      ],
    },
  });

  console.log(`Found ${targetCount} lecture records requiring legacy field cleanup.`);

  if (targetCount === 0) {
    console.log("No legacy Google Drive lecture records found. Database is already clean.");
    return;
  }

  const updateResult = await prisma.lecture.updateMany({
    where: {
      OR: [
        { videoProvider: "google-drive" },
        { googleDriveId: { not: null } },
        { videoUrl: { contains: "drive.google.com" } },
      ],
    },
    data: {
      videoProvider: "bunny",
      googleDriveId: null,
      videoUrl: "",
    },
  });

  console.log(`✓ Successfully updated ${updateResult.count} lecture records to Bunny Stream provider.`);
  console.log("✓ Zero lectures, sections, courses, notes, attachments, or student progress rows were deleted.");
}

main()
  .catch((err) => {
    console.error("Cleanup failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
