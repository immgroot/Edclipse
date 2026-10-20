/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2.7: SECURITY AUDIT LOG EXPLORER VERIFICATION BATTERY
 * ============================================================================
 *
 * Comprehensive hermetic test battery validating all security gates,
 * forensic invariants, redaction layers, and RBAC 4.0 boundaries for Phase 2.7:
 *
 * Gate 1: Contract Layer Invariants & Schema Exports (@edclipse/contracts/audit)
 * Gate 2: Desktop Authentication & Device Trust Enforcement (requireDesktopStaff)
 * Gate 3: RBAC 4.0 Capability Gating (security.audit.view & view_audit_logs)
 * Gate 4: Field-Level Sensitive Data Redaction & Forensic Masking (IP, PII, Secrets)
 * Gate 5: Forensic Filtering & Bounded Pagination (Category, Severity, Actor, Date, Search)
 * Gate 6: Single-Event Inspector & Structured State Diffs (/audit-logs/[id])
 * Gate 7: Strict Read-Only Mutation Invariant (HTTP 405 on POST/PUT/PATCH/DELETE)
 * Gate 8: Database Error Propagation & Resilience (HTTP 500, no fabricated empty logs)
 * Gate 9: Desktop Client Service & Simulated Session Isolation
 */

import crypto from "crypto";
import path from "path";
import fs from "fs";
import { SignJWT } from "jose";
import { NextRequest } from "next/server";

// Set environment variables for hermetic testing
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ||
  "test-session-secret-edclipse-7-audit-explorer-key-32chars";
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
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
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
  users: Map<string, any>;
  devices: Map<string, any>;
  auditLogs: Map<string, any>;
  branches: Map<string, any>;
  roles: Map<string, any>;
  overrides: any[];
  temporaryGrants: any[];
}

const db: TestDb = {
  users: new Map(),
  devices: new Map(),
  auditLogs: new Map(),
  branches: new Map(),
  roles: new Map(),
  overrides: [],
  temporaryGrants: [],
};

// Mock Prisma client with comprehensive in-memory handlers
const mockPrisma: any = {
  user: {
    findUnique: async (args: any) => {
      const id = args.where?.id || args.where?.email;
      if (!id) return null;
      for (const u of db.users.values()) {
        if (u.id === id || u.email === id) {
          const userCopy = { ...u };
          if (args.select) {
            const selected: any = {};
            for (const key of Object.keys(args.select)) {
              if (key === "staffOverrides") {
                selected.staffOverrides = db.overrides.filter((o) => o.userId === u.id);
              } else if (key === "temporaryPermissions") {
                selected.temporaryPermissions = db.temporaryGrants.filter(
                  (t) => t.userId === u.id && t.status === "ACTIVE" && t.expiresAt > new Date()
                );
              } else if (key === "staffBranch") {
                selected.staffBranch = u.staffBranchId ? db.branches.get(u.staffBranchId) || null : null;
              } else if (key === "staffRole") {
                selected.staffRole = u.staffRoleId ? db.roles.get(u.staffRoleId) || null : null;
              } else {
                selected[key] = userCopy[key];
              }
            }
            return selected;
          }
          return userCopy;
        }
      }
      return null;
    },
    findMany: async (args: any) => {
      let results: any[] = Array.from(db.users.values());
      if (args?.where) {
        if (args.where.id?.in) {
          const inList = args.where.id.in as string[];
          results = results.filter((u) => inList.includes(u.id));
        }
        if (args.where.role?.in) {
          const inList = args.where.role.in as string[];
          results = results.filter((u) => inList.includes(u.role));
        }
        if (args.where.OR && Array.isArray(args.where.OR)) {
          results = results.filter((u) => {
            return args.where.OR.some((sub: any) => {
              if (sub.role?.in) return sub.role.in.includes(u.role);
              if (sub.superAdminClaimedAt?.not === null) return u.superAdminClaimedAt != null;
              if (sub.staffRoleId?.not === null) return u.staffRoleId != null;
              return false;
            });
          });
        }
      }

      if (args?.select) {
        return results.map((u) => {
          const sel: any = {};
          for (const key of Object.keys(args.select)) {
            sel[key] = u[key];
          }
          return sel;
        });
      }
      return results;
    },
    count: async (args: any) => {
      const all = await mockPrisma.user.findMany(args);
      return all.length;
    },
  },
  desktopDevice: {
    findMany: async (args: any) => {
      let results = Array.from(db.devices.values());
      if (args?.where) {
        if (args.where.userId) results = results.filter((d) => d.userId === args.where.userId);
        if (args.where.status) results = results.filter((d) => d.status === args.where.status);
      }
      return results.map((d) => ({ ...d }));
    },
    findUnique: async (args: any) => {
      const pair = args.where?.userId_clientDeviceId;
      if (pair) {
        const key = `${pair.userId}:${pair.clientDeviceId}`;
        const dev = db.devices.get(key);
        return dev ? { ...dev } : null;
      }
      const id = args.where?.id;
      if (id) {
        for (const d of db.devices.values()) {
          if (d.id === id) return { ...d };
        }
      }
      return null;
    },
    findFirst: async (args: any) => {
      for (const d of db.devices.values()) {
        if (args.where?.clientDeviceId && d.clientDeviceId !== args.where.clientDeviceId) continue;
        if (args.where?.userId && d.userId !== args.where.userId) continue;
        if (args.where?.status && d.status !== args.where.status) continue;
        return { ...d };
      }
      return null;
    },
    create: async (args: any) => {
      const key = `${args.data.userId}:${args.data.clientDeviceId}`;
      const rec = { id: `dev_${crypto.randomBytes(6).toString("hex")}`, ...args.data };
      db.devices.set(key, rec);
      return rec;
    },
    update: async (args: any) => {
      const id = args.where?.id;
      for (const [k, d] of db.devices.entries()) {
        if (d.id === id) {
          const updated = { ...d, ...args.data };
          db.devices.set(k, updated);
          return updated;
        }
      }
      return null;
    },
  },
  staffBranch: {
    findMany: async () => Array.from(db.branches.values()),
  },
  rolePermission: {
    findMany: async () => [],
  },
  staffPermissionOverride: {
    findMany: async (args: any) => {
      if (args?.where?.userId) {
        return db.overrides.filter((o) => o.userId === args.where.userId);
      }
      return db.overrides;
    },
  },
  temporaryPermissionGrant: {
    findMany: async (args: any) => {
      let list = db.temporaryGrants;
      if (args?.where?.userId) {
        list = list.filter((t) => t.userId === args.where.userId);
      }
      return list.map((t) => ({
        ...t,
        permission: t.permission || t.capability,
        status: t.status || "ACTIVE",
      }));
    },
  },
  staffTeamMembership: {
    findMany: async () => [],
  },
  auditLog: {
    count: async (args: any) => {
      const logs = await mockPrisma.auditLog.findMany({ ...args, skip: undefined, take: undefined });
      return logs.length;
    },
    findMany: async (args: any) => {
      let results = Array.from(db.auditLogs.values());

      function matchesCondition(log: any, cond: any): boolean {
        if (!cond) return true;
        if (cond.adminId && log.adminId !== cond.adminId) return false;
        if (typeof cond.action === "string" && log.action !== cond.action) return false;
        if (typeof cond.action === "object" && cond.action !== null) {
          if (Array.isArray(cond.action.in) && !cond.action.in.includes(log.action)) return false;
          if (Array.isArray(cond.action.notIn) && cond.action.notIn.includes(log.action)) return false;
          if (typeof cond.action.startsWith === "string" && !log.action.startsWith(cond.action.startsWith)) return false;
          if (typeof cond.action.contains === "string" && !log.action.toLowerCase().includes(cond.action.contains.toLowerCase())) return false;
        }
        if (cond.metadata?.contains && !(log.metadata || "").toLowerCase().includes(cond.metadata.contains.toLowerCase())) return false;
        if (cond.userId && log.userId !== cond.userId) return false;
        if (cond.courseId && log.courseId !== cond.courseId) return false;
        if (cond.createdAt?.gte && new Date(log.createdAt) < new Date(cond.createdAt.gte)) return false;
        if (cond.createdAt?.lte && new Date(log.createdAt) > new Date(cond.createdAt.lte)) return false;
        if (cond.user) {
          const u = log.userId ? db.users.get(log.userId) : null;
          if (!u) return false;
          if (cond.user.role?.in && !cond.user.role.in.includes(u.role)) return false;
          if (cond.user.name?.contains && !(u.name || "").toLowerCase().includes(cond.user.name.contains.toLowerCase())) return false;
          if (cond.user.email?.contains && !(u.email || "").toLowerCase().includes(cond.user.email.contains.toLowerCase())) return false;
          if (cond.user.OR && Array.isArray(cond.user.OR)) {
            const matchUserOr = cond.user.OR.some((sub: any) => {
              if (sub.name?.contains) return (u.name || "").toLowerCase().includes(sub.name.contains.toLowerCase());
              if (sub.email?.contains) return (u.email || "").toLowerCase().includes(sub.email.contains.toLowerCase());
              return false;
            });
            if (!matchUserOr) return false;
          }
        }
        if (cond.OR && Array.isArray(cond.OR)) {
          const matchAny = cond.OR.some((sub: any) => matchesCondition(log, sub));
          if (!matchAny) return false;
        }
        if (cond.AND && Array.isArray(cond.AND)) {
          const matchAll = cond.AND.every((sub: any) => matchesCondition(log, sub));
          if (!matchAll) return false;
        }
        if (cond.NOT) {
          if (Array.isArray(cond.NOT)) {
            const matchAny = cond.NOT.some((sub: any) => matchesCondition(log, sub));
            if (matchAny) return false;
          } else if (matchesCondition(log, cond.NOT)) {
            return false;
          }
        }
        return true;
      }

      if (args?.where) {
        results = results.filter((log) => matchesCondition(log, args.where));
      }

      // Sort desc
      results.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

      // Pagination
      if (args?.skip !== undefined || args?.take !== undefined) {
        const skip = args.skip || 0;
        const take = args.take || results.length;
        results = results.slice(skip, skip + take);
      }

      // Populate user relation
      return results.map((l) => {
        const copy = { ...l };
        if (l.userId && db.users.has(l.userId)) {
          const u = db.users.get(l.userId);
          copy.user = {
            id: u.id,
            name: u.name,
            email: u.email,
            role: u.role,
            pricingRegion: u.pricingRegion || "GLOBAL",
          };
        } else {
          copy.user = null;
        }
        return copy;
      });
    },
    groupBy: async (args: any) => {
      const counts: Record<string, number> = {};
      for (const log of db.auditLogs.values()) {
        counts[log.action] = (counts[log.action] || 0) + 1;
      }
      return Object.entries(counts).map(([action, count]) => ({
        action,
        _count: { action: count },
      }));
    },
    findUnique: async (args: any) => {
      const id = args?.where?.id;
      if (!id || !db.auditLogs.has(id)) return null;
      const log = { ...db.auditLogs.get(id) };
      if (log.userId && db.users.has(log.userId)) {
        const u = db.users.get(log.userId);
        log.user = {
          id: u.id,
          name: u.name,
          email: u.email,
          role: u.role,
          pricingRegion: u.pricingRegion || "GLOBAL",
        };
      } else {
        log.user = null;
      }
      return log;
    },
  },
};

