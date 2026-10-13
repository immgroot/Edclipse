/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2: EMPIRICAL PERFORMANCE BENCHMARK HARNESS
 * ============================================================================
 *
 * Measures exact SQL query counts, SQL execution durations, wall-clock latency,
 * JSON response payload sizes, heap memory deltas, and PostgreSQL 16
 * EXPLAIN (ANALYZE, BUFFERS) execution plans across all 10 major subsystems
 * for both Small and Large synthetic datasets.
 */

import Module from "module";
import crypto from "crypto";
import fs from "fs";
import os from "os";
import path from "path";
import { performance } from "perf_hooks";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";

// Load local environment files if not already populated
for (const envFile of [".env.local", ".env"]) {
  const envPath = path.resolve(__dirname, "..", envFile);
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, "utf-8").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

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
      headers: async () => new Headers(),
    };
  }
  return originalLoad.apply(this, [request, parent, isMain]);
};

function setActiveSessionToken(token: string | null) {
  currentMockSessionToken = token || "";
}

// Instrument global PrismaClient before importing app modules
interface CapturedQuery {
  query: string;
  durationMs: number;
}

let queryLog: CapturedQuery[] = [];
let capturingQueries = false;

const instrumentedPrisma = new PrismaClient({
  log: [
    { emit: "event", level: "query" },
    { emit: "stdout", level: "error" },
  ],
});

instrumentedPrisma.$on("query", (e: any) => {
  if (capturingQueries) {
    queryLog.push({
      query: e.query,
      durationMs: Number(e.duration || 0),
    });
  }
});

(globalThis as any).prisma = instrumentedPrisma;

interface SubsystemMetric {
  subsystem: string;
  operation: string;
  queryCount: number;
  sqlDurationMs: number;
  wallTimeMs: number;
  payloadBytes: number;
  heapDeltaKB: number;
  sampleQueries: string[];
}

async function measureOperation<T>(
  subsystem: string,
  operation: string,
  fn: () => Promise<T>,
  extractPayload?: (res: T) => any
): Promise<SubsystemMetric> {
  // 1 warm-up execution
  capturingQueries = false;
  await fn();

  const wallTimes: number[] = [];
  const sqlTimes: number[] = [];
  let lastQueries: CapturedQuery[] = [];
  let payloadBytes = 0;
  let heapDeltaKB = 0;

  // 3 measured runs; take median wall time and exact query count
  for (let i = 0; i < 3; i++) {
    if (global.gc) {
      global.gc();
    }
    const memBefore = process.memoryUsage().heapUsed;
    queryLog = [];
    capturingQueries = true;
    const t0 = performance.now();
    const res = await fn();
    const t1 = performance.now();
    capturingQueries = false;
    const memAfter = process.memoryUsage().heapUsed;

    wallTimes.push(Number((t1 - t0).toFixed(2)));
    const sqlSum = queryLog.reduce((acc, q) => acc + q.durationMs, 0);
    sqlTimes.push(Number(sqlSum.toFixed(2)));
    lastQueries = [...queryLog];

    if (i === 0) {
      heapDeltaKB = Math.max(0, Math.round((memAfter - memBefore) / 1024));
      if (extractPayload) {
        const extracted = await extractPayload(res);
        payloadBytes = Buffer.byteLength(JSON.stringify(extracted), "utf8");
      } else if (res !== undefined) {
        payloadBytes = Buffer.byteLength(JSON.stringify(res), "utf8");
      }
    }
  }

  wallTimes.sort((a, b) => a - b);
  sqlTimes.sort((a, b) => a - b);

  return {
    subsystem,
    operation,
    queryCount: lastQueries.length,
    sqlDurationMs: sqlTimes[1],
    wallTimeMs: wallTimes[1],
    payloadBytes,
    heapDeltaKB,
    sampleQueries: lastQueries.slice(0, 12).map((q) => q.query.replace(/\s+/g, " ").slice(0, 180)),
  };
}

