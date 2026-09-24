// test-suite.mjs: End-to-end automated verification for Private LMS
const BASE_URL = "http://localhost:3000";

async function runTests() {
  console.log("=== STARTING FULL SUITE VERIFICATION ===");
  let failed = 0;
  let passed = 0;

  function assert(condition, message) {
    if (condition) {
      console.log(`  ✓ PASS: ${message}`);
      passed++;
    } else {
      console.error(`  ✗ FAIL: ${message}`);
      failed++;
    }
  }

  // 1. Wrong Passcode Test
  console.log("\n[1] Testing Wrong Passcode Handling...");
  const wrongRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode: "invalid-code-12345" }),
  });
  const wrongData = await wrongRes.json();
  assert(wrongRes.status === 401, "Returns 401 status code for bad passcode");
  assert(wrongData.error === "Incorrect passcode.", "Returns exact error message 'Incorrect passcode.'");
  assert(wrongData.role === undefined, "Does not leak role information on wrong passcode");

  // 2. Student Login Test
  console.log("\n[2] Testing Student Passcode Login...");
  const studentRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode: "student123" }),
  });
  const studentData = await studentRes.json();
  const studentCookie = studentRes.headers.get("set-cookie") || "";
  assert(studentRes.status === 200, "Student login returns 200");
  assert(studentData.role === "STUDENT", "Student login returns role STUDENT");
  assert(studentData.redirectTo === "/", "Student redirect points to /");
  assert(studentCookie.includes("private_lms_session"), "HTTP-only session cookie is set");

  // 3. Admin Login Test
  console.log("\n[3] Testing Admin Passcode Login...");
  const adminRes = await fetch(`${BASE_URL}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ passcode: "admin123" }),
  });
  const adminData = await adminRes.json();
  const adminCookie = adminRes.headers.get("set-cookie") || "";
  assert(adminRes.status === 200, "Admin login returns 200");
  assert(adminData.role === "ADMIN", "Admin login returns role ADMIN");
  assert(adminData.redirectTo === "/admin", "Admin redirect points to /admin");
  assert(adminCookie.includes("private_lms_session"), "Admin session cookie is set");

  // Helper headers
  const studentHeaders = { Cookie: studentCookie.split(";")[0], "Content-Type": "application/json" };
  const adminHeaders = { Cookie: adminCookie.split(";")[0], "Content-Type": "application/json" };

  // 4. Role Authorization: Student CANNOT access Admin API
  console.log("\n[4] Testing Role Authorization Security...");
  const studentAttemptAdmin = await fetch(`${BASE_URL}/api/admin/courses`, {
    headers: studentHeaders,
  });
  assert(studentAttemptAdmin.status === 401, "Student is blocked from /api/admin/courses (401)");

  // 5. Admin CAN access Admin API
  const adminAccessAdmin = await fetch(`${BASE_URL}/api/admin/courses`, {
    headers: adminHeaders,
  });
  const adminCoursesData = await adminAccessAdmin.json();
  assert(adminAccessAdmin.status === 200, "Admin successfully accesses /api/admin/courses");
  assert(Array.isArray(adminCoursesData.courses), "Admin receives array of courses");

  // 6. Student Dashboard & Courses API
  console.log("\n[5] Testing Student Dashboard & Course Fetching...");
  const coursesRes = await fetch(`${BASE_URL}/api/courses`, {
    headers: studentHeaders,
  });
  const coursesData = await coursesRes.json();
  assert(coursesRes.status === 200, "Courses list returns 200");
  assert(coursesData.courses.length > 0, "Student receives published courses");
  assert(coursesData.heroContinueCourse !== null, "Student receives continue learning hero data");

  // 7. Course Overview & Curriculum
  console.log("\n[6] Testing Course Overview by Slug...");
  const courseSlug = coursesData.courses[0].slug;
  const courseDetailRes = await fetch(`${BASE_URL}/api/courses/${courseSlug}`, {
    headers: studentHeaders,
  });
  const courseDetail = await courseDetailRes.json();
  assert(courseDetailRes.status === 200, "Course detail returns 200");
  assert(courseDetail.course.sections.length > 0, "Course has sections");
  const firstLecture = courseDetail.course.sections[0].lectures[0];
  assert(Boolean(firstLecture.id), "Section has lectures with IDs");

  // 8. Video Progress Saving & Resume
  console.log("\n[7] Testing Video Progress Persistence & Resume...");
  const progressRes = await fetch(`${BASE_URL}/api/progress`, {
    method: "POST",
    headers: studentHeaders,
    body: JSON.stringify({
      lectureId: firstLecture.id,
      currentPosition: 245,
      duration: 500,
      completed: false,
    }),
  });
  const progressData = await progressRes.json();
  assert(progressRes.status === 200, "Progress save returns 200");
  assert(progressData.progress.currentPosition === 245, "Saved position is 245 seconds");

  // Verify persistence
  const verifyCourseRes = await fetch(`${BASE_URL}/api/courses/${courseSlug}`, {
    headers: studentHeaders,
  });
  const verifyCourseData = await verifyCourseRes.json();
  const updatedLecture = verifyCourseData.course.sections[0].lectures.find(
    (l) => l.id === firstLecture.id
  );
  assert(
    updatedLecture.progress.currentPosition === 245,
    "Progress is persisted and returned on subsequent fetch"
  );

  // 9. Notes System
  console.log("\n[8] Testing Lecture Notes API...");
  const addNoteRes = await fetch(`${BASE_URL}/api/notes`, {
    method: "POST",
    headers: studentHeaders,
    body: JSON.stringify({
      courseId: courseDetail.course.id,
      lectureId: firstLecture.id,
      content: "Automated test note: remember to inspect open ports.",
      timestamp: 245,
    }),
  });
  const noteData = await addNoteRes.json();
  assert(addNoteRes.status === 200, "Add note returns 200");
  assert(noteData.note.content.includes("Automated test note"), "Note content saved correctly");
  assert(noteData.note.timestamp === 245, "Note timestamp saved correctly");

  // Delete Note
  const delNoteRes = await fetch(`${BASE_URL}/api/notes/${noteData.note.id}`, {
    method: "DELETE",
    headers: studentHeaders,
  });
  assert(delNoteRes.status === 200, "Note successfully deleted");

  // 10. Bookmarks System
  console.log("\n[9] Testing Bookmarks API...");
  const toggleBmRes = await fetch(`${BASE_URL}/api/bookmarks`, {
    method: "POST",
    headers: studentHeaders,
    body: JSON.stringify({
      courseId: courseDetail.course.id,
      lectureId: firstLecture.id,
    }),
  });
  const bmData = await toggleBmRes.json();
  assert(bmData.isBookmarked === true, "Toggle bookmark turns on");

  // Toggle again to remove
  const untoggleBmRes = await fetch(`${BASE_URL}/api/bookmarks`, {
    method: "POST",
    headers: studentHeaders,
    body: JSON.stringify({
      courseId: courseDetail.course.id,
      lectureId: firstLecture.id,
    }),
  });
  const unbmData = await untoggleBmRes.json();
  assert(unbmData.isBookmarked === false, "Toggle bookmark turns off");

  // 11. Admin Course Management (Create, Edit, Delete)
  console.log("\n[10] Testing Admin Course Lifecycle...");
  const createCourseRes = await fetch(`${BASE_URL}/api/admin/courses`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      title: "Automated Test Course 101",
      description: "Testing course creation and management.",
      category: "Test Category",
      status: "DRAFT",
    }),
  });
  const newCourseData = await createCourseRes.json();
  assert(createCourseRes.status === 200, "Admin create course returns 200");
  assert(newCourseData.course.title === "Automated Test Course 101", "Course title matches");
  const testCourseId = newCourseData.course.id;

  // 12. Admin Section Management
  console.log("\n[11] Testing Admin Section Management...");
  const createSecRes = await fetch(`${BASE_URL}/api/admin/sections`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      courseId: testCourseId,
      title: "Test Section Alpha",
      status: "PUBLISHED",
    }),
  });
  const newSecData = await createSecRes.json();
  assert(createSecRes.status === 200, "Admin create section returns 200");
  const testSectionId = newSecData.section.id;

  // 13. Admin Lecture Management (Google Drive + Direct URL)
  console.log("\n[12] Testing Admin Lecture Creation...");
  const createLecRes = await fetch(`${BASE_URL}/api/admin/lectures`, {
    method: "POST",
    headers: adminHeaders,
    body: JSON.stringify({
      sectionId: testSectionId,
      title: "Test Lecture with Google Drive",
      videoProvider: "google-drive",
      videoUrl: "https://drive.google.com/file/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs/view",
      duration: 360,
      status: "PUBLISHED",
    }),
  });
  const newLecData = await createLecRes.json();
  assert(createLecRes.status === 200, "Admin create lecture returns 200");
  const testLectureId = newLecData.lecture.id;

  // Edit Lecture
  const editLecRes = await fetch(`${BASE_URL}/api/admin/lectures/${testLectureId}`, {
    method: "PUT",
    headers: adminHeaders,
    body: JSON.stringify({
      title: "Test Lecture Renamed",
      duration: 420,
    }),
  });
  assert(editLecRes.status === 200, "Lecture update returns 200");

  // 14. Admin Cleanup (Delete created test course cascades to section and lecture)
  console.log("\n[13] Testing Cascade Deletion of Test Course...");
  const delCourseRes = await fetch(`${BASE_URL}/api/admin/courses/${testCourseId}`, {
    method: "DELETE",
    headers: adminHeaders,
  });
  assert(delCourseRes.status === 200, "Admin delete course returns 200");

  // 15. Admin Stats
  console.log("\n[14] Testing Admin Stats API...");
  const statsRes = await fetch(`${BASE_URL}/api/admin/stats`, {
    headers: adminHeaders,
  });
  const statsData = await statsRes.json();
  assert(statsRes.status === 200, "Stats API returns 200");
  assert(typeof statsData.totalCourses === "number", "Stats contains totalCourses number");
  assert(typeof statsData.totalLectures === "number", "Stats contains totalLectures number");

  // 16. Admin Progress Tracking
  console.log("\n[15] Testing Admin Progress Monitoring API...");
  const progressReportRes = await fetch(`${BASE_URL}/api/admin/progress`, {
    headers: adminHeaders,
  });
  const progressReportData = await progressReportRes.json();
  assert(progressReportRes.status === 200, "Admin progress report returns 200");
  assert(Array.isArray(progressReportData.reports), "Reports array returned");

  // 17. Logout API
  console.log("\n[16] Testing Logout...");
  const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: "POST",
    headers: studentHeaders,
  });
  assert(logoutRes.status === 200, "Logout returns 200");

  console.log("\n==========================================");
  console.log(`TOTAL TESTS: ${passed + failed}`);
  console.log(`PASSED: ${passed}`);
  console.log(`FAILED: ${failed}`);
  console.log("==========================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
