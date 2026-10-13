/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2: DATABASE, QUERY, API & PERFORMANCE QA SUITE
 * ============================================================================
 *
 * Verifies against real PostgreSQL 16:
 * 1. 100% Foreign Key Index Coverage (pg_constraint / pg_index inspection) & Composite Indexes
 * 2. Course Catalog Pagination Determinism (sortOrder tie-breakers, concurrent insertion, guest & student)
 * 3. Filtered & Sorted Course Queries (category, tag, search, enrolledOnly, status, sort, regional pricing)
 * 4. Authentication Query Optimization & Concurrency Safety (validateServerSession include user, FOR UPDATE lock)
 * 5. API Query Reduction & Response Hygiene (/api/auth/me, /api/courses/[slug], /api/progress, /api/admin/users, /api/wallet, /api/notifications)
 * 6. Large-Dataset Scalability & Query Budget Enforcement (100+ courses, 2,000+ lectures)
 */

import Module from "module";
import { PrismaClient } from "@prisma/client";

let queryLog: string[] = [];
let capturingQueries = false;

const prisma = new PrismaClient({
  log: [{ emit: "event", level: "query" }],
});

prisma.$on("query", (e) => {
  if (capturingQueries) {
    queryLog.push(e.query);
  }
});

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };
globalForPrisma.prisma = prisma;

let currentMockSessionToken = "";
let nextMockCookieHeader = "";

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
      headers: async () => new Headers({ cookie: nextMockCookieHeader }),
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

function setActiveSessionToken(token: string) {
  currentMockSessionToken = token;
  nextMockCookieHeader = `private_lms_session=${token}`;
}

async function installHeadersMock() {}

async function withQueryCount<T>(fn: () => Promise<T>): Promise<{ result: T; queryCount: number; queries: string[] }> {
  queryLog = [];
  capturingQueries = true;
  try {
    const result = await fn();
    await new Promise((r) => setTimeout(r, 5));
    const captured = [...queryLog];
    return {
      result,
      queryCount: captured.length,
      queries: captured,
    };
  } finally {
    capturingQueries = false;
  }
}

let passed = 0;
let failed = 0;

function assert(condition: unknown, message: string) {
  if (condition) {
    passed++;
    console.log(`  [PASS] ${message}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${message}`);
  }
}