async function clearBenchmarkDatabase(prisma: PrismaClient) {
  await prisma.$executeRawUnsafe(`
    TRUNCATE TABLE
      "SupportMessage",
      "SupportConversation",
      "Notification",
      "Bookmark",
      "Note",
      "Progress",
      "Attachment",
      "Lecture",
      "Section",
      "Enrollment",
      "WalletTransaction",
      "SubscriptionPeriod",
      "Payment",
      "Order",
      "Course",
      "UserSession",
      "StaffPermissionOverride",
      "TemporaryPermissionGrant",
      "StaffTeamMembership",
      "RolePermission",
      "StaffRole",
      "StaffBranch",
      "User"
    RESTART IDENTITY CASCADE;
  `);
}

interface SeedHandles {
  studentId: string;
  studentToken: string;
  adminId: string;
  adminToken: string;
  targetCourseId: string;
  targetCourseSlug: string;
  targetLectureId: string;
}

async function seedDataset(
  prisma: PrismaClient,
  createSessionToken: (payload: any) => Promise<string>,
  scale: "small" | "large"
): Promise<SeedHandles> {
  await clearBenchmarkDatabase(prisma);

  const courseCount = scale === "small" ? 10 : 100;
  const sectionsPerCourse = 4;
  const lecturesPerSection = scale === "small" ? 3 : 5; // small: 120 lectures, large: 2,000 lectures
  const enrolledCourseCount = scale === "small" ? 4 : 35;
  const extraUsersCount = scale === "small" ? 10 : 90;
  const walletTxCount = scale === "small" ? 15 : 150;
  const notificationCount = scale === "small" ? 20 : 200;
  const supportTicketCount = scale === "small" ? 5 : 40;

  // 1. Seed Staff RBAC Permissions & Role
  const permKeys = [
    "users.view",
    "users.directory.enter",
    "users.directory.view",
    "users.directory.data.pii",
    "users.directory.filter",
    "users.directory.search",
    "users.directory.export",
    "courses.view",
    "finance.view",
  ];

  const branch = await prisma.staffBranch.create({
    data: {
      name: "Platform Operations",
      code: "PLATFORM",
      ceilingJson: JSON.stringify(permKeys),
    },
  });

  const staffRole = await prisma.staffRole.create({
    data: {
      name: "Platform Administrator",
      code: "PLATFORM_ADMIN",
      branchId: branch.id,
      hierarchyLevel: 10,
    },
  });

  for (const key of permKeys) {
    await prisma.rolePermission.create({
      data: {
        role: staffRole.code,
        permission: key,
        enabled: true,
      },
    });
  }

  // 2. Create Student and Admin/Staff Users
  const student = await prisma.user.create({
    data: {
      email: "bench.student@edclipse.test",
      name: "Benchmark Student",
      passwordHash: "bench_hash",
      role: "STUDENT",
      status: "ACTIVE",
      pricingRegion: "PK",
      walletBalanceMinor: 250000,
      walletCurrency: "PKR",
      sessionVersion: 1,
    },
  });

  const admin = await prisma.user.create({
    data: {
      email: "bench.admin@edclipse.test",
      name: "Benchmark Admin",
      passwordHash: "bench_hash",
      role: "PLATFORM_ADMIN",
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      staffBranchId: branch.id,
      staffRoleId: staffRole.id,
      sessionVersion: 1,
    },
  });

  // Extra users for Admin User Management table
  const extraUsersData = Array.from({ length: extraUsersCount }, (_, idx) => ({
    email: `student.${idx + 1}@edclipse.test`,
    name: `Student User ${idx + 1}`,
    passwordHash: "bench_hash_extra_long_string_for_realistic_row_width",
    role: idx % 15 === 0 ? "SUPPORT_AGENT" : "STUDENT",
    status: idx % 10 === 0 ? "PENDING" : "ACTIVE",
    pricingRegion: idx % 2 === 0 ? "PK" : "GLOBAL",
    walletBalanceMinor: (idx + 1) * 1000,
    walletCurrency: idx % 2 === 0 ? "PKR" : "USD",
  }));
  await prisma.user.createMany({ data: extraUsersData });

  // Sessions
  const studentSession = await prisma.userSession.create({
    data: {
      userId: student.id,
      sessionToken: `sess_student_${crypto.randomUUID()}`,
      expiresAt: new Date(Date.now() + 86400_000 * 7),
      ipAddress: "127.0.0.1",
      userAgent: "BenchmarkRunner/1.0",
    },
  });

  const adminSession = await prisma.userSession.create({
    data: {
      userId: admin.id,
      sessionToken: `sess_admin_${crypto.randomUUID()}`,
      expiresAt: new Date(Date.now() + 86400_000 * 7),
      ipAddress: "127.0.0.1",
      userAgent: "BenchmarkRunner/1.0",
    },
  });

  const studentToken = await createSessionToken({
    userId: student.id,
    email: student.email,
    name: student.name,
    role: student.role,
    status: student.status,
    sessionVersion: student.sessionVersion,
    sessionId: studentSession.id,
    sessionToken: studentSession.sessionToken,
  });

  const adminToken = await createSessionToken({
    userId: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    status: admin.status,
    sessionVersion: admin.sessionVersion,
    sessionId: adminSession.id,
    sessionToken: adminSession.sessionToken,
  });

  // 3. Seed Courses, Sections, Lectures, Enrollments, Progress, Bookmarks
  let targetCourseId = "";
  let targetCourseSlug = "";
  let targetLectureId = "";

  const largeMetadataString = JSON.stringify({
    encoding: "h264",
    resolutions: ["360p", "480p", "720p", "1080p"],
    captions: ["en", "ur", "ar"],
    chapters: [
      { title: "Introduction & Setup", start: 0, end: 180 },
      { title: "Core Architecture Deep Dive", start: 180, end: 640 },
      { title: "Production Deployment & Verification", start: 640, end: 900 },
    ],
    transcodeHistory: Array.from({ length: 6 }, (_, k) => ({
      jobId: `job_${k}`,
      status: "FINISHED",
      bitrateKbps: 1200 + k * 400,
    })),
  });

  const progressBatch: {
    userId: string;
    lectureId: string;
    completed: boolean;
    currentPosition: number;
    duration: number;
  }[] = [];

  for (let c = 1; c <= courseCount; c++) {
    const slug = `benchmark-course-${String(c).padStart(3, "0")}`;
    const course = await prisma.course.create({
      data: {
        title: `Benchmark Engineering Course ${c}: Distributed Systems & AI`,
        slug,
        description: `Comprehensive curriculum for course ${c}. `.repeat(8),
        category: c % 3 === 0 ? "AI Engineering" : c % 2 === 0 ? "Backend Systems" : "Cloud Security",
        status: "PUBLISHED",
        sortOrder: c,
        priceMinor: 2999,
        currency: "USD",
        pricePKRMinor: 499900,
      },
    });

    if (c === 1) {
      targetCourseId = course.id;
      targetCourseSlug = course.slug;
    }

    const isEnrolled = c <= enrolledCourseCount;
    if (isEnrolled) {
      await prisma.enrollment.create({
        data: {
          userId: student.id,
          courseId: course.id,
          status: "ACTIVE",
          enrollmentType: "PAID",
        },
      });
    }

    for (let s = 1; s <= sectionsPerCourse; s++) {
      const section = await prisma.section.create({
        data: {
          courseId: course.id,
          title: `Module ${s}: Core Principles`,
          sortOrder: s,
          status: "PUBLISHED",
        },
      });

      for (let l = 1; l <= lecturesPerSection; l++) {
        const lecture = await prisma.lecture.create({
          data: {
            sectionId: section.id,
            title: `Lecture ${s}.${l}: Implementation Patterns`,
            description: `Detailed lecture notes and architectural breakdown for section ${s}, lecture ${l}. `.repeat(6),
            videoUrl: `https://video.bunnycdn.com/play/12345/bunny_vid_${c}_${s}_${l}`,
            bunnyVideoId: `bunny_vid_${c}_${s}_${l}`,
            duration: 900,
            sortOrder: l,
            status: "PUBLISHED",
            videoMetadata: largeMetadataString,
          },
        });

        if (c === 1 && s === 1 && l === 1) {
          targetLectureId = lecture.id;
        }

        // Record progress for enrolled courses (and partial progress on some others)
        if (isEnrolled || (c <= enrolledCourseCount + 10 && l <= 2)) {
          progressBatch.push({
            userId: student.id,
            lectureId: lecture.id,
            completed: l < lecturesPerSection,
            currentPosition: l < lecturesPerSection ? 900 : 420,
            duration: 900,
          });
        }

        if (c === 1 && l === 1) {
          await prisma.bookmark.create({
            data: {
              userId: student.id,
              courseId: course.id,
              lectureId: lecture.id,
            },
          });
        }
      }
    }
  }

  if (progressBatch.length > 0) {
    await prisma.progress.createMany({ data: progressBatch });
  }

  // 4. Seed Wallet Transactions
  const walletTxData = Array.from({ length: walletTxCount }, (_, idx) => ({
    userId: student.id,
    type: idx % 3 === 0 ? "COURSE_PURCHASE" : "PAYMENT_CREDIT",
    source: "STUDENT_CHECKOUT",
    amountMinor: idx % 3 === 0 ? -50000 : 100000,
    currency: "PKR",
    description: `Benchmark wallet ledger entry #${idx + 1}`,
  }));
  await prisma.walletTransaction.createMany({ data: walletTxData });

  // 5. Seed Notifications
  const notifData = Array.from({ length: notificationCount }, (_, idx) => ({
    userId: student.id,
    type: "SYSTEM",
    title: `System Notification #${idx + 1}`,
    message: `Your enrollment and progress update #${idx + 1} has been recorded.`,
    isRead: idx >= 10,
  }));
  await prisma.notification.createMany({ data: notifData });

  // 6. Seed Support Conversations & Messages
  for (let t = 1; t <= supportTicketCount; t++) {
    const conv = await prisma.supportConversation.create({
      data: {
        userId: student.id,
        subject: `Support Inquiry #${t}`,
        category: "COURSE_VIDEO",
        status: t === 1 ? "OPEN" : "CLOSED",
        priority: "NORMAL",
      },
    });
    await prisma.supportMessage.createMany({
      data: [
        {
          conversationId: conv.id,
          senderId: student.id,
          senderType: "USER",
          body: `Initial student question for ticket #${t}`,
          isInternalNote: false,
        },
        {
          conversationId: conv.id,
          senderId: admin.id,
          senderType: "STAFF",
          body: `Internal staff triage note for ticket #${t}`,
          isInternalNote: true,
        },
        {
          conversationId: conv.id,
          senderId: admin.id,
          senderType: "STAFF",
          body: `Public staff reply for ticket #${t}`,
          isInternalNote: false,
        },
      ],
    });
  }

  // Run ANALYZE so PostgreSQL planner statistics accurately reflect the seeded dataset
  await prisma.$executeRawUnsafe(`ANALYZE;`);

  return {
    studentId: student.id,
    studentToken,
    adminId: admin.id,
    adminToken,
    targetCourseId,
    targetCourseSlug,
    targetLectureId,
  };
}

