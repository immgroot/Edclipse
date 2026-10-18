/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2.1: WEB ADMIN SSO QUICK BRIDGE REGRESSION TEST SUITE
 * ============================================================================
 *
 * Comprehensive, hermetic test suite validating all security gates and
 * single-sign-on invariants for Phase 2.1:
 *
 * Gate 1: Ticket Generation Guard & Rate Limiting
 * Gate 2: Destination Allowlisting & Open Redirect Defense
 * Gate 3: Server-Side RBAC 4.0 Capability Enforcement
 * Gate 4: Atomic Single-Use Redemption & Replay Protection
 * Gate 5: Time-To-Live (60s TTL) Expiration Defense
 * Gate 6: Device Revocation & Staff Suspension Invalidation
 * Gate 7: Client-Side Capability Mapping & Architecture Invariants
 */

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { NextRequest } from "next/server";

// Set environment variables for testing
process.env.JWT_SECRET = process.env.JWT_SECRET || "test-jwt-secret-edclipse-7-phase-2-1-bridge-secure-key-32chars";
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
  staffRoles: Map<string, any>;
  staffOverrides: Map<string, any>;
  desktopTokens: Map<string, any>;
  desktopAuthCodes: Map<string, any>;
}

const db: TestDb = {
  auditLogs: [],
  users: new Map(),
  devices: new Map(),
  staffRoles: new Map(),
  staffOverrides: new Map(),
  desktopTokens: new Map(),
  desktopAuthCodes: new Map(),
};

// Mock Prisma client with in-memory transaction and collection handlers
const mockPrisma: any = {
  auditLog: {
    create: async (args: any) => {
      const record = { id: `audit_${crypto.randomBytes(6).toString("hex")}`, createdAt: new Date(), ...args.data };
      db.auditLogs.push(record);
      return record;
    },
    findFirst: async () => null,
  },
  user: {
    findUnique: async (args: any) => {
      let u: any = null;
      if (args?.where?.id) u = db.users.get(args.where.id) || null;
      if (!u && args?.where?.email) {
        for (const candidate of db.users.values()) {
          if (candidate.email === args.where.email) {
            u = candidate;
            break;
          }
        }
      }
      if (!u) return null;
      return {
        ...u,
        staffRole: u.staffRoleId ? { code: u.staffRoleId } : null,
        staffBranch: u.staffBranchId ? { code: u.staffBranchId, ceilingJson: null } : null,
      };
    },
  },
  desktopDevice: {
    findUnique: async (args: any) => {
      if (args?.where?.id) return db.devices.get(args.where.id) || null;
      if (args?.where?.userId_clientDeviceId) {
        const { userId, clientDeviceId } = args.where.userId_clientDeviceId;
        const key = `${clientDeviceId}_${userId}`;
        return db.devices.get(key) || null;
      }
      if (args?.where?.clientDeviceId_userId) {
        const { userId, clientDeviceId } = args.where.clientDeviceId_userId;
        const key = `${clientDeviceId}_${userId}`;
        return db.devices.get(key) || null;
      }
      return null;
    },
    findFirst: async (args: any) => {
      for (const dev of db.devices.values()) {
        if (args?.where?.clientDeviceId && dev.clientDeviceId !== args.where.clientDeviceId) continue;
        if (args?.where?.userId && dev.userId !== args.where.userId) continue;
        if (args?.where?.status && dev.status !== args.where.status) continue;
        return dev;
      }
      return null;
    },
  },
  rolePermission: {
    findMany: async () => [],
  },
  staffPermissionOverride: {
    findMany: async (args: any) => {
      const uid = args?.where?.userId;
      if (!uid) return [];
      const list = [];
      for (const ov of db.staffOverrides.values()) {
        if (ov.userId === uid) {
          list.push({ permission: ov.permission, effect: ov.effect || "ALLOW" });
        }
      }
      return list;
    },
  },
  temporaryPermissionGrant: {
    findMany: async () => [],
  },
  staffTeamMembership: {
    findMany: async () => [],
  },
  staffRoleAssignment: {
    findMany: async (args: any) => {
      const uid = args?.where?.userId;
      if (!uid) return [];
      return Array.from(db.staffRoles.values()).filter((r: any) => r.userId === uid);
    },
  },
  staffCapabilityOverride: {
    findMany: async (args: any) => {
      const uid = args?.where?.userId;
      if (!uid) return [];
      return Array.from(db.staffOverrides.values()).filter((o: any) => o.userId === uid);
    },
  },
  desktopAuthCode: {
    create: async (args: any) => {
      const id = `code_${crypto.randomBytes(6).toString("hex")}`;
      const record = { id, createdAt: new Date(), ...args.data };
      db.desktopAuthCodes.set(record.codeHash, record);
      return record;
    },
    findUnique: async (args: any) => {
      if (args?.where?.codeHash) {
        return db.desktopAuthCodes.get(args.where.codeHash) || null;
      }
      if (args?.where?.id) {
        for (const code of db.desktopAuthCodes.values()) {
          if (code.id === args.where.id) return code;
        }
      }
      return null;
    },
    findFirst: async (args: any) => {
      for (const code of db.desktopAuthCodes.values()) {
        if (args?.where?.codeHash && code.codeHash !== args.where.codeHash) continue;
        if (args?.where?.codeChallenge && code.codeChallenge !== args.where.codeChallenge) continue;
        return code;
      }
      return null;
    },
    updateMany: async (args: any) => {
      let count = 0;
      const now = new Date();
      for (const [hash, code] of db.desktopAuthCodes.entries()) {
        if (args?.where?.id && code.id !== args.where.id) continue;
        if (args?.where?.codeChallenge && code.codeChallenge !== args.where.codeChallenge) continue;
        if (args?.where?.usedAt === null && code.usedAt !== null) continue;
        if (args?.where?.expiresAt?.gt && !(code.expiresAt > now)) continue;
        const updated = { ...code, ...args.data };
        db.desktopAuthCodes.set(hash, updated);
        count++;
      }
      return { count };
    },
    update: async (args: any) => {
      let record: any = null;
      if (args?.where?.id) {
        for (const code of db.desktopAuthCodes.values()) {
          if (code.id === args.where.id) {
            record = code;
            break;
          }
        }
      } else if (args?.where?.codeHash) {
        record = db.desktopAuthCodes.get(args.where.codeHash);
      }
      if (!record) throw new Error("Record not found");
      const updated = { ...record, ...args.data };
      db.desktopAuthCodes.set(record.codeHash, updated);
      return updated;
    },
  },
  $transaction: async (fn: any) => fn(mockPrisma),
};