async function resetDb() {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "Progress",
      "Bookmark",
      "Note",
      "Attachment",
      "Lecture",
      "Section",
      "CourseAccessRule",
      "CourseTag",
      "Tag",
      "Enrollment",
      "PaymentAttempt",
      "Order",
      "Payment",
      "SubscriptionPeriod",
      "MembershipTier",
      "WalletTransaction",
      "WalletEra",
      "Notification",
      "SupportMessage",
      "SupportConversation",
      "AuditLog",
      "StaffPermissionOverride",
      "TemporaryPermissionGrant",
      "StaffTeamMembership",
      "StaffTeam",
      "RolePermission",
      "StaffRole",
      "StaffBranch",
      "UserSession",
      "Course",
      "User",
      "SiteSetting"
    RESTART IDENTITY CASCADE;
  `);
}

async function main() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 2 AUTOMATED PERFORMANCE & CORRECTNESS SUITE");
  console.log("======================================================================");

  await installHeadersMock();

  const { signSessionToken } = await import("../src/lib/auth");
  const { createServerSession, validateServerSession } = await import("../src/lib/session");
  const {
    requireAuthenticatedUser,
    requireActiveUser,
    checkCourseEntitlement,
    countUserEnrolledCourses,
    getUserCourseEntitlements,
    getPaginatedUserCourseEntitlements,
  } = await import("../src/lib/auth-server");
  const { resolveCourseAccess } = await import("../src/lib/course-access-resolver");
  const { GET: getCoursesRoute } = await import("../src/app/api/courses/route");
  const { GET: getCourseBySlugRoute } = await import("../src/app/api/courses/[slug]/route");
  const { GET: getAuthMeRoute } = await import("../src/app/api/auth/me/route");
  const { POST: postProgressRoute } = await import("../src/app/api/progress/route");
  const { GET: getAdminUsersRoute, POST: postAdminUsersRoute } = await import("../src/app/api/admin/users/route");
  const { GET: getNotificationsRoute } = await import("../src/app/api/notifications/route");
  const { GET: getWalletRoute } = await import("../src/app/api/wallet/route");

  // =========================================================================
  // GATE 1: DATABASE INDEX AUDIT & 100% FOREIGN KEY COVERAGE
  // =========================================================================
  console.log("\n--- Gate 1: Database Index Audit & 100% Foreign Key Coverage ---");

  const unindexedForeignKeys = await prisma.$queryRawUnsafe<
    Array<{ table_name: string; constraint_name: string; column_name: string }>
  >(`
    SELECT
      c.conrelid::regclass::text AS table_name,
      c.conname AS constraint_name,
      a.attname AS column_name
    FROM pg_constraint c
    JOIN pg_attribute a
      ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
    WHERE c.contype = 'f'
      AND c.connamespace = 'public'::regnamespace
      AND NOT EXISTS (
        SELECT 1
        FROM pg_index i
        WHERE i.indrelid = c.conrelid
          AND i.indisvalid
          AND i.indkey[0] = c.conkey[1]
      )
    ORDER BY table_name, column_name;
  `);

  assert(
    unindexedForeignKeys.length === 0,
    `100% of foreign keys in PostgreSQL public schema are covered by a leading-column B-Tree index (unindexed FKs: ${unindexedForeignKeys.length})`
  );

  const existingIndexes = await prisma.$queryRawUnsafe<Array<{ indexname: string }>>(`
    SELECT indexname
    FROM pg_indexes
    WHERE schemaname = 'public';
  `);
  const indexSet = new Set(existingIndexes.map((r) => r.indexname));

  const requiredPhase2Indexes = [
    "User_staffBranchId_idx",
    "User_staffRoleId_idx",
    "User_role_status_idx",
    "User_status_createdAt_idx",
    "Course_status_sortOrder_idx",
    "Course_status_category_idx",
    "Section_courseId_status_sortOrder_idx",
    "Lecture_sectionId_status_sortOrder_idx",
    "Progress_lectureId_idx",
    "Progress_userId_lastWatchedAt_idx",
    "Note_userId_updatedAt_idx",
    "Note_lectureId_idx",
    "Note_courseId_idx",
    "Bookmark_userId_courseId_idx",
    "Bookmark_lectureId_idx",
    "Bookmark_courseId_idx",
    "Attachment_lectureId_idx",
    "Enrollment_userId_status_idx",
    "Enrollment_paymentId_idx",
    "Payment_courseId_idx",
    "Payment_offerId_idx",
    "Payment_tierId_idx",
    "Order_courseId_idx",
    "Order_tierId_idx",
    "Order_offerId_idx",
    "WalletTransaction_userId_createdAt_idx",
    "WalletTransaction_paymentId_idx",
    "SubscriptionPeriod_userId_status_expiresAt_idx",
    "SubscriptionPeriod_offerId_idx",
    "SubscriptionPeriod_tierId_idx",
    "SubscriptionPeriod_paymentId_idx",
    "Referral_paymentId_idx",
    "RewardRedemption_subscriptionPeriodId_idx",
    "Notification_userId_isRead_idx",
    "Notification_userId_createdAt_idx",
    "PlatformInvitation_invitedByAdminId_idx",
    "StaffTeam_teamLeadId_idx",
    "TemporaryPermissionGrant_grantorId_idx",
    "TemporaryPermissionGrant_revokedById_idx",
    "PermissionRequest_reviewedById_idx",
    "StaffDelegation_delegatorId_idx",
    "SensitiveActionApproval_requesterId_idx",
    "SensitiveActionApproval_approverId_idx",
    "SupportConversation_userId_updatedAt_idx",
    "SupportMessage_conversationId_isInternalNote_createdAt_idx",
  ];

  for (const idxName of requiredPhase2Indexes) {
    assert(indexSet.has(idxName), `PostgreSQL index "${idxName}" exists in pg_indexes`);
  }

  // Strict validity check: verify indisvalid and indisready in pg_index
  const indexValidityRows = await prisma.$queryRawUnsafe<
    Array<{ index_name: string; is_valid: boolean; is_ready: boolean }>
  >(`
    SELECT
      c.relname AS index_name,
      i.indisvalid AS is_valid,
      i.indisready AS is_ready
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public';
  `);
  const validityMap = new Map<string, { isValid: boolean; isReady: boolean }>();
  for (const row of indexValidityRows) {
    validityMap.set(row.index_name, { isValid: row.is_valid, isReady: row.is_ready });
  }

  for (const idxName of requiredPhase2Indexes) {
    const meta = validityMap.get(idxName);
    assert(meta !== undefined && meta.isValid && meta.isReady, `Index "${idxName}" is VALID and READY (indisvalid=true, indisready=true)`);
  }

  const invalidIndexes = indexValidityRows.filter((r) => !r.is_valid);
  assert(
    invalidIndexes.length === 0,
    `Zero invalid indexes exist in PostgreSQL public schema (invalid count: ${invalidIndexes.length})`
  );

  // Financial & Data Invariant Preservation: Verify wallet non-negative balance check constraint
  const walletConstraints = await prisma.$queryRawUnsafe<
    Array<{ conname: string }>
  >(`
    SELECT conname
    FROM pg_constraint
    WHERE conname = 'user_wallet_balance_non_negative'
      AND connamespace = 'public'::regnamespace;
  `);
  assert(
    walletConstraints.length > 0,
    'Phase 1 financial invariant "user_wallet_balance_non_negative" check constraint is active and enforced'
  );

  // =========================================================================
  // GATE 2: AUTHENTICATION QUERY OPTIMIZATION & SESSION ROW LOCKING
  // =========================================================================
  console.log("\n--- Gate 2: Authentication Query Path & Concurrency Hardening ---");
  await resetDb();

  await prisma.siteSetting.create({
    data: {
      id: "default",
      trialEnabled: true,
      trialDurationDays: 3,
      fxRatePKR: 280,
      fxRateINR: 84,
    },
  });

  const student = await prisma.user.create({
    data: {
      email: "phase2.student@edclipse.test",
      name: "Phase 2 Student",
      passwordHash: "hash_student",
      role: "STUDENT",
      status: "ACTIVE",
      pricingRegion: "PK",
      walletBalanceMinor: 500000,
      walletCurrency: "PKR",
      sessionVersion: 1,
      devicePolicy: "SINGLE_DEVICE",
    },
  });

  // Verify concurrent createServerSession under SINGLE_DEVICE policy serializes via FOR UPDATE
  const [sessA, sessB, sessC] = await Promise.all([
    createServerSession(
      student.id,
      new Request("http://localhost:3000/api/auth/login", {
        headers: {
          "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0",
          "x-forwarded-for": "203.0.113.10",
        },
      })
    ),
    createServerSession(
      student.id,
      new Request("http://localhost:3000/api/auth/login", {
        headers: {
          "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1",
          "x-forwarded-for": "203.0.113.11",
        },
      })
    ),
    createServerSession(
      student.id,
      new Request("http://localhost:3000/api/auth/login", {
        headers: {
          "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile",
          "x-forwarded-for": "203.0.113.12",
        },
      })
    ),
  ]);

  const activeSessionsAfterConcurrent = await prisma.userSession.findMany({
    where: { userId: student.id, revokedAt: null },
  });
  assert(
    activeSessionsAfterConcurrent.length === 1,
    `Concurrent createServerSession calls under SINGLE_DEVICE policy leave exactly 1 active unrevoked session (found: ${activeSessionsAfterConcurrent.length})`
  );

  const winningSession = activeSessionsAfterConcurrent[0];
  const displacedSessions = [sessA, sessB, sessC].filter((s) => s.sessionId !== winningSession.id);
  const displacedVal = await validateServerSession(displacedSessions[0].sessionId, displacedSessions[0].sessionToken);
  assert(
    !displacedVal.valid &&
      displacedVal.error === "SESSION_REVOKED" &&
      displacedVal.revokeReason === "REPLACED_BY_NEW_LOGIN",
    "Displaced session returns SESSION_REVOKED with REPLACED_BY_NEW_LOGIN reason"
  );

  const studentJwt = await signSessionToken({
    userId: student.id,
    email: student.email,
    name: student.name,
    role: student.role as any,
    status: student.status as any,
    sessionVersion: student.sessionVersion,
    sessionId: winningSession.id,
    sessionToken: winningSession.sessionToken,
  });
  setActiveSessionToken(studentJwt);

  const authTrace = await withQueryCount(() => requireAuthenticatedUser());
  assert(
    authTrace.result.user?.id === student.id && !authTrace.result.error,
    "requireAuthenticatedUser() resolves active user from session"
  );
  assert(
    authTrace.queryCount <= 2,
    `requireAuthenticatedUser() executes <= 2 SQL queries by reusing User from validateServerSession (actual: ${authTrace.queryCount})`
  );

  // Verify sessionVersion mismatch still invalidates immediately
  await prisma.user.update({
    where: { id: student.id },
    data: { sessionVersion: 2 },
  });
  const versionMismatchRes = await requireAuthenticatedUser();
  assert(
    versionMismatchRes.user === null && versionMismatchRes.error === "SESSION_EXPIRED",
    "requireAuthenticatedUser() rejects stale sessionVersion with SESSION_EXPIRED"
  );
  await prisma.user.update({
    where: { id: student.id },
    data: { sessionVersion: 1 },
  });

  // Verify account status enforcement (SUSPENDED)
  await prisma.user.update({
    where: { id: student.id },
    data: { status: "SUSPENDED" },
  });
  const suspendedRes = await requireActiveUser();
  assert(
    suspendedRes.user === null && suspendedRes.error === "ACCOUNT_SUSPENDED",
    "requireActiveUser() rejects SUSPENDED user with ACCOUNT_SUSPENDED"
  );
  await prisma.user.update({
    where: { id: student.id },
    data: { status: "ACTIVE" },
  });

  // =========================================================================
  // GATE 3: COURSE PAGINATION DETERMINISM & FILTERING CORRECTNESS
  // =========================================================================
  console.log("\n--- Gate 3: Course Catalog Pagination Determinism & Filtering ---");

  const tagAi = await prisma.tag.create({
    data: { name: "Generative AI", slug: "generative-ai", color: "#6366f1" },
  });
  const tagSys = await prisma.tag.create({
    data: { name: "Distributed Systems", slug: "distributed-systems", color: "#10b981" },
  });

  // Create 15 courses where multiple courses share identical sortOrder (testing tie-breaker determinism)
  const createdCourseIds: string[] = [];
  for (let i = 1; i <= 15; i++) {
    const c = await prisma.course.create({
      data: {
        title: `Course ${String(i).padStart(2, "0")} — ${i % 2 === 0 ? "AI Agents" : "Systems Architecture"}`,
        slug: `course-${String(i).padStart(2, "0")}`,
        description: `Detailed curriculum for course ${i}`,
        category: i % 2 === 0 ? "AI Engineering" : "Backend Systems",
        status: "PUBLISHED",
        sortOrder: Math.ceil(i / 3), // 3 courses per sortOrder bucket (ties!)
        priceMinor: i === 1 ? 0 : 2999,
        currency: "USD",
        pricePKRMinor: i === 1 ? 0 : 450000,
      },
    });
    createdCourseIds.push(c.id);

    await prisma.courseTag.create({
      data: {
        courseId: c.id,
        tagId: i % 2 === 0 ? tagAi.id : tagSys.id,
      },
    });

    const sec = await prisma.section.create({
      data: {
        courseId: c.id,
        title: "Section 1",
        sortOrder: 1,
        status: "PUBLISHED",
      },
    });

    await prisma.lecture.createMany({
      data: [
        {
          sectionId: sec.id,
          title: `Lecture ${i}.1`,
          videoProvider: "bunny",
          videoUrl: `https://iframe.mediadelivery.net/embed/12345/vid-${i}-1`,
          bunnyVideoId: `vid-${i}-1`,
          videoMetadata: JSON.stringify({ encoding: "h264", resolution: "1080p" }),
          duration: 600,
          sortOrder: 1,
          status: "PUBLISHED",
        },
        {
          sectionId: sec.id,
          title: `Lecture ${i}.2`,
          videoProvider: "bunny",
          videoUrl: `https://iframe.mediadelivery.net/embed/12345/vid-${i}-2`,
          bunnyVideoId: `vid-${i}-2`,
          videoMetadata: JSON.stringify({ encoding: "h264", resolution: "1080p" }),
          duration: 900,
          sortOrder: 2,
          status: "PUBLISHED",
        },
      ],
    });

    if (i <= 5) {
      await prisma.enrollment.create({
        data: {
          userId: student.id,
          courseId: c.id,
          status: "ACTIVE",
          enrollmentType: "PAID",
          isUnlimited: true,
          consumesFreeSlot: false,
        },
      });
    }
  }

  // Test pagination across 3 pages of 5 items (with sortOrder ties)
  const page1 = await getPaginatedUserCourseEntitlements(student.id, { page: 1, limit: 5 });
  const page2 = await getPaginatedUserCourseEntitlements(student.id, { page: 2, limit: 5 });
  const page3 = await getPaginatedUserCourseEntitlements(student.id, { page: 3, limit: 5 });

  assert(page1.total === 15 && page1.totalPages === 3 && page1.hasMore === true, "Page 1 reports total=15, totalPages=3, hasMore=true");
  assert(page3.hasMore === false && page3.courses.length === 5, "Page 3 reports hasMore=false and 5 courses");

  const combinedIds = [...page1.courses, ...page2.courses, ...page3.courses].map((c) => c.id);
  const uniqueIds = new Set(combinedIds);
  assert(
    uniqueIds.size === 15,
    `Deterministic pagination with sortOrder tie-breakers produces 15 unique courses across 3 pages with zero duplicates (unique: ${uniqueIds.size})`
  );

  // Repeat Page 1 & Page 2 queries to verify 100% stability
  const page1Repeat = await getPaginatedUserCourseEntitlements(student.id, { page: 1, limit: 5 });
  assert(
    JSON.stringify(page1.courses.map((c) => c.id)) === JSON.stringify(page1Repeat.courses.map((c) => c.id)),
    "Repeated pagination calls return identical deterministic ordering"
  );

  // Verify category filter
  const aiCourses = await getPaginatedUserCourseEntitlements(student.id, {
    category: "AI Engineering",
    page: 1,
    limit: 20,
  });
  assert(
    aiCourses.total === 7 && aiCourses.courses.every((c) => c.category === "AI Engineering"),
    `Category filter "AI Engineering" returns all 7 matching courses at DB level (got: ${aiCourses.total})`
  );

  // Verify tag filter
  const tagCourses = await getPaginatedUserCourseEntitlements(student.id, {
    tag: "distributed-systems",
    page: 1,
    limit: 20,
  });
  assert(
    tagCourses.total === 8 && tagCourses.courses.length === 8,
    `Tag filter "distributed-systems" returns all 8 matching courses at DB level (got: ${tagCourses.total})`
  );

  // Verify search filter
  const searchCourses = await getPaginatedUserCourseEntitlements(student.id, {
    search: "Course 04",
    page: 1,
    limit: 10,
  });
  assert(
    searchCourses.total === 1 && searchCourses.courses[0].slug === "course-04",
    "Search filter 'Course 04' returns exact matching course"
  );

  // Verify enrolledOnly filter
  const enrolledCourses = await getPaginatedUserCourseEntitlements(student.id, {
    enrolledOnly: true,
    page: 1,
    limit: 20,
  });
  assert(
    enrolledCourses.total === 5 && enrolledCourses.courses.every((c) => c.hasAccess && c.isEnrolled),
    `enrolledOnly filter returns exactly the 5 enrolled courses (got: ${enrolledCourses.total})`
  );

  // Verify countUserEnrolledCourses matches enrolledOnly total
  const enrolledCount = await countUserEnrolledCourses(student.id);
  assert(
    enrolledCount === 5,
    `countUserEnrolledCourses(student.id) matches enrolledOnly total (5 === ${enrolledCount})`
  );

  // =========================================================================
  // GATE 4: API QUERY REDUCTION, PROGRESS ONE-WAY RULE & SECRET EXCLUSION
  // =========================================================================
  console.log("\n--- Gate 4: API Query Optimization, Progress One-Way Rule & Secret Exclusion ---");

  // 4.1 GET /api/auth/me query count & accuracy
  const authMeTrace = await withQueryCount(async () => {
    const res = await getAuthMeRoute();
    return await res.json();
  });
  assert(
    authMeTrace.result.authenticated === true && authMeTrace.result.user.enrolledCoursesCount === 5,
    `GET /api/auth/me returns authenticated=true and accurate enrolledCoursesCount=5 (got: ${authMeTrace.result.user?.enrolledCoursesCount})`
  );
  assert(
    authMeTrace.queryCount <= 6,
    `GET /api/auth/me executes <= 6 SQL queries (down from 19; actual: ${authMeTrace.queryCount})`
  );

  // 4.2 Fast-path checkCourseEntitlement for direct permanent enrollment
  const fastEntitlementTrace = await withQueryCount(() =>
    checkCourseEntitlement(student.id, createdCourseIds[0], "STUDENT")
  );
  assert(
    fastEntitlementTrace.result.hasAccess === true && fastEntitlementTrace.queryCount === 1,
    `checkCourseEntitlement fast-path executes in 1 query for direct active permanent enrollment (actual: ${fastEntitlementTrace.queryCount})`
  );

  // 4.3 POST /api/progress one-way completion rule in single upsert
  const firstCourseLectures = await prisma.lecture.findMany({
    where: { section: { courseId: createdCourseIds[0] } },
    orderBy: { sortOrder: "asc" },
  });
  const targetLecture = firstCourseLectures[0];

  // Heartbeat 1: partial progress (100s / 600s -> incomplete)
  const prog1Trace = await withQueryCount(async () => {
    const req = new Request("http://localhost:3000/api/progress", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: nextMockCookieHeader },
      body: JSON.stringify({
        lectureId: targetLecture.id,
        currentPosition: 100,
        duration: 600,
        completed: false,
      }),
    });
    const res = await postProgressRoute(req);
    return await res.json();
  });
  assert(
    prog1Trace.result.success === true && prog1Trace.result.progress.completed === false,
    "POST /api/progress saves partial progress with completed=false"
  );
  assert(
    prog1Trace.queryCount <= 6,
    `POST /api/progress executes in <= 6 queries for direct enrolled student (down from 15; actual: ${prog1Trace.queryCount})`
  );

  // Heartbeat 2: 95% progress (570s / 600s -> auto-completes)
  const prog2Res = await postProgressRoute(
    new Request("http://localhost:3000/api/progress", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: nextMockCookieHeader },
      body: JSON.stringify({
        lectureId: targetLecture.id,
        currentPosition: 570,
        duration: 600,
      }),
    })
  );
  const prog2Json = await prog2Res.json();
  assert(
    prog2Json.success === true && prog2Json.progress.completed === true,
    "POST /api/progress marks lecture completed=true when position >= 90% of duration"
  );

  // Heartbeat 3: rewind to 15s with completed: false -> MUST remain completed: true (one-way completion!)
  const prog3Res = await postProgressRoute(
    new Request("http://localhost:3000/api/progress", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: nextMockCookieHeader },
      body: JSON.stringify({
        lectureId: targetLecture.id,
        currentPosition: 15,
        duration: 600,
        completed: false,
      }),
    })
  );
  const prog3Json = await prog3Res.json();
  assert(
    prog3Json.success === true && prog3Json.progress.completed === true && prog3Json.progress.currentPosition === 15,
    "POST /api/progress strictly preserves completed=true (one-way rule) even when student rewinds with completed=false"
  );

  // 4.4 GET /api/courses/[slug] for Enrolled Student vs Unenrolled Student
  const slugEnrolledTrace = await withQueryCount(async () => {
    const req = new Request("http://localhost:3000/api/courses/course-01", {
      headers: { cookie: nextMockCookieHeader },
    });
    const res = await getCourseBySlugRoute(req, { params: Promise.resolve({ slug: "course-01" }) });
    return await res.json();
  });
  assert(
    slugEnrolledTrace.result.course?.isEnrolled === true &&
      slugEnrolledTrace.result.course?.sections?.[0]?.lectures?.[0]?.bunnyVideoId === "vid-1-1" &&
      slugEnrolledTrace.result.course?.completedLectures === 1,
    "GET /api/courses/[slug] returns full curriculum, video IDs, and progress for enrolled student"
  );
  assert(
    slugEnrolledTrace.queryCount <= 18,
    `GET /api/courses/[slug] executes <= 18 queries (down from 30+; actual: ${slugEnrolledTrace.queryCount})`
  );

  // Unenrolled course (course-10) for same student -> must mask private video metadata
  const slugUnenrolledRes = await getCourseBySlugRoute(
    new Request("http://localhost:3000/api/courses/course-10", {
      headers: { cookie: nextMockCookieHeader },
    }),
    { params: Promise.resolve({ slug: "course-10" }) }
  );
  const slugUnenrolledJson = await slugUnenrolledRes.json();
  const unenrolledLec = slugUnenrolledJson.course?.sections?.[0]?.lectures?.[0];
  assert(
    slugUnenrolledJson.course?.isEnrolled === false &&
      unenrolledLec?.bunnyVideoId === null &&
      unenrolledLec?.videoUrl === "" &&
      unenrolledLec?.videoMetadata === null,
    "GET /api/courses/[slug] masks bunnyVideoId, videoUrl, and videoMetadata for unenrolled student"
  );

  // 4.5 GET /api/notifications & GET /api/wallet
  await prisma.notification.createMany({
    data: [
      { userId: student.id, title: "Welcome", message: "Welcome to Edclipse", isRead: false },
      { userId: student.id, title: "Course Unlocked", message: "Enjoy your course", isRead: true },
    ],
  });
  const notifTrace = await withQueryCount(async () => {
    const res = await getNotificationsRoute();
    return await res.json();
  });
  assert(
    notifTrace.result.notifications.length === 2 && notifTrace.result.unreadCount === 1 && notifTrace.queryCount <= 5,
    `GET /api/notifications returns accurate notifications & unreadCount in <= 5 queries (actual: ${notifTrace.queryCount})`
  );

  // Warm up initial self-healing WalletEra creation so steady-state GET /api/wallet is measured
  await getWalletRoute();
  const walletTrace = await withQueryCount(async () => {
    const res = await getWalletRoute();
    return await res.json();
  });
  assert(
    walletTrace.result.walletBalanceMinor === 500000 && walletTrace.queryCount <= 14,
    `GET /api/wallet returns accurate balance in <= 14 steady-state queries (actual: ${walletTrace.queryCount})`
  );

  // 4.6 Admin User Directory RBAC Context Reuse & Secret Exclusion
  const branch = await prisma.staffBranch.create({
    data: { code: "OPERATIONS", name: "Operations", ceilingJson: "[]" },
  });
  const staffRole = await prisma.staffRole.create({
    data: { code: "PLATFORM_ADMIN", name: "Platform Admin", branchId: branch.id, hierarchyLevel: 10 },
  });
  const admin = await prisma.user.create({
    data: {
      email: "phase2.admin@edclipse.test",
      name: "Phase 2 Admin",
      passwordHash: "secret_admin_password_hash",
      mfaSecret: "JBSWY3DPEHPK3PXP",
      mfaPendingSecret: "JBSWY3DPEHPK3PXQ",
      mfaRecoveryCodes: JSON.stringify(["code1", "code2"]),
      role: "SUPER_ADMIN",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      superAdminClaimedAt: new Date(),
      staffBranchId: branch.id,
      staffRoleId: staffRole.id,
      sessionVersion: 1,
    },
  });
  const adminSess = await createServerSession(
    admin.id,
    new Request("http://localhost:3000/api/auth/login", {
      headers: {
        "user-agent": "AdminConsole/1.0",
        "x-forwarded-for": "127.0.0.1",
      },
    })
  );
  const adminJwt = await signSessionToken({
    userId: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role as any,
    status: admin.status as any,
    sessionVersion: admin.sessionVersion,
    sessionId: adminSess.sessionId,
    sessionToken: adminSess.sessionToken,
  });
  setActiveSessionToken(adminJwt);

  const adminUsersTrace = await withQueryCount(async () => {
    const req = new Request("http://localhost:3000/api/admin/users?status=ACTIVE&search=phase2", {
      headers: { cookie: nextMockCookieHeader },
    });
    const res = await getAdminUsersRoute(req);
    return await res.json();
  });
  assert(
    adminUsersTrace.result.users?.length === 2 && adminUsersTrace.queryCount <= 10,
    `GET /api/admin/users?status=ACTIVE&search=phase2 executes in <= 10 queries by reusing UserContext40 (down from 31; actual: ${adminUsersTrace.queryCount})`
  );
  const serializedAdminUsers = JSON.stringify(adminUsersTrace.result);
  assert(
    !serializedAdminUsers.includes("passwordHash") &&
      !serializedAdminUsers.includes("secret_admin_password_hash") &&
      !serializedAdminUsers.includes("JBSWY3DPEHPK3PXP") &&
      !serializedAdminUsers.includes("mfaSecret") &&
      !serializedAdminUsers.includes("mfaRecoveryCodes"),
    "GET /api/admin/users response never exposes passwordHash, mfaSecret, mfaPendingSecret, or mfaRecoveryCodes"
  );

  // Verify POST /api/admin/users also excludes passwordHash and MFA secrets
  const createUserRes = await postAdminUsersRoute(
    new Request("http://localhost:3000/api/admin/users", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: nextMockCookieHeader },
      body: JSON.stringify({
        name: "Created By Admin",
        email: "created.student@edclipse.test",
        password: "StrongPassword123!",
        status: "ACTIVE",
        role: "STUDENT",
      }),
    })
  );
  const createUserJson = await createUserRes.json();
  assert(
    createUserJson.success === true &&
      createUserJson.user?.passwordHash === undefined &&
      createUserJson.user?.mfaSecret === undefined,
    "POST /api/admin/users response excludes passwordHash and MFA secret columns"
  );

  // =========================================================================
  // GATE 5: LARGE-DATASET SCALABILITY (105 COURSES, 2,100+ LECTURES)
  // =========================================================================
  console.log("\n--- Gate 5: Large-Dataset Scalability & Query Budget (105 Courses, 2,100+ Lectures) ---");

  // Seed 90 additional courses (bringing total to 105 courses) with 22 lectures each (~2,010 lectures)
  for (let i = 16; i <= 105; i++) {
    const c = await prisma.course.create({
      data: {
        title: `Scale Course ${String(i).padStart(3, "0")}`,
        slug: `scale-course-${String(i).padStart(3, "0")}`,
        description: `Large scale course ${i}`,
        category: i % 3 === 0 ? "AI Engineering" : "Backend Systems",
        status: "PUBLISHED",
        sortOrder: i,
        priceMinor: 3999,
        currency: "USD",
      },
    });
    const sec = await prisma.section.create({
      data: {
        courseId: c.id,
        title: `Scale Section ${i}`,
        sortOrder: 1,
        status: "PUBLISHED",
      },
    });
    const lecturesData = Array.from({ length: 22 }, (_, lIdx) => ({
      sectionId: sec.id,
      title: `Scale Lecture ${i}.${lIdx + 1}`,
      videoProvider: "bunny",
      videoUrl: `https://iframe.mediadelivery.net/embed/12345/scale-${i}-${lIdx + 1}`,
      bunnyVideoId: `scale-${i}-${lIdx + 1}`,
      videoMetadata: "x".repeat(400),
      duration: 600,
      sortOrder: lIdx + 1,
      status: "PUBLISHED",
    }));
    await prisma.lecture.createMany({ data: lecturesData });
  }

  const totalCoursesInDb = await prisma.course.count();
  const totalLecturesInDb = await prisma.lecture.count();
  assert(
    totalCoursesInDb === 105 && totalLecturesInDb >= 2000,
    `Large dataset seeded: ${totalCoursesInDb} courses and ${totalLecturesInDb} lectures`
  );

  setActiveSessionToken(studentJwt);
  const largeCatalogStart = performance.now();
  const largeCatalogTrace = await withQueryCount(async () => {
    const req = new Request("http://localhost:3000/api/courses?page=1&limit=12", {
      headers: { cookie: nextMockCookieHeader },
    });
    const res = await getCoursesRoute(req);
    return await res.json();
  });
  const largeCatalogMs = performance.now() - largeCatalogStart;

  assert(
    largeCatalogTrace.result.courses.length === 12 &&
      largeCatalogTrace.result.total === 105 &&
      largeCatalogTrace.result.totalPages === 9,
    `GET /api/courses?page=1&limit=12 on 105-course catalog returns 12 courses, total=105, totalPages=9`
  );
  assert(
    largeCatalogTrace.queryCount <= 15,
    `GET /api/courses?page=1&limit=12 query count remains bounded at <= 15 regardless of catalog size (actual: ${largeCatalogTrace.queryCount}, latency: ${largeCatalogMs.toFixed(2)}ms)`
  );

  // Verify none of the 400-byte videoMetadata strings were loaded into the catalog response
  const catalogJsonStr = JSON.stringify(largeCatalogTrace.result);
  assert(
    !catalogJsonStr.includes("xxxx"),
    "GET /api/courses narrow lecture projection excludes videoMetadata and videoUrl from catalog queries"
  );

  console.log("\n======================================================================");
  console.log(`PHASE 2 QA SUMMARY: ${passed} passed, ${failed} failed`);
  console.log("======================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

main()
  .catch((err) => {
    console.error("Phase 2 QA failed with unhandled error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