// Bind to global prisma before importing route modules
(globalThis as any).prisma = mockPrisma;
const dbModulePath = path.resolve(__dirname, "../src/lib/db.ts");
try {
  const resolved = require.resolve(dbModulePath);
  require.cache[resolved] = {
    id: resolved,
    filename: resolved,
    loaded: true,
    exports: { prisma: mockPrisma },
  } as any;
} catch {}
try {
  const resolvedJs = require.resolve(path.resolve(__dirname, "../src/lib/db"));
  require.cache[resolvedJs] = {
    id: resolvedJs,
    filename: resolvedJs,
    loaded: true,
    exports: { prisma: mockPrisma },
  } as any;
} catch {}

// Helpers to seed database
function seedTestDatabase() {
  db.users.clear();
  db.devices.clear();
  db.auditLogs.clear();
  db.branches.clear();
  db.roles.clear();
  db.overrides = [];
  db.temporaryGrants = [];

  // 1. Founder / SuperAdmin
  db.users.set("usr_founder_01", {
    id: "usr_founder_01",
    email: "omar@edclipse.org",
    name: "Omar Founder",
    role: "FOUNDER",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    superAdminClaimedAt: new Date("2026-01-01"),
    sessionVersion: 1,
    staffBranchId: null,
    staffRoleId: null,
  });

  // 2. Administrator (Granted security.audit.view capability via role defaults, lacks technical data capability)
  db.users.set("usr_admin_01", {
    id: "usr_admin_01",
    email: "elena.r@edclipse.org",
    name: "Elena Rostova",
    role: "ADMINISTRATOR",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    superAdminClaimedAt: null,
    sessionVersion: 1,
    staffBranchId: null,
    staffRoleId: null,
  });

  // 3. Billing Admin (Lacks security.audit.view capability)
  db.users.set("usr_billing_01", {
    id: "usr_billing_01",
    email: "tariq.m@edclipse.org",
    name: "Tariq Mansoor",
    role: "BILLING_ADMIN",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    superAdminClaimedAt: null,
    sessionVersion: 1,
    staffBranchId: null,
    staffRoleId: null,
  });

  // 4. Student (Non-staff)
  db.users.set("usr_student_01", {
    id: "usr_student_01",
    email: "alice.student@example.com",
    name: "Alice Wonderland",
    role: "STUDENT",
    status: "ACTIVE",
    staffStatus: null,
    superAdminClaimedAt: null,
    sessionVersion: 1,
    staffBranchId: null,
    staffRoleId: null,
    pricingRegion: "PK",
  });

  // Devices
  db.devices.set("usr_founder_01:workstation_founder_01", {
    id: "dev_01_founder",
    userId: "usr_founder_01",
    clientDeviceId: "workstation_founder_01",
    deviceLabel: "Founder Precision Studio",
    status: "ACTIVE",
    lastSeenAt: new Date(),
    createdAt: new Date("2026-01-10"),
  });

  db.devices.set("usr_admin_01:workstation_admin_01", {
    id: "dev_02_admin",
    userId: "usr_admin_01",
    clientDeviceId: "workstation_admin_01",
    deviceLabel: "Admin ThinkPad X1",
    status: "ACTIVE",
    lastSeenAt: new Date(),
    createdAt: new Date("2026-02-15"),
  });

  db.devices.set("usr_billing_01:workstation_billing_01", {
    id: "dev_03_billing",
    userId: "usr_billing_01",
    clientDeviceId: "workstation_billing_01",
    deviceLabel: "Finance XPS 15",
    status: "ACTIVE",
    lastSeenAt: new Date(),
    createdAt: new Date("2026-03-20"),
  });

  db.devices.set("usr_admin_01:workstation_revoked_01", {
    id: "dev_04_revoked",
    userId: "usr_admin_01",
    clientDeviceId: "workstation_revoked_01",
    deviceLabel: "Old Travel Laptop",
    status: "REVOKED",
    lastSeenAt: new Date("2026-08-01"),
    createdAt: new Date("2026-01-05"),
  });

  // Audit Logs (Diverse scenarios)
  db.auditLogs.set("aud_log_001", {
    id: "aud_log_001",
    action: "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED",
    userId: "usr_founder_01",
    adminId: "usr_founder_01",
    courseId: null,
    metadata: JSON.stringify({
      ip: "192.168.1.45",
      clientDeviceId: "workstation_founder_01",
      userAgent: "EdclipseDesktop/1.2.1",
      sessionToken: "secret_raw_jwt_should_be_redacted",
    }),
    createdAt: new Date("2026-10-19T14:00:00Z"),
  });

  db.auditLogs.set("aud_log_002", {
    id: "aud_log_002",
    action: "DESKTOP_DEVICE_REVOKED",
    userId: "usr_admin_01",
    adminId: "usr_founder_01",
    courseId: null,
    metadata: JSON.stringify({
      ip: "10.0.12.8",
      deviceId: "dev_04_revoked",
      reason: "Hardware decommissioning",
      previousState: { status: "ACTIVE" },
      newState: { status: "REVOKED" },
    }),
    createdAt: new Date("2026-10-19T13:30:00Z"),
  });

  db.auditLogs.set("aud_log_003", {
    id: "aud_log_003",
    action: "STAFF_OVERRIDE_UPDATED",
    userId: "usr_billing_01",
    adminId: "usr_admin_01",
    courseId: null,
    metadata: JSON.stringify({
      ip: "172.16.0.99",
      capability: "commerce.payments.refund",
      previousState: { effect: "DEFAULT_DENIED" },
      newState: { effect: "EXPLICIT_GRANT" },
      secretApiKey: "sk_live_should_never_leak_4892183",
      notes: "Assigned mentor to alice.student@example.com (Alice Wonderland)",
      actingAdminEmail: "security@edclipse.org",
      actingAdminName: "Security Administrator",
    }),
    createdAt: new Date("2026-10-19T12:00:00Z"),
  });

  db.auditLogs.set("aud_log_004", {
    id: "aud_log_004",
    action: "PAYMENT_VERIFIED",
    userId: "usr_student_01",
    adminId: "usr_billing_01",
    courseId: null,
    metadata: JSON.stringify({
      ip: "192.168.10.15",
      userAgent: "EdclipseDesktop/1.2.3 (alice.student@example.com; Windows NT 10.0)",
      orderNumber: "ORD-2026-1122",
      amountMinor: 15000,
      currency: "USD",
      previousState: { status: "AWAITING_VERIFICATION", studentEmail: "alice.student@example.com", studentName: "Alice Wonderland" },
      newState: { status: "VERIFIED", studentEmail: "alice.student@example.com", studentName: "Alice Wonderland" },
    }),
    createdAt: new Date("2026-10-19T10:15:00Z"),
  });

  db.auditLogs.set("aud_log_005", {
    id: "aud_log_005",
    action: "COURSE_GRANTED",
    userId: "usr_student_01",
    adminId: "usr_admin_01",
    courseId: "course_ai_engineering_101",
    metadata: JSON.stringify({
      ip: "10.0.5.21",
      reason: "Scholarship allocation",
    }),
    createdAt: new Date("2026-10-18T16:00:00Z"),
  });

  db.auditLogs.set("aud_log_006", {
    id: "aud_log_006",
    action: "USER_SUSPENDED",
    userId: "usr_student_01",
    adminId: "usr_founder_01",
    courseId: null,
    metadata: JSON.stringify({ reason: "Terms violation" }),
    createdAt: new Date("2026-10-18T15:00:00Z"),
  });

  db.auditLogs.set("aud_log_007", {
    id: "aud_log_007",
    action: "SECURITY_BREACH_CONTAINED",
    userId: null,
    adminId: "usr_founder_01",
    courseId: null,
    metadata: JSON.stringify({ incident: "IP flood blocked" }),
    createdAt: new Date("2026-10-18T14:00:00Z"),
  });

  db.auditLogs.set("aud_log_008", {
    id: "aud_log_008",
    action: "STAFF_REMOVED",
    userId: "usr_billing_01",
    adminId: "usr_founder_01",
    courseId: null,
    metadata: JSON.stringify({ reason: "Department transfer" }),
    createdAt: new Date("2026-10-18T13:00:00Z"),
  });

  db.auditLogs.set("aud_log_009", {
    id: "aud_log_009",
    action: "LOGIN_FAILED",
    userId: "usr_student_01",
    adminId: null,
    courseId: null,
    metadata: JSON.stringify({ reason: "Bad password" }),
    createdAt: new Date("2026-10-18T12:00:00Z"),
  });

  db.auditLogs.set("aud_log_010", {
    id: "aud_log_010",
    action: "ACCESS_DENIED",
    userId: "usr_student_01",
    adminId: null,
    courseId: null,
    metadata: JSON.stringify({ reason: "Missing capability" }),
    createdAt: new Date("2026-10-18T11:00:00Z"),
  });
}

// Helpers for signing tokens
async function createToken(userId: string, deviceId: string, clientDeviceId: string): Promise<string> {
  const user = db.users.get(userId);
  const secretKey = new TextEncoder().encode(process.env.SESSION_SECRET);
  return await new SignJWT({
    userId,
    email: user?.email,
    role: user?.role,
    deviceId,
    clientDeviceId,
    sessionVersion: user?.sessionVersion || 1,
    tokenType: "DESKTOP_ACCESS",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secretKey);
}

// Test runner tracking
let passCount = 0;
let failCount = 0;

function assert(condition: boolean, testName: string, details?: string) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passCount++;
  } else {
    console.error(`  [FAIL] ${testName}${details ? " — " + details : ""}`);
    failCount++;
  }
}

