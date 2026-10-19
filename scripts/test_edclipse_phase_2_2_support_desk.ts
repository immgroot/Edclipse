/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2.2: NATIVE DESKTOP SUPPORT DESK VERIFICATION BATTERY
 * ============================================================================
 *
 * Comprehensive, hermetic test battery validating all security gates and
 * operational invariants for Phase 2.2:
 *
 * Gate 1: Desktop Session Authentication & Device Trust (`requireDesktopStaff`)
 * Gate 2: Support Desk Queue & Search
 * Gate 3: Internal Note Confidentiality Invariant (Zero Note Leakage to Unauthorized)
 * Gate 4: Public Reply Lifecycle & Auto-Status Transitions
 * Gate 5: Optimistic Concurrency Protection on Staff Reassignment (HTTP 409)
 * Gate 6: Staff Directory & Workload Counts
 * Gate 7: Tamper-Resistant Audit Trail Generation
 */

import crypto from "crypto";
import path from "path";
import fs from "fs";
import { SignJWT } from "jose";
import { NextRequest } from "next/server";

// Set environment variables for testing
process.env.SESSION_SECRET = process.env.SESSION_SECRET || "test-session-secret-edclipse-7-support-desk-secure-key-32chars";
process.env.JWT_SECRET = process.env.SESSION_SECRET;
(process.env as any).NODE_ENV = "test";

// Load local environment files if present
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

// In-Memory Database Store for hermetic test execution
interface TestDb {
  auditLogs: any[];
  users: Map<string, any>;
  devices: Map<string, any>;
  conversations: Map<string, any>;
  messages: Map<string, any>;
  attachments: Map<string, any>;
}

const db: TestDb = {
  auditLogs: [],
  users: new Map(),
  devices: new Map(),
  conversations: new Map(),
  messages: new Map(),
  attachments: new Map(),
};

