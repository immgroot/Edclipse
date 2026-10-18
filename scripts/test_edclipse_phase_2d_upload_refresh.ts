/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2D: SECURE UPLOAD TICKET REFRESH REGRESSION TEST SUITE
 * ============================================================================
 *
 * Verifies all security gates and lifecycle invariants of the Phase 2D
 * upload ticket refresh mechanism in POST /api/desktop/videos/upload:
 *
 * Gate 1: Authentication & Capability Guard
 *   - Rejection of unauthenticated requests with 401
 *   - Rejection of staff lacking 'content.curriculum.video.upload' with 403
 *
 * Gate 2: Input & Video GUID Validation
 *   - Rejection of malformed / invalid existingVideoId strings with 400 INVALID_VIDEO_ID
 *   - Rejection of path traversal attempts in existingVideoId
 *
 * Gate 3: Server-Side Ownership & Horizontal Privilege Escalation Protection
 *   - Rejection of unrecognized video GUIDs (neither initiated nor in DB) with 404 VIDEO_NOT_RECOGNIZED
 *   - Rejection of cross-user refresh attempts (User B attempting to refresh User A's upload) with 403 UNAUTHORIZED_TICKET_REFRESH
 *   - Logging of SECURITY_UNAUTHORIZED_ACCESS audit event on cross-user attempt
 *   - Successful refresh for authorized owner of initiated upload (200 OK, isRefreshed: true)
 *   - Successful refresh for Admin on any initiated upload (200 OK, isRefreshed: true)
 *
 * Gate 4: Lifecycle State & Completed Video Replay Prevention
 *   - Rejection of deleted / missing Bunny videos with 404 VIDEO_NOT_FOUND
 *   - Rejection of already-completed videos (rawStatusCode >= 1 and != 6) with 409 VIDEO_ALREADY_COMPLETED
 *   - Permitted refresh for interrupted / created video (rawStatusCode === 0 or 6) with 200 OK
 *   - Emits STAFF_DESKTOP_VIDEO_UPLOAD_RESUMED audit log entry with device and IP binding
 *
 * Gate 5: Backward Compatibility
 *   - Standard new video upload (without existingVideoId) continues to create new video entity and return 200 OK
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";

// Load environment variables if present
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

// In-Memory Database Store for hermetic execution
interface TestDb {
  auditLogs: any[];
  users: Map<string, any>;
  devices: Map<string, any>;
  staffBranches: Map<string, any>;
  staffRoles: Map<string, any>;
  staffOverrides: Map<string, any>;
  lectures: Map<string, any>;
  assets: Map<string, any>;
}

const db: TestDb = {
  auditLogs: [],
  users: new Map(),
  devices: new Map(),
  staffBranches: new Map(),
  staffRoles: new Map(),
  staffOverrides: new Map(),
  lectures: new Map(),
  assets: new Map(),
};

// Hermetic Prisma Mock
const mockPrisma: any = {
  auditLog: {
    create: async (args: any) => {
      const record = { id: `audit_${crypto.randomBytes(6).toString("hex")}`, createdAt: new Date(), ...args.data };
      db.auditLogs.push(record);
      return record;
    },
    findFirst: async (args: any) => {
      let logs = [...db.auditLogs];
      if (args?.where?.action) {
        if (typeof args.where.action === "string") {
          logs = logs.filter((l) => l.action === args.where.action);
        } else if (args.where.action.in) {
          const set = new Set(args.where.action.in);
          logs = logs.filter((l) => set.has(l.action));
        }
      }
      if (args?.where?.metadata?.contains) {
        const needle = args.where.metadata.contains;
        logs = logs.filter((l) => typeof l.metadata === "string" && l.metadata.includes(needle));
      }
      return logs[logs.length - 1] || null;
    },
  },
  lecture: {
    findFirst: async (args: any) => {
      for (const l of db.lectures.values()) {
        if (args?.where?.bunnyVideoId && l.bunnyVideoId === args.where.bunnyVideoId) {
          return l;
        }
      }
      return null;
    },
  },
  asset: {
    findFirst: async (args: any) => {
      for (const a of db.assets.values()) {
        if (args?.where?.providerRef && a.providerRef === args.where.providerRef) {
          return a;
        }
      }
      return null;
    },
  },
  desktopDevice: {
    upsert: async (args: any) => {
      const key = `${args.where.userId_clientDeviceId.userId}:${args.where.userId_clientDeviceId.clientDeviceId}`;
      const existing = db.devices.get(key) || {};
      const dev = {
        id: existing.id || `dev_${crypto.randomBytes(6).toString("hex")}`,
        ...existing,
        ...args.create,
        ...args.update,
      };
      db.devices.set(key, dev);
      return dev;
    },
    findUnique: async (args: any) => {
      if (args?.where?.userId_clientDeviceId) {
        const key = `${args.where.userId_clientDeviceId.userId}:${args.where.userId_clientDeviceId.clientDeviceId}`;
        return db.devices.get(key) || null;
      }
      if (args?.where?.id) {
        for (const d of db.devices.values()) {
          if (d.id === args.where.id) return d;
        }
      }
      return null;
    },
    findFirst: async (args: any) => {
      for (const d of db.devices.values()) {
        if (args?.where?.id && d.id !== args.where.id) continue;
        if (args?.where?.clientDeviceId && d.clientDeviceId !== args.where.clientDeviceId) continue;
        if (args?.where?.status && d.status !== args.where.status) continue;
        return d;
      }
      return null;
    },
    update: async (args: any) => {
      for (const d of db.devices.values()) {
        if (d.id === args.where.id) {
          Object.assign(d, args.data);
          return d;
        }
      }
      return null;
    },
  },
  user: {
    findUnique: async (args: any) => {
      for (const u of db.users.values()) {
        if (u.id === args.where.id || u.email === args.where.email) {
          const branch = u.staffBranchId
            ? Array.from(db.staffBranches.values()).find((b) => b.id === u.staffBranchId)
            : null;
          const role = u.staffRoleId
            ? Array.from(db.staffRoles.values()).find((r) => r.id === u.staffRoleId)
            : null;
          return {
            ...u,
            staffStatus: u.staffStatus || "ACTIVE",
            staffBranch: branch ? { code: branch.code, ceilingJson: branch.ceilingJson } : null,
            staffRole: role ? { code: role.code } : null,
          };
        }
      }
      return null;
    },
  },
  staffBranch: {
    upsert: async (args: any) => {
      let b = Array.from(db.staffBranches.values()).find((x) => x.code === args.where.code);
      if (!b) {
        b = { id: `brn_${crypto.randomBytes(6).toString("hex")}`, ...args.create };
        db.staffBranches.set(b.id, b);
      }
      return b;
    },
  },
  staffRole: {
    upsert: async (args: any) => {
      let r = Array.from(db.staffRoles.values()).find((x) => x.code === args.where.code);
      if (!r) {
        r = { id: `rol_${crypto.randomBytes(6).toString("hex")}`, ...args.create };
        db.staffRoles.set(r.id, r);
      }
      return r;
    },
  },
  staffPermissionOverride: {
    findMany: async (args: any) => {
      let list = Array.from(db.staffOverrides.values());
      if (args?.where?.userId) {
        list = list.filter((o) => o.userId === args.where.userId);
      }
      return list;
    },
  },
  rolePermission: {
    findMany: async () => [],
  },
  temporaryPermissionGrant: {
    findMany: async () => [],
  },
  staffTeamMembership: {
    findMany: async () => [],
  },
  $transaction: async (fn: any) => fn(mockPrisma),
};

// Bind to global prisma before importing route
const globalForPrisma = globalThis as unknown as { prisma: any };
globalForPrisma.prisma = mockPrisma;

let reqIpCounter = 500;
function nextTestIp() {
  return `10.0.9.${reqIpCounter++}`;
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

async function createStaffUser(params: {
  email: string;
  name: string;
  role: string;
  staffRoleCode: string;
  branchCode?: string;
  ceilingJson?: string;
  isSuperAdmin?: boolean;
  capabilities?: string[];
  signDesktopAccessToken: any;
}) {
  const branchCode = params.branchCode || "ACADEMIC_CURRICULUM";
  let branch = Array.from(db.staffBranches.values()).find((b) => b.code === branchCode);
  if (!branch) {
    branch = {
      id: `br_${crypto.randomBytes(4).toString("hex")}`,
      code: branchCode,
      name: branchCode,
      ceilingJson: params.ceilingJson || JSON.stringify(["*"]),
    };
    db.staffBranches.set(branch.id, branch);
  }

  let role = Array.from(db.staffRoles.values()).find((r) => r.code === params.staffRoleCode);
  if (!role) {
    role = {
      id: `rl_${crypto.randomBytes(4).toString("hex")}`,
      code: params.staffRoleCode,
      name: params.staffRoleCode,
      branchId: branch.id,
      hierarchyLevel: params.isSuperAdmin ? 10 : 5,
    };
    db.staffRoles.set(role.id, role);
  }

  const userId = `usr_${crypto.randomBytes(6).toString("hex")}`;
  const user = {
    id: userId,
    email: params.email,
    name: params.name,
    role: params.role,
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    superAdminClaimedAt: params.isSuperAdmin ? new Date() : null,
    sessionVersion: 1,
    staffBranchId: branch.id,
    staffRoleId: role.id,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  db.users.set(user.email, user);

  if (params.capabilities && params.capabilities.length > 0) {
    for (const cap of params.capabilities) {
      const ovId = `ov_${crypto.randomBytes(4).toString("hex")}`;
      db.staffOverrides.set(ovId, {
        id: ovId,
        userId: user.id,
        permission: cap,
        effect: "ALLOW",
        reason: "Phase 2D Test Grant",
      });
    }
  }

  const clientDeviceId = `dev_${crypto.randomBytes(6).toString("hex")}`;
  const device = {
    id: `dreg_${crypto.randomBytes(6).toString("hex")}`,
    userId: user.id,
    clientDeviceId,
    deviceLabel: "Windows 11 Workstation",
    platform: "windows",
    status: "ACTIVE",
    lastIp: "127.0.0.1",
    lastSeenAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  db.devices.set(`${user.id}:${clientDeviceId}`, device);

  const token = await params.signDesktopAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role as any,
    name: user.name,
    deviceId: device.id,
    clientDeviceId: device.clientDeviceId,
    sessionVersion: 1,
    mfaVerified: true,
  });

  return { user, device, token };
}

async function runTests() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 2D: SECURE UPLOAD TICKET REFRESH REGRESSION SUITE");
  console.log("======================================================================\n");

  // Dynamically import modules after Prisma binding
  const { signDesktopAccessToken } = await import("../src/lib/desktop-auth");
  const { POST } = await import("../src/app/api/desktop/videos/upload/route");

  process.env.BUNNY_STREAM_LIBRARY_ID = "763761";
  process.env.BUNNY_STREAM_API_KEY = "test-secret-bunny-key";

  // Mock global fetch for Bunny Stream REST endpoints
  const originalFetch = globalThis.fetch;
  const mockCreatedGuid = "b47c0b05-59b4-4b53-8b74-1065c7118320";
  const mockCompletedGuid = "d11c0b05-59b4-4b53-8b74-1065c7118399";
  const mockInterruptedGuid = "e22c0b05-59b4-4b53-8b74-1065c7118388";
  const mockDeletedGuid = "f33c0b05-59b4-4b53-8b74-1065c7118377";
  const mockNewVideoGuid = "a00c0b05-59b4-4b53-8b74-1065c7118300";

  (globalThis as any).fetch = async (url: string | URL, init?: RequestInit) => {
    const urlStr = String(url);
    if (urlStr.includes("video.bunnycdn.com")) {
      // 1. GET video status
      if (init?.method === "GET" || !init?.method) {
        if (urlStr.includes(mockDeletedGuid)) {
          return new Response(JSON.stringify({ message: "Video not found" }), { status: 404 });
        }
        if (urlStr.includes(mockCompletedGuid)) {
          return new Response(
            JSON.stringify({
              guid: mockCompletedGuid,
              title: "Completed Lecture",
              status: 4, // Finished/Ready
              length: 120,
              storageSize: 25000000,
            }),
            { status: 200 }
          );
        }
        if (urlStr.includes(mockInterruptedGuid)) {
          return new Response(
            JSON.stringify({
              guid: mockInterruptedGuid,
              title: "Interrupted Lecture",
              status: 6, // UploadFailed / Interrupted
              length: 120,
              storageSize: 10000000,
            }),
            { status: 200 }
          );
        }
        // Default valid video status
        return new Response(
          JSON.stringify({
            guid: mockCreatedGuid,
            title: "Test In-Progress Video",
            status: 0, // Created / Uploading
            length: 120,
            storageSize: 0,
          }),
          { status: 200 }
        );
      }

      // 2. POST create video
      if (init?.method === "POST") {
        return new Response(
          JSON.stringify({
            guid: mockNewVideoGuid,
            title: "Newly Created Video",
          }),
          { status: 200 }
        );
      }
    }

    return originalFetch(url, init);
  };

  try {
    // Setup test users
    const staffAuthorizedUserA = await createStaffUser({
      email: "staff_author_a@edclipse.com",
      name: "Staff Author A",
      role: "MODERATOR",
      staffRoleCode: "MODERATOR",
      capabilities: ["content.curriculum.video.upload", "content.curriculum.view"],
      signDesktopAccessToken,
    });

    const staffUnauthorizedUserB = await createStaffUser({
      email: "staff_other_b@edclipse.com",
      name: "Staff Other B",
      role: "MODERATOR",
      staffRoleCode: "MODERATOR",
      capabilities: ["content.curriculum.video.upload", "content.curriculum.view"],
      signDesktopAccessToken,
    });

    const staffNoUploadCap = await createStaffUser({
      email: "staff_nocap@edclipse.com",
      name: "Staff No Cap",
      role: "ADMIN",
      staffRoleCode: "SUPPORT",
      branchCode: "COMMUNITY_SUPPORT",
      ceilingJson: JSON.stringify(["content.curriculum.view"]),
      capabilities: ["content.curriculum.view"], // lacks video.upload
      signDesktopAccessToken,
    });

    const adminUser = await createStaffUser({
      email: "platform_admin@edclipse.com",
      name: "Platform Admin",
      role: "SUPER_ADMIN",
      staffRoleCode: "HEAD_ADMINISTRATOR",
      isSuperAdmin: true,
      signDesktopAccessToken,
    });

    // --------------------------------------------------------------------------
    // GATE 1: Authentication & Capability Guard
    // --------------------------------------------------------------------------
    console.log("--- Gate 1: Authentication & Capability Guard ---");

    // Test 1: Missing Bearer token
    const req1 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Test", fileSize: 1048576 }),
    });
    const res1 = await POST(req1);
    const data1 = await res1.json();
    assert(res1.status === 401 && data1.success === false, "Unauthenticated upload request rejected with 401");

    // Test 2: Staff lacking 'content.curriculum.video.upload' capability
    const req2 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffNoUploadCap.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Test", fileSize: 1048576, existingVideoId: mockCreatedGuid }),
    });
    const res2 = await POST(req2);
    const data2 = await res2.json();
    assert(res2.status === 403 && data2.success === false, "Staff lacking 'content.curriculum.video.upload' rejected with 403");

    // --------------------------------------------------------------------------
    // GATE 2: Input & Video GUID Validation
    // --------------------------------------------------------------------------
    console.log("\n--- Gate 2: Input & Video GUID Validation ---");

    // Test 3: Malformed GUID
    const req3 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Test", existingVideoId: "not-a-valid-uuid" }),
    });
    const res3 = await POST(req3);
    const data3 = await res3.json();
    assert(res3.status === 400 && data3.code === "INVALID_VIDEO_ID", "Malformed existingVideoId rejected with 400 INVALID_VIDEO_ID");

    // Test 4: Path traversal attempt in GUID
    const req4 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Test", existingVideoId: "../../../windows/win.ini" }),
    });
    const res4 = await POST(req4);
    const data4 = await res4.json();
    assert(res4.status === 400 && data4.code === "INVALID_VIDEO_ID", "Path traversal injection in existingVideoId rejected with 400");

    // --------------------------------------------------------------------------
    // GATE 3: Server-Side Ownership & Horizontal Privilege Escalation Protection
    // --------------------------------------------------------------------------
    console.log("\n--- Gate 3: Server-Side Ownership & Horizontal Privilege Escalation Protection ---");

    // Record legitimate upload initiation by User A
    await mockPrisma.auditLog.create({
      data: {
        action: "STAFF_DESKTOP_VIDEO_UPLOAD_INITIATED",
        userId: staffAuthorizedUserA.user.id,
        metadata: JSON.stringify({ videoId: mockCreatedGuid, title: "Course 01 Lecture 01" }),
      },
    });

    // Test 5: Unrecognized video GUID (neither initiated by anyone nor in DB)
    const unknownGuid = "999c0b05-59b4-4b53-8b74-1065c7118999";
    const req5 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Unknown Video", existingVideoId: unknownGuid }),
    });
    const res5 = await POST(req5);
    const data5 = await res5.json();
    assert(res5.status === 404 && data5.code === "VIDEO_NOT_RECOGNIZED", "Unrecognized video GUID rejected with 404 VIDEO_NOT_RECOGNIZED");

    // Test 6: Cross-user horizontal privilege escalation attempt
    // User B attempts to refresh User A's initiated upload
    const req6 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffUnauthorizedUserB.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Hijack User A Video", existingVideoId: mockCreatedGuid }),
    });
    const res6 = await POST(req6);
    const data6 = await res6.json();
    assert(
      res6.status === 403 && data6.code === "UNAUTHORIZED_TICKET_REFRESH",
      "Cross-user ticket refresh attempt rejected with 403 UNAUTHORIZED_TICKET_REFRESH"
    );
    const unauthorizedLog = db.auditLogs.find((l) => l.action === "SECURITY_UNAUTHORIZED_ACCESS");
    assert(Boolean(unauthorizedLog), "SECURITY_UNAUTHORIZED_ACCESS audit event recorded on cross-user refresh attempt");

    // Test 7: Authorized Owner Ticket Refresh (User A refreshes User A's upload)
    const req7 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Resume Upload", existingVideoId: mockCreatedGuid, fileSize: 104857600 }),
    });
    const res7 = await POST(req7);
    const data7 = await res7.json();
    assert(res7.status === 200 && data7.success === true, "Authorized owner receives 200 OK for ticket refresh");
    assert(data7.isRefreshed === true && data7.videoId === mockCreatedGuid, "Response confirms isRefreshed: true with exact video GUID");
    assert(Boolean(data7.signature && data7.expiration), "Response includes freshly generated SHA-256 presigned signature");
    const resumeLog = db.auditLogs.find((l) => l.action === "STAFF_DESKTOP_VIDEO_UPLOAD_RESUMED");
    assert(Boolean(resumeLog), "STAFF_DESKTOP_VIDEO_UPLOAD_RESUMED audit log successfully persisted");

    // Test 8: Admin privilege allows ticket refresh on staff upload
    const req8 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminUser.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Admin Assist Resume", existingVideoId: mockCreatedGuid }),
    });
    const res8 = await POST(req8);
    const data8 = await res8.json();
    assert(res8.status === 200 && data8.success === true, "Admin user successfully refreshes upload ticket for staff member's upload");

    // CR-2D-1 Fallback Path Tests (No initiation audit log exists in DB)
    const mockOrphanGuid = "44444444-4444-4444-4444-444444444444";
    db.lectures.set("lec_orphan", {
      id: "lec_orphan",
      title: "Orphan Lecture",
      bunnyVideoId: mockOrphanGuid,
      section: { courseId: "course_A" },
    });

    // Test 8b: Ordinary staff rejected in fallback path (no initiation audit)
    const req8b = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Orphan Video", existingVideoId: mockOrphanGuid }),
    });
    const res8b = await POST(req8b);
    const data8b = await res8b.json();
    assert(
      res8b.status === 403 && data8b.code === "UNAUTHORIZED_TICKET_REFRESH",
      "Ordinary staff rejected with 403 UNAUTHORIZED_TICKET_REFRESH in fallback path without initiation audit"
    );

    // Test 8c: Admin user authorized in fallback path when lecture exists in DB
    const req8c = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminUser.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Admin Orphan Recovery", existingVideoId: mockOrphanGuid }),
    });
    const res8c = await POST(req8c);
    const data8c = await res8c.json();
    assert(
      res8c.status === 200 && data8c.success === true && data8c.isRefreshed === true,
      "Admin user successfully refreshes ticket in fallback path with verified DB lecture registration"
    );

    // Test 8d: Admin user rejected on cross-course mismatch
    const req8d = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminUser.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({
        title: "Cross-Course Mismatch Attempt",
        existingVideoId: mockOrphanGuid,
        courseId: "course_B_MISMATCH",
      }),
    });
    const res8d = await POST(req8d);
    const data8d = await res8d.json();
    assert(
      res8d.status === 403 && data8d.code === "CROSS_COURSE_MISMATCH",
      "Cross-course attempt rejected with 403 CROSS_COURSE_MISMATCH when video is bound to different course"
    );

    // Test 8e: Admin user allowed when courseId matches bound course
    const req8e = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${adminUser.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({
        title: "Cross-Course Match Verified",
        existingVideoId: mockOrphanGuid,
        courseId: "course_A",
      }),
    });
    const res8e = await POST(req8e);
    const data8e = await res8e.json();
    assert(
      res8e.status === 200 && data8e.success === true,
      "Admin user authorized with 200 OK when courseId matches bound course"
    );

    // --------------------------------------------------------------------------
    // GATE 4: Lifecycle State & Completed Video Replay Prevention
    // --------------------------------------------------------------------------
    console.log("\n--- Gate 4: Lifecycle State & Completed Video Replay Prevention ---");

    // Log initiation for completed and deleted test GUIDs
    await mockPrisma.auditLog.create({
      data: {
        action: "STAFF_DESKTOP_VIDEO_UPLOAD_INITIATED",
        userId: staffAuthorizedUserA.user.id,
        metadata: JSON.stringify({ videoId: mockDeletedGuid, title: "Deleted Video" }),
      },
    });
    await mockPrisma.auditLog.create({
      data: {
        action: "STAFF_DESKTOP_VIDEO_UPLOAD_INITIATED",
        userId: staffAuthorizedUserA.user.id,
        metadata: JSON.stringify({ videoId: mockCompletedGuid, title: "Completed Video" }),
      },
    });
    await mockPrisma.auditLog.create({
      data: {
        action: "STAFF_DESKTOP_VIDEO_UPLOAD_INITIATED",
        userId: staffAuthorizedUserA.user.id,
        metadata: JSON.stringify({ videoId: mockInterruptedGuid, title: "Interrupted Video" }),
      },
    });

    // Test 9: Video deleted on Bunny CDN (404)
    const req9 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Deleted Video", existingVideoId: mockDeletedGuid }),
    });
    const res9 = await POST(req9);
    const data9 = await res9.json();
    assert(res9.status === 404 && data9.code === "VIDEO_NOT_FOUND", "Deleted/missing Bunny video returns 404 VIDEO_NOT_FOUND");

    // Test 10: Video already completed (status 4 Ready)
    const req10 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Completed Video", existingVideoId: mockCompletedGuid }),
    });
    const res10 = await POST(req10);
    const data10 = await res10.json();
    assert(res10.status === 409 && data10.code === "VIDEO_ALREADY_COMPLETED", "Completed video returns 409 VIDEO_ALREADY_COMPLETED");

    // Test 11: Video in interrupted/failed upload state (rawStatusCode 6) is eligible for resume
    const req11 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Interrupted Video", existingVideoId: mockInterruptedGuid }),
    });
    const res11 = await POST(req11);
    const data11 = await res11.json();
    assert(res11.status === 200 && data11.success === true, "Interrupted upload (status 6) is eligible for ticket refresh");

    // --------------------------------------------------------------------------
    // GATE 5: Backward Compatibility
    // --------------------------------------------------------------------------
    console.log("\n--- Gate 5: Backward Compatibility ---");

    // Test 12: New video upload without existingVideoId creates new Bunny entity
    const req12 = new NextRequest("http://localhost:3000/api/desktop/videos/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${staffAuthorizedUserA.token}`,
        "Content-Type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ title: "Brand New Video Lecture", fileSize: 10485760 }),
    });
    const res12 = await POST(req12);
    const data12 = await res12.json();
    assert(res12.status === 200 && data12.success === true, "Standard new upload creates new video with 200 OK");
    assert(data12.videoId === mockNewVideoGuid && data12.isRefreshed !== true, "Standard upload returns new videoId and isRefreshed is not true");

  } finally {
    globalThis.fetch = originalFetch;
  }

  console.log("\n======================================================================");
  console.log(`PHASE 2D QA SUMMARY: ${passed} passed, ${failed} failed`);
  console.log("======================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