async function runPhase27TestBattery() {
  console.log("============================================================================");
  console.log("EDCLIPSE PHASE 2.7: SECURITY AUDIT LOG EXPLORER VERIFICATION BATTERY");
  console.log("============================================================================\n");

  seedTestDatabase();

  const ContractsAudit = await import("@edclipse/contracts/audit");
  const {
    CATEGORY_PRECEDENCE,
    CATEGORY_EXCLUDED_PREFIXES_MAP,
    getAuditCategoryForAction,
  } = await import("../src/lib/audit/formatter");
  const {
    maskIpAddress,
    maskStudentEmail,
    maskStudentName,
    redactStudentPiiInMetadata,
    determineAuditSeverity,
  } = await import("../src/lib/audit/desktop-helpers");
  const AuditLogsRoute = await import("../src/app/api/desktop/admin/audit-logs/route");
  const AuditLogDetailRoute = await import("../src/app/api/desktop/admin/audit-logs/[id]/route");
  const {
    fetchDesktopAuditLogs,
    fetchDesktopAuditLogDetail,
    AuditDeviceRevokedError,
    AuditStaffRevokedError,
  } = await import("../apps/edclipse-desktop/src/services/desktopAudit");

  // --------------------------------------------------------------------------
  // GATE 1: CONTRACT LAYER INVARIANTS & SCHEMA EXPORTS
  // --------------------------------------------------------------------------
  console.log("--- [GATE 1: Contract Layer Invariants & Schemas] ---");
  assert(
    Array.isArray(ContractsAudit.CANONICAL_AUDIT_CATEGORIES),
    "Gate 1: CANONICAL_AUDIT_CATEGORIES is exported from @edclipse/contracts/audit"
  );
  assert(
    ContractsAudit.CANONICAL_AUDIT_CATEGORIES.some((c) => c.id === "SECURITY"),
    "Gate 1: Canonical categories includes SECURITY"
  );
  assert(
    ContractsAudit.CANONICAL_AUDIT_CATEGORIES.some((c) => c.id === "STAFF"),
    "Gate 1: Canonical categories includes STAFF"
  );
  assert(
    ContractsAudit.CANONICAL_AUDIT_CATEGORIES.some((c) => c.id === "BILLING"),
    "Gate 1: Canonical categories includes BILLING"
  );
  assert(
    CATEGORY_PRECEDENCE[0] === "SECURITY" && CATEGORY_PRECEDENCE[CATEGORY_PRECEDENCE.length - 1] === "SYSTEM",
    "Gate 1: CATEGORY_PRECEDENCE defines SECURITY first and SYSTEM last"
  );
  assert(
    getAuditCategoryForAction("COURSE_PURCHASE_CUSTOM") === "BILLING",
    "Gate 1: Overlapping prefix COURSE_PURCHASE_CUSTOM resolves to BILLING via CATEGORY_PRECEDENCE"
  );
  assert(
    getAuditCategoryForAction("COURSE_CURRICULUM_UPDATED") === "COURSES",
    "Gate 1: Unmapped COURSE_CURRICULUM_UPDATED resolves to COURSES"
  );
  assert(
    getAuditCategoryForAction("UNKNOWN_FUTURE_EVENT") === "SYSTEM",
    "Gate 1: Unmapped unknown action falls back to SYSTEM"
  );
  assert(
    CATEGORY_EXCLUDED_PREFIXES_MAP["COURSES"]?.includes("COURSE_PURCHASE_") === true,
    "Gate 1: CATEGORY_EXCLUDED_PREFIXES_MAP automatically excludes COURSE_PURCHASE_ from COURSES"
  );

  // --------------------------------------------------------------------------
  // GATE 2: DESKTOP AUTHENTICATION & DEVICE TRUST ENFORCEMENT
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 2: Desktop Authentication & Device Trust Enforcement] ---");

  // Missing token
  const unauthReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs", {
    method: "GET",
  });
  const unauthRes = await AuditLogsRoute.GET(unauthReq);
  assert(unauthRes.status === 401, "Gate 2: Request without token rejected with HTTP 401");

  // Invalid token
  const invalidReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs", {
    method: "GET",
    headers: { Authorization: "Bearer bad.token.here" },
  });
  const invalidRes = await AuditLogsRoute.GET(invalidReq);
  assert(invalidRes.status === 401, "Gate 2: Request with invalid JWT rejected with HTTP 401");

  // Revoked device
  const revokedToken = await createToken("usr_admin_01", "dev_04_revoked", "workstation_revoked_01");
  const revokedReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs", {
    method: "GET",
    headers: { Authorization: `Bearer ${revokedToken}` },
  });
  const revokedRes = await AuditLogsRoute.GET(revokedReq);
  assert(revokedRes.status === 401, "Gate 2: Request from revoked device rejected with HTTP 401");

  // --------------------------------------------------------------------------
  // GATE 3: RBAC 4.0 CAPABILITY GATING
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 3: RBAC 4.0 Capability Gating] ---");

  // Founder has absolute authority
  const founderToken = await createToken("usr_founder_01", "dev_01_founder", "workstation_founder_01");
  const founderReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const founderRes = await AuditLogsRoute.GET(founderReq);
  assert(founderRes.status === 200, "Gate 3: Founder accesses audit logs with HTTP 200");
  const founderData = await founderRes.json();
  assert(founderData.success === true, "Gate 3: Founder response success: true");

  // Staff lacking capability
  // Billing Admin lacks security.audit.view capability
  const billingToken = await createToken("usr_billing_01", "dev_03_billing", "workstation_billing_01");
  const billingReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs", {
    method: "GET",
    headers: { Authorization: `Bearer ${billingToken}` },
  });
  const billingRes = await AuditLogsRoute.GET(billingReq);
  assert(billingRes.status === 403, "Gate 3: Staff lacking security.audit.view rejected with HTTP 403");
  const billingData = await billingRes.json();
  assert(
    billingData.error === "INSUFFICIENT_CAPABILITY",
    "Gate 3: 403 error code is INSUFFICIENT_CAPABILITY"
  );
  assert(
    billingData.requiredCapability === "security.audit.view",
    "Gate 3: Reports requiredCapability: security.audit.view"
  );

  // --------------------------------------------------------------------------
  // GATE 4: FIELD-LEVEL SENSITIVE DATA REDACTION & FORENSIC MASKING
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 4: Field-Level Sensitive Data Redaction & Masking] ---");

  // Masking helpers directly
  assert(maskIpAddress("192.168.1.45") === "192.168.***.***", "Gate 4: IPv4 masked to 2-octet subnet (192.168.***.***)");
  assert(maskIpAddress("10.0.12.8") === "10.0.***.***", "Gate 4: Private IPv4 10.0.***.*** correctly masked");
  assert(maskIpAddress("2001:0db8:85a3::7334") === "2001:0db8:***", "Gate 4: IPv6 address masked to prefix");
  assert(maskStudentEmail("alice.student@example.com") === "a***@example.com", "Gate 4: Student email masked to a***@example.com");
  assert(maskStudentName("Alice Wonderland") === "A*** W***", "Gate 4: Student full name masked to A*** W***");
  assert(maskStudentName("Alexander") === "A***", "Gate 4: Single-word name masked to A***");
  assert(maskStudentName(null) === "Student", "Gate 4: Null student name defaults to Student");
  assert(maskStudentName("") === "Student", "Gate 4: Empty student name defaults to Student");

  // Comprehensive PII Redaction Engine Unit Checks (Audit Metadata Producers)
  const syntheticComplexMetadata = {
    targetUserEmail: "synthetic.target@example.com",
    deletedUserEmail: "synthetic.deleted@example.com",
    oldEmail: "synthetic.old@example.com",
    newEmail: "synthetic.new@example.com",
    customerEmail: "synthetic.customer@example.com",
    payerEmail: "synthetic.payer@example.com",
    deletedUserName: "Daniel DeletedUser",
    studentFullName: "Samantha StudentFullName",
    customerName: "Charlie Customer",
    payerName: "Penny Payer",
    revokedBy: "revoking.student@example.com",
    reason: "Refund requested for embedded.student@example.com due to duplicate charge",
    notes: "Support case for help.student@example.com escalated to tier 2",
    actingAdminEmail: "authoritative.admin@edclipse.com",
    actingAdminName: "Authoritative Admin",
    deletedByAdminEmail: "security.lead@edclipse.com",
    courseName: "Full-Stack Web Development 2026",
    courseTitle: "Introduction to PostgreSQL 16",
    roleName: "STUDENT",
    deletedUserRole: "STUDENT",
    planName: "Lifetime Pro Access",
    tierName: "Enterprise Tier",
    nestedObject: {
      userEmail: "nested.student@example.com",
      studentName: "Nested Student",
      courseName: "Nested Course Name",
      deepArray: [
        { recipientEmail: "array.recipient@example.com" },
        "Raw email in array string: array.free@example.com",
      ],
    },
    serializedSnapshot: JSON.stringify({
      studentEmail: "serialized.inner@example.com",
      studentName: "Serialized Inner",
      courseName: "Inner Course",
    }),
  };

  const redactedResult = redactStudentPiiInMetadata(syntheticComplexMetadata);

  // 1. Compound email keys
  assert(redactedResult.targetUserEmail === "s***@example.com", "Gate 4: Compound targetUserEmail masked");
  assert(redactedResult.deletedUserEmail === "s***@example.com", "Gate 4: Compound deletedUserEmail masked");
  assert(redactedResult.oldEmail === "s***@example.com", "Gate 4: Compound oldEmail masked");
  assert(redactedResult.newEmail === "s***@example.com", "Gate 4: Compound newEmail masked");
  assert(redactedResult.customerEmail === "s***@example.com", "Gate 4: Compound customerEmail masked");
  assert(redactedResult.payerEmail === "s***@example.com", "Gate 4: Compound payerEmail masked");

  // 2. Compound student-name keys
  assert(redactedResult.deletedUserName === "D*** D***", "Gate 4: Compound deletedUserName masked to D*** D***");
  assert(redactedResult.studentFullName === "S*** S***", "Gate 4: Compound studentFullName masked to S*** S***");
  assert(redactedResult.customerName === "C*** C***", "Gate 4: Compound customerName masked to C*** C***");
  assert(redactedResult.payerName === "P*** P***", "Gate 4: Compound payerName masked to P*** P***");
  assert(redactedResult.revokedBy === "r***@example.com", "Gate 4: Email in revokedBy masked");

  // 3. Emails embedded in refund reasons & notes
  assert(
    redactedResult.reason === "Refund requested for e***@example.com due to duplicate charge",
    "Gate 4: Student email embedded in refund reason masked"
  );
  assert(
    redactedResult.notes === "Support case for h***@example.com escalated to tier 2",
    "Gate 4: Student email embedded in notes masked"
  );

  // 4. Nested arrays and objects
  assert(redactedResult.nestedObject.userEmail === "n***@example.com", "Gate 4: Nested object userEmail masked");
  assert(redactedResult.nestedObject.studentName === "N*** S***", "Gate 4: Nested object studentName masked");
  assert(redactedResult.nestedObject.deepArray[0].recipientEmail === "a***@example.com", "Gate 4: Deep array object recipientEmail masked");
  assert(
    redactedResult.nestedObject.deepArray[1] === "Raw email in array string: a***@example.com",
    "Gate 4: Deep array free-text email masked"
  );

  // 5. Serialized JSON metadata (preserves string type and redacts inner content)
  assert(typeof redactedResult.serializedSnapshot === "string", "Gate 4: Serialized JSON preserves string type");
  const parsedInner = JSON.parse(redactedResult.serializedSnapshot);
  assert(parsedInner.studentEmail === "s***@example.com", "Gate 4: Serialized JSON inner studentEmail is masked");
  assert(parsedInner.studentName === "S*** I***", "Gate 4: Serialized JSON inner studentName is masked");
  assert(parsedInner.courseName === "Inner Course", "Gate 4: Serialized JSON inner courseName is PRESERVED");

  // 6. Course, role, and commercial tier names remaining unchanged (Negative Tests)
  assert(redactedResult.courseName === "Full-Stack Web Development 2026", "Gate 4: Non-person courseName PRESERVED");
  assert(redactedResult.courseTitle === "Introduction to PostgreSQL 16", "Gate 4: Non-person courseTitle PRESERVED");
  assert(redactedResult.roleName === "STUDENT", "Gate 4: Non-person roleName PRESERVED");
  assert(redactedResult.deletedUserRole === "STUDENT", "Gate 4: Non-person deletedUserRole PRESERVED");
  assert(redactedResult.planName === "Lifetime Pro Access", "Gate 4: Non-person planName PRESERVED");
  assert(redactedResult.tierName === "Enterprise Tier", "Gate 4: Non-person tierName PRESERVED");
  assert(redactedResult.nestedObject.courseName === "Nested Course Name", "Gate 4: Nested non-person courseName PRESERVED");

  // 7. Staff identifiers handled according to actual authorization rules (acting admin email/name preserved)
  assert(redactedResult.actingAdminEmail === "authoritative.admin@edclipse.com", "Gate 4: Authoritative actingAdminEmail PRESERVED");
  assert(redactedResult.actingAdminName === "Authoritative Admin", "Gate 4: Authoritative actingAdminName PRESERVED");
  assert(redactedResult.deletedByAdminEmail === "security.lead@edclipse.com", "Gate 4: Authoritative deletedByAdminEmail PRESERVED");

  // 14. Malformed and unexpected metadata values
  assert(redactStudentPiiInMetadata(null) === null, "Gate 4: Null metadata handled safely");
  assert(redactStudentPiiInMetadata(undefined) === undefined, "Gate 4: Undefined metadata handled safely");
  assert(redactStudentPiiInMetadata(12345) === 12345, "Gate 4: Numeric metadata handled safely");
  assert(redactStudentPiiInMetadata(true) === true, "Gate 4: Boolean metadata handled safely");
  assert(redactStudentPiiInMetadata("not json at all") === "not json at all", "Gate 4: Plain string metadata handled safely");

  // Verify redaction in API response
  const secAuditRes = await AuditLogsRoute.GET(founderReq);
  const secData = await secAuditRes.json();
  const rawMetaStrings = JSON.stringify(secData);

  assert(
    !rawMetaStrings.includes("secret_raw_jwt_should_be_redacted"),
    "Gate 4: STRICT INVARIANT: Session tokens are sanitized from audit metadata"
  );
  assert(
    !rawMetaStrings.includes("sk_live_should_never_leak_4892183"),
    "Gate 4: STRICT INVARIANT: API keys are sanitized from audit metadata"
  );
  assert(
    rawMetaStrings.includes("[REDACTED]"),
    "Gate 4: Sensitive keys replaced with [REDACTED]"
  );

  // Check student email and name privacy redaction for non-superadmin without students.pii.view
  const adminToken = await createToken("usr_admin_01", "dev_02_admin", "workstation_admin_01");
  const adminReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?category=USERS", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const adminRes = await AuditLogsRoute.GET(adminReq);
  const adminData = await adminRes.json();
  const studentItem = adminData.items?.find((i: any) => i.targetUser?.id === "usr_student_01");
  const targetUser = studentItem?.targetUser;

  assert(
    targetUser?.email === "a***@example.com",
    `Gate 4: Student email in event stream is masked as a***@example.com (actual: ${targetUser?.email})`
  );
  assert(
    targetUser?.name === "A*** W***",
    `Gate 4: Student name in event stream is masked as A*** W*** (actual: ${targetUser?.name})`
  );
  assert(
    !JSON.stringify(adminData).includes("Alice Wonderland"),
    "Gate 4: STRICT INVARIANT: Raw student full name 'Alice Wonderland' does NOT appear in unauthorized event stream"
  );
  assert(
    !JSON.stringify(adminData).includes("alice.student@example.com"),
    "Gate 4: STRICT INVARIANT: Raw student email 'alice.student@example.com' does NOT appear in unauthorized event stream"
  );
  assert(
    !studentItem?.targetResource?.label?.includes("Alice Wonderland"),
    "Gate 4: Target resource label does NOT leak student full name"
  );
  assert(
    !studentItem?.description?.includes("alice.student@example.com"),
    "Gate 4: Event description does NOT leak raw student email via formatter"
  );

  // Search oracle prevention test: searching for student name or email by unauthorized staff returns 0 results
  const studentSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=Alice", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const studentSearchRes = await AuditLogsRoute.GET(studentSearchReq);
  const studentSearchData = await studentSearchRes.json();
  assert(
    studentSearchData.pagination.total === 0 && studentSearchData.items.length === 0,
    `Gate 4: STRICT INVARIANT: Unauthorized student name search yields 0 results (search oracle blocked)`
  );

  const studentEmailSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=alice.student@example.com", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const studentEmailSearchRes = await AuditLogsRoute.GET(studentEmailSearchReq);
  const studentEmailSearchData = await studentEmailSearchRes.json();
  assert(
    studentEmailSearchData.pagination.total === 0 && studentEmailSearchData.items.length === 0,
    `Gate 4: STRICT INVARIANT: Unauthorized student email search yields 0 results (search oracle blocked)`
  );

  // SuperAdmin search for Alice succeeds because SuperAdmin has students.pii.view
  const superSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=Alice", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const superSearchRes = await AuditLogsRoute.GET(superSearchReq);
  const superSearchData = await superSearchRes.json();
  assert(
    superSearchData.pagination.total >= 1 && superSearchData.items.length >= 1,
    `Gate 4: Authorized search by superadmin returns student matches`
  );

  // Finding 1 Hardening: Search Oracle Prevention for IPs, Secrets, and Permission Scopes
  // 1. IP Probes (Exact & Subnet)
  const exactIpSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=192.168.10.15", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const exactIpSearchRes = await AuditLogsRoute.GET(exactIpSearchReq);
  const exactIpSearchData = await exactIpSearchRes.json();
  assert(
    exactIpSearchData.pagination.total === 0 && exactIpSearchData.items.length === 0,
    "Gate 4: STRICT INVARIANT: Exact IP address probe yields 0 results for non-technical caller (IP oracle blocked)"
  );

  const founderExactIpSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=192.168.10.15", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const founderExactIpSearchRes = await AuditLogsRoute.GET(founderExactIpSearchReq);
  const founderExactIpSearchData = await founderExactIpSearchRes.json();
  assert(
    founderExactIpSearchData.pagination.total === 0 && founderExactIpSearchData.items.length === 0,
    "Gate 4: STRICT INVARIANT: Raw exact IP address is never searchable via search (unconditional IP masking protected)"
  );

  const partialIpSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=192.168.", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const partialIpSearchRes = await AuditLogsRoute.GET(partialIpSearchReq);
  const partialIpSearchData = await partialIpSearchRes.json();
  assert(
    partialIpSearchData.pagination.total === 0 && partialIpSearchData.items.length === 0,
    "Gate 4: STRICT INVARIANT: Partial IP address probe yields 0 results"
  );

  const targetIdIpReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=192.168.10.15", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const targetIdIpRes = await AuditLogsRoute.GET(targetIdIpReq);
  const targetIdIpData = await targetIdIpRes.json();
  assert(
    targetIdIpData.pagination.total === 0 && targetIdIpData.items.length === 0,
    "Gate 4: STRICT INVARIANT: targetId cannot match IP addresses (raw IP oracle blocked)"
  );

  // 2. Secret Probes (Prefixes, Secrets, Session Tokens)
  const apiKeyPrefixSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=sk_live_", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const apiKeyPrefixSearchRes = await AuditLogsRoute.GET(apiKeyPrefixSearchReq);
  const apiKeyPrefixSearchData = await apiKeyPrefixSearchRes.json();
  assert(
    apiKeyPrefixSearchData.pagination.total === 0 && apiKeyPrefixSearchData.items.length === 0,
    "Gate 4: STRICT INVARIANT: API key prefix probe 'sk_live_' yields 0 results across all callers"
  );

  const secretValueSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=should_never_leak", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const secretValueSearchRes = await AuditLogsRoute.GET(secretValueSearchReq);
  const secretValueSearchData = await secretValueSearchRes.json();
  assert(
    secretValueSearchData.pagination.total === 0 && secretValueSearchData.items.length === 0,
    "Gate 4: STRICT INVARIANT: Secret key value probe yields 0 results across all callers"
  );

  const sessionTokenSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=sessionToken", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const sessionTokenSearchRes = await AuditLogsRoute.GET(sessionTokenSearchReq);
  const sessionTokenSearchData = await sessionTokenSearchRes.json();
  assert(
    sessionTokenSearchData.pagination.total === 0 && sessionTokenSearchData.items.length === 0,
    "Gate 4: STRICT INVARIANT: Session token key probe yields 0 results across all callers"
  );

  const targetIdSecretReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=sk_live_should_never_leak_4892183", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const targetIdSecretRes = await AuditLogsRoute.GET(targetIdSecretReq);
  const targetIdSecretData = await targetIdSecretRes.json();
  assert(
    targetIdSecretData.pagination.total === 0 && targetIdSecretData.items.length === 0,
    "Gate 4: STRICT INVARIANT: targetId cannot match secret keys or API tokens"
  );

  // 3. Independent Permission Evaluation: Technical-Only Caller Cannot Search Student PII
  db.temporaryGrants.push({
    userId: "usr_admin_01",
    permission: "security.audit.data.technical",
    capability: "security.audit.data.technical",
    status: "ACTIVE",
    effect: "GRANT",
    expiresAt: new Date(Date.now() + 3600_000),
  });
  const techOnlyEmailSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=alice.student@example.com", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const techOnlyEmailSearchRes = await AuditLogsRoute.GET(techOnlyEmailSearchReq);
  const techOnlyEmailSearchData = await techOnlyEmailSearchRes.json();
  assert(
    techOnlyEmailSearchData.pagination.total === 0 && techOnlyEmailSearchData.items.length === 0,
    "Gate 4: STRICT INVARIANT: Technical data permission alone does NOT allow searching student PII"
  );
  db.temporaryGrants.pop();

  // 4. Legitimate Metadata & Entity Search Preservation
  const legitMetadataSearchReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=ORD-2026-1122", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const legitMetadataSearchRes = await AuditLogsRoute.GET(legitMetadataSearchReq);
  const legitMetadataSearchData = await legitMetadataSearchRes.json();
  assert(
    legitMetadataSearchData.items.length >= 1 && legitMetadataSearchData.items.some((i: any) => i.id === "aud_log_004"),
    "Gate 4: Legitimate orderNumber metadata search functions accurately for audit staff"
  );

  const legitTargetOrderReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=ORD-2026-1122", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const legitTargetOrderRes = await AuditLogsRoute.GET(legitTargetOrderReq);
  const legitTargetOrderData = await legitTargetOrderRes.json();
  assert(
    legitTargetOrderData.items.length >= 1 && legitTargetOrderData.items.some((i: any) => i.id === "aud_log_004"),
    "Gate 4: Legitimate targetId matching on allowlisted orderNumber functions accurately"
  );

  // Finding 3 verification: Non-person entity values with embedded student emails are scrubbed
  const entityScrubTest = redactStudentPiiInMetadata({
    ticketTitle: "Refund for alice.student@example.com",
    deviceLabel: "Device for bob.student@example.com",
    courseTitle: "AI Masterclass",
  });
  assert(
    entityScrubTest.ticketTitle === "Refund for a***@example.com",
    `Gate 4: Non-person entity ticketTitle scrubs embedded student email (actual: ${entityScrubTest.ticketTitle})`
  );
  assert(
    entityScrubTest.deviceLabel === "Device for b***@example.com",
    `Gate 4: Non-person entity deviceLabel scrubs embedded student email (actual: ${entityScrubTest.deviceLabel})`
  );
  assert(
    entityScrubTest.courseTitle === "AI Masterclass",
    `Gate 4: Non-person entity courseTitle preserved without change`
  );

  // TargetId privacy oracle tests: unauthorized callers cannot query student PII via targetId
  const targetIdEmailReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=alice.student@example.com", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const targetIdEmailRes = await AuditLogsRoute.GET(targetIdEmailReq);
  const targetIdEmailData = await targetIdEmailRes.json();
  assert(
    targetIdEmailData.pagination.total === 0 && targetIdEmailData.items.length === 0,
    `Gate 4: STRICT INVARIANT: targetId=student_email returns 0 results for unauthorized caller (oracle blocked)`
  );

  const targetIdNameReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=Alice", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const targetIdNameRes = await AuditLogsRoute.GET(targetIdNameReq);
  const targetIdNameData = await targetIdNameRes.json();
  assert(
    targetIdNameData.pagination.total === 0 && targetIdNameData.items.length === 0,
    `Gate 4: STRICT INVARIANT: targetId=student_name returns 0 results for unauthorized caller (oracle blocked)`
  );

  const targetIdMetaReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=Wonderland", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const targetIdMetaRes = await AuditLogsRoute.GET(targetIdMetaReq);
  const targetIdMetaData = await targetIdMetaRes.json();
  assert(
    targetIdMetaData.pagination.total === 0 && targetIdMetaData.items.length === 0,
    `Gate 4: STRICT INVARIANT: targetId=student_metadata returns 0 results for unauthorized caller (oracle blocked)`
  );

  // Combined filter inference check: targetId + category
  const targetIdCombinedReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=alice.student@example.com&category=USERS", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const targetIdCombinedRes = await AuditLogsRoute.GET(targetIdCombinedReq);
  const targetIdCombinedData = await targetIdCombinedRes.json();
  assert(
    targetIdCombinedData.pagination.total === 0 && targetIdCombinedData.items.length === 0,
    `Gate 4: Combined targetId + category filter yields 0 results for unauthorized caller`
  );

  // Authorized SuperAdmin caller can match metadata with targetId
  const targetIdSuperReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=alice.student@example.com", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const targetIdSuperRes = await AuditLogsRoute.GET(targetIdSuperReq);
  const targetIdSuperData = await targetIdSuperRes.json();
  assert(
    targetIdSuperData.pagination.total >= 1 && targetIdSuperData.items.length >= 1,
    `Gate 4: Authorized caller successfully matches audit metadata via targetId`
  );

  // Legitimate courseId filtering works for unauthorized callers
  const targetIdCourseReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=course_ai_engineering_101", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const targetIdCourseRes = await AuditLogsRoute.GET(targetIdCourseReq);
  const targetIdCourseData = await targetIdCourseRes.json();
  assert(
    targetIdCourseData.items.length >= 1 && targetIdCourseData.items[0].targetResource?.type === "Course",
    `Gate 4: Non-sensitive courseId filtering works for all staff with security.audit.view`
  );

  // Legitimate userId filtering returns masked student records
  const targetIdUserReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?targetId=usr_student_01", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const targetIdUserRes = await AuditLogsRoute.GET(targetIdUserReq);
  const targetIdUserData = await targetIdUserRes.json();
  assert(
    targetIdUserData.items.length >= 1 && targetIdUserData.items[0].targetUser?.email === "a***@example.com",
    `Gate 4: Legitimate userId query returns masked student record for staff without students.pii.view`
  );

  // Finding 1 & 4 Regressions: Free-text student name masking and universal PII redaction without action bypass
  const mixedCaseTest = redactStudentPiiInMetadata({ reason: "Refund for aLiCe WoNdErLaNd" }, "Alice Wonderland");
  assert(
    mixedCaseTest.reason === "Refund for A*** W***",
    `Gate 4: Free-text student name masking handles mixed casing (actual: ${mixedCaseTest.reason})`
  );

  const nestedStructureTest = redactStudentPiiInMetadata({
    auditNotes: [
      { message: "Updated record for Alice Wonderland", email: "alice.student@example.com" },
    ],
  }, "Alice Wonderland");
  assert(
    nestedStructureTest.auditNotes[0].message === "Updated record for A*** W***",
    "Gate 4: Nested array message masks student name"
  );
  assert(
    nestedStructureTest.auditNotes[0].email === "a***@example.com",
    "Gate 4: Nested array email masks student email"
  );

  const partialWordTest = redactStudentPiiInMetadata({ text: "Aliceville is a town, Malice is bad" }, "Alice");
  assert(
    partialWordTest.text === "Aliceville is a town, Malice is bad",
    "Gate 4: Free-text name masking protects non-exact partial words via word boundaries"
  );

  const multiOccurTest = redactStudentPiiInMetadata({ text: "Alice Wonderland spoke to Alice Wonderland" }, "Alice Wonderland");
  assert(
    multiOccurTest.text === "A*** W*** spoke to A*** W***",
    "Gate 4: Free-text name masking replaces all occurrences across text"
  );

  const nullNameTest = redactStudentPiiInMetadata({ text: "Valid text" }, null);
  assert(
    nullNameTest.text === "Valid text",
    "Gate 4: Null candidate name handled safely without exception"
  );

  // Finding 2: Extended student-name masking variants
  const nameVariantsTest = redactStudentPiiInMetadata({
    firstName: "Alice",
    lastName: "Wonderland",
    displayName: "Alice Wonderland",
    givenName: "Alice",
    familyName: "Wonderland",
    surname: "Wonderland",
    studentFirstName: "Alice",
    studentLastName: "Wonderland",
    customerFirstName: "Alice",
    courseName: "Machine Learning Masterclass",
    staffFirstName: "Bob",
    actingAdminName: "Security Administrator",
  });
  assert(nameVariantsTest.firstName === "A***", "Gate 4: firstName masked as A***");
  assert(nameVariantsTest.lastName === "W***", "Gate 4: lastName masked as W***");
  assert(nameVariantsTest.displayName === "A*** W***", `Gate 4: displayName masked as A*** W*** (actual: ${nameVariantsTest.displayName})`);
  assert(nameVariantsTest.givenName === "A***", "Gate 4: givenName masked as A***");
  assert(nameVariantsTest.familyName === "W***", "Gate 4: familyName masked as W***");
  assert(nameVariantsTest.surname === "W***", "Gate 4: surname masked as W***");
  assert(nameVariantsTest.studentFirstName === "A***", "Gate 4: studentFirstName masked as A***");
  assert(nameVariantsTest.studentLastName === "W***", "Gate 4: studentLastName masked as W***");
  assert(nameVariantsTest.customerFirstName === "A***", "Gate 4: customerFirstName masked as A***");
  assert(nameVariantsTest.courseName === "Machine Learning Masterclass", "Gate 4: Non-person courseName PRESERVED");
  assert(nameVariantsTest.staffFirstName === "Bob", "Gate 4: Staff staffFirstName PRESERVED");
  assert(nameVariantsTest.actingAdminName === "Security Administrator", "Gate 4: Staff actingAdminName PRESERVED");

  const candidateFromFirstLastTest = redactStudentPiiInMetadata({
    firstName: "Alice",
    lastName: "Wonderland",
    notes: "Followed up with Alice regarding enrollment",
  });
  assert(
    candidateFromFirstLastTest.notes === "Followed up with A*** regarding enrollment",
    `Gate 4: Candidate discovery from firstName scrubs free text (actual: ${candidateFromFirstLastTest.notes})`
  );

  // Universal student PII redaction on staff action (aud_log_003: STAFF_OVERRIDE_UPDATED)
  const staffActionReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?action=STAFF_OVERRIDE_UPDATED", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const staffActionRes = await AuditLogsRoute.GET(staffActionReq);
  const staffActionData = await staffActionRes.json();
  const staffItem = staffActionData.items.find((i: any) => i.id === "aud_log_003");
  assert(staffItem, "Gate 4: Found staff override event aud_log_003 in audit stream");
  assert(
    staffItem.metadata.notes === "Assigned mentor to a***@example.com (A*** W***)",
    `Gate 4: Staff action notes masks embedded student email and name (actual: ${staffItem?.metadata?.notes})`
  );
  assert(
    staffItem.metadata.actingAdminEmail === "security@edclipse.org",
    "Gate 4: Staff action preserves legitimate actingAdminEmail"
  );
  assert(
    staffItem.metadata.actingAdminName === "Security Administrator",
    "Gate 4: Staff action preserves legitimate actingAdminName"
  );
  assert(
    !JSON.stringify(staffItem).includes("Alice Wonderland"),
    "Gate 4: STRICT INVARIANT: Student name does NOT leak in staff action for unauthorized caller"
  );
  assert(
    !JSON.stringify(staffItem).includes("alice.student@example.com"),
    "Gate 4: STRICT INVARIANT: Student email does NOT leak in staff action for unauthorized caller"
  );

  // Authorized SuperAdmin caller receives raw unredacted notes
  const staffActionSuperReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?action=STAFF_OVERRIDE_UPDATED", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const staffActionSuperRes = await AuditLogsRoute.GET(staffActionSuperReq);
  const staffActionSuperData = await staffActionSuperRes.json();
  const superStaffItem = staffActionSuperData.items.find((i: any) => i.id === "aud_log_003");
  assert(
    superStaffItem.metadata.notes === "Assigned mentor to alice.student@example.com (Alice Wonderland)",
    "Gate 4: Authorized caller receives unredacted student email and name in staff action notes"
  );

  // --------------------------------------------------------------------------
  // GATE 5: FORENSIC FILTERING & BOUNDED PAGINATION
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 5: Forensic Filtering & Bounded Pagination] ---");

  // Category filter: SECURITY
  const catReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?category=SECURITY", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const catRes = await AuditLogsRoute.GET(catReq);
  const catData = await catRes.json();
  assert(catData.items.length >= 2, "Gate 5: Category SECURITY filter returns security events");
  assert(
    catData.items.every((i: any) => i.category === "SECURITY"),
    "Gate 5: All returned events have category SECURITY"
  );

  // Category alias filter: AUTH -> SECURITY
  const authAliasReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?category=AUTH", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const authAliasRes = await AuditLogsRoute.GET(authAliasReq);
  const authAliasData = await authAliasRes.json();
  assert(
    authAliasData.items.every((i: any) => i.category === "SECURITY"),
    "Gate 5: Alias category AUTH maps cleanly to SECURITY events"
  );

  // Category consistency test: STAFF filter excludes cross-category prefix actions
  const staffCatReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?category=STAFF", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const staffCatRes = await AuditLogsRoute.GET(staffCatReq);
  const staffCatData = await staffCatRes.json();
  assert(
    !staffCatData.items.some((i: any) => i.action === "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED"),
    "Gate 5: Category STAFF filter excludes STAFF_DESKTOP_SSO_BRIDGE_REDEEMED (security action)"
  );
  assert(
    !staffCatData.items.some((i: any) => i.action === "STAFF_ALL_DEVICES_REVOKED"),
    "Gate 5: Category STAFF filter excludes STAFF_ALL_DEVICES_REVOKED (security action)"
  );
  assert(
    staffCatData.items.every((i: any) => i.category === "STAFF"),
    "Gate 5: All events returned under category STAFF have category STAFF"
  );
  assert(
    catData.items.some((i: any) => i.action === "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED"),
    "Gate 5: Category SECURITY filter includes STAFF_DESKTOP_SSO_BRIDGE_REDEEMED"
  );
  assert(
    staffCatData.categoryCounts.SECURITY !== undefined && staffCatData.categoryCounts.STAFF !== undefined,
    "Gate 5: Category counts provide distinct SECURITY and STAFF metrics"
  );

  // Category filter: SYSTEM parity test (matches fallback unmapped actions)
  const systemCatReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?category=SYSTEM", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const systemCatRes = await AuditLogsRoute.GET(systemCatReq);
  const systemCatData = await systemCatRes.json();
  assert(systemCatData.success === true, "Gate 5: Category SYSTEM query succeeds");
  assert(
    systemCatData.items.some((i: any) => i.action === "LOGIN_FAILED"),
    "Gate 5: Category SYSTEM query includes unmapped fallback action LOGIN_FAILED"
  );
  assert(
    systemCatData.items.some((i: any) => i.action === "ACCESS_DENIED"),
    "Gate 5: Category SYSTEM query includes unmapped fallback action ACCESS_DENIED"
  );
  assert(
    systemCatData.items.every((i: any) => i.category === "SYSTEM"),
    "Gate 5: All events returned under category SYSTEM evaluate to category SYSTEM"
  );

  // Temporary log to test SESSION_ prefix matching and UTC date-only boundary
  db.auditLogs.set("aud_log_session_temp", {
    id: "aud_log_session_temp",
    action: "SESSION_EXPIRED",
    userId: "usr_admin_01",
    adminId: null,
    courseId: null,
    metadata: JSON.stringify({
      sessionId: "sess_temp_99",
      ticketTitle: "Confidential Student Ticket",
      deviceLabel: "Personal Laptop Probe",
    }),
    createdAt: new Date("2026-10-19T23:55:00.000Z"),
  });

  // Test SESSION_ in category=SECURITY
  const sessionCatReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?category=SECURITY", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const sessionCatRes = await AuditLogsRoute.GET(sessionCatReq);
  const sessionCatData = await sessionCatRes.json();
  assert(
    sessionCatData.items.some((i: any) => i.action === "SESSION_EXPIRED"),
    "Gate 5: Category SECURITY filter matches SESSION_ prefix action (SESSION_EXPIRED)"
  );

  // Test UTC date-only boundary on endDate (2026-10-19 covers 23:55:00.000Z)
  const utcBoundaryReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?startDate=2026-10-19&endDate=2026-10-19", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const utcBoundaryRes = await AuditLogsRoute.GET(utcBoundaryReq);
  const utcBoundaryData = await utcBoundaryRes.json();
  assert(
    utcBoundaryData.items.some((i: any) => i.id === "aud_log_session_temp"),
    "Gate 5: Date-only query (2026-10-19) includes late-night UTC event (23:55:00Z) via setUTCHours boundary"
  );

  // Test ticketTitle and deviceLabel are excluded from metadata search (probe oracle blocked)
  const probeTicketReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=Confidential", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const probeTicketRes = await AuditLogsRoute.GET(probeTicketReq);
  const probeTicketData = await probeTicketRes.json();
  assert(
    probeTicketData.items.length === 0,
    "Gate 5: Search for free-text ticketTitle yields 0 results (oracle blocked)"
  );

  const probeDeviceReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=Personal%20Laptop%20Probe", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const probeDeviceRes = await AuditLogsRoute.GET(probeDeviceReq);
  const probeDeviceData = await probeDeviceRes.json();
  assert(
    probeDeviceData.items.length === 0,
    "Gate 5: Search for free-text deviceLabel yields 0 results (oracle blocked)"
  );

  // Clean up temporary log so downstream pagination totals remain pristine
  db.auditLogs.delete("aud_log_session_temp");

  // Actor filter
  const actorReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?actorId=usr_founder_01", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const actorRes = await AuditLogsRoute.GET(actorReq);
  const actorData = await actorRes.json();
  assert(
    actorData.items.every((i: any) => i.actor?.id === "usr_founder_01"),
    "Gate 5: Actor filter returns only events performed by target actor"
  );

  // Severity determination and filter
  assert(determineAuditSeverity("DESKTOP_DEVICE_REVOKED") === "CRITICAL", "Gate 5: DESKTOP_DEVICE_REVOKED categorized as CRITICAL");
  assert(determineAuditSeverity("STAFF_OVERRIDE_UPDATED") === "WARN", "Gate 5: STAFF_OVERRIDE_UPDATED categorized as WARN");
  assert(determineAuditSeverity("STAFF_DESKTOP_SSO_BRIDGE_REDEEMED") === "INFO", "Gate 5: STAFF_DESKTOP_SSO_BRIDGE_REDEEMED categorized as INFO");

  // Database-level severity filtering: CRITICAL multi-page test
  const critPage1Req = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?severity=CRITICAL&limit=2&page=1", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const critPage1Res = await AuditLogsRoute.GET(critPage1Req);
  const critPage1Data = await critPage1Res.json();
  assert(critPage1Data.items.length === 2, "Gate 5: Database severity filter returns exact page limit (2) for CRITICAL Page 1");
  assert(critPage1Data.pagination.total === 4, `Gate 5: Database count reflects exact CRITICAL total (expected: 4, actual: ${critPage1Data.pagination.total})`);
  assert(critPage1Data.pagination.totalPages === 2, `Gate 5: Database totalPages reflects 2 pages for 4 CRITICAL records (actual: ${critPage1Data.pagination.totalPages})`);
  assert(critPage1Data.items.every((i: any) => i.severity === "CRITICAL"), "Gate 5: All Page 1 items have severity CRITICAL");

  const critPage2Req = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?severity=CRITICAL&limit=2&page=2", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const critPage2Res = await AuditLogsRoute.GET(critPage2Req);
  const critPage2Data = await critPage2Res.json();
  assert(critPage2Data.items.length === 2, "Gate 5: Database severity filter returns remaining 2 items for CRITICAL Page 2");
  assert(critPage2Data.items.every((i: any) => i.severity === "CRITICAL"), "Gate 5: All Page 2 items have severity CRITICAL");
  const page1Ids = new Set(critPage1Data.items.map((i: any) => i.id));
  const hasDuplicates = critPage2Data.items.some((i: any) => page1Ids.has(i.id));
  assert(!hasDuplicates, "Gate 5: Deterministic ordering produces zero duplicate records across pages");

  // Database-level severity filtering: WARN
  const warnReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?severity=WARN", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const warnRes = await AuditLogsRoute.GET(warnReq);
  const warnData = await warnRes.json();
  assert(warnData.items.length === 3, `Gate 5: Database severity filter returns exact WARN total (expected 3, actual ${warnData.items.length})`);
  assert(warnData.pagination.total === 3, "Gate 5: Pagination total matches WARN count exactly");
  assert(warnData.items.every((i: any) => i.severity === "WARN"), "Gate 5: All items have severity WARN");

  // Database-level severity filtering: INFO
  const infoReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?severity=INFO", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const infoRes = await AuditLogsRoute.GET(infoReq);
  const infoData = await infoRes.json();
  assert(infoData.items.length === 3, `Gate 5: Database severity filter returns exact INFO total (expected 3, actual ${infoData.items.length})`);
  assert(infoData.pagination.total === 3, "Gate 5: Pagination total matches INFO count exactly");
  assert(infoData.items.every((i: any) => i.severity === "INFO"), "Gate 5: All items have severity INFO");

  // Bounded pagination: limit clamping
  const pageReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?limit=500&page=1", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const pageRes = await AuditLogsRoute.GET(pageReq);
  const pageData = await pageRes.json();
  assert(pageData.pagination.limit === 100, "Gate 5: Excessive limit (500) clamped to bounded maximum 100");

  // Date parameter validation tests (Finding 2)
  const invalidStartDateReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?startDate=not-a-valid-date", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const invalidStartDateRes = await AuditLogsRoute.GET(invalidStartDateReq);
  assert(invalidStartDateRes.status === 400, "Gate 5: Invalid startDate returns HTTP 400 Bad Request");
  const invalidStartDateData = await invalidStartDateRes.json();
  assert(invalidStartDateData.error === "BAD_REQUEST", "Gate 5: Invalid startDate error is BAD_REQUEST");
  assert(invalidStartDateData.message.includes("Invalid startDate format"), "Gate 5: Returns clear startDate validation error message");

  const invalidEndDateReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?endDate=corrupted_date_format", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const invalidEndDateRes = await AuditLogsRoute.GET(invalidEndDateReq);
  assert(invalidEndDateRes.status === 400, "Gate 5: Invalid endDate returns HTTP 400 Bad Request");
  const invalidEndDateData = await invalidEndDateRes.json();
  assert(invalidEndDateData.error === "BAD_REQUEST", "Gate 5: Invalid endDate error is BAD_REQUEST");
  assert(invalidEndDateData.message.includes("Invalid endDate format"), "Gate 5: Returns clear endDate validation error message");

  const reversedDateRangeReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?startDate=2026-10-25&endDate=2026-10-20", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const reversedDateRangeRes = await AuditLogsRoute.GET(reversedDateRangeReq);
  assert(reversedDateRangeRes.status === 400, "Gate 5: Reversed date range (startDate > endDate) returns HTTP 400 Bad Request");
  const reversedDateRangeData = await reversedDateRangeRes.json();
  assert(reversedDateRangeData.message.includes("startDate cannot be after endDate"), "Gate 5: Returns clear range inversion message");

  const validDateRangeReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?startDate=2026-10-18&endDate=2026-10-20", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const validDateRangeRes = await AuditLogsRoute.GET(validDateRangeReq);
  assert(validDateRangeRes.status === 200, "Gate 5: Valid date range returns HTTP 200 OK");
  const validDateRangeData = await validDateRangeRes.json();
  assert(validDateRangeData.success === true && validDateRangeData.items.length >= 1, "Gate 5: Valid date range returns matching records");

  const boundaryDateRangeReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?startDate=2026-10-19&endDate=2026-10-19", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const boundaryDateRangeRes = await AuditLogsRoute.GET(boundaryDateRangeReq);
  assert(boundaryDateRangeRes.status === 200, "Gate 5: Same-day boundary date range returns HTTP 200 OK");

  // --------------------------------------------------------------------------
  // GATE 6: SINGLE-EVENT INSPECTOR & STRUCTURED STATE DIFFS
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 6: Single-Event Inspector & Structured Diffs] ---");

  // GET /api/desktop/admin/audit-logs/[id]
  const detailReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_002", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const detailRes = await AuditLogDetailRoute.GET(detailReq, {
    params: Promise.resolve({ id: "aud_log_002" }),
  });
  assert(detailRes.status === 200, "Gate 6: Detail endpoint returns HTTP 200 for valid event ID");
  const detailData = await detailRes.json();
  assert(detailData.success === true, "Gate 6: Detail response success: true");
  assert(detailData.log.id === "aud_log_002", "Gate 6: Detail log ID matches query");
  assert(
    detailData.log.previousState?.status === "ACTIVE",
    "Gate 6: Structured previousState extracted correctly ({ status: 'ACTIVE' })"
  );
  assert(
    detailData.log.newState?.status === "REVOKED",
    "Gate 6: Structured newState extracted correctly ({ status: 'REVOKED' })"
  );
  assert(
    detailData.log.targetResource?.type === "DesktopDevice",
    "Gate 6: Target resource identified as DesktopDevice"
  );

  // Student Detail Privacy Test: Staff without students.pii.view inspecting student audit log
  const studentDetailReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_004", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const studentDetailRes = await AuditLogDetailRoute.GET(studentDetailReq, {
    params: Promise.resolve({ id: "aud_log_004" }),
  });
  assert(studentDetailRes.status === 200, "Gate 6: Detail endpoint returns 200 for student audit event");
  const studentDetailData = await studentDetailRes.json();
  assert(
    studentDetailData.log.targetUser?.name === "A*** W***",
    `Gate 6: Student name in detail view is masked as A*** W*** (actual: ${studentDetailData.log.targetUser?.name})`
  );
  assert(
    studentDetailData.log.targetUser?.email === "a***@example.com",
    `Gate 6: Student email in detail view is masked as a***@example.com (actual: ${studentDetailData.log.targetUser?.email})`
  );
  assert(
    !JSON.stringify(studentDetailData).includes("Alice Wonderland"),
    "Gate 6: STRICT INVARIANT: Student name 'Alice Wonderland' does NOT leak into unauthorized detail response"
  );
  assert(
    !JSON.stringify(studentDetailData).includes("alice.student@example.com"),
    "Gate 6: STRICT INVARIANT: Student email 'alice.student@example.com' does NOT leak into unauthorized detail response"
  );
  assert(
    !studentDetailData.log.targetResource?.label?.includes("Alice Wonderland"),
    "Gate 6: Detail target resource label does NOT leak student name"
  );
  assert(
    !studentDetailData.log.description?.includes("alice.student@example.com"),
    "Gate 6: Detail event description does NOT leak student email via formatter"
  );
  assert(
    studentDetailData.log.previousState?.studentEmail === "a***@example.com",
    "Gate 6: State diff previousState studentEmail is masked"
  );
  assert(
    studentDetailData.log.previousState?.studentName === "A*** W***",
    "Gate 6: State diff previousState studentName is masked"
  );

  // Authorized founder inspecting student audit log sees full PII
  const founderStudentDetailReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_004", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const founderStudentDetailRes = await AuditLogDetailRoute.GET(founderStudentDetailReq, {
    params: Promise.resolve({ id: "aud_log_004" }),
  });
  const founderStudentDetailData = await founderStudentDetailRes.json();
  assert(
    founderStudentDetailData.log.targetUser?.name === "Alice Wonderland",
    "Gate 6: Authorized staff receives full student name 'Alice Wonderland'"
  );
  assert(
    founderStudentDetailData.log.targetUser?.email === "alice.student@example.com",
    "Gate 6: Authorized staff receives full student email 'alice.student@example.com'"
  );

  // UserAgent redaction checks (Finding 6)
  assert(
    studentDetailData.log.userAgent === "[TECHNICAL_METADATA_RESTRICTED]",
    "Gate 6: Detail userAgent restricted for caller without technical permission"
  );

  // Grant technical capability to usr_admin_01
  db.temporaryGrants.push({
    userId: "usr_admin_01",
    permission: "security.audit.data.technical",
    capability: "security.audit.data.technical",
    status: "ACTIVE",
    effect: "GRANT",
    expiresAt: new Date(Date.now() + 3600_000),
  });

  const techDetailReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_004", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const techDetailRes = await AuditLogDetailRoute.GET(techDetailReq, {
    params: Promise.resolve({ id: "aud_log_004" }),
  });
  const techDetailData = await techDetailRes.json();
  assert(
    techDetailData.log.userAgent === "EdclipseDesktop/1.2.3 (a***@example.com; Windows NT 10.0)",
    `Gate 6: Detail userAgent masks embedded student email for technical caller (actual: ${techDetailData.log.userAgent})`
  );
  assert(
    !techDetailData.log.userAgent.includes("alice.student@example.com"),
    "Gate 6: STRICT INVARIANT: Raw student email does NOT leak into detail userAgent"
  );
  assert(
    founderStudentDetailData.log.userAgent === "EdclipseDesktop/1.2.3 (alice.student@example.com; Windows NT 10.0)",
    "Gate 6: Authorized founder receives full unredacted userAgent"
  );

  // Restore usr_admin_01 to non-technical state to test unauthorized IP redaction
  db.temporaryGrants.pop();

  // Finding 3: IP extraction parity between list and detail routes
  const listIpReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?action=STAFF_DESKTOP_SSO_BRIDGE_REDEEMED", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const listIpRes = await AuditLogsRoute.GET(listIpReq);
  const listIpData = await listIpRes.json();
  const listIpItem = listIpData.items.find((i: any) => i.id === "aud_log_001");
  assert(listIpItem, "Gate 6: Found aud_log_001 in list endpoint");
  assert(
    listIpItem.ipAddress === "192.168.***.***",
    `Gate 6: List endpoint returns masked 2-octet subnet for aud_log_001 (actual: ${listIpItem?.ipAddress})`
  );

  const detailIpReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_001", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const detailIpRes = await AuditLogDetailRoute.GET(detailIpReq, {
    params: Promise.resolve({ id: "aud_log_001" }),
  });
  const detailIpData = await detailIpRes.json();
  assert(
    detailIpData.log.ipAddress === "192.168.***.***",
    `Gate 6: Detail endpoint returns masked 2-octet subnet for aud_log_001 (actual: ${detailIpData.log.ipAddress})`
  );
  assert(
    listIpItem.ipAddress === detailIpData.log.ipAddress,
    "Gate 6: STRICT PARITY: List and detail endpoints return identical masked IP address (192.168.***.***)"
  );
  assert(
    !JSON.stringify(listIpData).includes("192.168.1.45"),
    "Gate 6: STRICT INVARIANT: Raw IP address is NOT exposed in unauthorized list response"
  );
  assert(
    !JSON.stringify(detailIpData).includes("192.168.1.45"),
    "Gate 6: STRICT INVARIANT: Raw IP address is NOT exposed in unauthorized detail response"
  );

  const missingIpDetailReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_006", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const missingIpDetailRes = await AuditLogDetailRoute.GET(missingIpDetailReq, {
    params: Promise.resolve({ id: "aud_log_006" }),
  });
  const missingIpDetailData = await missingIpDetailRes.json();
  assert(
    missingIpDetailData.log.ipAddress === "[INTERNAL_OR_UNKNOWN]",
    "Gate 6: Missing IP address returns [INTERNAL_OR_UNKNOWN] in detail view"
  );

  // --------------------------------------------------------------------------
  // Step 4 Integrations: Deleted Student, Embedded Refund Emails, & Endpoint Parity
  // --------------------------------------------------------------------------
  // Seed deleted student audit log (aud_log_009)
  db.auditLogs.set("aud_log_009", {
    id: "aud_log_009",
    action: "USER_DELETED_PERMANENTLY",
    userId: null,
    adminId: "usr_founder_01",
    courseId: null,
    metadata: JSON.stringify({
      deletedUserId: "usr_student_deleted_01",
      deletedUserEmail: "deleted.student@example.com",
      deletedUserName: "Daniel DeletedUser",
      deletedUserRole: "STUDENT",
      actingAdminEmail: "founder@edclipse.com",
      timestamp: new Date().toISOString(),
    }),
    createdAt: new Date("2026-10-18T12:00:00Z"),
  });

  // Seed refund audit log with embedded email in reason (aud_log_010)
  db.auditLogs.set("aud_log_010", {
    id: "aud_log_010",
    action: "PAYMENT_REFUNDED",
    userId: "usr_student_01",
    adminId: "usr_billing_01",
    courseId: null,
    metadata: JSON.stringify({
      paymentId: "pay_refund_9981",
      orderNumber: "ORD-REFUND-001",
      amountMinor: 5000,
      currency: "USD",
      courseName: "Full-Stack Web Development 2026",
      reason: "Refund requested for duplicate charge on alice.student@example.com",
    }),
    createdAt: new Date("2026-10-18T11:00:00Z"),
  });

  // Seed student audit log with missing name (aud_log_011)
  db.users.set("usr_student_noname", {
    id: "usr_student_noname",
    name: null,
    email: "noname.student@example.com",
    role: "STUDENT",
    status: "ACTIVE",
    sessionVersion: 1,
  });
  db.auditLogs.set("aud_log_011", {
    id: "aud_log_011",
    action: "COURSE_GRANTED",
    userId: "usr_student_noname",
    adminId: "usr_admin_01",
    courseId: "course_ai_engineering_101",
    metadata: JSON.stringify({ reason: "Manual grant" }),
    createdAt: new Date("2026-10-18T10:00:00Z"),
  });

  // Test 13: Cross-account authorization boundary for deleted student (aud_log_009)
  const delReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_009", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const delRes = await AuditLogDetailRoute.GET(delReq, {
    params: Promise.resolve({ id: "aud_log_009" }),
  });
  assert(delRes.status === 200, "Gate 6: Deleted student audit log returns HTTP 200");
  const delData = await delRes.json();
  assert(
    delData.log.rawMetadata?.deletedUserEmail === "d***@example.com",
    `Gate 6: Deleted student email masked in metadata (actual: ${delData.log.rawMetadata?.deletedUserEmail})`
  );
  assert(
    delData.log.rawMetadata?.deletedUserName === "D*** D***",
    `Gate 6: Deleted student name masked in metadata (actual: ${delData.log.rawMetadata?.deletedUserName})`
  );
  assert(
    delData.log.targetResource?.label === "D*** D***",
    `Gate 6: Target resource label for deleted student uses masked name (actual: ${delData.log.targetResource?.label})`
  );
  assert(
    delData.log.rawMetadata?.actingAdminEmail === "founder@edclipse.com",
    "Gate 6: Authoritative actingAdminEmail preserved for deleted student audit event"
  );
  assert(
    !JSON.stringify(delData).includes("deleted.student@example.com"),
    "Gate 6: STRICT INVARIANT: Raw deleted student email does not leak into unauthorized response"
  );
  assert(
    !JSON.stringify(delData).includes("Daniel DeletedUser"),
    "Gate 6: STRICT INVARIANT: Raw deleted student name does not leak into unauthorized response"
  );

  // Test 3 & 6: Refund reason embedded student email masked, courseName preserved (aud_log_010)
  const refReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_010", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const refRes = await AuditLogDetailRoute.GET(refReq, {
    params: Promise.resolve({ id: "aud_log_010" }),
  });
  assert(refRes.status === 200, "Gate 6: Refund audit log returns HTTP 200");
  const refData = await refRes.json();
  assert(
    refData.log.rawMetadata?.courseName === "Full-Stack Web Development 2026",
    "Gate 6: Non-person courseName in refund event is PRESERVED"
  );
  assert(
    refData.log.rawMetadata?.reason === "Refund requested for duplicate charge on a***@example.com",
    `Gate 6: Student email embedded in refund reason is masked (actual: ${refData.log.rawMetadata?.reason})`
  );
  assert(
    !JSON.stringify(refData).includes("alice.student@example.com"),
    "Gate 6: STRICT INVARIANT: Student email in refund reason does not leak"
  );

  // Test 9: Missing student display name handling (aud_log_011)
  const noNameReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_log_011", {
    method: "GET",
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const noNameRes = await AuditLogDetailRoute.GET(noNameReq, {
    params: Promise.resolve({ id: "aud_log_011" }),
  });
  assert(noNameRes.status === 200, "Gate 6: Missing student name audit log returns HTTP 200");
  const noNameData = await noNameRes.json();
  assert(
    noNameData.log.targetUser?.name === "Student",
    `Gate 6: Missing student name defaults safely to 'Student' (actual: ${noNameData.log.targetUser?.name})`
  );
  assert(
    noNameData.log.targetUser?.email === "n***@example.com",
    "Gate 6: Missing name student email masked to n***@example.com"
  );

  // Test 12: List and detail endpoint consistency
  assert(
    studentItem?.targetUser?.email === studentDetailData.log.targetUser?.email,
    "Gate 6: List and detail endpoints return identical masked student email (a***@example.com)"
  );
  assert(
    studentItem?.targetUser?.name === studentDetailData.log.targetUser?.name,
    "Gate 6: List and detail endpoints return identical masked student name (A*** W***)"
  );

  // Clean up temporary test entries
  db.auditLogs.delete("aud_log_009");
  db.auditLogs.delete("aud_log_010");
  db.auditLogs.delete("aud_log_011");
  db.users.delete("usr_student_noname");

  // Missing event ID returns 404
  const missingReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs/aud_nonexistent_999", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const missingRes = await AuditLogDetailRoute.GET(missingReq, {
    params: Promise.resolve({ id: "aud_nonexistent_999" }),
  });
  assert(missingRes.status === 404, "Gate 6: Nonexistent event ID returns HTTP 404 Not Found");
  const missingData = await missingRes.json();
  assert(missingData.error === "NOT_FOUND", "Gate 6: 404 error code is NOT_FOUND");

  // --------------------------------------------------------------------------
  // GATE 7: STRICT READ-ONLY MUTATION INVARIANT
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 7: Strict Read-Only Mutation Invariant] ---");

  // Route 1: /audit-logs
  const postListRes = await AuditLogsRoute.POST();
  assert(postListRes.status === 405, "Gate 7: POST /api/desktop/admin/audit-logs rejected with 405 Method Not Allowed");

  const putListRes = await AuditLogsRoute.PUT();
  assert(putListRes.status === 405, "Gate 7: PUT /api/desktop/admin/audit-logs rejected with 405 Method Not Allowed");

  const patchListRes = await AuditLogsRoute.PATCH();
  assert(patchListRes.status === 405, "Gate 7: PATCH /api/desktop/admin/audit-logs rejected with 405 Method Not Allowed");

  const deleteListRes = await AuditLogsRoute.DELETE();
  assert(deleteListRes.status === 405, "Gate 7: DELETE /api/desktop/admin/audit-logs rejected with 405 Method Not Allowed");

  // Route 2: /audit-logs/[id]
  const postDetailRes = await AuditLogDetailRoute.POST();
  assert(postDetailRes.status === 405, "Gate 7: POST /api/desktop/admin/audit-logs/[id] rejected with 405 Method Not Allowed");

  const putDetailRes = await AuditLogDetailRoute.PUT();
  assert(putDetailRes.status === 405, "Gate 7: PUT /api/desktop/admin/audit-logs/[id] rejected with 405 Method Not Allowed");

  const patchDetailRes = await AuditLogDetailRoute.PATCH();
  assert(patchDetailRes.status === 405, "Gate 7: PATCH /api/desktop/admin/audit-logs/[id] rejected with 405 Method Not Allowed");

  const deleteDetailRes = await AuditLogDetailRoute.DELETE();
  assert(deleteDetailRes.status === 405, "Gate 7: DELETE /api/desktop/admin/audit-logs/[id] rejected with 405 Method Not Allowed");

  // --------------------------------------------------------------------------
  // GATE 8: DATABASE ERROR PROPAGATION & RESILIENCE
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 8: Database Error Propagation & Resilience] ---");

  // Simulate database disconnect
  const originalFindMany = mockPrisma.auditLog.findMany;
  mockPrisma.auditLog.findMany = async () => {
    throw new Error("POSTGRES_SOCKET_CLOSED_UNEXPECTEDLY");
  };

  const dbErrReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const dbErrRes = await AuditLogsRoute.GET(dbErrReq);
  assert(dbErrRes.status === 500, "Gate 8: Database failure returns HTTP 500 (NOT fabricated empty 200)");
  const dbErrData = await dbErrRes.json();
  assert(dbErrData.success === false, "Gate 8: Error response returns success: false");
  assert(dbErrData.error === "INTERNAL_ERROR", "Gate 8: Error code is sanitized INTERNAL_ERROR");
  assert(
    !JSON.stringify(dbErrData).includes("POSTGRES_SOCKET_CLOSED_UNEXPECTEDLY"),
    "Gate 8: Internal database exception details are NOT leaked to client"
  );

  // Restore prisma findMany
  mockPrisma.auditLog.findMany = originalFindMany;

  // Detail endpoint DB error
  const originalFindUnique = mockPrisma.auditLog.findUnique;
  mockPrisma.auditLog.findUnique = async () => {
    throw new Error("POSTGRES_QUERY_TIMEOUT");
  };

  const dbDetailErrRes = await AuditLogDetailRoute.GET(detailReq, {
    params: Promise.resolve({ id: "aud_log_002" }),
  });
  assert(dbDetailErrRes.status === 500, "Gate 8: Detail endpoint DB failure returns HTTP 500");
  mockPrisma.auditLog.findUnique = originalFindUnique;

  // Genuinely empty query returns valid HTTP 200 with 0 items
  const emptyReq = new NextRequest("http://localhost:3000/api/desktop/admin/audit-logs?search=NONEXISTENT_PHRASE_XYZ", {
    method: "GET",
    headers: { Authorization: `Bearer ${founderToken}` },
  });
  const emptyRes = await AuditLogsRoute.GET(emptyReq);
  assert(emptyRes.status === 200, "Gate 8: Genuinely empty query returns HTTP 200");
  const emptyData = await emptyRes.json();
  assert(emptyData.success === true, "Gate 8: Empty query returns success: true");
  assert(emptyData.items.length === 0, "Gate 8: Empty query returns 0 items");
  assert(emptyData.pagination.total === 0, "Gate 8: Empty query total is 0");

  // --------------------------------------------------------------------------
  // GATE 9: DESKTOP CLIENT SERVICE & SIMULATED SESSION ISOLATION
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 9: Desktop Client Service & Simulated Session Isolation] ---");

  // Simulated session returns mock items without network calls
  const simulatedSession: any = {
    accessToken: "mock_token",
    refreshToken: "mock_refresh",
    expiresAt: Date.now() + 900_000,
    isSimulated: true,
    user: {
      id: "sim_usr_founder",
      name: "Simulated Founder",
      email: "founder@simulated.edclipse.org",
      role: "FOUNDER",
      isSuperAdmin: true,
    },
  };

  const simResult = await fetchDesktopAuditLogs(simulatedSession);
  assert(simResult.success === true, "Gate 9: fetchDesktopAuditLogs handles simulated session");
  assert(simResult.items.length > 0, "Gate 9: Simulated session returns mock audit events");
  assert(
    simResult.categoryCounts.SECURITY !== undefined,
    "Gate 9: Simulated session provides category counts"
  );

  // Simulated detail
  const simDetail = await fetchDesktopAuditLogDetail(simulatedSession, "aud_01_sso_redeemed");
  assert(simDetail.success === true, "Gate 9: fetchDesktopAuditLogDetail retrieves simulated detail");
  assert(simDetail.log?.id === "aud_01_sso_redeemed", "Gate 9: Simulated detail ID matches query");

  // Simulated detail missing ID throws NOT_FOUND
  let threwSimNotFound = false;
  try {
    await fetchDesktopAuditLogDetail(simulatedSession, "aud_fake_not_in_mock");
  } catch (err: any) {
    threwSimNotFound = true;
    assert(err.status === 404, "Gate 9: Missing simulated event throws 404 NOT_FOUND");
  }
  assert(threwSimNotFound, "Gate 9: Simulated detail throws on missing ID");

  // Verify AuditStaffRevokedError distinction from AuditDeviceRevokedError (Finding 7)
  const staffRevokedErr = new AuditStaffRevokedError("Your staff account standing has been revoked.");
  assert(staffRevokedErr instanceof Error, "Gate 9: AuditStaffRevokedError inherits from Error");
  assert(staffRevokedErr.code === "STAFF_REVOKED", "Gate 9: AuditStaffRevokedError code is STAFF_REVOKED");
  assert(staffRevokedErr.status === 403, "Gate 9: AuditStaffRevokedError status is 403");
  assert(
    staffRevokedErr.message === "Your staff account standing has been revoked.",
    "Gate 9: AuditStaffRevokedError message preserved"
  );
  assert(
    !(staffRevokedErr instanceof AuditDeviceRevokedError),
    "Gate 9: AuditStaffRevokedError is NOT an instance of AuditDeviceRevokedError"
  );

  console.log("\n============================================================================");
  console.log(`PHASE 2.7 VERIFICATION SUMMARY: ${passCount}/${passCount + failCount} Passed (${failCount} Failed)`);
  console.log("============================================================================\n");

  if (failCount > 0) {
    process.exit(1);
  }
}

runPhase27TestBattery().catch((err) => {
  console.error("FATAL TEST EXECUTION ERROR:", err);
  process.exit(1);
});
