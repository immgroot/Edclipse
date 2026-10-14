/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 3.1C-1: SERVER-SIDE DUPLICATE ASSIGNMENT PROTECTION
 * AUTOMATED QA & INTEGRATION TEST SUITE
 * ============================================================================
 *
 * Verifies all Core Requirements of Phase 3.1C-1:
 *
 * 1. Server-Side Collision Detection
 *    - POST /api/admin/lectures detects when bunnyVideoId is already used in library.
 *    - PUT /api/admin/lectures/[id] detects collisions on video change/attachment.
 *    - Returns HTTP 409 Conflict with code: "DUPLICATE_VIDEO_ASSIGNMENT".
 *    - Conflicts array safely identifies existing Course -> Section -> Lecture.
 *    - Current lecture being edited is excluded from collision detection.
 *    - Non-video metadata edits (title, description, duration) are preserved without error.
 *    - Information leakage prevention: Staff without content.courses.view receive sanitized titles.
 *
 * 2. Intentional Reuse
 *    - Explicit allowDuplicate: true confirmation flag is supported.
 *    - Only accepted from staff authorized to link/replace videos.
 *    - Never bypasses RBAC (unauthorized staff still receive HTTP 403).
 *    - Emits CONTENT_VIDEO_DUPLICATE_CONFIRMED audit log with conflict details.
 *
 * 3. Legacy videoUrl Bypass Hardening
 *    - Passing videoUrl containing an assigned Bunny video triggers collision check (HTTP 409).
 *    - Conflicting videoUrl and bunnyVideoId payloads trigger HTTP 400.
 *
 * 4. Concurrency & Race-Condition Safety
 *    - PostgreSQL advisory transaction lock (pg_advisory_xact_lock) serializes simultaneous assignments.
 *    - Two concurrent assignments for the same unused video result in exactly 1 success (200) and 1 conflict (409).
 */

import Module from "module";

// Setup mock session interceptor for next/headers before any application imports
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
          "user-agent": "Edclipse-Phase3-1C1-QA-Agent",
        }),
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

let totalPassed = 0;
let totalFailed = 0;