async function collectExplainPlans(prisma: PrismaClient, handles: SeedHandles) {
  const plans: Record<string, any> = {};

  const queriesToExplain: { name: string; sql: string }[] = [
    {
      name: "course_catalog_published_sort",
      sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT "id", "title", "slug", "sortOrder" FROM "Course" WHERE "status" = 'PUBLISHED' ORDER BY "sortOrder" ASC, "id" ASC LIMIT 12 OFFSET 0`,
    },
    {
      name: "sections_by_course_status_sort",
      sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT "id", "courseId", "title", "sortOrder" FROM "Section" WHERE "courseId" = '${handles.targetCourseId}' AND "status" = 'PUBLISHED' ORDER BY "sortOrder" ASC`,
    },
    {
      name: "lectures_by_section_status_sort",
      sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT "id", "sectionId", "title", "duration", "sortOrder" FROM "Lecture" WHERE "sectionId" IN (SELECT "id" FROM "Section" WHERE "courseId" = '${handles.targetCourseId}') AND "status" = 'PUBLISHED' ORDER BY "sortOrder" ASC`,
    },
    {
      name: "bookmarks_by_user_and_course",
      sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT "lectureId" FROM "Bookmark" WHERE "userId" = '${handles.studentId}' AND "courseId" = '${handles.targetCourseId}'`,
    },
    {
      name: "notifications_unread_count",
      sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT COUNT(*) FROM "Notification" WHERE "userId" = '${handles.studentId}' AND "isRead" = false`,
    },
    {
      name: "notifications_recent_list",
      sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT "id", "title", "isRead", "createdAt" FROM "Notification" WHERE "userId" = '${handles.studentId}' ORDER BY "createdAt" DESC LIMIT 20`,
    },
    {
      name: "support_conversations_by_user_updated",
      sql: `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT "id", "status", "updatedAt" FROM "SupportConversation" WHERE "userId" = '${handles.studentId}' ORDER BY "updatedAt" DESC`,
    },
  ];

  // With synthetic tables of a few hundred/thousand rows that fit in a few 8KB pages,
  // disabling seqscan during EXPLAIN reveals whether PostgreSQL can use an index scan vs being forced into a Seq Scan + Sort.
  await prisma.$executeRawUnsafe(`SET enable_seqscan = off;`);
  try {
    for (const item of queriesToExplain) {
      const raw: any[] = await prisma.$queryRawUnsafe(item.sql);
      const planRoot = raw?.[0]?.["QUERY PLAN"]?.[0] || raw?.[0];
      plans[item.name] = {
        nodeType: planRoot?.Plan?.["Node Type"],
        indexName:
          planRoot?.Plan?.["Index Name"] ||
          planRoot?.Plan?.Plans?.[0]?.["Index Name"] ||
          planRoot?.Plan?.Plans?.[0]?.Plans?.[0]?.["Index Name"] ||
          null,
        childNodeType: planRoot?.Plan?.Plans?.[0]?.["Node Type"] || null,
        executionTimeMs: planRoot?.["Execution Time"],
        planningTimeMs: planRoot?.["Planning Time"],
        sharedHitBlocks: planRoot?.Plan?.["Shared Hit Blocks"] || 0,
        actualRows: planRoot?.Plan?.["Actual Rows"] || 0,
      };
    }
  } finally {
    await prisma.$executeRawUnsafe(`SET enable_seqscan = on;`);
  }

  return plans;
}

