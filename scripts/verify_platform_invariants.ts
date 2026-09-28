import { validateImageMagicBytes } from "../src/lib/support-attachments";

async function runTests() {
  console.log("=== RUNNING TARGETED PLATFORM INVARIANT TESTS ===");
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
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
  const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const jpegResult = validateImageMagicBytes(fakeJpeg);
  assert(jpegResult.isValid && jpegResult.detectedMime === "image/jpeg", "JPEG magic bytes detected");

  const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  const pngResult = validateImageMagicBytes(fakePng);
  assert(pngResult.isValid && pngResult.detectedMime === "image/png", "PNG magic bytes detected");

  const fakeWebp = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x20, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);
  const webpResult = validateImageMagicBytes(fakeWebp);
  assert(webpResult.isValid && webpResult.detectedMime === "image/webp", "WEBP magic bytes detected");

  const fakeSvg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
  const svgResult = validateImageMagicBytes(fakeSvg);
  assert(!svgResult.isValid, "SVG explicitly rejected by magic bytes");

  // 2. Order Utility Generation
  console.log("\n[2] Order Number Prefix Formats:");
  const { generateOrderNumber } = await import("../src/lib/order-utils");
  const subOrder = generateOrderNumber("EDC-SUB");
  const memOrder = generateOrderNumber("EDC-MEM");
  const payOrder = generateOrderNumber("EDC-PAY");
  assert(subOrder.startsWith("EDC-SUB-") && subOrder.length === 15, "EDC-SUB generates 15-char code");
  assert(memOrder.startsWith("EDC-MEM-") && memOrder.length === 15, "EDC-MEM generates 15-char code");
  assert(payOrder.startsWith("EDC-PAY-") && payOrder.length === 15, "EDC-PAY generates 15-char code");

  // 3. Subscription & Allowance Invariants
  console.log("\n[3] Subscription & Allowance Invariants:");
  const { resolveUserSubscription } = await import("../src/lib/subscription-resolver");
  // Test with non-existent / empty user ID
  const emptyState = await resolveUserSubscription("non-existent-user-id");
  assert(emptyState.hasActiveMembership === false, "Unsubscribed user hasActiveMembership = false");
  assert(emptyState.membershipType === "NONE", "Unsubscribed user membershipType = 'NONE'");
  assert(emptyState.allowance.remaining === 0, "Unsubscribed user allowance.remaining = 0");
  assert(emptyState.allowance.total === 0, "Unsubscribed user allowance.total = 0");

  // 4. Course Access Free vs Paid
  console.log("\n[4] Course Access Rules:");
  const { resolveCourseAccess } = await import("../src/lib/course-access-resolver");
  // Check access for unauthenticated user on non-existent course slug (graceful fallback)
  const nonExistentAccess = await resolveCourseAccess(null, "non-existent-course-id", "STUDENT");
  assert(nonExistentAccess.hasAccess === false, "Missing course hasAccess = false");

  console.log(`\n=== RESULTS: ${passed} passed, ${failed} failed ===\n`);
  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((e) => {
  console.error("Test execution failed:", e);
  process.exit(1);
});