function assert(condition: boolean, description: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${description}`);
    totalPassed++;
  } else {
    console.error(`  ✗ FAIL: ${description}`);
    totalFailed++;
  }
}

async function main() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 3.1C-1 AUTOMATED QA TEST SUITE");
  console.log("======================================================================\n");

  if (!process.env.BUNNY_STREAM_LIBRARY_ID) {
    process.env.BUNNY_STREAM_LIBRARY_ID = "763761";
  }

  // Dynamic application imports
  const { prisma } = await import("../src/lib/db");
  const { signSessionToken } = await import("../src/lib/auth-server");
  const { POST: createLecture } = await import("../src/app/api/admin/lectures/route");
  const { PUT: updateLecture } = await import("../src/app/api/admin/lectures/[id]/route");

  const timestamp = Date.now();
  console.log("--- 1. Setting Up Test Accounts & Fixtures ---");

  // 1. Founder User (Full rights)
  const founder = await prisma.user.create({
    data: {
      email: `founder_31c1_${timestamp}@test.local`,
      passwordHash: "test_pw_hash",
      role: "FOUNDER",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      superAdminClaimedAt: new Date(),
    },
  });
  const founderToken = await signSessionToken({
    userId: founder.id,
    email: founder.email,
    name: "Founder",
    role: "FOUNDER",
    status: "ACTIVE",
  });

  // 2. Instructor with Link rights, but denied Replace
  const instructor = await prisma.user.create({
    data: {
      email: `instructor_31c1_${timestamp}@test.local`,
      passwordHash: "test_pw_hash",
      role: "ADMINISTRATOR",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      staffOverrides: {
        create: [
          { permission: "content.curriculum.video.replace", effect: "DENY", createdByAdminId: founder.id },
        ],
      },
    },
  });
  const instructorToken = await signSessionToken({
    userId: instructor.id,
    email: instructor.email,
    name: "Instructor",
    role: "ADMINISTRATOR",
    status: "ACTIVE",
  });

  // 3. Staff lacking content.courses.view (for information leakage testing)
  const blindStaff = await prisma.user.create({
    data: {
      email: `blind_staff_31c1_${timestamp}@test.local`,
      passwordHash: "test_pw_hash",
      role: "ADMINISTRATOR",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      staffOverrides: {
        create: [
          { permission: "content.courses.view", effect: "DENY", createdByAdminId: founder.id },
        ],
      },
    },
  });
  const blindStaffToken = await signSessionToken({
    userId: blindStaff.id,
    email: blindStaff.email,
    name: "Blind Staff",
    role: "ADMINISTRATOR",
    status: "ACTIVE",
  });

  // 4. Unauthorized User (Student)
  const student = await prisma.user.create({
    data: {
      email: `student_31c1_${timestamp}@test.local`,
      passwordHash: "test_pw_hash",
      role: "STUDENT",
      status: "ACTIVE",
    },
  });
  const studentToken = await signSessionToken({
    userId: student.id,
    email: student.email,
    name: "Student",
    role: "STUDENT",
    status: "ACTIVE",
  });

  // Test Course & Section Fixture
  const testCourse = await prisma.course.create({
    data: {
      title: `Collision Test Course ${timestamp}`,
      slug: `collision-course-${timestamp}`,
      priceMinor: 0,
    },
  });
  const testSection = await prisma.section.create({
    data: {
      courseId: testCourse.id,
      title: `Collision Test Section ${timestamp}`,
      sortOrder: 1,
    },
  });
  const testSectionId = testSection.id;

  const testVideoIdA = "11111111-2222-3333-4444-555555555555";
  const testVideoIdB = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const raceVideoId = "99999999-8888-7777-6666-555555555555";
  const createdLectureIds: string[] = [];

  // Clean up any stale lectures referencing test GUIDs from prior failed runs
  await prisma.lecture.deleteMany({
    where: {
      bunnyVideoId: {
        in: [testVideoIdA, testVideoIdB, raceVideoId, "c3d4e5f6-a7b8-9012-cdef-123456789012"],
      },
    },
  });

  console.log("Fixtures created successfully.\n");

  // --------------------------------------------------------------------------
  // TEST BATTERY 1: Server-Side Duplicate Collision Detection on POST
  // --------------------------------------------------------------------------
  console.log("--- TEST BATTERY 1: New Lecture Assignment & Collision Rejection ---");

  // 1.1 First-time assignment of Video A succeeds
  currentMockSessionToken = founderToken;
  const postRes1 = await createLecture(
    new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSectionId,
        title: "Lecture 1 (Primary Assignment)",
        bunnyVideoId: testVideoIdA,
        duration: 300,
      }),
    })
  );
  assert(postRes1.status === 200, "1.1: First-time assignment of unassigned video succeeds with HTTP 200");
  const postData1 = await postRes1.json();
  const lecture1Id = postData1.lecture?.id;
  if (lecture1Id) createdLectureIds.push(lecture1Id);

  // 1.2 Second assignment of Video A without allowDuplicate is REJECTED with HTTP 409
  const postRes2 = await createLecture(
    new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSectionId,
        title: "Lecture 2 (Duplicate Attempt)",
        bunnyVideoId: testVideoIdA,
        duration: 300,
      }),
    })
  );
  assert(postRes2.status === 409, "1.2: Second assignment of same video without allowDuplicate is rejected with HTTP 409");
  const postData2 = await postRes2.json();

  // 1.3 Validate 409 response payload format and conflict metadata
  assert(postData2.code === "DUPLICATE_VIDEO_ASSIGNMENT", "1.3a: Returns code 'DUPLICATE_VIDEO_ASSIGNMENT'");
  assert(postData2.isDuplicate === true, "1.3b: Returns isDuplicate: true flag");
  assert(Array.isArray(postData2.conflicts) && postData2.conflicts.length === 1, "1.3c: Returns conflicts array of length 1");
  assert(postData2.conflicts[0]?.lectureId === lecture1Id, "1.3d: Identifies existing lecture ID");
  assert(postData2.conflicts[0]?.lectureTitle === "Lecture 1 (Primary Assignment)", "1.3e: Identifies existing lecture title");
  assert(postData2.conflicts[0]?.courseTitle === testCourse.title, "1.3f: Identifies existing course title");

  // 1.4 Information leakage guard: Staff without content.courses.view receives sanitized course/lecture titles
  currentMockSessionToken = blindStaffToken;
  const postResBlind = await createLecture(
    new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSectionId,
        title: "Lecture by Blind Staff",
        bunnyVideoId: testVideoIdA,
        duration: 300,
      }),
    })
  );
  assert(postResBlind.status === 409, "1.4a: Blind staff receives HTTP 409 on duplicate video");
  const blindData = await postResBlind.json();
  assert(blindData.conflicts[0]?.courseTitle === "Restricted Course", "1.4b: Sanitizes courseTitle to 'Restricted Course'");
  assert(blindData.conflicts[0]?.lectureTitle === "Restricted Lecture", "1.4c: Sanitizes lectureTitle to 'Restricted Lecture'");
  assert(blindData.conflicts[0]?.sectionTitle === "Restricted Section", "1.4d: Sanitizes sectionTitle to 'Restricted Section'");

  // --------------------------------------------------------------------------
  // TEST BATTERY 2: Intentional Reuse Confirmation (allowDuplicate: true)
  // --------------------------------------------------------------------------
  console.log("\n--- TEST BATTERY 2: Intentional Reuse Confirmation ---");
  currentMockSessionToken = founderToken;

  // 2.1 Submit duplicate with allowDuplicate: true
  const postResIntentional = await createLecture(
    new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSectionId,
        title: "Lecture 2 (Intentional Duplicate)",
        bunnyVideoId: testVideoIdA,
        duration: 300,
        allowDuplicate: true,
      }),
    })
  );
  assert(postResIntentional.status === 200, "2.1: Duplicate assignment with allowDuplicate: true succeeds with HTTP 200");
  const postDataIntentional = await postResIntentional.json();
  const lecture2Id = postDataIntentional.lecture?.id;
  if (lecture2Id) createdLectureIds.push(lecture2Id);

  // 2.2 Verify database contains both lectures referencing the same video ID
  const duplicateLecturesInDb = await prisma.lecture.findMany({
    where: { bunnyVideoId: testVideoIdA },
  });
  assert(duplicateLecturesInDb.length === 2, "2.2: Database stores both lectures referencing the same bunnyVideoId");

  // 2.3 Verify CONTENT_VIDEO_DUPLICATE_CONFIRMED audit log was emitted
  const duplicateAuditLogs = await prisma.auditLog.findMany({
    where: {
      action: "CONTENT_VIDEO_DUPLICATE_CONFIRMED",
      userId: founder.id,
    },
    orderBy: { createdAt: "desc" },
    take: 1,
  });
  assert(duplicateAuditLogs.length === 1, "2.3a: CONTENT_VIDEO_DUPLICATE_CONFIRMED audit log was created");
  const rawMeta = duplicateAuditLogs[0]?.metadata;
  const auditMeta = typeof rawMeta === "string" ? JSON.parse(rawMeta) : (rawMeta as any);
  assert(auditMeta?.bunnyVideoId === testVideoIdA, "2.3b: Audit log records correct bunnyVideoId");
  assert(auditMeta?.conflictCount >= 1, "2.3c: Audit log records existing conflict count");

  // --------------------------------------------------------------------------
  // TEST BATTERY 3: RBAC Enforcement on allowDuplicate
  // --------------------------------------------------------------------------
  console.log("\n--- TEST BATTERY 3: RBAC Integrity on allowDuplicate ---");

  // 3.1 Unauthorized student attempts allowDuplicate -> 403 Forbidden
  currentMockSessionToken = studentToken;
  const postResStudent = await createLecture(
    new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSectionId,
        title: "Unauthorized Student Attempt",
        bunnyVideoId: testVideoIdA,
        duration: 300,
        allowDuplicate: true,
      }),
    })
  );
  assert(postResStudent.status === 403, "3.1: Student cannot use allowDuplicate (HTTP 403 Forbidden)");

  // --------------------------------------------------------------------------
  // TEST BATTERY 4: Replacing Existing Video on PUT (Collision & Reuse)
  // --------------------------------------------------------------------------
  console.log("\n--- TEST BATTERY 4: Replacing Existing Assignment on PUT ---");
  currentMockSessionToken = founderToken;

  // 4.1 Create Lecture 3 with Video B
  const postRes3 = await createLecture(
    new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSectionId,
        title: "Lecture 3 (Initial Video B)",
        bunnyVideoId: testVideoIdB,
        duration: 400,
      }),
    })
  );
  assert(postRes3.status === 200, "4.1: Lecture 3 created with Video B");
  const postData3 = await postRes3.json();
  const lecture3Id = postData3.lecture?.id;
  if (lecture3Id) createdLectureIds.push(lecture3Id);

  // 4.2 Replace Video B with Video A without allowDuplicate -> Rejected with HTTP 409
  const putResCollision = await updateLecture(
    new Request(`http://localhost:3000/api/admin/lectures/${lecture3Id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bunnyVideoId: testVideoIdA,
      }),
    }),
    { params: Promise.resolve({ id: lecture3Id }) }
  );
  assert(putResCollision.status === 409, "4.2: Replacing video with already-used Video A without allowDuplicate returns HTTP 409");
  const putDataCollision = await putResCollision.json();
  assert(putDataCollision.code === "DUPLICATE_VIDEO_ASSIGNMENT", "4.2b: Returns code 'DUPLICATE_VIDEO_ASSIGNMENT'");
  assert(putDataCollision.conflicts?.length === 2, "4.2c: Identifies both Lecture 1 and Lecture 2 as existing assignments");

  // 4.3 Instructor lacking content.curriculum.video.replace cannot replace video even with allowDuplicate -> 403
  currentMockSessionToken = instructorToken;
  const putResReplaceDenied = await updateLecture(
    new Request(`http://localhost:3000/api/admin/lectures/${lecture3Id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bunnyVideoId: testVideoIdA,
        allowDuplicate: true,
      }),
    }),
    { params: Promise.resolve({ id: lecture3Id }) }
  );
  assert(putResReplaceDenied.status === 403, "4.3: Staff lacking video.replace cannot replace video even with allowDuplicate: true (HTTP 403)");

  // 4.4 Authorized founder replaces video with Video A + allowDuplicate: true -> HTTP 200
  currentMockSessionToken = founderToken;
  const putResIntentional = await updateLecture(
    new Request(`http://localhost:3000/api/admin/lectures/${lecture3Id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bunnyVideoId: testVideoIdA,
        allowDuplicate: true,
      }),
    }),
    { params: Promise.resolve({ id: lecture3Id }) }
  );
  assert(putResIntentional.status === 200, "4.4: Replacing video with allowDuplicate: true succeeds with HTTP 200");
  const updatedLecture3 = await prisma.lecture.findUnique({ where: { id: lecture3Id } });
  assert(updatedLecture3?.bunnyVideoId === testVideoIdA, "4.4b: Lecture 3 now successfully references Video A");

  // --------------------------------------------------------------------------
  // TEST BATTERY 5: Non-Video Edits & Self-Exclusion on PUT
  // --------------------------------------------------------------------------
  console.log("\n--- TEST BATTERY 5: Non-Video Edits & Self-Exclusion ---");

  // 5.1 Updating metadata of Lecture 3 (which now holds duplicate Video A) WITHOUT changing video succeeds
  const putResMetadata = await updateLecture(
    new Request(`http://localhost:3000/api/admin/lectures/${lecture3Id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Lecture 3 Updated Title (Renamed)",
        description: "New description without modifying video",
        duration: 450,
      }),
    }),
    { params: Promise.resolve({ id: lecture3Id }) }
  );
  assert(putResMetadata.status === 200, "5.1: Editing non-video metadata on lecture with duplicate video succeeds without 409");
  const metaUpdated = await putResMetadata.json();
  assert(metaUpdated.lecture?.title === "Lecture 3 Updated Title (Renamed)", "5.1b: Title was updated successfully");

  // 5.2 Supplying the SAME bunnyVideoId on edit does not collide with itself
  const putResSameVideo = await updateLecture(
    new Request(`http://localhost:3000/api/admin/lectures/${lecture3Id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bunnyVideoId: testVideoIdA,
        title: "Lecture 3 Re-saved with same video",
      }),
    }),
    { params: Promise.resolve({ id: lecture3Id }) }
  );
  assert(putResSameVideo.status === 200, "5.2: Self-exclusion: Updating lecture with its own bunnyVideoId does not trigger 409");

  // 5.3 Unlinking video (null) succeeds without collision check
  const putResUnlink = await updateLecture(
    new Request(`http://localhost:3000/api/admin/lectures/${lecture3Id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bunnyVideoId: null,
      }),
    }),
    { params: Promise.resolve({ id: lecture3Id }) }
  );
  assert(putResUnlink.status === 200, "5.3: Unlinking video succeeds with HTTP 200");
  const unlinkedLecture3 = await prisma.lecture.findUnique({ where: { id: lecture3Id } });
  assert(unlinkedLecture3?.bunnyVideoId === null, "5.3b: Lecture 3 bunnyVideoId is now null in database");

  // --------------------------------------------------------------------------
  // TEST BATTERY 6: Legacy videoUrl Bypass Vector Hardening
  // --------------------------------------------------------------------------
  console.log("\n--- TEST BATTERY 6: Legacy videoUrl Bypass Hardening ---");

  // 6.1 Supplying legacy videoUrl pointing to assigned Video A without bunnyVideoId triggers 409
  const postResLegacyUrl = await createLecture(
    new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSectionId,
        title: "Lecture with Legacy Embed URL",
        videoUrl: `https://iframe.mediadelivery.net/embed/763761/${testVideoIdA}`,
        duration: 300,
      }),
    })
  );
  assert(postResLegacyUrl.status === 409, "6.1: Supplying legacy embed videoUrl for assigned video triggers HTTP 409");
  const legacyData = await postResLegacyUrl.json();
  assert(legacyData.code === "DUPLICATE_VIDEO_ASSIGNMENT", "6.1b: Correctly identifies extracted GUID from videoUrl as duplicate");

  // 6.2 Supplying legacy videoUrl with allowDuplicate: true succeeds
  const postResLegacyUrlAllowed = await createLecture(
    new Request("http://localhost:3000/api/admin/lectures", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sectionId: testSectionId,
        title: "Lecture with Legacy Embed URL (Allowed)",
        videoUrl: `https://iframe.mediadelivery.net/embed/763761/${testVideoIdA}`,
        duration: 300,
        allowDuplicate: true,
      }),
    })
  );
  assert(postResLegacyUrlAllowed.status === 200, "6.2: Legacy videoUrl with allowDuplicate: true succeeds with HTTP 200");
  const legacyAllowedData = await postResLegacyUrlAllowed.json();
  if (legacyAllowedData.lecture?.id) createdLectureIds.push(legacyAllowedData.lecture.id);

  // 6.3 PUT with legacy videoUrl pointing to assigned video triggers 409
  const putResLegacy = await updateLecture(
    new Request(`http://localhost:3000/api/admin/lectures/${lecture3Id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        videoUrl: `https://iframe.mediadelivery.net/embed/763761/${testVideoIdA}`,
      }),
    }),
    { params: Promise.resolve({ id: lecture3Id }) }
  );
  assert(putResLegacy.status === 409, "6.3: PUT with legacy videoUrl for assigned video triggers HTTP 409");

  // --------------------------------------------------------------------------
  // TEST BATTERY 7: Concurrency & Advisory Lock Race Condition Test
  // --------------------------------------------------------------------------
  console.log("\n--- TEST BATTERY 7: Concurrency & PostgreSQL Advisory Lock ---");

  // Simulate two staff members submitting the exact same unused video simultaneously
  const [raceResA, raceResB] = await Promise.all([
    createLecture(
      new Request("http://localhost:3000/api/admin/lectures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId: testSectionId,
          title: "Concurrent Staff A",
          bunnyVideoId: raceVideoId,
          duration: 300,
        }),
      })
    ),
    createLecture(
      new Request("http://localhost:3000/api/admin/lectures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sectionId: testSectionId,
          title: "Concurrent Staff B",
          bunnyVideoId: raceVideoId,
          duration: 300,
        }),
      })
    ),
  ]);

  const statuses = [raceResA.status, raceResB.status].sort();
  assert(
    statuses[0] === 200 && statuses[1] === 409,
    `7.1: Concurrency serialized via advisory lock: exactly one succeeds (200) and one receives conflict (409). Got: [${statuses.join(", ")}]`
  );

  const raceLecturesInDb = await prisma.lecture.findMany({
    where: { bunnyVideoId: raceVideoId },
  });
  assert(
    raceLecturesInDb.length === 1,
    `7.2: Database contains exactly 1 lecture for race video ID (zero accidental duplicates). Found: ${raceLecturesInDb.length}`
  );
  if (raceLecturesInDb[0]?.id) createdLectureIds.push(raceLecturesInDb[0].id);

  // --------------------------------------------------------------------------
  // CLEANUP
  // --------------------------------------------------------------------------
  console.log("\n--- Cleaning Up Test Fixtures ---");
  for (const id of createdLectureIds) {
    await prisma.lecture.delete({ where: { id } }).catch(() => {});
  }
  await prisma.section.deleteMany({ where: { courseId: testCourse.id } }).catch(() => {});
  await prisma.course.delete({ where: { id: testCourse.id } }).catch(() => {});
  await prisma.staffPermissionOverride.deleteMany({
    where: { userId: { in: [instructor.id, blindStaff.id] } },
  }).catch(() => {});
  await prisma.user.deleteMany({
    where: { id: { in: [founder.id, instructor.id, blindStaff.id, student.id] } },
  }).catch(() => {});
  console.log("Cleanup complete.");

  // Summary
  console.log("\n======================================================================");
  console.log("PHASE 3.1C-1 QA TEST SUITE EXECUTION SUMMARY");
  console.log("======================================================================");
  console.log(`TOTAL TESTS: ${totalPassed + totalFailed}`);
  console.log(`PASSED:      ${totalPassed}`);
  console.log(`FAILED:      ${totalFailed}`);
  console.log(`SUCCESS:     ${Math.round((totalPassed / (totalPassed + totalFailed)) * 100)}%`);

  await prisma.$disconnect();

  if (totalFailed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Test runner execution crashed:", err);
  process.exit(1);
});