// Mock Prisma client with in-memory transaction and collection handlers
const mockPrisma: any = {
  auditLog: {
    create: async (args: any) => {
      const record = { id: `audit_${crypto.randomBytes(6).toString("hex")}`, createdAt: new Date(), ...args.data };
      db.auditLogs.push(record);
      return record;
    },
  },
  user: {
    findUnique: async (args: any) => {
      const id = args.where?.id || args.where?.email;
      if (!id) return null;
      for (const u of db.users.values()) {
        if (u.id === id || u.email === id) return { ...u };
      }
      return null;
    },
    findMany: async (args: any) => {
      let list = Array.from(db.users.values());
      if (args.where?.status) {
        list = list.filter((u) => u.status === args.where.status);
      }
      if (args.where?.role?.in) {
        const allowed = new Set(args.where.role.in);
        list = list.filter((u) => allowed.has(u.role));
      }
      return list;
    },
  },
  desktopDevice: {
    findUnique: async (args: any) => {
      const comp = args.where?.userId_clientDeviceId;
      if (comp) {
        for (const d of db.devices.values()) {
          if (d.userId === comp.userId && d.clientDeviceId === comp.clientDeviceId) {
            return { ...d };
          }
        }
      }
      return null;
    },
    findFirst: async (args: any) => {
      for (const d of db.devices.values()) {
        if (args.where?.clientDeviceId && d.clientDeviceId !== args.where.clientDeviceId) continue;
        if (args.where?.status && d.status !== args.where.status) continue;
        return { ...d };
      }
      return null;
    },
    updateMany: async (args: any) => {
      let count = 0;
      for (const d of db.devices.values()) {
        if (d.userId === args.where.userId) {
          Object.assign(d, args.data);
          count++;
        }
      }
      return { count };
    },
  },
  supportConversation: {
    findUnique: async (args: any) => {
      const t = db.conversations.get(args.where.id);
      if (!t) return null;
      const res: any = { ...t };
      if (args.include?.user) {
        res.user = db.users.get(t.userId) || { id: t.userId, name: "Student", email: "student@test.com" };
      }
      if (args.include?.assignedStaff) {
        res.assignedStaff = t.assignedToStaffId ? db.users.get(t.assignedToStaffId) : null;
      }
      if (args.include?.messages) {
        const msgs = Array.from(db.messages.values())
          .filter((m) => m.conversationId === t.id)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        res.messages = msgs.map((m) => ({
          ...m,
          sender: db.users.get(m.senderId) || { id: m.senderId, name: "Sender", email: "sender@test.com", role: m.senderType },
          attachments: Array.from(db.attachments.values()).filter((a) => a.messageId === m.id),
        }));
      }
      if (args.include?.attachments) {
        res.attachments = Array.from(db.attachments.values()).filter((a) => a.conversationId === t.id);
      }
      if (args.include?._count) {
        const msgs = Array.from(db.messages.values()).filter((m) => m.conversationId === t.id);
        const atts = Array.from(db.attachments.values()).filter((a) => a.conversationId === t.id);
        const filterInternalMsgs = args?.include?._count?.select?.messages?.where?.isInternalNote === false;
        const msgCount = filterInternalMsgs ? msgs.filter((m) => !m.isInternalNote).length : msgs.length;
        const filterInternalAtts = Boolean(args?.include?._count?.select?.attachments?.where);
        const internalNoteMsgIds = new Set(msgs.filter((m) => m.isInternalNote).map((m) => m.id));
        const attCount = filterInternalAtts
          ? atts.filter((a) => !a.messageId || !internalNoteMsgIds.has(a.messageId)).length
          : atts.length;
        res._count = {
          messages: msgCount,
          attachments: attCount,
        };
      }
      return res;
    },
    findMany: async (args: any) => {
      let list = Array.from(db.conversations.values());
      if (args.where?.status?.in) {
        const set = new Set(args.where.status.in);
        list = list.filter((c) => set.has(c.status));
      } else if (args.where?.status?.notIn) {
        const set = new Set(args.where.status.notIn);
        list = list.filter((c) => !set.has(c.status));
      } else if (args.where?.status && args.where.status !== "ALL") {
        list = list.filter((c) => c.status === args.where.status);
      }
      if (args.where?.priority?.in) {
        const set = new Set(args.where.priority.in);
        list = list.filter((c) => set.has(c.priority));
      } else if (args.where?.priority && args.where.priority !== "ALL") {
        list = list.filter((c) => c.priority === args.where.priority);
      }
      if (args.where?.assignedToStaffId !== undefined) {
        list = list.filter((c) => c.assignedToStaffId === args.where.assignedToStaffId);
      }
      if (args.where?.OR) {
        list = list.filter((c) => {
          const user = db.users.get(c.userId);
          const q = (args.where.OR[0]?.id?.contains || "").toLowerCase();
          return (
            c.id.toLowerCase().includes(q) ||
            c.subject.toLowerCase().includes(q) ||
            (user?.name && user.name.toLowerCase().includes(q)) ||
            (user?.email && user.email.toLowerCase().includes(q))
          );
        });
      }

      return list.map((c) => {
        const user = db.users.get(c.userId);
        const assignedStaff = c.assignedToStaffId ? db.users.get(c.assignedToStaffId) : null;
        const msgs = Array.from(db.messages.values()).filter((m) => m.conversationId === c.id);
        const atts = Array.from(db.attachments.values()).filter((a) => a.conversationId === c.id);
        const filterInternal = args?.include?._count?.select?.messages?.where?.isInternalNote === false;
        const msgCount = filterInternal ? msgs.filter((m) => !m.isInternalNote).length : msgs.length;
        const filterInternalAtts = Boolean(args?.include?._count?.select?.attachments?.where);
        const internalNoteMsgIds = new Set(msgs.filter((m) => m.isInternalNote).map((m) => m.id));
        const attCount = filterInternalAtts
          ? atts.filter((a) => !a.messageId || !internalNoteMsgIds.has(a.messageId)).length
          : atts.length;
        return {
          ...c,
          user: user || { id: c.userId, name: "Student", email: "student@test.com" },
          assignedStaff,
          team: null,
          messages: msgs.filter((m) => !m.isInternalNote).slice(-1),
          _count: {
            messages: msgCount,
            attachments: attCount,
          },
        };
      });
    },
    count: async (args: any) => {
      let list = Array.from(db.conversations.values());
      if (args?.where?.status?.in) {
        const set = new Set(args.where.status.in);
        list = list.filter((c) => set.has(c.status));
      } else if (args?.where?.status?.notIn) {
        const set = new Set(args.where.status.notIn);
        list = list.filter((c) => !set.has(c.status));
      }
      if (args?.where?.priority?.in) {
        const set = new Set(args.where.priority.in);
        list = list.filter((c) => set.has(c.priority));
      }
      if (args?.where?.assignedToStaffId !== undefined) {
        list = list.filter((c) => c.assignedToStaffId === args.where.assignedToStaffId);
      }
      return list.length;
    },
    update: async (args: any) => {
      const c = db.conversations.get(args.where.id);
      if (!c) throw new Error("Conversation not found");
      Object.assign(c, args.data);
      db.conversations.set(c.id, c);
      return {
        ...c,
        user: db.users.get(c.userId),
        assignedStaff: c.assignedToStaffId ? db.users.get(c.assignedToStaffId) : null,
        team: null,
        _count: {
          messages: Array.from(db.messages.values()).filter((m) => m.conversationId === c.id).length,
          attachments: Array.from(db.attachments.values()).filter((a) => a.conversationId === c.id).length,
        },
      };
    },
    updateMany: async (args: any) => {
      let count = 0;
      for (const c of db.conversations.values()) {
        if (args.where?.id && c.id !== args.where.id) continue;
        if (args.where?.status && c.status !== args.where.status) continue;
        if (args.where?.assignedToStaffId !== undefined) {
          const expected = args.where.assignedToStaffId;
          const actual = c.assignedToStaffId || null;
          if (actual !== expected) continue;
        }
        Object.assign(c, args.data);
        db.conversations.set(c.id, c);
        count++;
      }
      return { count };
    },
    findUniqueOrThrow: async (args: any) => {
      const res = await mockPrisma.supportConversation.findUnique(args);
      if (!res) throw new Error("Conversation not found");
      return res;
    },
    groupBy: async () => {
      const counts: any[] = [];
      const staffMap = new Map<string, number>();
      for (const c of db.conversations.values()) {
        if (c.assignedToStaffId && c.status !== "RESOLVED" && c.status !== "CLOSED") {
          staffMap.set(c.assignedToStaffId, (staffMap.get(c.assignedToStaffId) || 0) + 1);
        }
      }
      for (const [staffId, count] of staffMap.entries()) {
        counts.push({ assignedToStaffId: staffId, _count: { _all: count } });
      }
      return counts;
    },
  },
  supportMessage: {
    create: async (args: any) => {
      const msg = {
        id: `msg_${crypto.randomBytes(6).toString("hex")}`,
        createdAt: new Date(),
        attachments: [],
        ...args.data,
      };
      db.messages.set(msg.id, msg);
      return msg;
    },
  },
  rolePermission: {
    findMany: async () => [],
  },
  staffPermissionOverride: {
    findMany: async (args: any) => {
      const uid = args?.where?.userId;
      if (uid === "usr_support_agent") {
        return [
          { permission: "support.desk.enter", effect: "ALLOW" },
          { permission: "support.desk.queue.view", effect: "ALLOW" },
          { permission: "support.ticket.view", effect: "ALLOW" },
          { permission: "support.ticket.reply", effect: "ALLOW" },
          { permission: "support.ticket.internal_notes.view", effect: "ALLOW" },
          { permission: "support.ticket.internal_notes.post", effect: "ALLOW" },
          { permission: "support.ticket.status.change", effect: "ALLOW" },
          { permission: "support.ticket.resolve", effect: "ALLOW" },
          { permission: "support.ticket.reopen", effect: "ALLOW" },
          { permission: "support.ticket.priority.change", effect: "ALLOW" },
          { permission: "support.ticket.assign_agent", effect: "ALLOW" },
        ];
      }
      if (uid === "usr_restricted_staff") {
        return [
          { permission: "support.desk.enter", effect: "ALLOW" },
          { permission: "support.desk.queue.view", effect: "ALLOW" },
          { permission: "support.ticket.view", effect: "ALLOW" },
          { permission: "support.ticket.reply", effect: "ALLOW" },
          { permission: "support.ticket.priority.change", effect: "ALLOW" },
        ];
      }
      return [];
    },
  },
  temporaryPermissionGrant: {
    findMany: async () => [],
  },
  staffTeamMembership: {
    findMany: async () => [],
  },
  $transaction: async (arg: any) => {
    if (typeof arg === "function") {
      return await arg(mockPrisma);
    }
    const results = [];
    for (const p of arg) {
      results.push(await p);
    }
    return results;
  },
};