async function runSuiteForScale(
  scale: "small" | "large",
  deps: {
    prisma: PrismaClient;
    createSessionToken: (p: any) => Promise<string>;
    requireAuthenticatedUser: () => Promise<any>;
    getPaginatedUserCourseEntitlements: (u: string, opts?: any) => Promise<any>;
    resolveCourseAccess: (u: string | null, c: string, r?: string, cur?: any) => Promise<any>;
    checkCourseEntitlement: (u: string, c: string, r?: any) => Promise<any>;
    loadUserContext40: (u: string) => Promise<any>;
    getAuthMe: () => Promise<Response>;
    getCourses: (req: NextRequest) => Promise<Response>;
    getCourseDetail: (req: NextRequest, ctx: any) => Promise<Response>;
    postProgress: (req: Request) => Promise<Response>;
    getWallet: () => Promise<Response>;
    getNotifications: (req: Request) => Promise<Response>;
    getSupport: () => Promise<Response>;
    getAdminUsers: (req: Request) => Promise<Response>;
  }
) {
  console.log(`\n--- Seeding ${scale.toUpperCase()} synthetic dataset ---`);
  const handles = await seedDataset(deps.prisma, deps.createSessionToken, scale);

  const metrics: SubsystemMetric[] = [];

  // 1. Course Catalog Loading & Filtering (Page 1, limit 12)
  setActiveSessionToken(handles.studentToken);
  metrics.push(
    await measureOperation(
      "1. Course Catalog & Filtering",
      "GET /api/courses?page=1&limit=12 (Student)",
      async () => {
        const req = new NextRequest("http://localhost:3000/api/courses?page=1&limit=12");
        return deps.getCourses(req);
      },
      async (res) => res.clone().json()
    )
  );

  metrics.push(
    await measureOperation(
      "1. Course Catalog & Filtering",
      "GET /api/courses?page=1&limit=12&category=AI+Engineering (Filtered)",
      async () => {
        const req = new NextRequest(
          "http://localhost:3000/api/courses?page=1&limit=12&category=AI%20Engineering"
        );
        return deps.getCourses(req);
      },
      async (res) => res.clone().json()
    )
  );

  // 2. Course Detail & Curriculum Queries
  setActiveSessionToken(handles.studentToken);
  metrics.push(
    await measureOperation(
      "2. Course Detail & Curriculum",
      "GET /api/courses/[slug] (Enrolled Student)",
      async () => {
        const req = new NextRequest(
          `http://localhost:3000/api/courses/${handles.targetCourseSlug}`
        );
        return deps.getCourseDetail(req, {
          params: Promise.resolve({ slug: handles.targetCourseSlug }),
        });
      },
      async (res) => res.clone().json()
    )
  );

  // 3. Student Dashboard & Enrolled-Course Retrieval + /api/auth/me
  setActiveSessionToken(handles.studentToken);
  metrics.push(
    await measureOperation(
      "3. Student Dashboard & Enrolled Retrieval",
      "GET /api/courses?enrolled=true&page=1&limit=12",
      async () => {
        const req = new NextRequest(
          "http://localhost:3000/api/courses?enrolled=true&page=1&limit=12"
        );
        return deps.getCourses(req);
      },
      async (res) => res.clone().json()
    )
  );

  metrics.push(
    await measureOperation(
      "3. Student Dashboard & Enrolled Retrieval",
      "GET /api/auth/me (Header & Dashboard Mount)",
      async () => deps.getAuthMe(),
      async (res) => res.clone().json()
    )
  );

  // 4. Membership & Entitlement Resolution
  metrics.push(
    await measureOperation(
      "4. Membership & Entitlement Resolution",
      "resolveCourseAccess(studentId, courseId)",
      async () => deps.resolveCourseAccess(handles.studentId, handles.targetCourseId, "STUDENT")
    )
  );

  metrics.push(
    await measureOperation(
      "4. Membership & Entitlement Resolution",
      "checkCourseEntitlement(studentId, courseId)",
      async () => deps.checkCourseEntitlement(handles.studentId, handles.targetCourseId, "STUDENT")
    )
  );

  // 5. Course Progress & Video Heartbeat Queries
  setActiveSessionToken(handles.studentToken);
  metrics.push(
    await measureOperation(
      "5. Course Progress & Resume",
      "POST /api/progress (Video Playback Heartbeat)",
      async () => {
        const req = new Request("http://localhost:3000/api/progress", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lectureId: handles.targetLectureId,
            currentPosition: 450,
            duration: 900,
            completed: false,
          }),
        });
        return deps.postProgress(req);
      },
      async (res) => res.clone().json()
    )
  );

  // 6. Authentication & Session Lookups
  setActiveSessionToken(handles.studentToken);
  metrics.push(
    await measureOperation(
      "6. Authentication & Session Lookups",
      "requireAuthenticatedUser()",
      async () => deps.requireAuthenticatedUser()
    )
  );

  // 7. Wallet & Payment History Queries
  setActiveSessionToken(handles.studentToken);
  metrics.push(
    await measureOperation(
      "7. Wallet & Payment History",
      "GET /api/wallet",
      async () => deps.getWallet(),
      async (res) => res.clone().json()
    )
  );

  // 8. Admin User Management & Analytics
  setActiveSessionToken(handles.adminToken);
  metrics.push(
    await measureOperation(
      "8. Admin User Management",
      "GET /api/admin/users?status=ACTIVE&search=student",
      async () => {
        const req = new Request(
          "http://localhost:3000/api/admin/users?status=ACTIVE&search=student"
        );
        return deps.getAdminUsers(req);
      },
      async (res) => res.clone().json()
    )
  );

  // 9. Support Ticket & Notification Queries
  setActiveSessionToken(handles.studentToken);
  metrics.push(
    await measureOperation(
      "9. Support & Notifications",
      "GET /api/notifications",
      async () => {
        const req = new Request("http://localhost:3000/api/notifications");
        return deps.getNotifications(req);
      },
      async (res) => res.clone().json()
    )
  );

  metrics.push(
    await measureOperation(
      "9. Support & Notifications",
      "GET /api/support",
      async () => deps.getSupport(),
      async (res) => res.clone().json()
    )
  );

  // 10. Staff Permission Resolution
  metrics.push(
    await measureOperation(
      "10. Staff Permission Resolution",
      "loadUserContext40(adminId)",
      async () => deps.loadUserContext40(handles.adminId)
    )
  );

  const explainPlans = scale === "large" ? await collectExplainPlans(deps.prisma, handles) : undefined;

  return {
    scale,
    metrics,
    explainPlans,
  };
}

