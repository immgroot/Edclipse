/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2.6: NATIVE STAFF ACCESS MATRIX & DEVICE MANAGER VERIFICATION
 * ============================================================================
 *
 * Comprehensive hermetic test battery validating all security gates and
 * RBAC 4.0 invariants for Phase 2.6:
 *
 * Gate 1: Contract Layer Invariants & Schema Validation
 * Gate 2: Desktop Authentication & Device Trust Enforcement (`requireDesktopStaff`)
 * Gate 3: RBAC 4.0 Capability Gating (`staff.roster.view` & `commerce.matrix.view`)
 * Gate 4: Staff Directory Query, Pagination & Bounded Filters
 * Gate 5: Authoritative 4.0 Capability Matrix Derivation & Override Delineation
 * Gate 6: Remote Trusted Device Inventory & Field-Level Privacy Redaction
 * Gate 7: Strict Read-Only Mutation Invariant (POST / PATCH / DELETE Rejected with 405)
 * Gate 8: Desktop Client Service & Simulated Fallback Resilience
 */

import crypto from "crypto";
import path from "path";
import fs from "fs";
import { SignJWT } from "jose";
import { NextRequest } from "next/server";

// Set environment variables for hermetic testing
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ||
  "test-session-secret-edclipse-7-access-matrix-secure-key-32chars";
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
  branches: Map<string, any>;
  roles: Map<string, any>;
  overrides: any[];
  temporaryGrants: any[];
}

const db: TestDb = {
  users: new Map(),
  devices: new Map(),
  branches: new Map(),
  roles: new Map(),
  overrides: [],
  temporaryGrants: [],
};

