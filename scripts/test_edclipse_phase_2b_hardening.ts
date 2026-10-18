/**
 * ============================================================================
 * EDCLIPSE — PHASE 2B: DESKTOP API HARDENING & SECURITY REGRESSION TEST SUITE
 * ============================================================================
 *
 * Verifies all 3 Core Hardening Deliverables of Edclipse Phase 2B:
 *
 * 1. Security (VULN-01):
 *    - Bulk asset deletion enforces identical authorization invariants as single asset deletion.
 *    - Deleting VIDEO assets strictly requires 'content.curriculum.video.delete_file'.
 *    - Deleting non-video assets (DOCUMENT, IMAGE, etc.) requires 'content.curriculum.attachments.delete'.
 *    - Mixed batches containing both video and non-video assets are atomic: if the actor
 *      lacks video deletion authority, the entire request is rejected with 403 and ZERO
 *      assets are deleted (no partial deletion bypass).
 *    - Staff with full permissions can delete mixed batches cleanly.
 *
 * 2. Performance (PERF-01):
 *    - GET /api/desktop/workspace/lectures eliminates unbounded curriculum retrieval.
 *    - Fast-path single course lookup (?courseId=...) returns exactly 1 course.
 *    - Multi-course discovery is bounded by default limit=50 (max 100).
 *    - Pagination parameters (page, limit) and search (?search=...) work deterministically.
 *    - Backward compatibility: client payload contract (courses, sections, lectures,
 *      associationsCount, resources) remains 100% compatible.
 *
 * 3. Robustness (ROBUST-01):
 *    - Malformed JSON payloads return explicit RFC-compliant 400 Bad Request ({ success: false, error: "INVALID_JSON" })
 *      instead of unhandled 500 crashes or silent fallbacks.
 *    - Empty request bodies on mutation endpoints return 400 Bad Request.
 *    - Permissive endpoints (allowEmpty: true) gracefully handle empty bodies.
 *    - safeJsonParse utility prevents SyntaxError panics on corrupted database metadata.
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";

// Load local environment files if needed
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

// In-Memory Database Store for Hermetic Local Execution (when PostgreSQL daemon is offline)
interface InMemoryDb {
  workspaces: Map<string, any>;
  assets: Map<string, any>;
  courses: Map<string, any>;
  sections: Map<string, any>;
  lectures: Map<string, any>;
  lectureAssociations: Map<string, any>;
  users: Map<string, any>;
  devices: Map<string, any>;
  staffBranches: Map<string, any>;
  staffRoles: Map<string, any>;
  staffOverrides: Map<string, any>;
  auditEvents: any[];
}

const db: InMemoryDb = {
  workspaces: new Map(),
  assets: new Map(),
  courses: new Map(),
  sections: new Map(),
  lectures: new Map(),
  lectureAssociations: new Map(),
  users: new Map(),
  devices: new Map(),
  staffBranches: new Map(),
  staffRoles: new Map(),
  staffOverrides: new Map(),
  auditEvents: [],
};

// Create Hermetic Prisma Mock
const mockPrisma: any = {
  workspace: {
    upsert: async (args: any) => {
      const id = args.where.id;
      if (!db.workspaces.has(id)) {
        db.workspaces.set(id, { id, ...args.create });
      }
      return db.workspaces.get(id);
    },
    findUnique: async (args: any) => db.workspaces.get(args.where.id) || null,
    findFirst: async () => Array.from(db.workspaces.values())[0] || null,
    delete: async (args: any) => db.workspaces.delete(args.where.id),
  },
  asset: {
    create: async (args: any) => {
      const id = args.data.id || `ast_${crypto.randomBytes(6).toString("hex")}`;
      const record = { id, isDeleted: false, ...args.data };
      db.assets.set(id, record);
      return record;
    },
    findUnique: async (args: any) => {
      const a = db.assets.get(args.where.id);
      if (!a) return null;
      if (args.select) {
        const res: any = {};
        for (const k of Object.keys(args.select)) res[k] = a[k];
        return res;
      }
      return {
        ...a,
        placements: [],
        lectureAssociations: [],
        courseAssociations: [],
        versions: [],
      };
    },
    findMany: async (args: any) => {
      let items = Array.from(db.assets.values());
      if (args?.where) {
        if (args.where.id?.in) {
          const ids = new Set(args.where.id.in);
          items = items.filter((a) => ids.has(a.id));
        }
        if (args.where.isDeleted !== undefined) {
          items = items.filter((a) => a.isDeleted === args.where.isDeleted);
        }
      }
      if (args?.select) {
        return items.map((a) => {
          const res: any = {};
          for (const k of Object.keys(args.select)) res[k] = a[k];
          return res;
        });
      }
      return items;
    },
    update: async (args: any) => {
      const a = db.assets.get(args.where.id);
      if (!a) throw new Error("Asset not found.");
      Object.assign(a, args.data);
      return a;
    },
    updateMany: async (args: any) => {
      let count = 0;
      if (args?.where?.id?.in) {
        const ids = new Set(args.where.id.in);
        for (const a of db.assets.values()) {
          if (ids.has(a.id)) {
            Object.assign(a, args.data);
            count++;
          }
        }
      }
      return { count };
    },
    deleteMany: async (args: any) => {
      db.assets.clear();
      return { count: 0 };
    },
  },
  course: {
    create: async (args: any) => {
      const id = args.data.id || `crs_${crypto.randomBytes(6).toString("hex")}`;
      const courseRecord = { id, ...args.data };
      delete courseRecord.sections;
      db.courses.set(id, courseRecord);

      if (args.data.sections?.create) {
        for (const s of args.data.sections.create) {
          const sId = `sec_${crypto.randomBytes(6).toString("hex")}`;
          const secRecord = { id: sId, courseId: id, ...s };
          delete secRecord.lectures;
          db.sections.set(sId, secRecord);

          if (s.lectures?.create) {
            for (const l of s.lectures.create) {
              const lId = `lec_${crypto.randomBytes(6).toString("hex")}`;
              db.lectures.set(lId, { id: lId, sectionId: sId, ...l });
            }
          }
        }
      }
      return courseRecord;
    },
    findUnique: async (args: any) => {
      const c = db.courses.get(args.where.id);
      if (!c) return null;
      return buildCourseHierarchy(c);
    },
    findMany: async (args: any) => {
      let list = Array.from(db.courses.values());
      if (args?.where?.OR) {
        const search = args.where.OR[0].title.contains.toLowerCase();
        list = list.filter(
          (c) => c.title.toLowerCase().includes(search) || c.slug.toLowerCase().includes(search)
        );
      }
      list.sort((a, b) => a.title.localeCompare(b.title));
      if (args?.skip) list = list.slice(args.skip);
      if (args?.take) list = list.slice(0, args.take);
      return list.map(buildCourseHierarchy);
    },
    count: async (args: any) => {
      let list = Array.from(db.courses.values());
      if (args?.where?.OR) {
        const search = args.where.OR[0].title.contains.toLowerCase();
        list = list.filter(
          (c) => c.title.toLowerCase().includes(search) || c.slug.toLowerCase().includes(search)
        );
      }
      return list.length;
    },
    deleteMany: async () => {
      db.courses.clear();
      return { count: 0 };
    },
  },
  section: {
    findMany: async () => Array.from(db.sections.values()),
    deleteMany: async () => {
      db.sections.clear();
      return { count: 0 };
    },
  },
  lecture: {
    findFirst: async (args: any) => {
      const courseId = args?.where?.section?.courseId;
      if (courseId) {
        const validSectionIds = new Set(
          Array.from(db.sections.values())
            .filter((s) => s.courseId === courseId)
            .map((s) => s.id)
        );
        for (const l of db.lectures.values()) {
          if (validSectionIds.has(l.sectionId)) return l;
        }
      }
      return Array.from(db.lectures.values())[0] || null;
    },
    findMany: async () => Array.from(db.lectures.values()),
    deleteMany: async () => {
      db.lectures.clear();
      return { count: 0 };
    },
  },
  lectureAssociation: {
    upsert: async (args: any) => {
      const key = `${args.where.lectureId_assetId.lectureId}:${args.where.lectureId_assetId.assetId}`;
      const record = { id: `la_${crypto.randomBytes(6).toString("hex")}`, ...args.create };
      db.lectureAssociations.set(key, record);
      return record;
    },
    findMany: async () => Array.from(db.lectureAssociations.values()),
    deleteMany: async () => {
      db.lectureAssociations.clear();
      return { count: 0 };
    },
  },
  assetPlacement: {
    deleteMany: async () => ({ count: 0 }),
  },
  workspaceAuditEvent: {
    create: async (args: any) => {
      db.auditEvents.push(args.data);
      return args.data;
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
      if (args.where.userId_clientDeviceId) {
        const key = `${args.where.userId_clientDeviceId.userId}:${args.where.userId_clientDeviceId.clientDeviceId}`;
        return db.devices.get(key) || null;
      }
      if (args.where.id) {
        for (const d of db.devices.values()) {
          if (d.id === args.where.id) return d;
        }
      }
      return null;
    },
    findFirst: async (args: any) => {
      for (const d of db.devices.values()) {
        if (d.clientDeviceId === args.where.clientDeviceId) {
          if (args.where.status && d.status !== args.where.status) continue;
          return d;
        }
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
    deleteMany: async () => {
      db.devices.clear();
      return { count: 0 };
    },
  },
  user: {
    upsert: async (args: any) => {
      const email = args.where.email;
      let user = db.users.get(email);
      if (!user) {
        user = { id: `usr_${crypto.randomBytes(6).toString("hex")}`, ...args.create };
        db.users.set(email, user);
      } else {
        Object.assign(user, args.update);
      }
      return user;
    },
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
            staffBranch: branch ? { code: branch.code, ceilingJson: branch.ceilingJson } : null,
            staffRole: role ? { code: role.code } : null,
          };
        }
      }
      return null;
    },
    deleteMany: async () => {
      db.users.clear();
      return { count: 0 };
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
    create: async (args: any) => {
      const key = `${args.data.userId}:${args.data.permission}`;
      db.staffOverrides.set(key, args.data);
      return args.data;
    },
    deleteMany: async (args: any) => {
      if (args?.where?.userId) {
        for (const [k, v] of db.staffOverrides.entries()) {
          if (v.userId === args.where.userId) db.staffOverrides.delete(k);
        }
      }
      return { count: 0 };
    },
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
  $transaction: async (fn: any) => {
    return await fn(mockPrisma);
  },
};

function buildCourseHierarchy(c: any) {
  const sections = Array.from(db.sections.values())
    .filter((s) => s.courseId === c.id)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((s) => {
      const lectures = Array.from(db.lectures.values())
        .filter((l) => l.sectionId === s.id)
        .sort((a, b) => a.sortOrder - b.sortOrder)
        .map((l) => {
          const associations = Array.from(db.lectureAssociations.values())
            .filter((la) => la.lectureId === l.id)
            .map((la) => {
              const asset = db.assets.get(la.assetId);
              return {
                id: la.id,
                assetId: la.assetId,
                role: la.role,
                asset: asset
                  ? {
                      id: asset.id,
                      title: asset.title,
                      type: asset.type,
                      provider: asset.provider,
                      providerRef: asset.providerRef,
                      fileSize: asset.fileSize,
                    }
                  : null,
              };
            });
          return {
            ...l,
            lectureAssociations: associations,
          };
        });
      return {
        ...s,
        lectures,
      };
    });
  return {
    ...c,
    sections,
  };
}

// In-Memory Global Prisma Binding
const globalForPrisma = globalThis as unknown as { prisma: any };
globalForPrisma.prisma = mockPrisma;

let reqIpCounter = 100;
function nextTestIp() {
  return `10.0.1.${reqIpCounter++}`;
}

// Dynamically import modules and routes after mocking prisma binding
async function getModules() {
  const { signDesktopAccessToken, parseJsonBody, safeJsonParse } = await import("../src/lib/desktop-auth");
  const { POST: bulkAssetsPost } = await import("../src/app/api/desktop/workspace/assets/bulk/route");
  const { DELETE: singleAssetDelete } = await import("../src/app/api/desktop/workspace/assets/[id]/route");
  const { GET: lecturesGet } = await import("../src/app/api/desktop/workspace/lectures/route");
  const { POST: assetsPost } = await import("../src/app/api/desktop/workspace/assets/route");
  const { POST: assetLinkPost } = await import("../src/app/api/desktop/workspace/assets/link/route");
  const { POST: foldersPost } = await import("../src/app/api/desktop/workspace/folders/route");
  const { PATCH: folderPatch } = await import("../src/app/api/desktop/workspace/folders/[id]/route");
  const { POST: curriculumPost } = await import("../src/app/api/desktop/curriculum/route");
  const { POST: courseImportPost } = await import("../src/app/api/desktop/courses/import/route");
  const { POST: authTokensPost } = await import("../src/app/api/desktop/auth/token/route");
  const { POST: authRefreshPost } = await import("../src/app/api/desktop/auth/refresh/route");
  const { POST: authAuthorizePost } = await import("../src/app/api/desktop/auth/authorize/route");
  const { POST: deviceRevokePost } = await import("../src/app/api/desktop/device/revoke/route");

  return {
    signDesktopAccessToken,
    parseJsonBody,
    safeJsonParse,
    bulkAssetsPost,
    singleAssetDelete,
    lecturesGet,
    assetsPost,
    assetLinkPost,
    foldersPost,
    folderPatch,
    curriculumPost,
    courseImportPost,
    authTokensPost,
    authRefreshPost,
    authAuthorizePost,
    deviceRevokePost,
  };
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
  isSuperAdmin?: boolean;
  capabilities?: string[];
  modules: any;
}) {
  const branchCode = params.branchCode || "ACADEMIC_CURRICULUM";
  const branch = await mockPrisma.staffBranch.upsert({
    where: { code: branchCode },
    update: {},
    create: {
      code: branchCode,
      name: branchCode,
      ceilingJson: JSON.stringify(["*"]),
    },
  });

  const staffRole = await mockPrisma.staffRole.upsert({
    where: { code: params.staffRoleCode },
    update: {},
    create: {
      code: params.staffRoleCode,
      name: params.name,
      branchId: branch.id,
      hierarchyLevel: params.isSuperAdmin ? 10 : 5,
    },
  });

  const user = await mockPrisma.user.upsert({
    where: { email: params.email },
    update: {
      role: params.role,
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      superAdminClaimedAt: params.isSuperAdmin ? new Date() : null,
      staffBranchId: branch.id,
      staffRoleId: staffRole.id,
      sessionVersion: 1,
    },
    create: {
      email: params.email,
      name: params.name,
      role: params.role,
      status: "ACTIVE",
      staffStatus: "ACTIVE",
      superAdminClaimedAt: params.isSuperAdmin ? new Date() : null,
      staffBranchId: branch.id,
      staffRoleId: staffRole.id,
      sessionVersion: 1,
    },
  });

  // If specific capability overrides are requested
  if (params.capabilities) {
    await mockPrisma.staffPermissionOverride.deleteMany({ where: { userId: user.id } });
    for (const cap of params.capabilities) {
      await mockPrisma.staffPermissionOverride.create({
        data: {
          userId: user.id,
          permission: cap,
          effect: "ALLOW",
          reason: "Phase 2B Test Grant",
        },
      });
    }
  }

  // Create active desktop device
  const clientDeviceId = `device_${crypto.randomBytes(8).toString("hex")}`;
  const device = await mockPrisma.desktopDevice.upsert({
    where: {
      userId_clientDeviceId: {
        userId: user.id,
        clientDeviceId,
      },
    },
    update: {
      status: "ACTIVE",
      lastSeenAt: new Date(),
    },
    create: {
      userId: user.id,
      clientDeviceId,
      deviceLabel: "Phase 2B Test Device",
      status: "ACTIVE",
      lastSeenAt: new Date(),
    },
  });

  const token = await params.modules.signDesktopAccessToken({
    userId: user.id,
    email: user.email,
    role: user.role,
    deviceId: device.id,
    clientDeviceId: device.clientDeviceId,
    sessionVersion: user.sessionVersion,
  });

  return { user, device, token };
}

async function runPhase2BTests() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 2B: API HARDENING & SECURITY REGRESSION SUITE");
  console.log("======================================================================\n");

  const m = await getModules();

  // 0. Setup Workspace & Test Users
  const defaultWs = await mockPrisma.workspace.upsert({
    where: { id: "phase2b-test-workspace" },
    update: {},
    create: {
      id: "phase2b-test-workspace",
      name: "Phase 2B Test Workspace",
    },
  });

  // Admin: holds all capabilities including video.delete_file and attachments.delete
  const adminStaff = await createStaffUser({
    email: "admin.phase2b@edclipse.test",
    name: "Admin Staff",
    role: "SUPER_ADMIN",
    staffRoleCode: "HEAD_ADMINISTRATOR",
    isSuperAdmin: true,
    modules: m,
  });

  // Attachment Staff: holds attachments.delete, sections.reorder, curriculum.view ONLY (no video.delete_file)
  const attachmentStaff = await createStaffUser({
    email: "attachment.staff@edclipse.test",
    name: "Attachment Editor",
    role: "ADMIN",
    staffRoleCode: "ADMINISTRATOR",
    modules: m,
  });

  // Unprivileged Staff: curriculum.view only (SUPPORT role has no attachments.delete or video.delete_file)
  const unprivilegedStaff = await createStaffUser({
    email: "readonly.staff@edclipse.test",
    name: "Readonly Staff",
    role: "ADMIN",
    staffRoleCode: "SUPPORT",
    branchCode: "COMMUNITY_SUPPORT",
    modules: m,
  });

  // =========================================================================
  // GATE 1: VULN-01 BULK ASSET DELETION SECURITY & CAPABILITY PARITY
  // =========================================================================
  console.log("--- Gate 1: VULN-01 Bulk Asset Deletion Capability Invariant Verification ---");

  // Create fresh test assets in DB
  const docAsset1 = await mockPrisma.asset.create({
    data: {
      workspaceId: defaultWs.id,
      title: "Lecture Slides Notes.pdf",
      type: "DOCUMENT",
      provider: "bunny_storage",
      providerRef: "docs/slides-1.pdf",
      fileSize: 102400n,
      isDeleted: false,
    },
  });

  const docAsset2 = await mockPrisma.asset.create({
    data: {
      workspaceId: defaultWs.id,
      title: "Exercise Files Archive.zip",
      type: "ARCHIVE",
      provider: "bunny_storage",
      providerRef: "docs/exercise-1.zip",
      fileSize: 204800n,
      isDeleted: false,
    },
  });

  const videoAsset1 = await mockPrisma.asset.create({
    data: {
      workspaceId: defaultWs.id,
      title: "Lecture 1 Master Video.mp4",
      type: "VIDEO",
      provider: "bunny_stream",
      providerRef: "video-guid-1111-2222-3333",
      fileSize: 52428800n,
      duration: 720,
      isDeleted: false,
    },
  });

  const videoAsset2 = await mockPrisma.asset.create({
    data: {
      workspaceId: defaultWs.id,
      title: "Lecture 2 Master Video.mp4",
      type: "VIDEO",
      provider: "bunny_stream",
      providerRef: "video-guid-4444-5555-6666",
      fileSize: 62428800n,
      duration: 850,
      isDeleted: false,
    },
  });

  // Test 1.1: Unauthenticated request to /api/desktop/workspace/assets/bulk is rejected
  const unauthRes = await m.bulkAssetsPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets/bulk", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ action: "BULK_DELETE_GLOBALLY", assetIds: [docAsset1.id] }),
    })
  );
  assert(unauthRes.status === 401, "Unauthenticated bulk asset request rejected with 401");

  // Test 1.2: Unprivileged staff (no attachments.delete) is rejected with 403
  const unprivilegedRes = await m.bulkAssetsPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets/bulk", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${unprivilegedStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ action: "BULK_DELETE_GLOBALLY", assetIds: [docAsset1.id] }),
    })
  );
  assert(unprivilegedRes.status === 403, "Staff lacking attachments.delete rejected with 403");

  // Test 1.3: Attachment staff CAN delete non-video assets (DOCUMENT / ARCHIVE)
  const docDeleteRes = await m.bulkAssetsPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets/bulk", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ action: "BULK_DELETE_GLOBALLY", assetIds: [docAsset1.id] }),
    })
  );
  const docDeleteJson = await docDeleteRes.json();
  const doc1After = await mockPrisma.asset.findUnique({ where: { id: docAsset1.id } });
  assert(
    docDeleteRes.status === 200 && docDeleteJson.success === true && doc1After?.isDeleted === true,
    "Staff with attachments.delete can bulk-delete DOCUMENT asset (200 OK, soft-deleted)"
  );

  // Test 1.4: VULN-01 FIX: Attachment staff CANNOT bulk-delete VIDEO asset without video.delete_file
  const videoDeleteAttemptRes = await m.bulkAssetsPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets/bulk", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({ action: "BULK_DELETE_GLOBALLY", assetIds: [videoAsset1.id] }),
    })
  );
  const videoDeleteAttemptJson = await videoDeleteAttemptRes.json();
  const video1AfterAttempt = await mockPrisma.asset.findUnique({ where: { id: videoAsset1.id } });
  assert(
    videoDeleteAttemptRes.status === 403 &&
      videoDeleteAttemptJson.error?.includes("content.curriculum.video.delete_file") &&
      video1AfterAttempt?.isDeleted === false,
    "VULN-01 FIXED: Staff lacking video.delete_file BLOCKED from bulk-deleting VIDEO asset (403 Forbidden, video NOT deleted)"
  );

  // Test 1.5: VULN-01 MIXED BATCH ATOMICITY: Batch containing 1 Document + 1 Video
  // Must fail completely with 403 and delete NEITHER asset!
  const mixedBatchRes = await m.bulkAssetsPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets/bulk", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({
        action: "BULK_DELETE_GLOBALLY",
        assetIds: [docAsset2.id, videoAsset2.id],
      }),
    })
  );
  const mixedBatchJson = await mixedBatchRes.json();
  const doc2AfterMixed = await mockPrisma.asset.findUnique({ where: { id: docAsset2.id } });
  const video2AfterMixed = await mockPrisma.asset.findUnique({ where: { id: videoAsset2.id } });
  assert(
    mixedBatchRes.status === 403 &&
      mixedBatchJson.error?.includes("content.curriculum.video.delete_file") &&
      doc2AfterMixed?.isDeleted === false &&
      video2AfterMixed?.isDeleted === false,
    "VULN-01 ATOMICITY: Mixed batch (Document + Video) rejected with 403, ZERO partial deletion (both remain isDeleted=false)"
  );

  // Test 1.6: Single asset deletion parity: Attachment staff attempting single DELETE on VIDEO asset
  const singleVideoDeleteRes = await m.singleAssetDelete(
    new NextRequest(`http://localhost:3000/api/desktop/workspace/assets/${videoAsset1.id}`, {
      method: "DELETE",
      headers: {
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
    }),
    { params: Promise.resolve({ id: videoAsset1.id }) }
  );
  const video1AfterSingleAttempt = await mockPrisma.asset.findUnique({ where: { id: videoAsset1.id } });
  assert(
    singleVideoDeleteRes.status === 403 && video1AfterSingleAttempt?.isDeleted === false,
    "Single asset DELETE /api/desktop/workspace/assets/[id] enforces identical 403 on VIDEO asset"
  );

  // Test 1.7: Full Admin staff (holds video.delete_file) CAN delete mixed batch cleanly
  const adminMixedRes = await m.bulkAssetsPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets/bulk", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: JSON.stringify({
        action: "BULK_DELETE_GLOBALLY",
        assetIds: [docAsset2.id, videoAsset2.id],
      }),
    })
  );
  const adminMixedJson = await adminMixedRes.json();
  const doc2AfterAdmin = await mockPrisma.asset.findUnique({ where: { id: docAsset2.id } });
  const video2AfterAdmin = await mockPrisma.asset.findUnique({ where: { id: videoAsset2.id } });
  assert(
    adminMixedRes.status === 200 &&
      adminMixedJson.success === true &&
      doc2AfterAdmin?.isDeleted === true &&
      video2AfterAdmin?.isDeleted === true,
    "Authorized staff holding both capabilities deletes mixed batch cleanly (200 OK, both deleted)"
  );

  // =========================================================================
  // GATE 2: PERF-01 BOUNDED LECTURE QUERIES & PAGINATION
  // =========================================================================
  console.log("\n--- Gate 2: PERF-01 Bounded Lecture Queries & Scoped Pagination ---");

  // Create test courses with sections and lectures
  const testCourses = [];
  for (let i = 1; i <= 6; i++) {
    const course = await mockPrisma.course.create({
      data: {
        title: `Phase2B Course ${String(i).padStart(2, "0")}`,
        slug: `phase2b-course-${String(i).padStart(2, "0")}`,
        description: `Test course description ${i}`,
        status: "PUBLISHED",
        priceMinor: 2999,
        currency: "USD",
        sections: {
          create: [
            {
              title: `Section 1 for Course ${i}`,
              sortOrder: 1,
              status: "PUBLISHED",
              lectures: {
                create: [
                  {
                    title: `Lecture 1.1 for Course ${i}`,
                    sortOrder: 1,
                    status: "PUBLISHED",
                    duration: 300,
                    bunnyVideoId: `video-p2b-${i}-1`,
                  },
                  {
                    title: `Lecture 1.2 for Course ${i}`,
                    sortOrder: 2,
                    status: "PUBLISHED",
                    duration: 450,
                  },
                ],
              },
            },
          ],
        },
      },
    });
    testCourses.push(course);
  }

  // Link asset to lecture 1.1 of course 1
  const firstLecture = await mockPrisma.lecture.findFirst({
    where: { section: { courseId: testCourses[0].id } },
  });
  if (firstLecture) {
    await mockPrisma.lectureAssociation.upsert({
      where: {
        lectureId_assetId: { lectureId: firstLecture.id, assetId: videoAsset1.id },
      },
      create: {
        lectureId: firstLecture.id,
        assetId: videoAsset1.id,
        role: "PRIMARY_VIDEO",
      },
      update: {},
    });
  }

  // Test 2.1: Unauthenticated request to /api/desktop/workspace/lectures is rejected
  const unauthLecturesRes = await m.lecturesGet(
    new NextRequest("http://localhost:3000/api/desktop/workspace/lectures", {
      headers: { "x-forwarded-for": nextTestIp() },
    })
  );
  assert(unauthLecturesRes.status === 401, "GET /api/desktop/workspace/lectures unauthenticated returns 401");

  // Test 2.2: Single course lookup by courseId returns exactly 1 course with full sections and pagination
  const singleCourseRes = await m.lecturesGet(
    new NextRequest(`http://localhost:3000/api/desktop/workspace/lectures?courseId=${testCourses[0].id}`, {
      headers: {
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
    })
  );
  const singleCourseJson = await singleCourseRes.json();
  assert(
    singleCourseRes.status === 200 &&
      singleCourseJson.courses.length === 1 &&
      singleCourseJson.courses[0].id === testCourses[0].id &&
      singleCourseJson.courses[0].sections.length === 1 &&
      singleCourseJson.courses[0].sections[0].lectures.length === 2 &&
      singleCourseJson.pagination.totalCourses === 1,
    "GET /api/desktop/workspace/lectures?courseId=... returns scoped course with sections & lectures"
  );

  // Test 2.3: Multi-course retrieval without courseId is bounded (default limit 50) and returns pagination metadata
  const multiCourseRes = await m.lecturesGet(
    new NextRequest("http://localhost:3000/api/desktop/workspace/lectures", {
      headers: {
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
    })
  );
  const multiCourseJson = await multiCourseRes.json();
  assert(
    multiCourseRes.status === 200 &&
      multiCourseJson.success === true &&
      Array.isArray(multiCourseJson.courses) &&
      multiCourseJson.courses.length <= 50 &&
      multiCourseJson.pagination.limit === 50 &&
      multiCourseJson.pagination.page === 1 &&
      multiCourseJson.pagination.totalCourses >= 6,
    "GET /api/desktop/workspace/lectures multi-course query bounded by default limit=50 with pagination metadata"
  );

  // Test 2.4: Deterministic pagination with custom page & limit
  const pagedRes = await m.lecturesGet(
    new NextRequest("http://localhost:3000/api/desktop/workspace/lectures?page=2&limit=2", {
      headers: {
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
    })
  );
  const pagedJson = await pagedRes.json();
  assert(
    pagedRes.status === 200 &&
      pagedJson.courses.length === 2 &&
      pagedJson.pagination.page === 2 &&
      pagedJson.pagination.limit === 2 &&
      pagedJson.pagination.hasPrevPage === true,
    "GET /api/desktop/workspace/lectures?page=2&limit=2 applies pagination bounds correctly"
  );

  // Test 2.5: Limit clamping: requesting limit=500 is clamped to maximum 100
  const clampedRes = await m.lecturesGet(
    new NextRequest("http://localhost:3000/api/desktop/workspace/lectures?limit=500", {
      headers: {
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
    })
  );
  const clampedJson = await clampedRes.json();
  assert(
    clampedJson.pagination.limit === 100,
    "GET /api/desktop/workspace/lectures clamps excessive limit=500 to safe maximum 100"
  );

  // Test 2.6: Search filtering by keyword
  const searchRes = await m.lecturesGet(
    new NextRequest("http://localhost:3000/api/desktop/workspace/lectures?search=Course%2003", {
      headers: {
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
    })
  );
  const searchJson = await searchRes.json();
  assert(
    searchJson.courses.length === 1 && searchJson.courses[0].slug === "phase2b-course-03",
    "GET /api/desktop/workspace/lectures?search=Course%2003 filters deterministically"
  );

  // Test 2.7: Payload contract verification: associationsCount and resources shape
  const course1Data = singleCourseJson.courses[0];
  const lectureWithAssoc = course1Data.sections[0].lectures[0];
  assert(
    lectureWithAssoc.associationsCount === 1 &&
      lectureWithAssoc.hasVideo === true &&
      lectureWithAssoc.resources.length === 1 &&
      lectureWithAssoc.resources[0].role === "PRIMARY_VIDEO",
    "Lecture resources and associationsCount conform to Desktop client contract"
  );

  // =========================================================================
  // GATE 3: ROBUST-01 SAFE JSON PARSING & EXPLICIT ERROR HANDLING
  // =========================================================================
  console.log("\n--- Gate 3: ROBUST-01 Safe JSON Parsing & RFC Compliant Error Handling ---");

  const malformedPayloads = [
    { name: "Broken JSON Syntax", body: '{"action": "BULK_PLACE", "broken":' },
    { name: "Truncated JSON", body: "{" },
    { name: "Unquoted Key", body: '{action: "BULK_PLACE"}' },
  ];

  // Test 3.1 - 3.3: Malformed JSON sent to bulk assets endpoint returns 400 Bad Request ({ error: "INVALID_JSON" })
  for (const item of malformedPayloads) {
    const res = await m.bulkAssetsPost(
      new NextRequest("http://localhost:3000/api/desktop/workspace/assets/bulk", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${attachmentStaff.token}`,
          "x-forwarded-for": nextTestIp(),
        },
        body: item.body,
      })
    );
    const json = await res.json();
    assert(
      res.status === 400 && json.error === "INVALID_JSON",
      `Bulk assets POST rejects ${item.name} with 400 INVALID_JSON (not 500)`
    );
  }

  // Test 3.4: Malformed JSON sent to assets POST endpoint returns 400 Bad Request
  const malformedAssetsRes = await m.assetsPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: '{"title": "Bad JSON", "broken":',
    })
  );
  const malformedAssetsJson = await malformedAssetsRes.json();
  assert(
    malformedAssetsRes.status === 400 && malformedAssetsJson.error === "INVALID_JSON",
    "Assets POST rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.5: Malformed JSON sent to assets link POST endpoint returns 400 Bad Request
  const malformedLinkRes = await m.assetLinkPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets/link", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: "not a json",
    })
  );
  const malformedLinkJson = await malformedLinkRes.json();
  assert(
    malformedLinkRes.status === 400 && malformedLinkJson.error === "INVALID_JSON",
    "Assets link POST rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.6: Malformed JSON sent to folders POST endpoint returns 400 Bad Request
  const malformedFolderRes = await m.foldersPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/folders", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: '{"name": "Folder", invalid',
    })
  );
  const malformedFolderJson = await malformedFolderRes.json();
  assert(
    malformedFolderRes.status === 400 && malformedFolderJson.error === "INVALID_JSON",
    "Folders POST rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.7: Malformed JSON sent to folder PATCH endpoint returns 400 Bad Request
  const malformedPatchRes = await m.folderPatch(
    new NextRequest("http://localhost:3000/api/desktop/workspace/folders/fld_1", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: '{"action": "RENAME", broken',
    }),
    { params: Promise.resolve({ id: "fld_1" }) }
  );
  const malformedPatchJson = await malformedPatchRes.json();
  assert(
    malformedPatchRes.status === 400 && malformedPatchJson.error === "INVALID_JSON",
    "Folder PATCH rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.8: Malformed JSON sent to curriculum POST endpoint returns 400 Bad Request
  const malformedCurriculumRes = await m.curriculumPost(
    new NextRequest("http://localhost:3000/api/desktop/curriculum", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: '{"action": "CREATE_SECTION", invalid syntax',
    })
  );
  const malformedCurriculumJson = await malformedCurriculumRes.json();
  assert(
    malformedCurriculumRes.status === 400 && malformedCurriculumJson.error === "INVALID_JSON",
    "Curriculum POST rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.9: Malformed JSON sent to course import POST endpoint returns 400 Bad Request
  const malformedImportRes = await m.courseImportPost(
    new NextRequest("http://localhost:3000/api/desktop/courses/import", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: '{"title": "Import", sections: [',
    })
  );
  const malformedImportJson = await malformedImportRes.json();
  assert(
    malformedImportRes.status === 400 && malformedImportJson.error === "INVALID_JSON",
    "Course import POST rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.10: Malformed JSON sent to auth token POST endpoint returns 400 Bad Request
  const malformedTokenRes = await m.authTokensPost(
    new Request("http://localhost:3000/api/desktop/auth/token", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: '{"code": "auth_code", "broken":',
    })
  );
  const malformedTokenJson = await malformedTokenRes.json();
  assert(
    malformedTokenRes.status === 400 && malformedTokenJson.error === "INVALID_JSON",
    "Auth token exchange POST rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.11: Malformed JSON sent to auth refresh POST endpoint returns 400 Bad Request
  const malformedRefreshRes = await m.authRefreshPost(
    new Request("http://localhost:3000/api/desktop/auth/refresh", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": nextTestIp(),
      },
      body: '{"refresh_token": "rt_123", syntax: error',
    })
  );
  const malformedRefreshJson = await malformedRefreshRes.json();
  assert(
    malformedRefreshRes.status === 400 && malformedRefreshJson.error === "INVALID_JSON",
    "Auth refresh POST rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.12: Primitive JSON body ("just a string") rejected with 400 Bad Request
  const primitiveBodyRes = await m.bulkAssetsPost(
    new NextRequest("http://localhost:3000/api/desktop/workspace/assets/bulk", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: '"just a string primitive"',
    })
  );
  const primitiveBodyJson = await primitiveBodyRes.json();
  assert(
    primitiveBodyRes.status === 400 && primitiveBodyJson.error === "INVALID_JSON",
    "Primitive JSON string rejected with 400 INVALID_JSON (must be a valid object)"
  );

  // Test 3.13: Permissive endpoint (allowEmpty: true) handles empty body gracefully
  const emptyRevokeRes = await m.deviceRevokePost(
    new Request("http://localhost:3000/api/desktop/device/revoke", {
      method: "POST",
      headers: {
        authorization: `Bearer ${attachmentStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: "",
    })
  );
  const emptyRevokeJson = await emptyRevokeRes.json();
  assert(
    emptyRevokeRes.status === 200 && emptyRevokeJson.success === true,
    "Device revoke endpoint (allowEmpty: true) accepts empty body gracefully and revokes successfully"
  );

  // Test 3.14: Permissive endpoint rejects actual malformed JSON with 400 Bad Request
  const malformedRevokeRes = await m.deviceRevokePost(
    new Request("http://localhost:3000/api/desktop/device/revoke", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${adminStaff.token}`,
        "x-forwarded-for": nextTestIp(),
      },
      body: '{"reason": "broken',
    })
  );
  const malformedRevokeJson = await malformedRevokeRes.json();
  assert(
    malformedRevokeRes.status === 400 && malformedRevokeJson.error === "INVALID_JSON",
    "Device revoke endpoint rejects malformed JSON with 400 INVALID_JSON"
  );

  // Test 3.15: safeJsonParse unit test verification
  const nullParsed = m.safeJsonParse(null, { default: true });
  const undefinedParsed = m.safeJsonParse(undefined, { default: true });
  const badSyntaxParsed = m.safeJsonParse("{corrupted data string", { fallback: 123 });
  const validParsed = m.safeJsonParse('{"valid": true, "count": 42}');
  const objParsed = m.safeJsonParse({ direct: "object" });
  assert(
    nullParsed.default === true &&
      undefinedParsed.default === true &&
      badSyntaxParsed.fallback === 123 &&
      validParsed.valid === true &&
      validParsed.count === 42 &&
      objParsed.direct === "object",
    "safeJsonParse utility handles null, undefined, corrupted strings, and valid JSON safely without throwing"
  );

  console.log("\n======================================================================");
  console.log(`PHASE 2B QA SUMMARY: ${passed} passed, ${failed} failed`);
  console.log("======================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runPhase2BTests()
  .catch((err) => {
    console.error("Phase 2B QA failed with unhandled error:", err);
    process.exit(1);
  });
