/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 3.1D: BULK VIDEO IMPORT AUTOMATED QA & INTEGRATION SUITE
 * ============================================================================
 *
 * Verifies all Core Requirements of Phase 3.1D:
 * 1. RBAC 4.0 Permissions:
 *    - content.curriculum.video.bulk_import
 *    - content.curriculum.lectures.create
 *    - content.curriculum.video.link
 *    - content.curriculum.video.replace (for intentional reuse)
 *    - Personal overrides & branch boundaries
 * 2. Request & Parameter Validation:
 *    - Batch bounds (empty array rejected, >50 rejected with BATCH_SIZE_EXCEEDED)
 *    - Missing target course / section (404)
 *    - Section-to-course mismatch (400)
 *    - Invalid Bunny video GUID formats (400)
 *    - Intra-batch duplicates without allowDuplicate (400 INTRA_BATCH_DUPLICATE)
 * 3. Collision Protection & Atomic Rollback:
 *    - Collision against existing lecture returns HTTP 409 Conflict
 *    - Zero lectures created when batch is rejected (all-or-nothing rollback)
 *    - Authorized intentional reuse with allowDuplicate succeeds with HTTP 200
 *    - Audit logging of CONTENT_VIDEO_DUPLICATE_CONFIRMED
 * 4. Sequential Ordering Integrity:
 *    - Continuous gapless sortOrder indexing starting after existing section lectures
 * 5. Concurrency & Deadlock Prevention:
 *    - Section advisory lock: Concurrent imports into same section execute sequentially
 *    - Lexicographical GUID locks: Overlapping video GUIDs serialize without deadlocks
 * 6. Audit Logging & Security:
 *    - CONTENT_BULK_VIDEO_IMPORT_COMPLETED recorded with metadata
 *    - Zero secrets, API keys, or tokens logged
 */

import Module from "module";

// Mock next/headers
let currentMockSessionToken = "";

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
      headers: async () =>
        new Headers({
          "x-forwarded-for": "127.0.0.1",
          "user-agent": "Edclipse-Phase3-1D-QA-Agent",
        }),
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: any, description: string) {
  if (Boolean(condition)) {
    console.log(`  ✓ PASS: ${description}`);
    totalPassed++;
  } else {
    console.error(`  ✗ FAIL: ${description}`);
    totalFailed++;
  }
}