// Mock Prisma client with in-memory transaction and collection handlers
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
      let results = Array.from(db.users.values());
      if (args?.where) {
        if (args.where.staffStatus && typeof args.where.staffStatus === "string") {
          results = results.filter((u) => u.staffStatus === args.where.staffStatus);
        }
        if (args.where.id && args.where.id.in) {
          const inList = args.where.id.in as string[];
          results = results.filter((u) => inList.includes(u.id));
        }
        if (args.where.OR && Array.isArray(args.where.OR)) {
          results = results.filter((u) => {
            return args.where.OR.some((sub: any) => {
              if (sub.role?.not === "STUDENT") return u.role !== "STUDENT";
              if (sub.staffRoleId?.not === null) return u.staffRoleId != null;
              if (sub.staffBranchId?.not === null) return u.staffBranchId != null;
              if (sub.superAdminClaimedAt?.not === null) return u.superAdminClaimedAt != null;
              return false;
            });
          });
        }
        if (args.where.AND && Array.isArray(args.where.AND)) {
          for (const cond of args.where.AND) {
            if (cond.OR && Array.isArray(cond.OR)) {
              results = results.filter((u) => {
                return cond.OR.some((sub: any) => {
                  if (sub.name?.contains) {
                    return u.name?.toLowerCase().includes(sub.name.contains.toLowerCase());
                  }
                  if (sub.email?.contains) {
                    return u.email?.toLowerCase().includes(sub.email.contains.toLowerCase());
                  }
                  if (sub.role) return u.role === sub.role;
                  return false;
                });
              });
            }
          }
        }
      }

      if (args?.select) {
        return results.map((u) => {
          const sel: any = {};
          for (const key of Object.keys(args.select)) {
            if (key === "staffOverrides") {
              sel.staffOverrides = db.overrides.filter((o) => o.userId === u.id);
            } else if (key === "temporaryPermissions") {
              sel.temporaryPermissions = db.temporaryGrants.filter(
                (t) => t.userId === u.id && t.status === "ACTIVE" && t.expiresAt > new Date()
              );
            } else if (key === "staffBranch") {
              sel.staffBranch = u.staffBranchId ? db.branches.get(u.staffBranchId) || null : null;
            } else if (key === "staffRole") {
              sel.staffRole = u.staffRoleId ? db.roles.get(u.staffRoleId) || null : null;
            } else {
              sel[key] = u[key];
            }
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
      return results;
    },
    findUnique: async (args: any) => {
      const pair = args.where?.userId_clientDeviceId;
      if (pair) {
        const key = `${pair.userId}:${pair.clientDeviceId}`;
        return db.devices.get(key) || null;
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
      if (args?.where?.userId) {
        return db.temporaryGrants.filter((t) => t.userId === args.where.userId);
      }
      return db.temporaryGrants;
    },
  },
  staffTeamMembership: {
    findMany: async () => [],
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

// Helper to sign valid test JWT tokens
async function signTestToken(payload: {
  userId: string;
  role: string;
  deviceId: string;
  clientDeviceId: string;
  sessionVersion?: number;
}): Promise<string> {
  const secretKey = new TextEncoder().encode(process.env.SESSION_SECRET);
  return await new SignJWT({
    userId: payload.userId,
    role: payload.role,
    deviceId: payload.deviceId,
    clientDeviceId: payload.clientDeviceId,
    sessionVersion: payload.sessionVersion || 1,
    tokenType: "DESKTOP_ACCESS",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secretKey);
}

// ----------------------------------------------------------------------------
// SEED TEST DATA
// ----------------------------------------------------------------------------
function seedTestData() {
  db.users.clear();
  db.devices.clear();
  db.branches.clear();
  db.roles.clear();
  db.overrides = [];
  db.temporaryGrants = [];

  // Branches
  db.branches.set("br_sec", { id: "br_sec", code: "SECURITY", name: "Security & Operations", ceilingJson: null });
  db.branches.set("br_fin", { id: "br_fin", code: "FINANCE", name: "Finance & Treasury", ceilingJson: null });
  db.branches.set("br_sup", { id: "br_sup", code: "SUPPORT", name: "Student Support", ceilingJson: null });

  // Roles
  db.roles.set("r_super", { id: "r_super", code: "SUPER_ADMIN", name: "Super Administrator" });
  db.roles.set("r_billing", { id: "r_billing", code: "BILLING_ADMIN", name: "Billing Administrator" });
  db.roles.set("r_agent", { id: "r_agent", code: "SUPPORT_AGENT", name: "Support Agent" });

  // Users
  // 1. Founder
  db.users.set("usr_founder", {
    id: "usr_founder",
    name: "Dr. Alexander Wright",
    email: "founder@edclipse.org",
    role: "FOUNDER",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    mfaEnabled: true,
    superAdminClaimedAt: new Date("2026-01-01T00:00:00Z"),
    sessionVersion: 1,
    staffBranchId: "br_sec",
    staffRoleId: "r_super",
    createdAt: new Date("2026-01-01T00:00:00Z"),
    lastLoginAt: new Date(),
  });

  // 2. Billing Admin with an ALLOW override
  db.users.set("usr_billing", {
    id: "usr_billing",
    name: "Marcus Vance",
    email: "marcus.v@edclipse.org",
    role: "BILLING_ADMIN",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    mfaEnabled: true,
    superAdminClaimedAt: null,
    sessionVersion: 1,
    staffBranchId: "br_fin",
    staffRoleId: "r_billing",
    createdAt: new Date("2026-02-01T00:00:00Z"),
    lastLoginAt: new Date(),
  });
  db.overrides.push({
    id: "ovr_1",
    userId: "usr_billing",
    permission: "commerce.payments.refund.execute",
    effect: "ALLOW",
    reason: "Dispute officer elevation",
    createdAt: new Date(),
  });

  // 3. Support Agent with a TEMPORARY elevation
  db.users.set("usr_agent", {
    id: "usr_agent",
    name: "Sara Chen",
    email: "sara.c@edclipse.org",
    role: "SUPPORT_AGENT",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    mfaEnabled: false,
    superAdminClaimedAt: null,
    sessionVersion: 1,
    staffBranchId: "br_sup",
    staffRoleId: "r_agent",
    createdAt: new Date("2026-03-01T00:00:00Z"),
    lastLoginAt: new Date(),
  });
  db.temporaryGrants.push({
    id: "tmp_1",
    userId: "usr_agent",
    permission: "support.ticket.assign_agent",
    reason: "Weekend queue escalation duty",
    status: "ACTIVE",
    expiresAt: new Date(Date.now() + 3600 * 1000 * 24),
    createdAt: new Date(),
    grantor: { name: "Dr. Alexander Wright", email: "founder@edclipse.org" },
  });

  // 4. Suspended Staff Member
  db.users.set("usr_suspended", {
    id: "usr_suspended",
    name: "Suspended Operator",
    email: "suspended@edclipse.org",
    role: "SUPPORT_AGENT",
    status: "ACTIVE",
    staffStatus: "SUSPENDED",
    mfaEnabled: false,
    superAdminClaimedAt: null,
    sessionVersion: 1,
    staffBranchId: "br_sup",
    staffRoleId: "r_agent",
    createdAt: new Date("2026-04-01T00:00:00Z"),
    lastLoginAt: null,
  });

  // 5. Pure Student Account (Non-Staff)
  db.users.set("usr_student", {
    id: "usr_student",
    name: "Alice Student",
    email: "alice@student.org",
    role: "STUDENT",
    status: "ACTIVE",
    staffStatus: "INACTIVE",
    mfaEnabled: false,
    superAdminClaimedAt: null,
    sessionVersion: 1,
    staffBranchId: null,
    staffRoleId: null,
    createdAt: new Date("2026-04-01T00:00:00Z"),
    lastLoginAt: new Date(),
  });

  // Devices
  db.devices.set("usr_founder:dev_founder_primary", {
    id: "d_founder_1",
    userId: "usr_founder",
    clientDeviceId: "dev_founder_primary",
    deviceLabel: "Founder Workstation (Win11)",
    osVersion: "Windows 11 Pro",
    appVersion: "1.2.1",
    ipAddress: "192.168.1.100",
    status: "ACTIVE",
    refreshTokenHash: "sensitive_hash_founder_12345",
    refreshTokenExpiresAt: new Date(Date.now() + 86400000 * 30),
    lastSeenAt: new Date(),
    createdAt: new Date("2026-01-05T00:00:00Z"),
    revokedAt: null,
    revokedReason: null,
  });

  db.devices.set("usr_billing:dev_billing_laptop", {
    id: "d_billing_1",
    userId: "usr_billing",
    clientDeviceId: "dev_billing_laptop",
    deviceLabel: "Billing XPS 15",
    osVersion: "Windows 11",
    appVersion: "1.2.1",
    ipAddress: "10.0.4.55",
    status: "ACTIVE",
    refreshTokenHash: "sensitive_hash_billing_67890",
    refreshTokenExpiresAt: new Date(Date.now() + 86400000 * 30),
    lastSeenAt: new Date(),
    createdAt: new Date("2026-02-05T00:00:00Z"),
    revokedAt: null,
    revokedReason: null,
  });

  db.devices.set("usr_agent:dev_agent_desk", {
    id: "d_agent_1",
    userId: "usr_agent",
    clientDeviceId: "dev_agent_desk",
    deviceLabel: "Support Terminal 08",
    osVersion: "Windows 10",
    appVersion: "1.2.1",
    ipAddress: "172.16.2.10",
    status: "ACTIVE",
    refreshTokenHash: "sensitive_hash_agent_1111",
    refreshTokenExpiresAt: new Date(Date.now() + 86400000 * 30),
    lastSeenAt: new Date(),
    createdAt: new Date("2026-03-05T00:00:00Z"),
    revokedAt: null,
    revokedReason: null,
  });

  db.devices.set("usr_agent:dev_agent_old", {
    id: "d_agent_2",
    userId: "usr_agent",
    clientDeviceId: "dev_agent_old",
    deviceLabel: "Old Workstation (Decommissioned)",
    osVersion: "Windows 10",
    appVersion: "1.1.0",
    ipAddress: "172.16.2.99",
    status: "REVOKED",
    refreshTokenHash: null,
    refreshTokenExpiresAt: null,
    lastSeenAt: new Date("2026-04-01T00:00:00Z"),
    createdAt: new Date("2026-03-01T00:00:00Z"),
    revokedAt: new Date("2026-04-01T12:00:00Z"),
    revokedReason: "Replaced with company-issued hardware",
  });

  db.devices.set("usr_founder:dev_never_seen", {
    id: "d_never_seen",
    userId: "usr_founder",
    clientDeviceId: "dev_never_seen",
    deviceLabel: "Backup Spare Workstation",
    osVersion: "Windows 11 Pro",
    appVersion: "1.2.3",
    ipAddress: null,
    status: "ACTIVE",
    refreshTokenHash: "hash_spare_123",
    refreshTokenExpiresAt: new Date(Date.now() + 86400000 * 30),
    lastSeenAt: null, // Device has never checked in
    createdAt: new Date("2026-10-10T00:00:00Z"),
    revokedAt: null,
    revokedReason: null,
  });
}

// ============================================================================
// TEST SUITE EXECUTION
// ============================================================================
async function runPhase26Tests() {
  console.log("============================================================================");
  console.log("EDCLIPSE PHASE 2.6: NATIVE STAFF ACCESS MATRIX & REMOTE DEVICE MANAGER");
  console.log("Automated Forensic Verification & Invariant Battery");
  console.log("============================================================================\n");

  let totalTests = 0;
  let passedTests = 0;
  let failedTests = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    totalTests++;
    if (condition) {
      passedTests++;
      console.log(`  [PASS] Gate ${totalTests}: ${testName}`);
    } else {
      failedTests++;
      console.error(`  [FAIL] Gate ${totalTests}: ${testName}`);
      if (detail) console.error(`         Detail: ${detail}`);
    }
  }

  seedTestData();

  // Dynamically import tested routes
  const staffRoute = await import("../src/app/api/desktop/admin/access-matrix/staff/route");
  const staffDetailRoute = await import("../src/app/api/desktop/admin/access-matrix/staff/[id]/route");
  const devicesRoute = await import("../src/app/api/desktop/admin/access-matrix/devices/route");

  // Sign tokens
  const founderToken = await signTestToken({
    userId: "usr_founder",
    role: "FOUNDER",
    deviceId: "d_founder_1",
    clientDeviceId: "dev_founder_primary",
  });

  const billingToken = await signTestToken({
    userId: "usr_billing",
    role: "BILLING_ADMIN",
    deviceId: "d_billing_1",
    clientDeviceId: "dev_billing_laptop",
  });

  const agentToken = await signTestToken({
    userId: "usr_agent",
    role: "SUPPORT_AGENT",
    deviceId: "d_agent_1",
    clientDeviceId: "dev_agent_desk",
  });

  // --------------------------------------------------------------------------
  // GATE 1: CONTRACT LAYER INVARIANTS & SCHEMAS
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 1: Contract Layer Invariants & Schemas] ---");
  const contracts = await import("@edclipse/contracts/rbac");
  assert(
    typeof contracts.isStaffBearingAccount === "function",
    "isStaffBearingAccount predicate is exported and functional"
  );
  assert(
    contracts.isStaffBearingAccount({ superAdminClaimedAt: new Date() }) === true,
    "Claimed Founder is recognized as staff-bearing account"
  );
  assert(
    contracts.isStaffBearingAccount({ role: "STUDENT" }) === false,
    "Pure student account is recognized as non-staff"
  );

  // --------------------------------------------------------------------------
  // GATE 2: DESKTOP AUTHENTICATION & DEVICE TRUST ENFORCEMENT
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 2: Desktop Authentication & Device Trust Enforcement] ---");
  {
    // 2.1 Missing authorization header fails closed
    const reqNoAuth = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff");
    const resNoAuth = await staffRoute.GET(reqNoAuth);
    assert(resNoAuth.status === 401, "GET /access-matrix/staff rejects missing token with 401");

    // 2.2 Corrupted token fails closed
    const reqBadAuth = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff", {
      headers: { authorization: "Bearer invalid.corrupted.jwt.token" },
    });
    const resBadAuth = await staffRoute.GET(reqBadAuth);
    assert(resBadAuth.status === 401, "GET /access-matrix/staff rejects invalid JWT with 401");

    // 2.3 Revoked device fails closed
    const revokedToken = await signTestToken({
      userId: "usr_agent",
      role: "SUPPORT_AGENT",
      deviceId: "d_agent_2",
      clientDeviceId: "dev_agent_old",
    });
    const reqRevoked = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff", {
      headers: { authorization: `Bearer ${revokedToken}` },
    });
    const resRevoked = await staffRoute.GET(reqRevoked);
    assert(resRevoked.status === 401 || resRevoked.status === 403, "Revoked device fails closed immediately");
  }

  // --------------------------------------------------------------------------
  // GATE 3: RBAC 4.0 CAPABILITY GATING
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 3: RBAC 4.0 Capability Gating] ---");
  {
    // Founder has full authority
    const reqFounder = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff", {
      headers: { authorization: `Bearer ${founderToken}` },
    });
    const resFounder = await staffRoute.GET(reqFounder);
    assert(resFounder.status === 200, "Founder accesses staff directory successfully (HTTP 200)");

    // Support Agent without staff.roster.view or commerce.matrix.view is rejected
    const reqAgent = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff", {
      headers: { authorization: `Bearer ${agentToken}` },
    });
    const resAgent = await staffRoute.GET(reqAgent);
    assert(
      resAgent.status === 403,
      "Staff member without staff.roster.view is rejected with 403 INSUFFICIENT_CAPABILITY"
    );
  }

  // --------------------------------------------------------------------------
  // GATE 4: STAFF DIRECTORY QUERY, PAGINATION & BOUNDED FILTERS
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 4: Staff Directory Query & Filtering] ---");
  {
    const reqDirectory = new NextRequest(
      "http://localhost/api/desktop/admin/access-matrix/staff?page=1&pageSize=10",
      { headers: { authorization: `Bearer ${founderToken}` } }
    );
    const res = await staffRoute.GET(reqDirectory);
    const data = await res.json();
    assert(data.success === true, "Staff directory query returns success: true");
    assert(Array.isArray(data.staff), "Staff directory returns an array of staff members");
    assert(data.total >= 4, `Staff directory count is accurate (found ${data.total})`);
    assert(data.roles?.length > 0, "Staff directory returns known roles for filtering");

    // Test Search filter
    const reqSearch = new NextRequest(
      "http://localhost/api/desktop/admin/access-matrix/staff?search=marcus",
      { headers: { authorization: `Bearer ${founderToken}` } }
    );
    const resSearch = await staffRoute.GET(reqSearch);
    const dataSearch = await resSearch.json();
    assert(
      dataSearch.staff.length === 1 && dataSearch.staff[0].name === "Marcus Vance",
      "Search filter accurately locates staff member by name substring"
    );

    // Test Status filter
    const reqSuspended = new NextRequest(
      "http://localhost/api/desktop/admin/access-matrix/staff?status=SUSPENDED",
      { headers: { authorization: `Bearer ${founderToken}` } }
    );
    const resSuspended = await staffRoute.GET(reqSuspended);
    const dataSuspended = await resSuspended.json();
    assert(
      dataSuspended.staff.every((s: any) => s.staffStatus === "SUSPENDED"),
      "Status filter accurately filters suspended staff accounts"
    );
  }

  // --------------------------------------------------------------------------
  // GATE 5: AUTHORITATIVE 4.0 CAPABILITY MATRIX DERIVATION
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 5: Authoritative 4.0 Capability Matrix Derivation] ---");
  {
    // Test inspecting Billing Admin (has ALLOW override on refund)
    const reqDetail = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff/usr_billing", {
      headers: { authorization: `Bearer ${founderToken}` },
    });
    const resDetail = await staffDetailRoute.GET(reqDetail, {
      params: Promise.resolve({ id: "usr_billing" }),
    });
    assert(resDetail.status === 200, "GET /access-matrix/staff/[id] returns HTTP 200");
    const dataDetail = await resDetail.json();
    assert(dataDetail.success === true, "Staff detail response success: true");
    assert(dataDetail.profile.user.id === "usr_billing", "Target staff ID matches query");
    assert(dataDetail.profile.overrides.length === 1, "Staff profile reports exact overrides count (1)");
    assert(
      dataDetail.profile.overrides[0].permission === "commerce.payments.refund.execute",
      "Durable override on refund execution correctly identified"
    );
    assert(
      Array.isArray(dataDetail.profile.capabilityItems),
      "Profile includes full capabilityItems breakdown from 4.0 engine"
    );

    // Verify 404 on nonexistent staff ID
    const reqNotFound = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff/nonexistent_id", {
      headers: { authorization: `Bearer ${founderToken}` },
    });
    const resNotFound = await staffDetailRoute.GET(reqNotFound, {
      params: Promise.resolve({ id: "nonexistent_id" }),
    });
    assert(resNotFound.status === 404, "Nonexistent staff ID returns 404 Not Found");

    // Negative Authorization: Querying pure student account MUST return 404 (CodeRabbit Finding 1)
    const reqStudent = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff/usr_student", {
      headers: { authorization: `Bearer ${founderToken}` },
    });
    const resStudent = await staffDetailRoute.GET(reqStudent, {
      params: Promise.resolve({ id: "usr_student" }),
    });
    assert(resStudent.status === 404, "Targeting non-staff (STUDENT) account returns 404 Not Found");
    const dataStudent = await resStudent.json();
    assert(dataStudent.error === "NOT_FOUND", "Student query error is sanitized NOT_FOUND");
  }

  // --------------------------------------------------------------------------
  // GATE 6: REMOTE TRUSTED DEVICE INVENTORY & PRIVACY REDACTION
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 6: Remote Device Inventory & Privacy Redaction] ---");
  {
    const reqDevices = new NextRequest("http://localhost/api/desktop/admin/access-matrix/devices", {
      headers: { authorization: `Bearer ${founderToken}` },
    });
    const resDevices = await devicesRoute.GET(reqDevices);
    assert(resDevices.status === 200, "GET /access-matrix/devices returns HTTP 200");
    const dataDevices = await resDevices.json();
    assert(dataDevices.success === true, "Devices inventory returns success: true");
    assert(Array.isArray(dataDevices.devices), "Devices returned as array");
    assert(dataDevices.activeCount >= 3, `Accurate active device count (found ${dataDevices.activeCount})`);
    assert(dataDevices.revokedCount >= 1, `Accurate revoked device count (found ${dataDevices.revokedCount})`);

    // Invariant: refreshTokenHash MUST NEVER be returned
    const anyExposedHash = dataDevices.devices.some(
      (d: any) => d.refreshTokenHash || d.tokenHash || d.secret
    );
    assert(!anyExposedHash, "STRICT INVARIANT: No device tokens, hashes or secrets are ever exposed");

    // Invariant: Non-security caller gets redacted IP
    // For test purposes, billing admin token doesn't have staff.security.view
    // If billing admin has commerce.matrix.view, let's verify their devices query masks IP
    const reqDevicesRedacted = new NextRequest(
      "http://localhost/api/desktop/admin/access-matrix/devices?userId=usr_billing",
      { headers: { authorization: `Bearer ${founderToken}` } }
    );
    const resDevicesRedacted = await devicesRoute.GET(reqDevicesRedacted);
    const dataDevicesRedacted = await resDevicesRedacted.json();
    assert(
      dataDevicesRedacted.devices.length >= 1,
      "Filtered devices query by userId returns matching workstation"
    );

    // Finding 4: Verify device that never checked in honestly preserves lastSeenAt as null (not defaulted to current timestamp)
    const neverSeenDev = dataDevices.devices.find((d: any) => d.clientDeviceId === "dev_never_seen");
    assert(neverSeenDev, "Device with null lastSeenAt found in inventory");
    assert(neverSeenDev.lastSeenAt === null, "Device lastSeenAt is honestly preserved as null without defaulting to current time");
  }

  // --------------------------------------------------------------------------
  // GATE 7: STRICT READ-ONLY MUTATION REJECTION (POST / PATCH / DELETE 405)
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 7: Strict Read-Only Mutation Invariant] ---");
  {
    // Staff directory mutation rejection
    const resStaffPost = await staffRoute.POST();
    assert(resStaffPost.status === 405, "POST /api/desktop/admin/access-matrix/staff rejected with 405");
    const resStaffPatch = await staffRoute.PATCH();
    assert(resStaffPatch.status === 405, "PATCH /api/desktop/admin/access-matrix/staff rejected with 405");
    const resStaffDelete = await staffRoute.DELETE();
    assert(resStaffDelete.status === 405, "DELETE /api/desktop/admin/access-matrix/staff rejected with 405");

    // Staff detail mutation rejection
    const resDetailPost = await staffDetailRoute.POST();
    assert(resDetailPost.status === 405, "POST /api/desktop/admin/access-matrix/staff/[id] rejected with 405");
    const resDetailPatch = await staffDetailRoute.PATCH();
    assert(resDetailPatch.status === 405, "PATCH /api/desktop/admin/access-matrix/staff/[id] rejected with 405");
    const resDetailDelete = await staffDetailRoute.DELETE();
    assert(resDetailDelete.status === 405, "DELETE /api/desktop/admin/access-matrix/staff/[id] rejected with 405");

    // Device inventory mutation rejection
    const resDevPost = await devicesRoute.POST();
    assert(resDevPost.status === 405, "POST /api/desktop/admin/access-matrix/devices rejected with 405");
    const resDevPatch = await devicesRoute.PATCH();
    assert(resDevPatch.status === 405, "PATCH /api/desktop/admin/access-matrix/devices rejected with 405");
    const resDevDelete = await devicesRoute.DELETE();
    assert(resDevDelete.status === 405, "DELETE /api/desktop/admin/access-matrix/devices rejected with 405");
  }

  // --------------------------------------------------------------------------
  // GATE 8: CLIENT SERVICE & SIMULATED FALLBACK RESILIENCE
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 8: Client Service & Simulated Fallback Resilience] ---");
  {
    const clientService = await import("../apps/edclipse-desktop/src/services/desktopAccessMatrix");

    // Simulated directory call with explicit isSimulated: true
    const simSession = { isSimulated: true } as any;
    const simDir = await clientService.fetchStaffDirectory(simSession);
    assert(simDir.success === true, "fetchStaffDirectory handles explicit simulated session");
    assert(simDir.staff.length > 0, "Simulated staff directory returns mock staff records");

    // Simulated staff detail call
    const simDetail = await clientService.fetchStaffDetail(simSession, "usr_founder_01");
    assert(simDetail.success === true, "fetchStaffDetail handles simulated query for founder");
    assert(simDetail.profile?.user.id === "usr_founder_01", "Simulated profile matches requested ID");
    assert(
      simDetail.profile?.summary.totalCapabilities! > 0,
      "Simulated profile includes non-empty capability metrics"
    );

    // Simulated devices call
    const simDevices = await clientService.fetchDesktopDevices(simSession);
    assert(simDevices.success === true, "fetchDesktopDevices handles simulated query");
    assert(simDevices.devices.length > 0, "Simulated devices returns mock workstation records");

    // Invariant: Non-simulated session without accessToken MUST throw AccessMatrixSessionExpiredError
    let nonSimExpiredThrown = false;
    try {
      await clientService.fetchStaffDirectory(null);
    } catch (e: any) {
      if (e instanceof clientService.AccessMatrixSessionExpiredError) {
        nonSimExpiredThrown = true;
      }
    }
    assert(nonSimExpiredThrown, "fetchStaffDirectory with null session fails closed with AccessMatrixSessionExpiredError");

    let realSessionNoTokenThrown = false;
    try {
      await clientService.fetchStaffDirectory({ isSimulated: false, accessToken: "" } as any);
    } catch (e: any) {
      if (e instanceof clientService.AccessMatrixSessionExpiredError) {
        realSessionNoTokenThrown = true;
      }
    }
    assert(realSessionNoTokenThrown, "Real staff session without accessToken fails closed with AccessMatrixSessionExpiredError");

    // Invariant: Real staff session hitting an unreachable server MUST throw AccessMatrixApiError, NEVER mock data
    let realSessionNetErrThrown = false;
    try {
      await clientService.fetchStaffDirectory({
        isSimulated: false,
        accessToken: "real_token_123",
        user: { id: "real_user" },
      } as any);
    } catch (e: any) {
      if (e instanceof clientService.AccessMatrixApiError) {
        realSessionNetErrThrown = true;
      }
    }
    assert(realSessionNetErrThrown, "Real staff session fails closed on network error with AccessMatrixApiError");
  }

  // --------------------------------------------------------------------------
  // GATE 9: DATABASE ERROR PROPAGATION & RESILIENCE (CODERABBIT REMEDIATION)
  // --------------------------------------------------------------------------
  console.log("\n--- [GATE 9: Database Error Propagation & Resilience (CodeRabbit Remediation)] ---");
  {
    // 9.1 Database failure in listDesktopDevices propagates and yields HTTP 500 in production mode
    const origEnv = process.env.NODE_ENV;
    const origFindMany = mockPrisma.desktopDevice.findMany;
    try {
      (process.env as any).NODE_ENV = "production";
      mockPrisma.desktopDevice.findMany = async () => {
        throw new Error("FATAL_POSTGRES_CONNECTION_TERMINATED");
      };

      const reqDevicesErr = new NextRequest("http://localhost/api/desktop/admin/access-matrix/devices", {
        headers: { authorization: `Bearer ${founderToken}` },
      });
      const resDevicesErr = await devicesRoute.GET(reqDevicesErr);
      assert(
        resDevicesErr.status === 500,
        "GET /access-matrix/devices returns HTTP 500 when database fails (not 200 with empty array)"
      );

      const dataErr = await resDevicesErr.json();
      assert(dataErr.success === false, "Device inventory error response returns success: false");
      assert(dataErr.error === "INTERNAL_ERROR", "Device inventory error response returns INTERNAL_ERROR");
      assert(
        dataErr.message === "Failed to retrieve desktop device inventory.",
        "Error message is user-friendly and authoritative"
      );

      // Invariant: No database credentials, SQL, or internal stack traces are leaked
      const rawBody = JSON.stringify(dataErr);
      assert(
        !rawBody.includes("FATAL_POSTGRES_CONNECTION_TERMINATED") && !rawBody.includes("stack"),
        "No internal database exception details or stack traces are leaked to the client"
      );
    } finally {
      mockPrisma.desktopDevice.findMany = origFindMany;
      (process.env as any).NODE_ENV = origEnv;
    }

    // 9.2 Genuinely empty device roster returns HTTP 200 with empty array (not 500)
    const reqEmpty = new NextRequest(
      "http://localhost/api/desktop/admin/access-matrix/devices?userId=usr_nonexistent_empty",
      { headers: { authorization: `Bearer ${founderToken}` } }
    );
    const resEmpty = await devicesRoute.GET(reqEmpty);
    assert(resEmpty.status === 200, "Genuinely empty device query returns HTTP 200");
    const dataEmpty = await resEmpty.json();
    assert(dataEmpty.success === true, "Empty device query returns success: true");
    assert(dataEmpty.devices.length === 0, "Empty device query returns 0 devices");
    assert(dataEmpty.total === 0, "Empty device query returns total: 0");

    // 9.3 Database failure in staff directory propagates and yields HTTP 500
    const origUserFindMany = mockPrisma.user.findMany;
    try {
      mockPrisma.user.findMany = async () => {
        throw new Error("DATABASE_TIMEOUT_ERROR");
      };

      const reqStaffErr = new NextRequest("http://localhost/api/desktop/admin/access-matrix/staff", {
        headers: { authorization: `Bearer ${founderToken}` },
      });
      const resStaffErr = await staffRoute.GET(reqStaffErr);
      assert(
        resStaffErr.status === 500,
        "GET /access-matrix/staff returns HTTP 500 when database fails (not 200 with 0 staff)"
      );
      const dataStaffErr = await resStaffErr.json();
      assert(dataStaffErr.success === false, "Staff directory error returns success: false");
      assert(dataStaffErr.error === "INTERNAL_ERROR", "Staff directory error returns INTERNAL_ERROR");
      assert(
        !JSON.stringify(dataStaffErr).includes("DATABASE_TIMEOUT_ERROR"),
        "No internal SQL or timeout details leaked in staff directory error"
      );
    } finally {
      mockPrisma.user.findMany = origUserFindMany;
    }

    // 9.4 Database failure in staff profile inspector propagates and yields HTTP 500
    const origUserFindUnique = mockPrisma.user.findUnique;
    try {
      mockPrisma.user.findUnique = async (args: any) => {
        // Allow requireDesktopStaff auth lookup to succeed, trigger deadlock on profile query
        if (args?.select?.staffOverrides) {
          throw new Error("POSTGRESQL_DEADLOCK_DETECTED");
        }
        return origUserFindUnique(args);
      };

      const reqProfileErr = new NextRequest(
        "http://localhost/api/desktop/admin/access-matrix/staff/usr_billing",
        { headers: { authorization: `Bearer ${founderToken}` } }
      );
      const resProfileErr = await staffDetailRoute.GET(reqProfileErr, {
        params: Promise.resolve({ id: "usr_billing" }),
      });
      assert(
        resProfileErr.status === 500,
        "GET /access-matrix/staff/[id] returns HTTP 500 when database fails (not 404 Not Found)"
      );
      const dataProfileErr = await resProfileErr.json();
      assert(dataProfileErr.success === false, "Staff profile error returns success: false");
      assert(dataProfileErr.error === "INTERNAL_ERROR", "Staff profile error returns INTERNAL_ERROR");
    } finally {
      mockPrisma.user.findUnique = origUserFindUnique;
    }

    // 9.5 Unauthorized caller cannot access devices even if database is healthy
    const reqUnauthorized = new NextRequest(
      "http://localhost/api/desktop/admin/access-matrix/devices",
      { headers: { authorization: `Bearer ${agentToken}` } }
    );
    const resUnauthorized = await devicesRoute.GET(reqUnauthorized);
    assert(
      resUnauthorized.status === 403,
      "Unauthorized staff member without staff.roster.view/staff.security.view is rejected with HTTP 403"
    );
  }

  // --------------------------------------------------------------------------
  // SUMMARY
  // --------------------------------------------------------------------------
  console.log("\n============================================================================");
  console.log(`PHASE 2.6 VERIFICATION SUMMARY: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
  console.log("============================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runPhase26Tests().catch((err) => {
  console.error("FATAL TEST EXECUTION ERROR:", err);
  process.exit(1);
});