async function main() {
  const phaseArg = process.argv.find((a) => a.startsWith("--phase="))?.split("=")[1] || "before";
  console.log(`======================================================================`);
  console.log(`EDCLIPSE 7.0 PHASE 2 BENCHMARK HARNESS (PHASE: ${phaseArg.toUpperCase()})`);
  console.log(`======================================================================`);

  const { prisma } = await import("../src/lib/db");
  const {
    signSessionToken: createSessionToken,
    requireAuthenticatedUser,
    getPaginatedUserCourseEntitlements,
    checkCourseEntitlement,
  } = await import("../src/lib/auth-server");
  const { resolveCourseAccess } = await import("../src/lib/course-access-resolver");
  const { loadUserContext40 } = await import("../src/lib/permissions/service-4-0");
  const { GET: getAuthMe } = await import("../src/app/api/auth/me/route");
  const { GET: getCourses } = await import("../src/app/api/courses/route");
  const { GET: getCourseDetail } = await import("../src/app/api/courses/[slug]/route");
  const { POST: postProgress } = await import("../src/app/api/progress/route");
  const { GET: getWallet } = await import("../src/app/api/wallet/route");
  const { GET: getNotifications } = await import("../src/app/api/notifications/route");
  const { GET: getSupport } = await import("../src/app/api/support/route");
  const { GET: getAdminUsers } = await import("../src/app/api/admin/users/route");

  const deps = {
    prisma,
    createSessionToken,
    requireAuthenticatedUser,
    getPaginatedUserCourseEntitlements,
    resolveCourseAccess,
    checkCourseEntitlement,
    loadUserContext40,
    getAuthMe,
    getCourses,
    getCourseDetail,
    postProgress,
    getWallet,
    getNotifications,
    getSupport,
    getAdminUsers,
  };

  const smallResults = await runSuiteForScale("small", deps);
  const largeResults = await runSuiteForScale("large", deps);

  // Clean up benchmark tables when finished
  await clearBenchmarkDatabase(prisma);
  await prisma.$disconnect();

  const output = {
    phase: phaseArg,
    timestamp: new Date().toISOString(),
    smallDataset: smallResults,
    largeDataset: largeResults,
  };

  const outDir =
    process.env.BENCHMARK_OUT_DIR || path.join(os.tmpdir(), "edclipse-benchmarks");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(
    outDir,
    phaseArg === "before" ? "phase2_baseline_metrics.json" : "phase2_after_metrics.json"
  );
  fs.writeFileSync(outFile, JSON.stringify(output, null, 2), "utf-8");

  console.log(`\nSaved ${phaseArg.toUpperCase()} metrics to: ${outFile}`);
  console.log("\n=== LARGE DATASET SUMMARY ===");
  for (const m of largeResults.metrics) {
    console.log(
      `[${m.subsystem}] ${m.operation} -> Queries: ${m.queryCount} | Wall: ${m.wallTimeMs}ms | SQL: ${m.sqlDurationMs}ms | Payload: ${m.payloadBytes}B`
    );
  }
}

main().catch((err) => {
  console.error("Benchmark failed:", err);
  process.exit(1);
});