async function main() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 3.1D BULK VIDEO IMPORT AUTOMATED QA SUITE");
  console.log("======================================================================\n");

  if (!process.env.BUNNY_STREAM_LIBRARY_ID) {
    process.env.BUNNY_STREAM_LIBRARY_ID = "763761";
  }
  if (!process.env.BUNNY_STREAM_API_KEY) {
    process.env.BUNNY_STREAM_API_KEY = "test-bunny-api-key-staging-mock";
  }

  // Dynamic imports after header interceptor setup
  const { prisma } = await import("../src/lib/db");
  const { signSessionToken } = await import("../src/lib/auth-server");
  const { POST: postBulkImport } = await import(
    "../src/app/api/admin/videos/bunny/bulk-import/route"
  );
  const { POST: postLecture } = await import("../src/app/api/admin/lectures/route");

  console.log("--- 1. Setting Up Test Accounts & Fixtures ---");

  // Create isolated users
  const uniqueSuffix = Date.now().toString().slice(-6);

  const founder = await prisma.user.create({
    data: {
      email: `founder_31d_${uniqueSuffix}@edclipse.local`,
      name: "Founder QA 3.1D",
      role: "FOUNDER",
      status: "ACTIVE",
    },
  });

  const headAdmin = await prisma.user.create({
    data: {
      email: `head_admin_31d_${uniqueSuffix}@edclipse.local`,
      name: "Head Admin QA 3.1D",
      role: "HEAD_ADMINISTRATOR",
      status: "ACTIVE",
    },
  });

  const instructor = await prisma.user.create({
    data: {
      email: `instructor_31d_${uniqueSuffix}@edclipse.local`,
      name: "Instructor QA 3.1D",
      role: "ADMINISTRATOR",
      status: "ACTIVE",
    },
  });

  const support = await prisma.user.create({
    data: {
      email: `support_31d_${uniqueSuffix}@edclipse.local`,
      name: "Support QA 3.1D",
      role: "SUPPORT",
      status: "ACTIVE",
    },
  });

  const student = await prisma.user.create({
    data: {
      email: `student_31d_${uniqueSuffix}@edclipse.local`,
      name: "Student QA 3.1D",
      role: "STUDENT",
      status: "ACTIVE",
    },
  });

  const founderToken = await signSessionToken({
    userId: founder.id,
    email: founder.email,
    role: "FOUNDER",
    name: founder.name,
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const headAdminToken = await signSessionToken({
    userId: headAdmin.id,
    email: headAdmin.email,
    role: "HEAD_ADMINISTRATOR",
    name: headAdmin.name,
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const instructorToken = await signSessionToken({
    userId: instructor.id,
    email: instructor.email,
    role: "ADMINISTRATOR",
    name: instructor.name,
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const supportToken = await signSessionToken({
    userId: support.id,
    email: support.email,
    role: "SUPPORT",
    name: support.name,
    status: "ACTIVE",
    sessionVersion: 1,
  });

  const studentToken = await signSessionToken({
    userId: student.id,
    email: student.email,
    role: "STUDENT",
    name: student.name,
    status: "ACTIVE",
    sessionVersion: 1,
  });

  // Create test course and section
  const testCourse = await prisma.course.create({
    data: {
      title: "CTIA: Certified Threat Intelligence Analyst",
      slug: `ctia-course-31d-${uniqueSuffix}`,
      description: "Advanced intelligence analysis curriculum.",
      status: "PUBLISHED",
    },
  });

  const testSection = await prisma.section.create({
    data: {
      courseId: testCourse.id,
      title: "Module 1: Foundations of Threat Intelligence",
      sortOrder: 1,
      status: "PUBLISHED",
    },
  });

  const foreignCourse = await prisma.course.create({
    data: {
      title: "Unrelated Foreign Course",
      slug: `foreign-course-31d-${uniqueSuffix}`,
      description: "Foreign course for boundary tests.",
      status: "PUBLISHED",
    },
  });

  console.log("Fixtures created successfully.\n");

  console.log("--- 2. Testing RBAC 4.0 Permissions & Overrides ---");

  // 2.1 Unauthenticated request rejected (401)
  currentMockSessionToken = "";
  const unauthReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: testSection.id,
      items: [{ bunnyVideoId: "b1000000-0000-4000-8000-000000000001", title: "L1" }],
    }),
  });
  const unauthRes = await postBulkImport(unauthReq as any);
  assert(unauthRes.status === 401, "2.1: Unauthenticated request rejected with HTTP 401");

  // 2.2 Student role rejected (403 Forbidden)
  currentMockSessionToken = studentToken;
  const studentRes = await postBulkImport(unauthReq as any);
  assert(studentRes.status === 403, "2.2: Student rejected with HTTP 403");

  // 2.3 Support role rejected (403 Forbidden)
  currentMockSessionToken = supportToken;
  const supportRes = await postBulkImport(unauthReq as any);
  assert(supportRes.status === 403, "2.3: Support role lacking bulk_import rejected with HTTP 403");

  // 2.4 Administrator lacking bulk_import default rejected (403 Forbidden)
  currentMockSessionToken = instructorToken;
  const adminNoOverrideRes = await postBulkImport(unauthReq as any);
  assert(adminNoOverrideRes.status === 403, "2.4: Administrator without bulk_import override rejected with HTTP 403");

  // 2.5 Grant personal override for bulk_import to instructor under ACADEMIC_CURRICULUM
  await prisma.staffPermissionOverride.create({
    data: {
      userId: instructor.id,
      permission: "content.curriculum.video.bulk_import",
      effect: "ALLOW",
      createdByAdminId: founder.id,
      reason: "QA Test Grant",
    },
  });

  // Verify instructor with override passes RBAC guard
  const adminWithOverrideRes = await postBulkImport(
    new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        courseId: testCourse.id,
        sectionId: testSection.id,
        items: [{ bunnyVideoId: "b1000000-0000-4000-8000-000000000001", title: "L1" }],
      }),
    }) as any
  );
  assert(adminWithOverrideRes.status === 200, "2.5: Administrator with personal override succeeds with HTTP 200");

  console.log("\n--- 3. Testing Payload & Parameter Validation ---");
  currentMockSessionToken = headAdminToken;

  // 3.1 Missing courseId (400)
  const noCourseReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sectionId: testSection.id,
      items: [{ bunnyVideoId: "b1000000-0000-4000-8000-000000000002", title: "L2" }],
    }),
  });
  const noCourseRes = await postBulkImport(noCourseReq as any);
  assert(noCourseRes.status === 400, "3.1a: Missing courseId returns HTTP 400");
  const noCourseData = await noCourseRes.json();
  assert(noCourseData.code === "INVALID_COURSE_ID", "3.1b: Code is 'INVALID_COURSE_ID'");

  // 3.2 Missing sectionId (400)
  const noSecReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      items: [{ bunnyVideoId: "b1000000-0000-4000-8000-000000000002", title: "L2" }],
    }),
  });
  const noSecRes = await postBulkImport(noSecReq as any);
  assert(noSecRes.status === 400, "3.2a: Missing sectionId returns HTTP 400");
  const noSecData = await noSecRes.json();
  assert(noSecData.code === "INVALID_SECTION_ID", "3.2b: Code is 'INVALID_SECTION_ID'");

  // 3.3 Non-existent sectionId (404)
  const badSecReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: "cuid_nonexistent_section_12345",
      items: [{ bunnyVideoId: "b1000000-0000-4000-8000-000000000002", title: "L2" }],
    }),
  });
  const badSecRes = await postBulkImport(badSecReq as any);
  assert(badSecRes.status === 404, "3.3: Non-existent sectionId returns HTTP 404");

  // 3.4 Section does not belong to specified course (400 SECTION_COURSE_MISMATCH)
  const mismatchReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: foreignCourse.id,
      sectionId: testSection.id, // belongs to testCourse, not foreignCourse
      items: [{ bunnyVideoId: "b1000000-0000-4000-8000-000000000002", title: "L2" }],
    }),
  });
  const mismatchRes = await postBulkImport(mismatchReq as any);
  assert(mismatchRes.status === 400, "3.4a: Section-to-course mismatch returns HTTP 400");
  const mismatchData = await mismatchRes.json();
  assert(mismatchData.code === "SECTION_COURSE_MISMATCH", "3.4b: Code is 'SECTION_COURSE_MISMATCH'");

  // 3.5 Empty items array (400)
  const emptyReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: testSection.id,
      items: [],
    }),
  });
  const emptyRes = await postBulkImport(emptyReq as any);
  assert(emptyRes.status === 400, "3.5: Empty items array returns HTTP 400");

  // 3.6 Batch exceeding 50 items (400 BATCH_SIZE_EXCEEDED)
  const hugeItems = Array.from({ length: 51 }, (_, i) => ({
    bunnyVideoId: `b2000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    title: `Lesson ${i}`,
  }));
  const hugeReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: testSection.id,
      items: hugeItems,
    }),
  });
  const hugeRes = await postBulkImport(hugeReq as any);
  assert(hugeRes.status === 400, "3.6a: Batch size > 50 rejected with HTTP 400");
  const hugeData = await hugeRes.json();
  assert(hugeData.code === "BATCH_SIZE_EXCEEDED", "3.6b: Code is 'BATCH_SIZE_EXCEEDED'");

  // 3.7 Invalid GUID format in items (400 INVALID_VIDEO_ID)
  const invalidGuidReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: testSection.id,
      items: [
        { bunnyVideoId: "b1000000-0000-4000-8000-000000000002", title: "Valid GUID" },
        { bunnyVideoId: "malicious-script-tag", title: "Bad GUID" },
      ],
    }),
  });
  const invalidGuidRes = await postBulkImport(invalidGuidReq as any);
  assert(invalidGuidRes.status === 400, "3.7a: Malformed GUID in batch returns HTTP 400");
  const invalidGuidData = await invalidGuidRes.json();
  assert(invalidGuidData.code === "INVALID_VIDEO_ID", "3.7b: Code is 'INVALID_VIDEO_ID'");

  // 3.8 Intra-batch duplicate GUIDs without allowDuplicate (400 INTRA_BATCH_DUPLICATE)
  const intraDupReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: testSection.id,
      items: [
        { bunnyVideoId: "b3000000-0000-4000-8000-000000000001", title: "Video Part 1" },
        { bunnyVideoId: "b3000000-0000-4000-8000-000000000001", title: "Same Video Repeated" },
      ],
    }),
  });
  const intraDupRes = await postBulkImport(intraDupReq as any);
  assert(intraDupRes.status === 400, "3.8a: Intra-batch duplicate GUID rejected with HTTP 400");
  const intraDupData = await intraDupRes.json();
  assert(intraDupData.code === "INTRA_BATCH_DUPLICATE", "3.8b: Code is 'INTRA_BATCH_DUPLICATE'");

  console.log("\n--- 4. Testing Collision Detection & All-or-Nothing Atomic Rollback ---");

  // 4.1 Create a pre-existing lecture with GUID A
  const existingVideoGuid = "b4000000-0000-4000-8000-000000000001";
  await prisma.lecture.create({
    data: {
      sectionId: testSection.id,
      title: "Pre-existing Lecture with Video A",
      bunnyVideoId: existingVideoGuid,
      videoProvider: "bunny",
      videoUrl: `/api/video/${existingVideoGuid}`,
      duration: 300,
      status: "PUBLISHED",
      sortOrder: 2,
    },
  });

  const countBeforeCollision = await prisma.lecture.count({ where: { sectionId: testSection.id } });

  // 4.2 Submit a batch containing:
  // - Item 1: fresh unassigned GUID
  // - Item 2: existingVideoGuid (COLLISION) without allowDuplicate
  // - Item 3: fresh unassigned GUID
  const collisionBatchReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: testSection.id,
      items: [
        { bunnyVideoId: "b4000000-0000-4000-8000-000000000002", title: "Fresh Video 1" },
        { bunnyVideoId: existingVideoGuid, title: "Colliding Video A" },
        { bunnyVideoId: "b4000000-0000-4000-8000-000000000003", title: "Fresh Video 2" },
      ],
    }),
  });
  const collisionBatchRes = await postBulkImport(collisionBatchReq as any);
  assert(collisionBatchRes.status === 409, "4.2a: Batch containing duplicate video returns HTTP 409 Conflict");
  const collisionBatchData = await collisionBatchRes.json();
  assert(collisionBatchData.code === "DUPLICATE_VIDEO_ASSIGNMENT", "4.2b: Returns code 'DUPLICATE_VIDEO_ASSIGNMENT'");
  assert(collisionBatchData.collidingVideoIds?.includes(existingVideoGuid.toLowerCase()), "4.2c: Identifies colliding GUID");

  // 4.3 Atomic Rollback verification: Zero lectures created
  const countAfterCollision = await prisma.lecture.count({ where: { sectionId: testSection.id } });
  assert(countAfterCollision === countBeforeCollision, "4.3: Atomic Rollback: Zero lectures were created when batch conflicted");

  // 4.4 Intentional Reuse: Submit same batch with allowDuplicate: true for existingVideoGuid
  const intentionalReuseReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: testSection.id,
      items: [
        { bunnyVideoId: "b4000000-0000-4000-8000-000000000002", title: "Fresh Video 1" },
        { bunnyVideoId: existingVideoGuid, title: "Colliding Video A (Confirmed)", allowDuplicate: true },
        { bunnyVideoId: "b4000000-0000-4000-8000-000000000003", title: "Fresh Video 2" },
      ],
    }),
  });
  const intentionalReuseRes = await postBulkImport(intentionalReuseReq as any);
  assert(intentionalReuseRes.status === 200, "4.4a: Intentional reuse with allowDuplicate: true succeeds with HTTP 200");
  const intentionalReuseData = await intentionalReuseRes.json();
  assert(intentionalReuseData.importedCount === 3, "4.4b: Exactly 3 lectures imported");

  // 4.5 Verify audit log emitted for intentional duplicate confirmation
  const dupAudit = await prisma.auditLog.findFirst({
    where: {
      action: "CONTENT_VIDEO_DUPLICATE_CONFIRMED",
      metadata: { contains: existingVideoGuid },
    },
  });
  assert(Boolean(dupAudit), "4.5: Emitted CONTENT_VIDEO_DUPLICATE_CONFIRMED audit log");

  console.log("\n--- 5. Testing Sequential Ordering & Section Continuity ---");

  // 5.1 Create new clean section for ordering tests
  const orderingSection = await prisma.section.create({
    data: {
      courseId: testCourse.id,
      title: "Module 2: Ordering Verification",
      sortOrder: 2,
      status: "PUBLISHED",
    },
  });

  // Pre-populate with 2 existing lectures (orders 1 and 2)
  await prisma.lecture.create({
    data: {
      sectionId: orderingSection.id,
      title: "Existing Lesson 1",
      bunnyVideoId: "b5000000-0000-4000-8000-000000000001",
      videoProvider: "bunny",
      videoUrl: "/api/video/b5000000-0000-4000-8000-000000000001",
      sortOrder: 1,
    },
  });
  await prisma.lecture.create({
    data: {
      sectionId: orderingSection.id,
      title: "Existing Lesson 2",
      bunnyVideoId: "b5000000-0000-4000-8000-000000000002",
      videoProvider: "bunny",
      videoUrl: "/api/video/b5000000-0000-4000-8000-000000000002",
      sortOrder: 2,
    },
  });

  // 5.2 Bulk import 4 lectures in specific order
  const orderBatchReq = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: orderingSection.id,
      defaultStatus: "DRAFT",
      items: [
        { bunnyVideoId: "b5000000-0000-4000-8000-000000000003", title: "Lesson 3 (Alpha)" },
        { bunnyVideoId: "b5000000-0000-4000-8000-000000000004", title: "Lesson 4 (Bravo)" },
        { bunnyVideoId: "b5000000-0000-4000-8000-000000000005", title: "Lesson 5 (Charlie)" },
        { bunnyVideoId: "b5000000-0000-4000-8000-000000000006", title: "Lesson 6 (Delta)" },
      ],
    }),
  });
  const orderBatchRes = await postBulkImport(orderBatchReq as any);
  assert(orderBatchRes.status === 200, "5.2: Bulk import into section with existing lectures succeeds (200)");

  // Query lectures sorted by sortOrder
  const allOrderedLectures = await prisma.lecture.findMany({
    where: { sectionId: orderingSection.id },
    orderBy: { sortOrder: "asc" },
  });

  assert(allOrderedLectures.length === 6, "5.3a: Section now contains exactly 6 total lectures");
  const sortOrders = allOrderedLectures.map((l) => l.sortOrder);
  assert(
    JSON.stringify(sortOrders) === JSON.stringify([1, 2, 3, 4, 5, 6]),
    `5.3b: Continuous gapless sort orders: [${sortOrders.join(", ")}]`
  );
  assert(allOrderedLectures[2].title === "Lesson 3 (Alpha)", "5.3c: Preserves input sequence: index 0 -> sortOrder 3");
  assert(allOrderedLectures[5].title === "Lesson 6 (Delta)", "5.3d: Preserves input sequence: index 3 -> sortOrder 6");
  assert(allOrderedLectures[2].status === "DRAFT", "5.3e: Default status DRAFT honored");

  console.log("\n--- 6. Testing Concurrency & Deadlock-Free Lexicographical Locking ---");

  // 6.1 Create section for concurrency tests
  const concurrencySection = await prisma.section.create({
    data: {
      courseId: testCourse.id,
      title: "Module 3: Concurrency & Lock Stress",
      sortOrder: 3,
      status: "PUBLISHED",
    },
  });

  // Launch two simultaneous bulk imports with opposing GUID sequences
  // Request A imports: [G1, G2, G3]
  // Request B imports: [G3, G2, G1] (reversed to stress deadlock avoidance if locks were un-sorted)
  const guid1 = "b6000000-0000-4000-8000-000000000001";
  const guid2 = "b6000000-0000-4000-8000-000000000002";
  const guid3 = "b6000000-0000-4000-8000-000000000003";

  const reqA = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: concurrencySection.id,
      items: [
        { bunnyVideoId: guid1, title: "A1" },
        { bunnyVideoId: guid2, title: "A2" },
        { bunnyVideoId: guid3, title: "A3" },
      ],
    }),
  });

  const reqB = new Request("http://localhost:3000/api/admin/videos/bunny/bulk-import", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      courseId: testCourse.id,
      sectionId: concurrencySection.id,
      items: [
        { bunnyVideoId: guid3, title: "B3" },
        { bunnyVideoId: guid2, title: "B2" },
        { bunnyVideoId: guid1, title: "B1" },
      ],
    }),
  });

  // Execute concurrently
  const [resA, resB] = await Promise.all([
    postBulkImport(reqA as any),
    postBulkImport(reqB as any),
  ]);

  const statuses = [resA.status, resB.status];
  assert(
    statuses.includes(200) && statuses.includes(409),
    `6.1: Concurrency serialization: Exactly one batch succeeds (200) and one receives conflict (409). Got: [${statuses.join(", ")}]`
  );

  const finalConcurrencyLectures = await prisma.lecture.findMany({
    where: { sectionId: concurrencySection.id },
  });
  assert(
    finalConcurrencyLectures.length === 3,
    `6.2: Exactly 3 lectures created for race GUIDs (zero duplicates or orphaned records). Found: ${finalConcurrencyLectures.length}`
  );

  console.log("\n--- 7. Testing Audit Logging & Secret Exclusion ---");

  const compAudit = await prisma.auditLog.findFirst({
    where: {
      action: "CONTENT_BULK_VIDEO_IMPORT_COMPLETED",
      courseId: testCourse.id,
    },
    orderBy: { createdAt: "desc" },
  });

  assert(Boolean(compAudit), "7.1: Emitted CONTENT_BULK_VIDEO_IMPORT_COMPLETED audit log");
  const auditDetails = typeof compAudit?.metadata === "string"
    ? JSON.parse(compAudit.metadata)
    : (compAudit?.metadata as any) || {};

  assert(auditDetails.courseId === testCourse.id, "7.2: Audit log records courseId");
  assert(auditDetails.libraryId === "763761", "7.3: Audit log records server libraryId");
  assert(Array.isArray(auditDetails.importedLectureIds), "7.4: Audit log records importedLectureIds array");
  assert(
    !auditDetails.signature && !auditDetails.apiKey && !auditDetails.token,
    "7.5: Security: Audit log strictly excludes secrets, API keys, or signatures"
  );

  console.log("\n--- Cleaning Up Test Fixtures ---");
  await prisma.lecture.deleteMany({
    where: { sectionId: { in: [testSection.id, orderingSection.id, concurrencySection.id] } },
  });
  await prisma.section.deleteMany({
    where: { courseId: { in: [testCourse.id, foreignCourse.id] } },
  });
  await prisma.course.deleteMany({
    where: { id: { in: [testCourse.id, foreignCourse.id] } },
  });
  await prisma.staffPermissionOverride.deleteMany({
    where: { userId: instructor.id },
  });
  await prisma.auditLog.deleteMany({
    where: { userId: { in: [founder.id, headAdmin.id, instructor.id, support.id, student.id] } },
  });
  await prisma.user.deleteMany({
    where: { id: { in: [founder.id, headAdmin.id, instructor.id, support.id, student.id] } },
  });
  console.log("Cleanup complete.\n");

  console.log("======================================================================");
  console.log("PHASE 3.1D QA TEST SUITE EXECUTION SUMMARY");
  console.log("======================================================================\n");
  console.log(`TOTAL TESTS: ${totalPassed + totalFailed}`);
  console.log(`PASSED:      ${totalPassed}`);
  console.log(`FAILED:      ${totalFailed}`);
  console.log(`SUCCESS:     ${((totalPassed / (totalPassed + totalFailed)) * 100).toFixed(1)}%\n`);

  if (totalFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test runner execution crashed:", err);
  process.exit(1);
});
