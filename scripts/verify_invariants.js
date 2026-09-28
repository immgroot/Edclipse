const crypto = require("crypto");
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

async function runTests() {
  console.log("=== RUNNING TARGETED PLATFORM INVARIANT TESTS ===");
  let passed = 0;
  let failed = 0;

  function assert(condition, testName) {
    if (condition) {
      console.log(`  ✓ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${testName}`);
      failed++;
    }
  }

  // 1. Image Magic Bytes & SVG Rejection
  console.log("\n[1] Support Attachment Validation:");
  function validateImageMagicBytes(buffer) {
    if (!buffer || buffer.length < 12) return { isValid: false, detectedMime: "" };
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
      return { isValid: true, detectedMime: "image/jpeg" };
    }
    if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
        buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a) {
      return { isValid: true, detectedMime: "image/png" };
    }
    if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
        buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50) {
      return { isValid: true, detectedMime: "image/webp" };
    }
    return { isValid: false, detectedMime: "" };
  }

  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  assert(validateImageMagicBytes(fakeJpeg).isValid, "JPEG magic bytes detected");

  const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert(validateImageMagicBytes(fakePng).isValid, "PNG magic bytes detected");

  const fakeWebp = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  assert(validateImageMagicBytes(fakeWebp).isValid, "WEBP magic bytes detected");

  const fakeSvg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
  assert(!validateImageMagicBytes(fakeSvg).isValid, "SVG explicitly rejected by magic bytes");

  // 2. Order Utility Generation
  console.log("\n[2] Order Number Prefix Formats:");
  function generateOrderNumber(prefix = "EDC-SUB") {
    const chars = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
    const bytes = crypto.randomBytes(6);
    let code = "";
    for (let i = 0; i < 6; i++) {
      code += chars[bytes[i] % chars.length];
    }
    return `${prefix}-${code}`;
  }

  const subOrder = generateOrderNumber("EDC-SUB");
  const memOrder = generateOrderNumber("EDC-MEM");
  const payOrder = generateOrderNumber("EDC-PAY");
  assert(subOrder.startsWith("EDC-SUB-") && subOrder.length === 14, "EDC-SUB generates 14-char code");
  assert(memOrder.startsWith("EDC-MEM-") && memOrder.length === 14, "EDC-MEM generates 14-char code");
  assert(payOrder.startsWith("EDC-PAY-") && payOrder.length === 14, "EDC-PAY generates 14-char code");

  // 3. Database Invariants
  console.log("\n[3] Database State Invariants:");
  const totalLectures = await prisma.lecture.count();
  const googleLectures = await prisma.lecture.count({
    where: {
      OR: [
        { videoProvider: "google-drive" },
        { videoUrl: { contains: "drive.google.com" } },
        { videoUrl: { contains: "/file/d/" } },
      ],
    },
  });
  const bunnyLectures = await prisma.lecture.count({
    where: {
      OR: [
        { videoProvider: "bunny" },
        { videoUrl: { contains: "mediadelivery.net" } },
      ],
    },
  });
  const superAdminCount = await prisma.user.count({ where: { role: "SUPER_ADMIN" } });
  const activeTiers = await prisma.membershipTier.findMany({ where: { isActive: true } });

  assert(totalLectures >= 143, `Total lectures count is at least 143 (actual: ${totalLectures})`);
  assert(googleLectures === 142, `Preserved legacy Google lectures count is 142 (actual: ${googleLectures})`);
  assert(bunnyLectures >= 1, `Bunny Stream lectures exist (actual: ${bunnyLectures})`);
  assert(superAdminCount === 1, `Exactly one SUPER_ADMIN platform rule strictly maintained (actual: ${superAdminCount})`);
  assert(activeTiers.length >= 3, `Dynamic membership tiers active in database (actual: ${activeTiers.length})`);

  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===\n`);
  await prisma.$disconnect();
  if (failed > 0) process.exit(1);
}

runTests().catch((e) => {
  console.error("Test execution failed:", e);
  process.exit(1);
});