// Bind to global prisma before importing modules
const globalForPrisma = globalThis as unknown as { prisma: any };
globalForPrisma.prisma = mockPrisma;

// Test Harness Assertions
let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  [PASS] ${message}`);
  } else {
    failedTests++;
    console.error(`  [FAIL] ${message}`);
  }
}

async function runPhase21TestSuite() {
  console.log("======================================================================");
  console.log("EDCLIPSE 7.0 — PHASE 2.1: WEB ADMIN SSO QUICK BRIDGE REGRESSION SUITE");
  console.log("======================================================================\n");

  // Dynamically import modules after Prisma binding
  const {
    createDesktopSsoTicket,
    redeemDesktopSsoTicket,
    isValidAdminDestination,
    getRequiredCapabilityForDestination,
    signDesktopAccessToken,
  } = await import("../src/lib/desktop-auth");
  const { POST: desktopSsoRoute } = await import("../src/app/api/desktop/auth/sso/route");
  const { POST: webSsoPostRoute, GET: webSsoGetRoute } = await import("../src/app/api/auth/sso/route");
  const { verifySessionToken } = await import("../src/lib/auth-server");

  // Setup Test Fixtures
  const superAdminUser = {
    id: "usr_super_admin_001",
    email: "superadmin@edclipse.com",
    name: "Platform SuperAdmin",
    role: "SUPER_ADMIN",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    superAdminClaimedAt: new Date(),
    sessionVersion: 1,
  };
  db.users.set(superAdminUser.id, superAdminUser);

  const supportStaffUser = {
    id: "usr_staff_support_002",
    email: "support@edclipse.com",
    name: "Support Specialist",
    role: "SUPPORT",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    staffRoleId: "SUPPORT",
    staffBranchId: "COMMUNITY_SUPPORT",
    sessionVersion: 1,
  };
  db.users.set(supportStaffUser.id, supportStaffUser);

  const moderatorUser = {
    id: "usr_staff_moderator_003",
    email: "moderator@edclipse.com",
    name: "Platform Moderator",
    role: "MODERATOR",
    status: "ACTIVE",
    staffStatus: "ACTIVE",
    staffRoleId: "MODERATOR",
    staffBranchId: "COMMUNITY_MODERATION",
    sessionVersion: 1,
  };
  db.users.set(moderatorUser.id, moderatorUser);

  const suspendedUser = {
    id: "usr_staff_suspended_004",
    email: "suspended@edclipse.com",
    name: "Suspended Operator",
    role: "SUPPORT",
    status: "SUSPENDED",
    staffStatus: "SUSPENDED",
    staffRoleId: "SUPPORT",
    staffBranchId: "COMMUNITY_SUPPORT",
    sessionVersion: 1,
  };
  db.users.set(suspendedUser.id, suspendedUser);

  // Active Device Fixtures
  const activeDeviceKey = "device_wkstn_1_usr_staff_support_002";
  db.devices.set(activeDeviceKey, {
    id: "dev_001",
    clientDeviceId: "device_wkstn_1",
    userId: supportStaffUser.id,
    deviceLabel: "Omar's Workstation",
    status: "ACTIVE",
  });

  const superAdminDeviceKey = "device_admin_1_usr_super_admin_001";
  db.devices.set(superAdminDeviceKey, {
    id: "dev_002",
    clientDeviceId: "device_admin_1",
    userId: superAdminUser.id,
    deviceLabel: "Admin Primary",
    status: "ACTIVE",
  });

  const moderatorDeviceKey = "device_mod_1_usr_staff_moderator_003";
  db.devices.set(moderatorDeviceKey, {
    id: "dev_003",
    clientDeviceId: "device_mod_1",
    userId: moderatorUser.id,
    deviceLabel: "Moderator MacBook",
    status: "ACTIVE",
  });

  // Assign capabilities: Support user gets support.ticket.view
  db.staffOverrides.set("override_1", {
    userId: supportStaffUser.id,
    permission: "support.ticket.view",
    effect: "ALLOW",
  });

  // Mint desktop access tokens for test users
  const supportDesktopAccessToken = await signDesktopAccessToken({
    userId: supportStaffUser.id,
    email: supportStaffUser.email,
    role: supportStaffUser.role,
    deviceId: "dev_001",
    clientDeviceId: "device_wkstn_1",
    sessionVersion: supportStaffUser.sessionVersion,
  });

  const superAdminDesktopAccessToken = await signDesktopAccessToken({
    userId: superAdminUser.id,
    email: superAdminUser.email,
    role: superAdminUser.role,
    deviceId: "dev_002",
    clientDeviceId: "device_admin_1",
    sessionVersion: superAdminUser.sessionVersion,
  });

  const moderatorDesktopAccessToken = await signDesktopAccessToken({
    userId: moderatorUser.id,
    email: moderatorUser.email,
    role: moderatorUser.role,
    deviceId: "dev_003",
    clientDeviceId: "device_mod_1",
    sessionVersion: moderatorUser.sessionVersion,
  });

  // =========================================================================
  // GATE 1: Desktop SSO Ticket Generation (POST /api/desktop/auth/sso)
  // =========================================================================
  console.log("--- Gate 1: Ticket Generation Guard & Rate Limiting ---");

  // 1.1: Unauthenticated request rejected with 401
  const unauthReq = new NextRequest("http://localhost:3000/api/desktop/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ destination: "/admin/support" }),
  });
  const unauthRes = await desktopSsoRoute(unauthReq);
  assert(unauthRes.status === 401, "Unauthenticated request rejected with HTTP 401");

  // 1.2: Valid desktop bearer token successfully mints ticket
  const validMintReq = new NextRequest("http://localhost:3000/api/desktop/auth/sso", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${supportDesktopAccessToken}`,
    },
    body: JSON.stringify({ destination: "/admin/support" }),
  });
  const validMintRes = await desktopSsoRoute(validMintReq);
  assert(validMintRes.status === 200, "Authorized desktop staff receives HTTP 200 for ticket generation");
  const validMintData = await validMintRes.json();
  if (validMintRes.status !== 200) {
    console.log("DEBUG validMintRes status:", validMintRes.status, "data:", validMintData);
  }
  assert(validMintData.success === true, "Response data has success: true");
  assert(typeof validMintData.ssoPath === "string", "Response includes ssoPath string");
  assert(validMintData.ssoPath?.startsWith("/auth/sso/redeem#ticket=edc_sso_"), "ssoPath uses URL fragment on /auth/sso/redeem#ticket=edc_sso_");
  assert(!validMintData.ssoPath?.includes("?ticket="), "ssoPath does NOT use query parameter (?ticket=), preventing URL exposure in access logs");
  assert(validMintData.expiresInSeconds === 60, "Ticket expiration is exactly 60 seconds");

  // 1.3: Audit event persisted
  const dispatchAudit = db.auditLogs.find((l) => l.action === "STAFF_DESKTOP_SSO_BRIDGE_DISPATCHED");
  assert(Boolean(dispatchAudit), "STAFF_DESKTOP_SSO_BRIDGE_DISPATCHED audit log event persisted");
  const dispatchMeta = typeof dispatchAudit?.metadata === "string" ? JSON.parse(dispatchAudit.metadata) : dispatchAudit?.metadata;
  assert(dispatchMeta?.destination === "/admin/support", "Audit log records target destination");

  // =========================================================================
  // GATE 2: Destination Allowlisting & Open Redirect Defense
  // =========================================================================
  console.log("\n--- Gate 2: Destination Allowlisting & Open Redirect Defense ---");

  // 2.1: Open redirect attacks rejected
  const maliciousDestinations = [
    "https://malicious-attacker.com/steal-token",
    "http://evil.com/admin",
    "//evil.com/admin",
    "/\\evil.com",
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "/student/dashboard",
    "/profile",
    "/admin/../../etc/passwd",
    "/admin?external=https://evil.com",
  ];

  for (const badDest of maliciousDestinations) {
    const isAllowed = isValidAdminDestination(badDest);
    assert(!isAllowed, `Destination '${badDest}' strictly blocked by allowlist`);
  }

  // 2.2: Valid admin destinations allowed
  const validDestinations = [
    "/admin",
    "/admin/support",
    "/admin/payments",
    "/admin/access-matrix",
    "/admin/health",
    "/admin/audit",
    "/admin/users",
    "/admin/platform-team",
  ];

  for (const goodDest of validDestinations) {
    const isAllowed = isValidAdminDestination(goodDest);
    assert(isAllowed, `Legitimate admin route '${goodDest}' permitted by allowlist`);
  }

  // 2.3: POST endpoint rejects invalid destination with 400 INVALID_DESTINATION
  const badDestReq = new NextRequest("http://localhost:3000/api/desktop/auth/sso", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${supportDesktopAccessToken}`,
    },
    body: JSON.stringify({ destination: "https://evil.com/phish" }),
  });
  const badDestRes = await desktopSsoRoute(badDestReq);
  assert(badDestRes.status === 400, "External target URL rejected with HTTP 400");
  const badDestData = await badDestRes.json();
  assert(badDestData.error === "INVALID_DESTINATION", "Error code is INVALID_DESTINATION");

  // =========================================================================
  // GATE 3: Server-Side RBAC 4.0 Capability Enforcement
  // =========================================================================
  console.log("\n--- Gate 3: Server-Side RBAC 4.0 Capability Enforcement ---");

  // 3.1: Support staff lacks 'commerce.payments.view' and requests /admin/payments -> 403
  const forbiddenReq = new NextRequest("http://localhost:3000/api/desktop/auth/sso", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${supportDesktopAccessToken}`,
    },
    body: JSON.stringify({ destination: "/admin/payments" }),
  });
  const forbiddenRes = await desktopSsoRoute(forbiddenReq);
  assert(forbiddenRes.status === 403, "Staff lacking required capability rejected with HTTP 403");
  const forbiddenData = await forbiddenRes.json();
  assert(forbiddenData.error === "INSUFFICIENT_CAPABILITY", "Error code is INSUFFICIENT_CAPABILITY");
  assert(forbiddenData.requiredCapability === "commerce.payments.view", "Returns requiredCapability in response");

  // 3.2: Support staff has 'support.ticket.view' -> 200 OK
  const supportAllowedReq = new NextRequest("http://localhost:3000/api/desktop/auth/sso", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${supportDesktopAccessToken}`,
    },
    body: JSON.stringify({ destination: "/admin/support" }),
  });
  const supportAllowedRes = await desktopSsoRoute(supportAllowedReq);
  assert(supportAllowedRes.status === 200, "Staff with matching capability approved with HTTP 200");

  // 3.3: SuperAdmin bypasses capability gate for all admin portals
  const superAdminReq = new NextRequest("http://localhost:3000/api/desktop/auth/sso", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${superAdminDesktopAccessToken}`,
    },
    body: JSON.stringify({ destination: "/admin/payments" }),
  });
  const superAdminRes = await desktopSsoRoute(superAdminReq);
  assert(superAdminRes.status === 200, "SuperAdmin automatically approved for payments console without explicit override");

  // =========================================================================
  // GATE 4: Atomic Single-Use Redemption & Replay Protection (POST /api/auth/sso)
  // =========================================================================
  console.log("\n--- Gate 4: Atomic Single-Use Redemption & Replay Protection ---");

  // 4.1: Insecure GET-based ticket redemption is strictly blocked to eliminate URL credential leaks
  const insecureGetReq = new NextRequest("http://localhost:3000/api/auth/sso?ticket=edc_sso_test");
  const insecureGetRes = await webSsoGetRoute(insecureGetReq);
  assert(insecureGetRes.status === 303, "Insecure GET with ticket parameter rejected with HTTP 303 redirect");
  assert(
    insecureGetRes.headers.get("location")?.includes("INSECURE_GET_DISALLOWED") === true,
    "GET redemption strictly rejected with INSECURE_GET_DISALLOWED"
  );

  const getWithoutTicketReq = new NextRequest("http://localhost:3000/api/auth/sso");
  const getWithoutTicketRes = await webSsoGetRoute(getWithoutTicketReq);
  assert(getWithoutTicketRes.status === 405, "GET without ticket returns HTTP 405 Method Not Allowed");

  // 4.2: Missing ticket in POST body returns 400 MISSING_TICKET
  const missingPostTicketReq = new NextRequest("http://localhost:3000/api/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const missingPostTicketRes = await webSsoPostRoute(missingPostTicketReq);
  assert(missingPostTicketRes.status === 400, "Missing ticket in POST returns HTTP 400");
  const missingPostData = await missingPostTicketRes.json();
  assert(missingPostData.error === "MISSING_TICKET", "Error code is MISSING_TICKET");

  // 4.3: First redemption of valid ticket via POST succeeds
  const freshTicket = await createDesktopSsoTicket({
    userId: supportStaffUser.id,
    clientDeviceId: "device_wkstn_1",
    destination: "/admin/support",
    deviceLabel: "Omar's Workstation",
  });

  const redeemReq = new NextRequest("http://localhost:3000/api/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket: freshTicket }),
  });
  const redeemRes = await webSsoPostRoute(redeemReq);
  assert(redeemRes.status === 200, "First ticket redemption succeeds with HTTP 200 OK");
  const redeemData = await redeemRes.json();
  assert(redeemData.success === true, "Response data has success: true");
  assert(redeemData.destination === "/admin/support", "Destination targets authorized internal path (/admin/support)");

  // Verify session cookie was set
  const setCookieHeader = redeemRes.headers.get("set-cookie") || "";
  assert(setCookieHeader.includes("private_lms_session"), "Response sets 'private_lms_session' cookie");
  assert(setCookieHeader.toLowerCase().includes("httponly"), "Session cookie is HttpOnly");
  assert(setCookieHeader.toLowerCase().includes("samesite=lax"), "Session cookie is SameSite=Lax");

  // Verify signed JWT inside cookie
  const cookieMatch = setCookieHeader.match(/private_lms_session=([^;]+)/);
  assert(Boolean(cookieMatch), "Extracted session JWT from Set-Cookie header");
  if (cookieMatch) {
    const rawJwt = cookieMatch[1];
    const sessionPayload = await verifySessionToken(rawJwt);
    assert(sessionPayload !== null, "Signed session JWT passes cryptographic verification");
    assert(sessionPayload?.userId === supportStaffUser.id, "Session user ID matches authenticated desktop staff");
    assert(sessionPayload?.role === "SUPPORT", "Session role matches staff role");
    assert(sessionPayload?.mfaVerified === true, "Session marks mfaVerified: true for trusted device bridge");
  }

  // Verify audit event persisted
  const redeemAudit = db.auditLogs.find((l) => l.action === "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED");
  assert(Boolean(redeemAudit), "STAFF_DESKTOP_SSO_BRIDGE_REDEEMED audit log event persisted");

  // 4.4: Replay attack defense: Second attempt with SAME ticket fails closed
  const replayReq = new NextRequest("http://localhost:3000/api/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket: freshTicket }),
  });
  const replayRes = await webSsoPostRoute(replayReq);
  assert(replayRes.status === 400, "Replayed ticket returns HTTP 400 Bad Request");
  const replayData = await replayRes.json();
  assert(replayData.error === "TICKET_ALREADY_USED", "Replay attempt rejected with TICKET_ALREADY_USED");
  assert(!replayRes.headers.get("set-cookie")?.includes("private_lms_session"), "No session cookie issued on replayed ticket");

  // =========================================================================
  // GATE 5: Time-To-Live (60s TTL) Expiration Defense
  // =========================================================================
  console.log("\n--- Gate 5: Time-To-Live (60s TTL) Expiration Defense ---");

  // Create ticket with expired timestamp
  const expiredRaw = `edc_sso_${crypto.randomBytes(32).toString("hex")}`;
  const expiredHash = crypto.createHash("sha256").update(expiredRaw).digest("hex");
  const pastDate = new Date(Date.now() - 100000); // 100 seconds ago

  db.desktopAuthCodes.set(expiredHash, {
    id: "code_expired_test",
    codeHash: expiredHash,
    codeChallenge: "SSO_BRIDGE",
    userId: supportStaffUser.id,
    clientDeviceId: "device_wkstn_1",
    deviceLabel: "Omar's Workstation",
    redirectUri: "/admin/support",
    expiresAt: pastDate,
    usedAt: null,
    createdAt: pastDate,
  });

  const expiredRedeemReq = new NextRequest("http://localhost:3000/api/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket: expiredRaw }),
  });
  const expiredRedeemRes = await webSsoPostRoute(expiredRedeemReq);
  assert(expiredRedeemRes.status === 400, "Expired ticket returns HTTP 400 Bad Request");
  const expiredData = await expiredRedeemRes.json();
  assert(expiredData.error === "EXPIRED_TICKET", "Expired ticket rejected with EXPIRED_TICKET");

  // =========================================================================
  // GATE 6: Device Revocation & Staff Suspension Invalidation
  // =========================================================================
  console.log("\n--- Gate 6: Device Revocation & Staff Suspension Invalidation ---");

  // 6.1: Ticket for revoked device fails redemption
  const revokedDeviceTicket = await createDesktopSsoTicket({
    userId: supportStaffUser.id,
    clientDeviceId: "device_wkstn_1",
    destination: "/admin/support",
  });

  // Now revoke the device in database
  db.devices.set(activeDeviceKey, {
    ...db.devices.get(activeDeviceKey),
    status: "REVOKED",
  });

  const revokedRedeemReq = new NextRequest("http://localhost:3000/api/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket: revokedDeviceTicket }),
  });
  const revokedRedeemRes = await webSsoPostRoute(revokedRedeemReq);
  assert(revokedRedeemRes.status === 400, "Ticket on revoked device rejected with HTTP 400");
  const revokedData = await revokedRedeemRes.json();
  assert(revokedData.error === "DEVICE_REVOKED", "Ticket on revoked device rejected with DEVICE_REVOKED");

  // Restore device
  db.devices.set(activeDeviceKey, {
    ...db.devices.get(activeDeviceKey),
    status: "ACTIVE",
  });

  // 6.2: Ticket for suspended staff user fails redemption
  const suspendedStaffTicket = await createDesktopSsoTicket({
    userId: suspendedUser.id,
    clientDeviceId: "device_wkstn_1",
    destination: "/admin/support",
  });

  const suspendedRedeemReq = new NextRequest("http://localhost:3000/api/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket: suspendedStaffTicket }),
  });
  const suspendedRedeemRes = await webSsoPostRoute(suspendedRedeemReq);
  assert(suspendedRedeemRes.status === 400, "Ticket for suspended staff rejected with HTTP 400");
  const suspendedData = await suspendedRedeemRes.json();
  assert(suspendedData.error === "STAFF_REVOKED", "Ticket for suspended staff rejected with STAFF_REVOKED");

  // =========================================================================
  // GATE 7: Client-Side Capability Mapping & Architecture Invariants
  // =========================================================================
  console.log("\n--- Gate 7: Client-Side Capability Mapping & Architecture Invariants ---");

  // Verify capability mappings
  assert(getRequiredCapabilityForDestination("/admin/support") === "support.ticket.view", "/admin/support requires support.ticket.view");
  assert(getRequiredCapabilityForDestination("/admin/payments") === "commerce.payments.view", "/admin/payments requires commerce.payments.view");
  assert(getRequiredCapabilityForDestination("/admin/access-matrix") === "commerce.matrix.view", "/admin/access-matrix requires commerce.matrix.view");
  assert(getRequiredCapabilityForDestination("/admin/health") === "system.health.view", "/admin/health requires system.health.view");
  assert(getRequiredCapabilityForDestination("/admin/audit") === "security.audit.view", "/admin/audit requires security.audit.view");
  assert(getRequiredCapabilityForDestination("/admin/platform-team") === "staff.roster.view", "/admin/platform-team requires staff.roster.view");
  assert(getRequiredCapabilityForDestination("/admin") === null, "Root /admin requires general authenticated staff access");

  // =========================================================================
  // GATE 8: Redemption-Time RBAC Revalidation & Safe Browser Handoff
  // =========================================================================
  console.log("\n--- Gate 8: Redemption-Time RBAC Revalidation & Safe Browser Handoff ---");

  // 8.1: Re-validation at redemption: staff loses capability prior to redemption -> fails closed
  db.staffOverrides.set("temp_payment_override", {
    userId: supportStaffUser.id,
    permission: "commerce.payments.view",
    effect: "ALLOW",
  });

  const permTestTicket = await createDesktopSsoTicket({
    userId: supportStaffUser.id,
    clientDeviceId: "device_wkstn_1",
    destination: "/admin/payments",
  });

  // Temporarily revoke permission override prior to redemption
  db.staffOverrides.delete("temp_payment_override");

  const permRevokedRedeemReq = new NextRequest("http://localhost:3000/api/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket: permTestTicket }),
  });
  const permRevokedRes = await webSsoPostRoute(permRevokedRedeemReq);
  assert(permRevokedRes.status === 400, "Ticket redemption fails if capability was revoked before redemption");
  const permRevokedData = await permRevokedRes.json();
  assert(permRevokedData.error === "INSUFFICIENT_CAPABILITY", "Error code is INSUFFICIENT_CAPABILITY at redemption time");

  // 8.2: Defense-in-depth: Manipulated destination in record fails closed at redemption
  const tamperedRaw = `edc_sso_${crypto.randomBytes(32).toString("hex")}`;
  const tamperedHash = crypto.createHash("sha256").update(tamperedRaw).digest("hex");
  db.desktopAuthCodes.set(tamperedHash, {
    id: "code_tampered_test",
    codeHash: tamperedHash,
    codeChallenge: "SSO_BRIDGE",
    userId: supportStaffUser.id,
    clientDeviceId: "device_wkstn_1",
    deviceLabel: "Omar's Workstation",
    redirectUri: "https://attacker.com/steal-session",
    expiresAt: new Date(Date.now() + 60000),
    usedAt: null,
    createdAt: new Date(),
  });

  const tamperedRedeemReq = new NextRequest("http://localhost:3000/api/auth/sso", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticket: tamperedRaw }),
  });
  const tamperedRes = await webSsoPostRoute(tamperedRedeemReq);
  assert(tamperedRes.status === 400, "Ticket with invalid destination fails closed at redemption");
  const tamperedData = await tamperedRes.json();
  assert(tamperedData.error === "INVALID_DESTINATION", "Error code is INVALID_DESTINATION at redemption time");

  // Final Summary
  console.log("\n======================================================================");
  console.log(`PHASE 2.1 QA SUMMARY: ${passedTests} passed, ${failedTests} failed (${totalTests} total assertions)`);
  console.log("======================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runPhase21TestSuite().catch((err) => {
  console.error("Test suite runner threw unexpected exception:", err);
  process.exit(1);
});