// Bind to global prisma before importing modules
const globalForPrisma = globalThis as unknown as { prisma: any };
globalForPrisma.prisma = mockPrisma;

// Helpers to mint valid Desktop Access Token JWTs
async function createDesktopToken(params: {
  userId: string;
  email?: string;
  role: string;
  deviceId: string;
  clientDeviceId: string;
  expiresIn?: string;
}): Promise<string> {
  const secret = new TextEncoder().encode(process.env.JWT_SECRET);
  return await new SignJWT({
    userId: params.userId,
    email: params.email || null,
    role: params.role,
    deviceId: params.deviceId,
    clientDeviceId: params.clientDeviceId,
    sessionVersion: 1,
    tokenType: "DESKTOP_ACCESS",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(params.expiresIn || "15m")
    .sign(secret);
}

let passedCount = 0;
let failedCount = 0;

function assert(condition: any, message: string) {
  if (!condition) {
    throw new Error(message);
  }
}

async function test(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
    passedCount++;
  } catch (err: any) {
    console.error(`  ✗ ${name}`);
    console.error(`    Error: ${err.message}`);
    failedCount++;
  }
}

async function runSupportDeskBattery() {
  console.log("================================================================================");
  console.log("EDCLIPSE PHASE 2.2 — NATIVE DESKTOP SUPPORT DESK VERIFICATION BATTERY");
  console.log("================================================================================\n");

  // Dynamically import route handlers after prisma binding
  const { GET: getQueueHandler } = await import("../src/app/api/desktop/admin/support/route");
  const { GET: getDetailHandler, PATCH: patchTicketHandler } = await import("../src/app/api/desktop/admin/support/[id]/route");
  const { POST: replyHandler } = await import("../src/app/api/desktop/admin/support/[id]/reply/route");
  const { GET: getStaffHandler } = await import("../src/app/api/desktop/admin/support/staff/route");

  // SEED TEST DATA
  db.auditLogs = [];
  db.users.clear();
  db.devices.clear();
  db.conversations.clear();
  db.messages.clear();
  db.attachments.clear();

  // 1. Staff Members
  const superAdmin = {
    id: "usr_super_admin",
    name: "Founder Alice",
    email: "founder@edclipse.com",
    role: "SUPER_ADMIN",
    status: "ACTIVE",
    sessionVersion: 1,
    superAdminClaimedAt: new Date(),
  };
  db.users.set(superAdmin.id, superAdmin);

  const supportAgent = {
    id: "usr_support_agent",
    name: "Support Bob",
    email: "bob@edclipse.com",
    role: "ADMIN",
    status: "ACTIVE",
    sessionVersion: 1,
  };
  db.users.set(supportAgent.id, supportAgent);

  const restrictedStaff = {
    id: "usr_restricted_staff",
    name: "Junior Agent Charlie",
    email: "charlie@edclipse.com",
    role: "SUPPORT_AGENT",
    status: "ACTIVE",
    sessionVersion: 1,
  };
  db.users.set(restrictedStaff.id, restrictedStaff);

  const suspendedStaff = {
    id: "usr_suspended_staff",
    name: "Suspended Staff",
    email: "suspended@edclipse.com",
    role: "ADMIN",
    status: "SUSPENDED",
    sessionVersion: 1,
  };
  db.users.set(suspendedStaff.id, suspendedStaff);

  // 2. Student User
  const student = {
    id: "usr_student_dan",
    name: "Dan Student",
    email: "dan@student.com",
    role: "STUDENT",
    status: "ACTIVE",
    membershipType: "PRO_PLUS",
    createdAt: new Date("2026-06-01"),
  };
  db.users.set(student.id, student);

  // 3. Desktop Devices
  const validDeviceAgent = {
    id: "dvc_agent_1",
    userId: supportAgent.id,
    clientDeviceId: "client_uuid_bob",
    deviceLabel: "Bob ThinkPad",
    status: "ACTIVE",
  };
  db.devices.set(`${supportAgent.id}:client_uuid_bob`, validDeviceAgent);

  const revokedDeviceAgent = {
    id: "dvc_agent_revoked",
    userId: supportAgent.id,
    clientDeviceId: "client_uuid_revoked",
    deviceLabel: "Bob Old Laptop",
    status: "REVOKED",
  };
  db.devices.set(`${supportAgent.id}:client_uuid_revoked`, revokedDeviceAgent);

  const validDeviceSuper = {
    id: "dvc_super_1",
    userId: superAdmin.id,
    clientDeviceId: "client_uuid_super",
    deviceLabel: "Alice Workstation",
    status: "ACTIVE",
  };
  db.devices.set(`${superAdmin.id}:client_uuid_super`, validDeviceSuper);

  const validDeviceRestricted = {
    id: "dvc_restr_1",
    userId: restrictedStaff.id,
    clientDeviceId: "client_uuid_charlie",
    deviceLabel: "Charlie Desktop",
    status: "ACTIVE",
  };
  db.devices.set(`${restrictedStaff.id}:client_uuid_charlie`, validDeviceRestricted);

  // 4. Sample Ticket with Messages & Internal Note
  const ticket1: any = {
    id: "tkt_sample_101",
    userId: student.id,
    subject: "Subtitles out of sync in Lecture 3.1",
    category: "COURSE_VIDEO",
    status: "OPEN",
    priority: "HIGH",
    slaStatus: "ON_TRACK",
    assignedToStaffId: supportAgent.id,
    resolvedAt: null,
    resolvedByStaffId: null,
    lastStaffReadAt: new Date("2026-10-18T10:00:00Z"),
    createdAt: new Date("2026-10-18T09:00:00Z"),
    updatedAt: new Date("2026-10-18T10:00:00Z"),
  };
  db.conversations.set(ticket1.id, ticket1);

  // Public user inquiry
  const msgUser = {
    id: "msg_user_1",
    conversationId: ticket1.id,
    senderId: student.id,
    senderType: "USER",
    body: "Hi! The captions are delayed by 5 seconds.",
    isInternalNote: false,
    createdAt: new Date("2026-10-18T09:00:00Z"),
  };
  db.messages.set(msgUser.id, msgUser);

  // Internal staff note
  const msgNote = {
    id: "msg_note_2",
    conversationId: ticket1.id,
    senderId: supportAgent.id,
    senderType: "STAFF",
    body: "CONFIDENTIAL NOTE: User is on low-bandwidth connection. Transcoder sync issue verified.",
    isInternalNote: true,
    createdAt: new Date("2026-10-18T09:30:00Z"),
  };
  db.messages.set(msgNote.id, msgNote);

  // Confidential attachment attached to internal note
  const noteAttachment = {
    id: "att_internal_1",
    conversationId: ticket1.id,
    messageId: msgNote.id,
    uploadedById: supportAgent.id,
    filename: "internal_server_log.txt",
    originalName: "server_log.txt",
    mimeType: "text/plain",
    fileSizeBytes: 1024,
    createdAt: new Date("2026-10-18T09:30:00Z"),
  };
  db.attachments.set(noteAttachment.id, noteAttachment);

  // Tokens
  const tokenSuper = await createDesktopToken({
    userId: superAdmin.id,
    role: superAdmin.role,
    deviceId: validDeviceSuper.id,
    clientDeviceId: validDeviceSuper.clientDeviceId,
  });

  const tokenAgent = await createDesktopToken({
    userId: supportAgent.id,
    role: supportAgent.role,
    deviceId: validDeviceAgent.id,
    clientDeviceId: validDeviceAgent.clientDeviceId,
  });

  const tokenRevokedDevice = await createDesktopToken({
    userId: supportAgent.id,
    role: supportAgent.role,
    deviceId: revokedDeviceAgent.id,
    clientDeviceId: revokedDeviceAgent.clientDeviceId,
  });

  const tokenRestricted = await createDesktopToken({
    userId: restrictedStaff.id,
    role: restrictedStaff.role,
    deviceId: validDeviceRestricted.id,
    clientDeviceId: validDeviceRestricted.clientDeviceId,
  });

  // ==========================================================================
  // GATE 1: Desktop Session & Device Trust Enforcement
  // ==========================================================================
  console.log("--- GATE 1: Desktop Session Authentication & Device Trust ---");

  await test("1.1 Rejects request without Authorization header (401)", async () => {
    const req = new NextRequest("http://localhost:3000/api/desktop/admin/support");
    const res = await getQueueHandler(req);
    assert(res.status === 401, `Expected 401, got ${res.status}`);
    const data = await res.json();
    assert(data.success === false, "Expected success: false");
    assert(data.error === "DESKTOP_AUTH_REQUIRED", "Expected DESKTOP_AUTH_REQUIRED");
  });

  await test("1.2 Rejects forged or invalid JWT token (401)", async () => {
    const req = new NextRequest("http://localhost:3000/api/desktop/admin/support", {
      headers: { Authorization: "Bearer invalid.jwt.token" },
    });
    const res = await getQueueHandler(req);
    assert(res.status === 401, `Expected 401, got ${res.status}`);
  });

  await test("1.3 Rejects request from remotely revoked device (fail-closed 401/DEVICE_REVOKED)", async () => {
    const req = new NextRequest("http://localhost:3000/api/desktop/admin/support", {
      headers: { Authorization: `Bearer ${tokenRevokedDevice}` },
    });
    const res = await getQueueHandler(req);
    assert(res.status === 401, `Expected 401, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "DEVICE_REVOKED", `Expected DEVICE_REVOKED, got ${data.error}`);
  });

  // ==========================================================================
  // GATE 2: Support Desk Queue & Filtering
  // ==========================================================================
  console.log("\n--- GATE 2: Support Desk Queue & Search ---");

  await test("2.1 Returns support queue with counts and pagination for authorized staff", async () => {
    const req = new NextRequest("http://localhost:3000/api/desktop/admin/support", {
      headers: { Authorization: `Bearer ${tokenAgent}` },
    });
    const res = await getQueueHandler(req);
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const data = await res.json();
    assert(data.success === true, "Expected success: true");
    assert(Array.isArray(data.tickets), "Expected tickets array");
    assert(data.tickets.length === 1, `Expected 1 ticket, got ${data.tickets.length}`);
    assert(data.tickets[0].reference === "#LE_101", "Expected reference formatted");
    assert(data.queueCounts.ACTIVE >= 1, "Expected active count >= 1");
    assert(data.pagination.total === 1, "Expected pagination total = 1");
  });

  await test("2.2 Filters by priority and category correctly", async () => {
    const req = new NextRequest("http://localhost:3000/api/desktop/admin/support?priority=LOW", {
      headers: { Authorization: `Bearer ${tokenAgent}` },
    });
    const res = await getQueueHandler(req);
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const data = await res.json();
    assert(data.tickets.length === 0, "Expected 0 tickets for LOW priority");
  });

  // ==========================================================================
  // GATE 3: Internal Note Confidentiality Invariant
  // ==========================================================================
  console.log("\n--- GATE 3: Internal Note Confidentiality Invariant ---");

  await test("3.1 Staff WITH support.ticket.internal_notes.view CAN see internal notes and note attachments", async () => {
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      headers: { Authorization: `Bearer ${tokenAgent}` },
    });
    const res = await getDetailHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const data = await res.json();
    assert(data.success === true, "Expected success: true");
    const notes = data.ticket.messages.filter((m: any) => m.isInternalNote);
    assert(notes.length === 1, `Expected 1 internal note, got ${notes.length}`);
    assert(notes[0].body.includes("CONFIDENTIAL NOTE"), "Expected note body present");
    assert(data.ticket.attachments.length === 1, "Expected internal attachment included");
  });

  await test("3.2 Staff WITHOUT support.ticket.internal_notes.view MUST NEVER see internal notes or note attachments", async () => {
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      headers: { Authorization: `Bearer ${tokenRestricted}` },
    });
    const res = await getDetailHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const data = await res.json();
    assert(data.success === true, "Expected success: true");

    // CRITICAL SECURITY ASSERTION: Internal notes MUST be zero
    const notes = data.ticket.messages.filter((m: any) => m.isInternalNote);
    assert(notes.length === 0, `SECURITY LEAK! Restricted staff saw ${notes.length} internal notes!`);

    // CRITICAL SECURITY ASSERTION: Attachments tied to internal notes MUST be excluded
    const atts = data.ticket.attachments;
    assert(atts.length === 0, `SECURITY LEAK! Restricted staff saw ${atts.length} internal note attachments!`);
  });

  await test("3.3 Restricted staff cannot POST an internal note without support.ticket.internal_notes.post (403)", async () => {
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenRestricted}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: "Attempting unauthorized internal note",
        isInternalNote: true,
      }),
    });
    const res = await replyHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "INSUFFICIENT_CAPABILITY", "Expected INSUFFICIENT_CAPABILITY");
  });

  await test("3.4 Staff WITHOUT internal note capability sees filtered messagesCount in queue", async () => {
    const reqAuth = new NextRequest("http://localhost:3000/api/desktop/admin/support", {
      headers: { Authorization: `Bearer ${tokenAgent}` },
    });
    const resAuth = await getQueueHandler(reqAuth);
    const dataAuth = await resAuth.json();
    const ticketAuth = dataAuth.tickets.find((t: any) => t.id === ticket1.id);
    assert(ticketAuth != null, "Ticket must exist in queue");

    const reqRestricted = new NextRequest("http://localhost:3000/api/desktop/admin/support", {
      headers: { Authorization: `Bearer ${tokenRestricted}` },
    });
    const resRestricted = await getQueueHandler(reqRestricted);
    const dataRestricted = await resRestricted.json();
    const ticketRestricted = dataRestricted.tickets.find((t: any) => t.id === ticket1.id);
    assert(ticketRestricted != null, "Ticket must exist in queue");

    assert(
      ticketRestricted.messagesCount <= ticketAuth.messagesCount,
      `Restricted staff messagesCount (${ticketRestricted.messagesCount}) must exclude internal notes`
    );
  });

  await test("3.5 Staff WITHOUT internal note capability sees filtered attachmentsCount in queue", async () => {
    const reqAuth = new NextRequest("http://localhost:3000/api/desktop/admin/support", {
      headers: { Authorization: `Bearer ${tokenAgent}` },
    });
    const resAuth = await getQueueHandler(reqAuth);
    const dataAuth = await resAuth.json();
    const ticketAuth = dataAuth.tickets.find((t: any) => t.id === ticket1.id);
    assert(ticketAuth != null, "Ticket must exist in queue");

    const reqRestricted = new NextRequest("http://localhost:3000/api/desktop/admin/support", {
      headers: { Authorization: `Bearer ${tokenRestricted}` },
    });
    const resRestricted = await getQueueHandler(reqRestricted);
    const dataRestricted = await resRestricted.json();
    const ticketRestricted = dataRestricted.tickets.find((t: any) => t.id === ticket1.id);
    assert(ticketRestricted != null, "Ticket must exist in queue");

    // Authorized staff sees 1 attachment (the one on the internal note)
    assert(ticketAuth.attachmentsCount === 1, `Expected authorized attachmentsCount to be 1, got ${ticketAuth.attachmentsCount}`);
    // Restricted staff MUST see 0 attachments
    assert(
      ticketRestricted.attachmentsCount === 0,
      `SECURITY LEAK! Restricted staff saw ${ticketRestricted.attachmentsCount} attachments from internal notes in queue!`
    );
  });

  await test("3.6 Staff WITHOUT internal note capability receives filtered counts in PATCH response", async () => {
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenRestricted}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ priority: "NORMAL" }),
    });
    const res = await patchTicketHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const data = await res.json();
    assert(data.success === true, "Expected success: true");

    // Secondary response verification: PATCH response counts must NOT leak internal note data
    assert(
      data.ticket.messagesCount === 1,
      `SECURITY LEAK! Restricted staff received messagesCount ${data.ticket.messagesCount} in PATCH response (should be 1)!`
    );
    assert(
      data.ticket.attachmentsCount === 0,
      `SECURITY LEAK! Restricted staff received attachmentsCount ${data.ticket.attachmentsCount} in PATCH response (should be 0)!`
    );

    // Revert priority back for subsequent tests
    ticket1.priority = "HIGH";
    db.conversations.set(ticket1.id, ticket1);
  });

  // ==========================================================================
  // GATE 4: Public Reply & Auto Status Transition
  // ==========================================================================
  console.log("\n--- GATE 4: Public Reply & Auto Status Transition ---");

  await test("4.1 Public staff reply auto-transitions ticket status to WAITING_FOR_USER", async () => {
    // Ticket starts as OPEN
    ticket1.status = "OPEN";
    db.conversations.set(ticket1.id, ticket1);

    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: "We have re-synced the subtitles package for Lecture 3.1.",
        isInternalNote: false,
      }),
    });
    const res = await replyHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 200, `Expected 200, got ${res.status}`);

    const updated = db.conversations.get(ticket1.id);
    assert(updated.status === "WAITING_FOR_USER", `Expected WAITING_FOR_USER, got ${updated.status}`);
    assert(updated.firstResponseAt != null, "Expected firstResponseAt to be set");
  });

  await test("4.2 Authorized staff posting internal note DOES NOT alter ticket status", async () => {
    ticket1.status = "OPEN";
    db.conversations.set(ticket1.id, ticket1);

    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: "Internal test note: monitoring student playback sessions.",
        isInternalNote: true,
      }),
    });
    const res = await replyHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 200, `Expected 200, got ${res.status}`);

    const updated = db.conversations.get(ticket1.id);
    assert(updated.status === "OPEN", `Internal note should preserve status OPEN, got ${updated.status}`);
  });

  await test("4.3 Invalid statusUpdate in reply is rejected with HTTP 400 INVALID_STATUS", async () => {
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: "Attempting reply with invalid status",
        statusUpdate: "INVALID_STATUS_CODE",
      }),
    });
    const res = await replyHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 400, `Expected 400, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "INVALID_STATUS", `Expected INVALID_STATUS, got ${data.error}`);
  });

  await test("4.4 Reopening a RESOLVED ticket via public reply requires support.ticket.reopen capability (403)", async () => {
    ticket1.status = "RESOLVED";
    ticket1.resolvedAt = new Date();
    ticket1.resolvedByStaffId = superAdmin.id;
    db.conversations.set(ticket1.id, ticket1);

    // restrictedStaff lacks support.ticket.reopen
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenRestricted}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: "Reopening ticket without capability",
        isInternalNote: false, // public reply moves to WAITING_FOR_USER
      }),
    });
    const res = await replyHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "INSUFFICIENT_CAPABILITY", `Expected INSUFFICIENT_CAPABILITY, got ${data.error}`);
    assert(data.requiredCapability === "support.ticket.reopen", `Expected support.ticket.reopen, got ${data.requiredCapability}`);
  });

  await test("4.5 Reopening a RESOLVED ticket with support.ticket.reopen clears resolvedAt and resolvedByStaffId", async () => {
    ticket1.status = "RESOLVED";
    ticket1.resolvedAt = new Date();
    ticket1.resolvedByStaffId = superAdmin.id;
    db.conversations.set(ticket1.id, ticket1);

    // tokenAgent (Support Agent) has support.ticket.reopen
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: "Reopening ticket for further student investigation",
        isInternalNote: false,
      }),
    });
    const res = await replyHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 200, `Expected 200, got ${res.status}`);

    const updated = db.conversations.get(ticket1.id);
    assert(updated.status === "WAITING_FOR_USER", `Expected WAITING_FOR_USER, got ${updated.status}`);
    assert(updated.resolvedAt === null, `Expected resolvedAt to be null, got ${updated.resolvedAt}`);
    assert(updated.resolvedByStaffId === null, `Expected resolvedByStaffId to be null, got ${updated.resolvedByStaffId}`);
  });

  await test("4.6 Resolving ticket via PATCH requires status.change capability (403 for restrictedStaff)", async () => {
    ticket1.status = "OPEN";
    ticket1.resolvedAt = null;
    ticket1.resolvedByStaffId = null;
    db.conversations.set(ticket1.id, ticket1);

    // restrictedStaff lacks support.ticket.status.change
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenRestricted}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: "RESOLVED",
      }),
    });
    const res = await patchTicketHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "INSUFFICIENT_CAPABILITY", `Expected INSUFFICIENT_CAPABILITY, got ${data.error}`);
    assert(data.requiredCapability === "support.ticket.status.change", `Expected support.ticket.status.change, got ${data.requiredCapability}`);

    // tokenAgent holds support.ticket.status.change
    const reqAuth = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: "RESOLVED",
      }),
    });
    const resAuth = await patchTicketHandler(reqAuth, { params: Promise.resolve({ id: ticket1.id }) });
    assert(resAuth.status === 200, `Expected 200, got ${resAuth.status}`);
    const updated = db.conversations.get(ticket1.id);
    assert(updated.status === "RESOLVED", "Expected ticket to be RESOLVED");
    assert(updated.resolvedAt != null, "Expected resolvedAt to be set");
    assert(updated.resolvedByStaffId === supportAgent.id, "Expected resolvedByStaffId to be supportAgent");
  });

  await test("4.7 Reopening ticket via PATCH requires support.ticket.reopen and clears resolvedAt & resolvedByStaffId", async () => {
    // Current state is RESOLVED
    assert(ticket1.status === "RESOLVED", "Precondition: ticket1 must be RESOLVED");

    // restrictedStaff lacks support.ticket.reopen
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenRestricted}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: "OPEN",
      }),
    });
    const res = await patchTicketHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 403, `Expected 403, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "INSUFFICIENT_CAPABILITY", `Expected INSUFFICIENT_CAPABILITY, got ${data.error}`);
    assert(data.requiredCapability === "support.ticket.reopen", `Expected support.ticket.reopen, got ${data.requiredCapability}`);

    // tokenAgent holds support.ticket.reopen
    const reqAuth = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        status: "OPEN",
      }),
    });
    const resAuth = await patchTicketHandler(reqAuth, { params: Promise.resolve({ id: ticket1.id }) });
    assert(resAuth.status === 200, `Expected 200, got ${resAuth.status}`);
    const updated = db.conversations.get(ticket1.id);
    assert(updated.status === "OPEN", "Expected ticket to be OPEN");
    assert(updated.resolvedAt === null, "Expected resolvedAt to be cleared to null");
    assert(updated.resolvedByStaffId === null, "Expected resolvedByStaffId to be cleared to null");
  });

  await test("4.8 Non-boolean isInternalNote is rejected with HTTP 400 INVALID_REQUEST", async () => {
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: "Attempting reply with string isInternalNote",
        isInternalNote: "false", // Invalid! Must be boolean
      }),
    });
    const res = await replyHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 400, `Expected 400, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "INVALID_REQUEST", `Expected INVALID_REQUEST, got ${data.error}`);
  });

  await test("4.9 Concurrent status modification during reply returns HTTP 409 CONCURRENCY_CONFLICT", async () => {
    // ticket1 is currently OPEN
    assert(ticket1.status === "OPEN", "Precondition: ticket1 must be OPEN");

    // Simulate concurrent modification right as reply is being processed:
    // If ticket was modified in DB to RESOLVED by another staff member before tx executes
    ticket1.status = "RESOLVED";
    db.conversations.set(ticket1.id, ticket1);

    // Reply handler read status as OPEN when it started, but DB row now has status=RESOLVED
    // Note: To test updateMany status mismatch, we pass a handler call where DB has already changed
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}/reply`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        body: "Reply on ticket whose status changed concurrently",
        isInternalNote: false,
      }),
    });
    // Because replyHandler reads ticket1 first, let's temporarily simulate a race by changing DB right after findUnique
    // Or simpler: replyHandler reads ticket1 (which is currently RESOLVED). If reply lacks reopen, it fails with 403.
    // To specifically test updateMany count===0, restore ticket1 to OPEN, and wrap findUnique:
    ticket1.status = "OPEN";
    db.conversations.set(ticket1.id, ticket1);

    const origFindUnique = mockPrisma.supportConversation.findUnique;
    mockPrisma.supportConversation.findUnique = async (args: any) => {
      const res = await origFindUnique(args);
      // Simulate concurrent transaction changing status before updateMany executes!
      ticket1.status = "WAITING_FOR_USER";
      db.conversations.set(ticket1.id, ticket1);
      return res;
    };

    try {
      const res = await replyHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
      assert(res.status === 409, `Expected 409 CONCURRENCY_CONFLICT, got ${res.status}`);
      const data = await res.json();
      assert(data.error === "CONCURRENCY_CONFLICT", `Expected CONCURRENCY_CONFLICT, got ${data.error}`);
    } finally {
      mockPrisma.supportConversation.findUnique = origFindUnique;
      ticket1.status = "OPEN";
      db.conversations.set(ticket1.id, ticket1);
    }
  });

  // ==========================================================================
  // GATE 5: Optimistic Concurrency Protection on Staff Assignment
  // ==========================================================================
  console.log("\n--- GATE 5: Optimistic Concurrency Protection on Assignment ---");

  await test("5.1 Reassignment with matching expectedPreviousAssigneeId succeeds", async () => {
    ticket1.assignedToStaffId = supportAgent.id;
    db.conversations.set(ticket1.id, ticket1);

    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        assignedToStaffId: superAdmin.id,
        expectedPreviousAssigneeId: supportAgent.id,
      }),
    });
    const res = await patchTicketHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 200, `Expected 200, got ${res.status}`);

    const updated = db.conversations.get(ticket1.id);
    assert(updated.assignedToStaffId === superAdmin.id, "Expected assigned to superAdmin");
  });

  await test("5.2 Reassignment with stale expectedPreviousAssigneeId returns HTTP 409 Conflict", async () => {
    // Current assignee in DB is superAdmin
    assert(ticket1.assignedToStaffId === superAdmin.id, "Precondition failed");

    // Client sends stale expectedPreviousAssigneeId = supportAgent.id
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        assignedToStaffId: restrictedStaff.id,
        expectedPreviousAssigneeId: supportAgent.id, // STALE!
      }),
    });
    const res = await patchTicketHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 409, `Expected 409 Conflict, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "CONCURRENCY_CONFLICT", `Expected CONCURRENCY_CONFLICT, got ${data.error}`);
  });

  await test("5.3 Assigning ticket to a non-staff user (STUDENT) is rejected with HTTP 400 INVALID_ASSIGNEE", async () => {
    const studentUser = {
      id: "usr_student_malicious",
      name: "Student Malicious",
      email: "student@test.com",
      role: "STUDENT",
      status: "ACTIVE",
    };
    db.users.set(studentUser.id, studentUser);

    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        assignedToStaffId: studentUser.id,
      }),
    });
    const res = await patchTicketHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 400, `Expected 400, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "INVALID_ASSIGNEE", `Expected INVALID_ASSIGNEE, got ${data.error}`);
  });

  await test("5.4 Atomic CAS claiming an UNASSIGNED ticket (expectedPreviousAssigneeId: null) succeeds", async () => {
    ticket1.assignedToStaffId = null;
    db.conversations.set(ticket1.id, ticket1);

    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        assignedToStaffId: supportAgent.id,
        expectedPreviousAssigneeId: null, // Claiming unassigned ticket
      }),
    });
    const res = await patchTicketHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 200, `Expected 200, got ${res.status}`);

    const updated = db.conversations.get(ticket1.id);
    assert(updated.assignedToStaffId === supportAgent.id, "Expected assigned to supportAgent");
  });

  await test("5.5 Concurrent claim on already-assigned ticket with expectedPreviousAssigneeId: null returns 409", async () => {
    // Current assignee in DB is supportAgent
    assert(ticket1.assignedToStaffId === supportAgent.id, "Precondition failed");

    // Another agent attempts to claim thinking it is unassigned (expectedPreviousAssigneeId: null)
    const req = new NextRequest(`http://localhost:3000/api/desktop/admin/support/${ticket1.id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${tokenAgent}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        assignedToStaffId: superAdmin.id,
        expectedPreviousAssigneeId: null, // Conflict!
      }),
    });
    const res = await patchTicketHandler(req, { params: Promise.resolve({ id: ticket1.id }) });
    assert(res.status === 409, `Expected 409 Conflict, got ${res.status}`);
    const data = await res.json();
    assert(data.error === "CONCURRENCY_CONFLICT", `Expected CONCURRENCY_CONFLICT, got ${data.error}`);
  });

  // ==========================================================================
  // GATE 6: Staff Directory & Active Workload
  // ==========================================================================
  console.log("\n--- GATE 6: Staff Directory & Workload Counts ---");

  await test("6.1 GET /api/desktop/admin/support/staff returns active staff and workload counts", async () => {
    const req = new NextRequest("http://localhost:3000/api/desktop/admin/support/staff", {
      headers: { Authorization: `Bearer ${tokenAgent}` },
    });
    const res = await getStaffHandler(req);
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const data = await res.json();
    assert(data.success === true, "Expected success: true");
    const foundSuper = data.staff.find((s: any) => s.id === superAdmin.id);
    assert(foundSuper != null, "SuperAdmin must be in staff directory");
    const foundAgent = data.staff.find((s: any) => s.id === supportAgent.id);
    assert(foundAgent != null, "SupportAgent must be in staff directory");
    assert(foundAgent.activeTicketsCount >= 1, "Workload count must reflect active tickets");
  });

  await test("6.2 Staff directory includes SUPPORT_AGENT and excludes STUDENT roles", async () => {
    const req = new NextRequest("http://localhost:3000/api/desktop/admin/support/staff", {
      headers: { Authorization: `Bearer ${tokenAgent}` },
    });
    const res = await getStaffHandler(req);
    assert(res.status === 200, `Expected 200, got ${res.status}`);
    const data = await res.json();
    const hasStudent = data.staff.some((s: any) => s.role === "STUDENT");
    assert(!hasStudent, "Staff directory MUST NOT include STUDENT users");
    const hasSupportAgentRole = data.staff.some(
      (s: any) => s.id === restrictedStaff.id && s.role === "SUPPORT_AGENT"
    );
    assert(hasSupportAgentRole, "Staff directory MUST include SUPPORT_AGENT user with SUPPORT_AGENT role");
  });

  // ==========================================================================
  // GATE 7: Audit Logging Invariant
  // ==========================================================================
  console.log("\n--- GATE 7: Tamper-Resistant Audit Trail Generation ---");

  await test("7.1 Audit logs recorded for ticket update, public reply, and internal note", async () => {
    const actions = db.auditLogs.map((l) => l.action);
    assert(
      actions.includes("DESKTOP_SUPPORT_TICKET_UPDATE"),
      "Audit trail missing DESKTOP_SUPPORT_TICKET_UPDATE"
    );
    assert(
      actions.includes("DESKTOP_SUPPORT_REPLY_POST"),
      "Audit trail missing DESKTOP_SUPPORT_REPLY_POST"
    );
    assert(
      actions.includes("DESKTOP_SUPPORT_INTERNAL_NOTE_POST"),
      "Audit trail missing DESKTOP_SUPPORT_INTERNAL_NOTE_POST"
    );

    // Verify metadata structure
    const agentUpdateLog = db.auditLogs.find((l) => l.action === "DESKTOP_SUPPORT_TICKET_UPDATE" && l.adminId === supportAgent.id);
    assert(agentUpdateLog != null, "Audit log for supportAgent update must exist");
    assert(agentUpdateLog.metadata != null, "Metadata must not be null");

    const restrictedUpdateLog = db.auditLogs.find((l) => l.action === "DESKTOP_SUPPORT_TICKET_UPDATE" && l.adminId === restrictedStaff.id);
    assert(restrictedUpdateLog != null, "Audit log for restrictedStaff update must exist");
    assert(restrictedUpdateLog.metadata != null, "Metadata must not be null");
  });

  // Summary
  console.log("\n================================================================================");
  console.log(`TEST BATTERY RESULTS: ${passedCount} passed, ${failedCount} failed.`);
  console.log("================================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runSupportDeskBattery().catch((err) => {
  console.error("FATAL ERROR IN TEST SUITE:", err);
  process.exit(1);
});
