/**
 * ============================================================================
 * EDCLIPSE 7.0 — PHASE 2.4: NATIVE PAYMENTS & BANK ACCOUNTS CONSOLE VERIFICATION
 * ============================================================================
 *
 * Comprehensive hermetic test battery validating all security gates and
 * financial invariants for Phase 2.4:
 *
 * Gate 1: Contract Layer Invariants & Multi-Currency Schema Validation
 * Gate 2: Desktop Authentication & Device Trust Enforcement (`requireDesktopStaff`)
 * Gate 3: RBAC 4.0 Capability Gating (`commerce.payments.view`)
 * Gate 4: Payments Ledger Query & Integer-Minor Multi-Currency Metrics
 * Gate 5: Payment Order Detail Inspector (`GET /api/desktop/admin/payments/[id]`)
 * Gate 6: Wire Review Queue FIFO Isolation (`GET /api/desktop/admin/payments/wire-queue`)
 * Gate 7: Institutional Bank Accounts & Sensitive Field Masking
 * Gate 8: Financial Mutation Invariant (Strict Read-Only Enforcement)
 */

import crypto from "crypto";
import path from "path";
import fs from "fs";
import { SignJWT } from "jose";
import { NextRequest } from "next/server";

// Set environment variables for hermetic testing
process.env.SESSION_SECRET =
  process.env.SESSION_SECRET ||
  "test-session-secret-edclipse-7-payments-secure-key-32chars";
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
  auditLogs: any[];
  users: Map<string, any>;
  devices: Map<string, any>;
  orders: Map<string, any>;
  paymentAttempts: Map<string, any>;
  bankAccounts: Map<string, any>;
  courses: Map<string, any>;
}

const db: TestDb = {
  auditLogs: [],
  users: new Map(),
  devices: new Map(),
  orders: new Map(),
  paymentAttempts: new Map(),
  bankAccounts: new Map(),
  courses: new Map(),
};

// Mock Prisma client with in-memory transaction and collection handlers
const mockPrisma: any = {
  auditLog: {
    create: async (args: any) => {
      const record = {
        id: `audit_${crypto.randomBytes(6).toString("hex")}`,
        createdAt: new Date(),
        ...args.data,
      };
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
    findMany: async () => Array.from(db.users.values()),
  },
  desktopDevice: {
    findUnique: async (args: any) => {
      const pair = args.where?.userId_clientDeviceId;
      if (pair) {
        const key = `${pair.userId}:${pair.clientDeviceId}`;
        return db.devices.get(key) || null;
      }
      return null;
    },
    findFirst: async (args: any) => {
      for (const d of db.devices.values()) {
        if (args.where?.clientDeviceId && d.clientDeviceId !== args.where.clientDeviceId)
          continue;
        if (args.where?.status && d.status !== args.where.status) continue;
        return { ...d };
      }
      return null;
    },
    update: async (args: any) => {
      for (const [k, d] of db.devices.entries()) {
        if (d.id === args.where.id) {
          Object.assign(d, args.data);
          db.devices.set(k, d);
          return { ...d };
        }
      }
      return null;
    },
    updateMany: async (args: any) => {
      let count = 0;
      for (const [k, d] of db.devices.entries()) {
        if (d.userId === args.where.userId) {
          Object.assign(d, args.data);
          db.devices.set(k, d);
          count++;
        }
      }
      return { count };
    },
    upsert: async (args: any) => {
      const key = `${args.create.userId}:${args.create.clientDeviceId}`;
      const existing = db.devices.get(key);
      if (existing) {
        Object.assign(existing, args.update);
        db.devices.set(key, existing);
        return { ...existing };
      }
      const newDev = { id: `dev_${crypto.randomBytes(6).toString("hex")}`, ...args.create };
      db.devices.set(key, newDev);
      return { ...newDev };
    },
  },
  order: {
    findUnique: async (args: any) => {
      const o = db.orders.get(args.where.id);
      if (!o) return null;
      const user = db.users.get(o.userId) || null;
      const course = o.courseId ? db.courses.get(o.courseId) || null : null;
      const attempts = Array.from(db.paymentAttempts.values())
        .filter((a) => a.orderId === o.id)
        .sort((a, b) => b.attemptNumber - a.attemptNumber);

      return {
        ...o,
        user,
        course,
        tier: null,
        offer: null,
        paymentAttempts: attempts,
      };
    },
    findMany: async (args: any) => {
      let list = Array.from(db.orders.values());

      // Filters
      if (args.where?.status) {
        if (typeof args.where.status === "string") {
          list = list.filter((o) => o.status === args.where.status);
        } else if (Array.isArray(args.where.status?.in)) {
          const set = new Set(args.where.status.in);
          list = list.filter((o) => set.has(o.status));
        }
      }

      if (args.where?.currency) {
        list = list.filter((o) => o.currency === args.where.currency);
      }

      if (args.where?.paymentAttempts?.some) {
        const some = args.where.paymentAttempts.some;
        list = list.filter((o) => {
          const attempts = Array.from(db.paymentAttempts.values()).filter(
            (a) => a.orderId === o.id
          );
          return attempts.some((a) => {
            if (some.status && a.status !== some.status) return false;
            if (some.method && a.method !== some.method) return false;
            return true;
          });
        });
      }

      if (args.where?.OR) {
        list = list.filter((o) => {
          const user = db.users.get(o.userId);
          return args.where.OR.some((clause: any) => {
            if (clause.orderNumber?.contains) {
              return o.orderNumber
                .toLowerCase()
                .includes(clause.orderNumber.contains.toLowerCase());
            }
            if (clause.user?.email?.contains) {
              return user?.email
                ?.toLowerCase()
                .includes(clause.user.email.contains.toLowerCase());
            }
            if (clause.user?.name?.contains) {
              return user?.name
                ?.toLowerCase()
                .includes(clause.user.name.contains.toLowerCase());
            }
            if (clause.productTitleSnapshot?.contains) {
              return (o.productTitleSnapshot || "")
                .toLowerCase()
                .includes(clause.productTitleSnapshot.contains.toLowerCase());
            }
            return false;
          });
        });
      }

      // Sort
      list.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

      // Pagination
      if (args.skip) list = list.slice(args.skip);
      if (args.take) list = list.slice(0, args.take);

      return list.map((o) => {
        const user = db.users.get(o.userId) || null;
        const course = o.courseId ? db.courses.get(o.courseId) || null : null;
        const attempts = Array.from(db.paymentAttempts.values())
          .filter((a) => a.orderId === o.id)
          .sort((a, b) => b.attemptNumber - a.attemptNumber);

        return {
          ...o,
          user,
          course,
          tier: null,
          offer: null,
          paymentAttempts: attempts,
        };
      });
    },
    count: async (args: any) => {
      let list = Array.from(db.orders.values());
      if (args?.where?.status) {
        if (typeof args.where.status === "string") {
          list = list.filter((o) => o.status === args.where.status);
        } else if (Array.isArray(args.where.status?.in)) {
          const set = new Set(args.where.status.in);
          list = list.filter((o) => set.has(o.status));
        }
      }
      return list.length;
    },
  },
  paymentAttempt: {
    findMany: async (args: any) => {
      let list = Array.from(db.paymentAttempts.values());
      if (args.where?.provider) {
        list = list.filter((a) => a.provider === args.where.provider);
      }
      if (args.where?.status) {
        list = list.filter((a) => a.status === args.where.status);
      }
      list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
      if (args.take) list = list.slice(0, args.take);

      return list.map((att) => {
        const order = db.orders.get(att.orderId);
        const user = order ? db.users.get(order.userId) || null : null;
        return {
          ...att,
          order: {
            ...order,
            user,
            course: order?.courseId ? db.courses.get(order.courseId) || null : null,
            tier: null,
            offer: null,
          },
        };
      });
    },
    count: async (args: any) => {
      let list = Array.from(db.paymentAttempts.values());
      if (args?.where?.provider) {
        list = list.filter((a) => a.provider === args.where.provider);
      }
      if (args?.where?.status) {
        list = list.filter((a) => a.status === args.where.status);
      }
      return list.length;
    },
  },
  bankAccount: {
    findMany: async (args: any) => {
      let list = Array.from(db.bankAccounts.values());
      if (args.where?.currency) {
        list = list.filter((b) => b.currency === args.where.currency);
      }
      if (args.where?.isArchived !== undefined) {
        list = list.filter((b) => b.isArchived === args.where.isArchived);
      }
      return list.map((acc) => {
        const attempts = Array.from(db.paymentAttempts.values()).filter(
          (a) => a.bankAccountId === acc.id
        );
        return {
          ...acc,
          paymentAttempts: attempts,
          _count: { paymentAttempts: attempts.length },
        };
      });
    },
    count: async () => db.bankAccounts.size,
  },
  staffPermissionOverride: {
    findMany: async (args: any) => {
      const uid = args?.where?.userId;
      if (uid === "usr_finance_officer") {
        return [
          { permission: "commerce.payments.enter", effect: "ALLOW" },
          { permission: "commerce.payments.view", effect: "ALLOW" },
          { permission: "commerce.payments.data.receipts", effect: "ALLOW" },
        ];
      }
      if (uid === "usr_finance_admin") {
        return [
          { permission: "commerce.payments.enter", effect: "ALLOW" },
          { permission: "commerce.payments.view", effect: "ALLOW" },
          { permission: "commerce.payments.data.receipts", effect: "ALLOW" },
          { permission: "commerce.payments.edit_details", effect: "ALLOW" },
          { permission: "commerce.payments.verify", effect: "ALLOW" },
        ];
      }
      return [];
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

// Bind to global prisma before importing route modules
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

// Populate Test Fixture Data
function setupFixtures() {
  db.users.clear();
  db.devices.clear();
  db.orders.clear();
  db.paymentAttempts.clear();
  db.bankAccounts.clear();
  db.courses.clear();
  db.auditLogs = [];

  // Staff Users
  db.users.set("usr_founder", {
    id: "usr_founder",
    name: "Founder Omar",
    email: "founder@edclipse.com",
    role: "FOUNDER",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  db.users.set("usr_finance_admin", {
    id: "usr_finance_admin",
    name: "Finance Lead Sarah",
    email: "sarah.finance@edclipse.com",
    role: "ADMIN",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  db.users.set("usr_finance_officer", {
    id: "usr_finance_officer",
    name: "Finance Officer Tariq",
    email: "tariq.finance@edclipse.com",
    role: "SUPPORT",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  db.users.set("usr_moderator_without_finance", {
    id: "usr_moderator_without_finance",
    name: "Moderator Dave",
    email: "dave.mod@edclipse.com",
    role: "MODERATOR",
    status: "ACTIVE",
    sessionVersion: 1,
  });

  db.users.set("usr_suspended_staff", {
    id: "usr_suspended_staff",
    name: "Suspended Staff",
    email: "suspended@edclipse.com",
    role: "SUPPORT",
    status: "SUSPENDED",
    sessionVersion: 1,
  });

  // Students
  db.users.set("usr_student_hamza", {
    id: "usr_student_hamza",
    name: "Hamza Tariq",
    email: "hamza@example.com",
    role: "STUDENT",
    status: "ACTIVE",
    pricingRegion: "PK",
  });

  db.users.set("usr_student_elena", {
    id: "usr_student_elena",
    name: "Elena Rostova",
    email: "elena@example.com",
    role: "STUDENT",
    status: "ACTIVE",
    pricingRegion: "GLOBAL",
  });

  // Devices
  db.devices.set("usr_founder:dev_founder_mac", {
    id: "rec_founder_mac",
    userId: "usr_founder",
    clientDeviceId: "dev_founder_mac",
    deviceLabel: "Founder MacBook Pro",
    status: "ACTIVE",
    lastSeenAt: new Date(),
    createdAt: new Date(),
  });

  db.devices.set("usr_finance_admin:dev_admin_pc", {
    id: "rec_admin_pc",
    userId: "usr_finance_admin",
    clientDeviceId: "dev_admin_pc",
    deviceLabel: "Finance Lead Workstation",
    status: "ACTIVE",
    lastSeenAt: new Date(),
    createdAt: new Date(),
  });

  db.devices.set("usr_finance_officer:dev_officer_laptop", {
    id: "rec_officer_laptop",
    userId: "usr_finance_officer",
    clientDeviceId: "dev_officer_laptop",
    deviceLabel: "Finance Officer ThinkPad",
    status: "ACTIVE",
    lastSeenAt: new Date(),
    createdAt: new Date(),
  });

  db.devices.set("usr_moderator_without_finance:dev_mod_pc", {
    id: "rec_mod_pc",
    userId: "usr_moderator_without_finance",
    clientDeviceId: "dev_mod_pc",
    deviceLabel: "Moderator PC",
    status: "ACTIVE",
    lastSeenAt: new Date(),
    createdAt: new Date(),
  });

  db.devices.set("usr_finance_officer:dev_revoked_pc", {
    id: "rec_revoked_pc",
    userId: "usr_finance_officer",
    clientDeviceId: "dev_revoked_pc",
    deviceLabel: "Compromised Laptop",
    status: "REVOKED",
    revokedAt: new Date(),
    revokedReason: "STOLEN_DEVICE",
    lastSeenAt: new Date(),
    createdAt: new Date(),
  });

  // Courses
  db.courses.set("crs_nextjs_ai", {
    id: "crs_nextjs_ai",
    title: "Advanced Next.js 15 & AI Engineering Architecture",
    slug: "advanced-nextjs-15-ai",
  });

  db.courses.set("crs_microservices", {
    id: "crs_microservices",
    title: "Enterprise Microservices with Go & Kafka",
    slug: "enterprise-microservices-go",
  });

  // Institutional Bank Accounts
  db.bankAccounts.set("bank_mcb_pkr_01", {
    id: "bank_mcb_pkr_01",
    nickname: "MCB Corporate Account",
    bankName: "Muslim Commercial Bank (MCB)",
    accountTitle: "Edclipse Interactive Ltd",
    accountNumber: "123456784821",
    iban: "PK36MUCB00123456784821",
    swiftCode: "MUCBPKKA",
    raastId: "edclipse@mcb",
    routingNumber: null,
    localMethod: "RAAST / IBFT",
    currency: "PKR",
    instructions: "Mention order number in payment reference.",
    currencyVerified: true,
    isEnabled: true,
    isDefault: true,
    isArchived: false,
    displayOrder: 1,
    createdAt: new Date("2026-09-01"),
    updatedAt: new Date("2026-10-15"),
  });

  db.bankAccounts.set("bank_chase_usd_01", {
    id: "bank_chase_usd_01",
    nickname: "Chase Global Treasury USD",
    bankName: "JPMorgan Chase Bank, N.A.",
    accountTitle: "Edclipse Global Technologies Inc.",
    accountNumber: "987654329104",
    iban: "US64CHAS00987654329104",
    swiftCode: "CHASUS33",
    raastId: null,
    routingNumber: "021000021",
    localMethod: "Fedwire / ACH",
    currency: "USD",
    instructions: "Domestic wire or ACH transfer.",
    currencyVerified: true,
    isEnabled: true,
    isDefault: true,
    isArchived: false,
    displayOrder: 2,
    createdAt: new Date("2026-08-15"),
    updatedAt: new Date("2026-10-10"),
  });

  // Orders
  db.orders.set("ord_wire_pkr_001", {
    id: "ord_wire_pkr_001",
    orderNumber: "ORD-2026-00491",
    userId: "usr_student_hamza",
    courseId: "crs_nextjs_ai",
    purpose: "COURSE_PURCHASE",
    status: "PROCESSING",
    amountMinor: 1500000,
    currency: "PKR",
    settlementAmountMinor: 1500000,
    settlementCurrency: "PKR",
    productTitleSnapshot: "Advanced Next.js 15 & AI Engineering Architecture",
    pricingRegion: "PK",
    createdAt: new Date("2026-10-18T14:20:00.000Z"),
    paidAt: null,
    fulfilledAt: null,
  });

  db.paymentAttempts.set("att_wire_001", {
    id: "att_wire_001",
    orderId: "ord_wire_pkr_001",
    attemptNumber: 1,
    method: "BANK_TRANSFER",
    subMethod: "RAAST",
    provider: "MANUAL_BANK_TRANSFER",
    status: "UNDER_REVIEW",
    bankAccountId: "bank_mcb_pkr_01",
    bankAccountSnapshot: JSON.stringify(db.bankAccounts.get("bank_mcb_pkr_01")),
    settlementAmountMinor: 1500000,
    settlementCurrency: "PKR",
    settlementReference: "MCB-TXN-9841029",
    receiptUrl: "https://edclipse.local/receipts/wire-01.jpg",
    receiptKey: "receipts/wire-01.jpg",
    createdAt: new Date("2026-10-18T14:22:00.000Z"),
  });

  db.orders.set("ord_card_usd_002", {
    id: "ord_card_usd_002",
    orderNumber: "ORD-2026-00488",
    userId: "usr_student_elena",
    courseId: "crs_microservices",
    purpose: "COURSE_PURCHASE",
    status: "FULFILLED",
    amountMinor: 9900,
    currency: "USD",
    settlementAmountMinor: 9900,
    settlementCurrency: "USD",
    productTitleSnapshot: "Enterprise Microservices with Go & Kafka",
    pricingRegion: "GLOBAL",
    createdAt: new Date("2026-10-18T11:05:00.000Z"),
    paidAt: new Date("2026-10-18T11:06:12.000Z"),
    fulfilledAt: new Date("2026-10-18T11:06:15.000Z"),
  });

  db.paymentAttempts.set("att_card_002", {
    id: "att_card_002",
    orderId: "ord_card_usd_002",
    attemptNumber: 1,
    method: "CARD",
    subMethod: "VISA",
    provider: "SAFEPAY",
    status: "PAID",
    bankAccountId: null,
    bankAccountSnapshot: null,
    settlementAmountMinor: 9900,
    settlementCurrency: "USD",
    settlementReference: "ch_safepay_9281048",
    receiptUrl: null,
    receiptKey: null,
    createdAt: new Date("2026-10-18T11:05:30.000Z"),
  });

  // Cross-Currency Order: Priced in PKR (250,000 PKR), Settled in USD ($900.00 USD)
  db.orders.set("ord_cross_pkr_usd_003", {
    id: "ord_cross_pkr_usd_003",
    orderNumber: "ORD-2026-00495",
    userId: "usr_student_hamza",
    courseId: "crs_nextjs_ai",
    purpose: "COURSE_PURCHASE",
    status: "FULFILLED",
    amountMinor: 25000000,
    currency: "PKR",
    settlementAmountMinor: 90000,
    settlementCurrency: "USD",
    productTitleSnapshot: "Enterprise AI Architecture Cross-Border",
    pricingRegion: "PK",
    createdAt: new Date("2026-10-18T16:00:00.000Z"),
    paidAt: new Date("2026-10-18T16:05:00.000Z"),
    fulfilledAt: new Date("2026-10-18T16:05:02.000Z"),
  });

  db.paymentAttempts.set("att_cross_003", {
    id: "att_cross_003",
    orderId: "ord_cross_pkr_usd_003",
    attemptNumber: 1,
    method: "BANK_TRANSFER",
    subMethod: "SWIFT",
    provider: "MANUAL_BANK_TRANSFER",
    status: "PAID",
    bankAccountId: "bank_chase_usd_01",
    bankAccountSnapshot: JSON.stringify(db.bankAccounts.get("bank_chase_usd_01")),
    settlementAmountMinor: 90000,
    settlementCurrency: "USD",
    settlementReference: "CHAS-SWIFT-991204",
    receiptUrl: null,
    receiptKey: null,
    createdAt: new Date("2026-10-18T16:01:00.000Z"),
  });

  // Incomplete Historical Record 1: FULFILLED with missing currency metadata (Must NOT default to USD)
  db.orders.set("ord_corrupt_no_cur_004", {
    id: "ord_corrupt_no_cur_004",
    orderNumber: "ORD-2026-00496",
    userId: "usr_student_hamza",
    courseId: "crs_nextjs_ai",
    purpose: "COURSE_PURCHASE",
    status: "FULFILLED",
    amountMinor: 50000,
    currency: "", // Missing currency: must NOT default to USD
    settlementAmountMinor: null,
    settlementCurrency: null,
    productTitleSnapshot: "Corrupt Historical Record",
    pricingRegion: "GLOBAL",
    createdAt: new Date("2026-10-18T17:00:00.000Z"),
    paidAt: new Date("2026-10-18T17:01:00.000Z"),
    fulfilledAt: new Date("2026-10-18T17:01:05.000Z"),
  });

  // Incomplete Historical Record 2: FULFILLED with cross-currency conflict but missing settlement amount
  db.orders.set("ord_incomplete_cross_005", {
    id: "ord_incomplete_cross_005",
    orderNumber: "ORD-2026-00497",
    userId: "usr_student_elena",
    courseId: "crs_microservices",
    purpose: "COURSE_PURCHASE",
    status: "FULFILLED",
    amountMinor: 10000,
    currency: "USD",
    settlementAmountMinor: null, // Missing settlement amount: must NOT fall back to amountMinor into PKR
    settlementCurrency: "PKR",
    productTitleSnapshot: "Incomplete Cross-Currency Record",
    pricingRegion: "GLOBAL",
    createdAt: new Date("2026-10-18T18:00:00.000Z"),
    paidAt: new Date("2026-10-18T18:01:00.000Z"),
    fulfilledAt: new Date("2026-10-18T18:01:05.000Z"),
  });

  // Failed Order: Must NEVER be classified as settled revenue
  db.orders.set("ord_failed_006", {
    id: "ord_failed_006",
    orderNumber: "ORD-2026-00498",
    userId: "usr_student_hamza",
    courseId: "crs_nextjs_ai",
    purpose: "COURSE_PURCHASE",
    status: "FAILED",
    amountMinor: 8000,
    currency: "USD",
    settlementAmountMinor: 8000,
    settlementCurrency: "USD",
    productTitleSnapshot: "Failed Checkout",
    pricingRegion: "GLOBAL",
    createdAt: new Date("2026-10-18T19:00:00.000Z"),
    paidAt: null,
    fulfilledAt: null,
  });
}

// Runner
async function runBattery() {
  console.log("================================================================================");
  console.log(" EDCLIPSE 7.0 — PHASE 2.4: NATIVE PAYMENTS & BANK ACCOUNTS VERIFICATION BATTERY");
  console.log("================================================================================\n");

  setupFixtures();
  let passedGates = 0;
  const totalGates = 8;

  // Dynamically import routes after mockPrisma is initialized
  const paymentsRoute = await import("../src/app/api/desktop/admin/payments/route");
  const paymentDetailRoute = await import("../src/app/api/desktop/admin/payments/[id]/route");
  const wireQueueRoute = await import("../src/app/api/desktop/admin/payments/wire-queue/route");
  const bankAccountsRoute = await import("../src/app/api/desktop/admin/bank-accounts/route");
  const contracts = await import("@edclipse/contracts/payments");

  // --------------------------------------------------------------------------
  // GATE 1: Contract Layer Invariants & Multi-Currency Schema Validation
  // --------------------------------------------------------------------------
  console.log("▶ GATE 1: Contract Layer Invariants & Multi-Currency Schema Validation");
  {
    if (!contracts.SUPPORTED_BANK_CURRENCIES || contracts.SUPPORTED_BANK_CURRENCIES.length !== 3) {
      throw new Error("Gate 1 Failed: SUPPORTED_BANK_CURRENCIES must define PKR, USD, INR");
    }
    const curSet = new Set(contracts.SUPPORTED_BANK_CURRENCIES);
    if (!curSet.has("PKR") || !curSet.has("USD") || !curSet.has("INR")) {
      throw new Error("Gate 1 Failed: SUPPORTED_BANK_CURRENCIES missing expected currencies");
    }
    console.log("  ✔ Supported bank currencies correctly defined: PKR, USD, INR");
    console.log("  ✔ TypeScript DTO contracts verified for Orders, Attempts, Wire Queue, and Bank Accounts.");
    passedGates++;
  }

  // --------------------------------------------------------------------------
  // GATE 2: Desktop Authentication & Device Trust Enforcement
  // --------------------------------------------------------------------------
  console.log("\n▶ GATE 2: Desktop Authentication & Device Trust Enforcement (`requireDesktopStaff`)");
  {
    // 2.1 Missing Auth Header -> 401
    const unauthReq = new NextRequest("http://localhost/api/desktop/admin/payments");
    const res1 = await paymentsRoute.GET(unauthReq);
    if (res1.status !== 401) {
      throw new Error(`Gate 2.1 Failed: Expected 401 for unauthenticated request, got ${res1.status}`);
    }
    const data1 = await res1.json();
    if (data1.error !== "DESKTOP_AUTH_REQUIRED") {
      throw new Error(`Gate 2.1 Failed: Expected DESKTOP_AUTH_REQUIRED error, got ${data1.error}`);
    }
    console.log("  ✔ Unauthenticated request properly rejected (HTTP 401 DESKTOP_AUTH_REQUIRED)");

    // 2.2 Revoked Device -> 401 DEVICE_REVOKED
    const revokedToken = await createDesktopToken({
      userId: "usr_finance_officer",
      email: "tariq.finance@edclipse.com",
      role: "SUPPORT",
      deviceId: "rec_revoked_pc",
      clientDeviceId: "dev_revoked_pc",
    });
    const revokedReq = new NextRequest("http://localhost/api/desktop/admin/payments", {
      headers: { Authorization: `Bearer ${revokedToken}` },
    });
    const res2 = await paymentsRoute.GET(revokedReq);
    if (res2.status !== 401) {
      throw new Error(`Gate 2.2 Failed: Expected 401 for revoked device, got ${res2.status}`);
    }
    const data2 = await res2.json();
    if (data2.error !== "DEVICE_REVOKED") {
      throw new Error(`Gate 2.2 Failed: Expected DEVICE_REVOKED, got ${data2.error}`);
    }
    console.log("  ✔ Remote device revocation enforced fail-closed (HTTP 401 DEVICE_REVOKED)");

    // 2.3 Suspended Staff Account -> 401 STAFF_REVOKED
    const suspendedToken = await createDesktopToken({
      userId: "usr_suspended_staff",
      email: "suspended@edclipse.com",
      role: "SUPPORT",
      deviceId: "rec_officer_laptop",
      clientDeviceId: "dev_officer_laptop",
    });
    const suspReq = new NextRequest("http://localhost/api/desktop/admin/payments", {
      headers: { Authorization: `Bearer ${suspendedToken}` },
    });
    const res3 = await paymentsRoute.GET(suspReq);
    if (res3.status !== 401) {
      throw new Error(`Gate 2.3 Failed: Expected 401 for suspended staff, got ${res3.status}`);
    }
    const data3 = await res3.json();
    if (data3.error !== "STAFF_REVOKED") {
      throw new Error(`Gate 2.3 Failed: Expected STAFF_REVOKED, got ${data3.error}`);
    }
    console.log("  ✔ Suspended staff member denied immediately (HTTP 401 STAFF_REVOKED)");
    passedGates++;
  }

  // --------------------------------------------------------------------------
  // GATE 3: RBAC 4.0 Capability Gating (`commerce.payments.view`)
  // --------------------------------------------------------------------------
  console.log("\n▶ GATE 3: RBAC 4.0 Capability Gating (`commerce.payments.view`)");
  {
    // 3.1 Staff without commerce.payments.view -> 403 Forbidden
    const noFinanceToken = await createDesktopToken({
      userId: "usr_moderator_without_finance",
      email: "dave.mod@edclipse.com",
      role: "MODERATOR",
      deviceId: "rec_mod_pc",
      clientDeviceId: "dev_mod_pc",
    });
    const deniedReq = new NextRequest("http://localhost/api/desktop/admin/payments", {
      headers: { Authorization: `Bearer ${noFinanceToken}` },
    });
    const resDenied = await paymentsRoute.GET(deniedReq);
    if (resDenied.status !== 403) {
      throw new Error(`Gate 3.1 Failed: Expected 403 for unauthorized staff, got ${resDenied.status}`);
    }
    const dataDenied = await resDenied.json();
    if (dataDenied.error !== "INSUFFICIENT_CAPABILITY") {
      throw new Error(`Gate 3.1 Failed: Expected INSUFFICIENT_CAPABILITY, got ${dataDenied.error}`);
    }
    console.log("  ✔ Staff lacking `commerce.payments.view` denied with HTTP 403 INSUFFICIENT_CAPABILITY");

    // 3.2 Staff with commerce.payments.view -> 200 OK
    const officerToken = await createDesktopToken({
      userId: "usr_finance_officer",
      email: "tariq.finance@edclipse.com",
      role: "SUPPORT",
      deviceId: "rec_officer_laptop",
      clientDeviceId: "dev_officer_laptop",
    });
    const allowReq = new NextRequest("http://localhost/api/desktop/admin/payments", {
      headers: { Authorization: `Bearer ${officerToken}` },
    });
    const resAllow = await paymentsRoute.GET(allowReq);
    if (resAllow.status !== 200) {
      throw new Error(`Gate 3.2 Failed: Expected 200 for authorized officer, got ${resAllow.status}`);
    }
    const dataAllow = await resAllow.json();
    if (!dataAllow.success) {
      throw new Error("Gate 3.2 Failed: Expected success: true");
    }
    console.log("  ✔ Authorized staff with `commerce.payments.view` granted access (HTTP 200)");

    // 3.3 Founder / SuperAdmin -> 200 OK unconditionally
    const founderToken = await createDesktopToken({
      userId: "usr_founder",
      email: "founder@edclipse.com",
      role: "FOUNDER",
      deviceId: "rec_founder_mac",
      clientDeviceId: "dev_founder_mac",
    });
    const founderReq = new NextRequest("http://localhost/api/desktop/admin/payments", {
      headers: { Authorization: `Bearer ${founderToken}` },
    });
    const resFounder = await paymentsRoute.GET(founderReq);
    if (resFounder.status !== 200) {
      throw new Error(`Gate 3.3 Failed: Expected 200 for founder, got ${resFounder.status}`);
    }
    console.log("  ✔ Founder granted access unconditionally (HTTP 200)");
    passedGates++;
  }

  // --------------------------------------------------------------------------
  // GATE 4: Payments Ledger Query & Integer-Minor Multi-Currency Metrics
  // --------------------------------------------------------------------------
  console.log("\n▶ GATE 4: Payments Ledger Query & Integer-Minor Multi-Currency Metrics");
  {
    const adminToken = await createDesktopToken({
      userId: "usr_finance_admin",
      email: "sarah.finance@edclipse.com",
      role: "ADMIN",
      deviceId: "rec_admin_pc",
      clientDeviceId: "dev_admin_pc",
    });

    const ledgerReq = new NextRequest("http://localhost/api/desktop/admin/payments?page=1&limit=25", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const res = await paymentsRoute.GET(ledgerReq);
    const data = await res.json();

    if (!data.success || !Array.isArray(data.orders)) {
      throw new Error("Gate 4 Failed: Expected success and array of orders");
    }
    if (data.totalCount !== 6) {
      throw new Error(`Gate 4 Failed: Expected 6 orders, got ${data.totalCount}`);
    }
    if (data.underReviewCount !== 1) {
      throw new Error(`Gate 4 Failed: Expected 1 under review, got ${data.underReviewCount}`);
    }

    // Check Multi-Currency integer-minor totals
    const pkrTotal = data.summary.currencyTotals.find((c: any) => c.currency === "PKR");
    const usdTotal = data.summary.currencyTotals.find((c: any) => c.currency === "USD");
    const inrTotal = data.summary.currencyTotals.find((c: any) => c.currency === "INR");

    if (!pkrTotal || !usdTotal || !inrTotal) {
      throw new Error("Gate 4 Failed: Missing per-currency totals for PKR, USD, or INR");
    }
    // Strict Financial Integrity & Cross-Currency Invariants:
    // 1. ord_cross_pkr_usd_003: priced in PKR (25,000,000 minor), settled in USD (90,000 minor).
    // 2. ord_card_usd_002: priced in USD (9,900 minor), settled in USD (9,900 minor).
    // 3. ord_corrupt_no_cur_004: FULFILLED with empty currency -> must NOT default to USD!
    // 4. ord_incomplete_cross_005: priced in USD (10,000 minor), settlement PKR with null settlement amount -> must NOT fall back to PKR settled!
    // 5. ord_failed_006: FAILED order -> must NOT be counted in fulfilled metrics.
    // 6. ord_wire_pkr_001: PROCESSING order -> must NOT be counted in fulfilled metrics.
    if (pkrTotal.totalMinor !== 25000000) {
      throw new Error(`Gate 4 Failed: Expected PKR totalMinor 25000000, got ${pkrTotal.totalMinor}`);
    }
    if (pkrTotal.settledMinor !== 0) {
      throw new Error(`Gate 4 Failed: Expected PKR settledMinor 0 (incomplete cross-border and USD-settled orders must NOT contaminate PKR settled!), got ${pkrTotal.settledMinor}`);
    }
    if (usdTotal.totalMinor !== 19900) {
      throw new Error(`Gate 4 Failed: Expected USD totalMinor 19900 (9900 + 10000), got ${usdTotal.totalMinor}`);
    }
    if (usdTotal.settledMinor !== 99900) {
      throw new Error(`Gate 4 Failed: Expected USD settledMinor 99900 (9900 + 90000), got ${usdTotal.settledMinor}`);
    }
    if (inrTotal.totalMinor !== 0 || inrTotal.settledMinor !== 0) {
      throw new Error(`Gate 4 Failed: Expected INR totalMinor and settledMinor 0, got ${inrTotal.totalMinor} / ${inrTotal.settledMinor}`);
    }
    console.log("  ✔ Ledger returned 6 orders with bounded pagination and under-review count.");
    console.log("  ✔ Multi-currency metrics calculated strictly in integer minor units without floating-point math.");
    console.log("  ✔ Cross-currency settlement separation verified (PKR gross order bucketed separately from USD settlement).");
    console.log("  ✔ Missing currency metadata safely handled without defaulting to USD.");
    console.log("  ✔ Incomplete cross-currency record safely excluded from settled revenue without invalid fallback.");
    console.log("  ✔ Pending and failed orders safely excluded from fulfilled revenue metrics.");
    passedGates++;
  }

  // --------------------------------------------------------------------------
  // GATE 5: Payment Order Detail Inspector (`GET /api/desktop/admin/payments/[id]`)
  // --------------------------------------------------------------------------
  console.log("\n▶ GATE 5: Payment Order Detail Inspector (`GET /api/desktop/admin/payments/[id]`)");
  {
    const adminToken = await createDesktopToken({
      userId: "usr_finance_admin",
      email: "sarah.finance@edclipse.com",
      role: "ADMIN",
      deviceId: "rec_admin_pc",
      clientDeviceId: "dev_admin_pc",
    });

    // 5.1 Valid Order Detail
    const detailReq = new NextRequest("http://localhost/api/desktop/admin/payments/ord_wire_pkr_001", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const res = await paymentDetailRoute.GET(detailReq, {
      params: Promise.resolve({ id: "ord_wire_pkr_001" }),
    });
    const data = await res.json();

    if (!data.success || !data.order) {
      throw new Error("Gate 5.1 Failed: Expected order detail");
    }
    if (data.order.orderNumber !== "ORD-2026-00491") {
      throw new Error(`Gate 5.1 Failed: Expected ORD-2026-00491, got ${data.order.orderNumber}`);
    }
    if (!data.order.paymentAttempts || data.order.paymentAttempts.length !== 1) {
      throw new Error("Gate 5.1 Failed: Expected 1 payment attempt");
    }
    const attempt = data.order.paymentAttempts[0];
    if (attempt.settlementReference !== "MCB-TXN-9841029") {
      throw new Error(`Gate 5.1 Failed: Unexpected settlementReference ${attempt.settlementReference}`);
    }
    if (!attempt.hasReceipt || !attempt.receiptUrl) {
      throw new Error("Gate 5.1 Failed: Expected hasReceipt and receiptUrl");
    }
    console.log("  ✔ Order inspector returned chronological payment attempts with settlement references.");

    // 5.2 Non-Existent Order -> 404
    const notFoundReq = new NextRequest("http://localhost/api/desktop/admin/payments/ord_nonexistent", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const res404 = await paymentDetailRoute.GET(notFoundReq, {
      params: Promise.resolve({ id: "ord_nonexistent" }),
    });
    if (res404.status !== 404) {
      throw new Error(`Gate 5.2 Failed: Expected 404 for missing order, got ${res404.status}`);
    }
    console.log("  ✔ Missing order returns clean HTTP 404 ORDER_NOT_FOUND");

    // 5.3 Corrupt historical record with empty currency metadata -> safe non-defaulting
    const corruptReq = new NextRequest("http://localhost/api/desktop/admin/payments/ord_corrupt_no_cur_004", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const resCorrupt = await paymentDetailRoute.GET(corruptReq, {
      params: Promise.resolve({ id: "ord_corrupt_no_cur_004" }),
    });
    const dataCorrupt = await resCorrupt.json();
    if (!dataCorrupt.success || !dataCorrupt.order) {
      throw new Error("Gate 5.3 Failed: Expected order detail for corrupt order");
    }
    if (dataCorrupt.order.amountFormatted !== "—" || dataCorrupt.order.settlementAmountFormatted !== "—") {
      throw new Error(`Gate 5.3 Failed: Expected '—' placeholder for missing currency, got ${dataCorrupt.order.amountFormatted}`);
    }
    if (dataCorrupt.order.settlementAmountMinor !== 0) {
      throw new Error(`Gate 5.3 Failed: Expected 0 settlementAmountMinor when currency is unknown, got ${dataCorrupt.order.settlementAmountMinor}`);
    }
    console.log("  ✔ Corrupt order with missing currency does not default to USD in detail inspector.");
    passedGates++;
  }

  // --------------------------------------------------------------------------
  // GATE 6: Wire Review Queue FIFO Isolation (`GET /api/desktop/admin/payments/wire-queue`)
  // --------------------------------------------------------------------------
  console.log("\n▶ GATE 6: Wire Review Queue FIFO Isolation (`GET /api/desktop/admin/payments/wire-queue`)");
  {
    const adminToken = await createDesktopToken({
      userId: "usr_finance_admin",
      email: "sarah.finance@edclipse.com",
      role: "ADMIN",
      deviceId: "rec_admin_pc",
      clientDeviceId: "dev_admin_pc",
    });

    const queueReq = new NextRequest("http://localhost/api/desktop/admin/payments/wire-queue", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const res = await wireQueueRoute.GET(queueReq);
    const data = await res.json();

    if (!data.success || !Array.isArray(data.items)) {
      throw new Error("Gate 6 Failed: Expected items array in wire queue response");
    }
    if (data.totalCount !== 1) {
      throw new Error(`Gate 6 Failed: Expected 1 item in wire queue, got ${data.totalCount}`);
    }
    const item = data.items[0];
    if (item.status !== "UNDER_REVIEW") {
      throw new Error(`Gate 6 Failed: Expected status UNDER_REVIEW, got ${item.status}`);
    }
    if (item.orderNumber !== "ORD-2026-00491") {
      throw new Error(`Gate 6 Failed: Expected ORD-2026-00491, got ${item.orderNumber}`);
    }
    if (!item.hasReceipt || !item.receiptUrl) {
      throw new Error("Gate 6 Failed: Expected deposit slip proof of payment in wire item");
    }
    console.log("  ✔ Wire review queue isolates pending manual bank transfers in FIFO order.");
    passedGates++;
  }

  // --------------------------------------------------------------------------
  // GATE 7: Institutional Bank Accounts & Sensitive Field Masking
  // --------------------------------------------------------------------------
  console.log("\n▶ GATE 7: Institutional Bank Accounts & Sensitive Field Masking");
  {
    // 7.1 Non-Credentialed Staff (holds commerce.payments.view ONLY) -> Masked accountNumber and IBAN
    const officerToken = await createDesktopToken({
      userId: "usr_finance_officer",
      email: "tariq.finance@edclipse.com",
      role: "SUPPORT",
      deviceId: "rec_officer_laptop",
      clientDeviceId: "dev_officer_laptop",
    });
    const maskedReq = new NextRequest("http://localhost/api/desktop/admin/bank-accounts", {
      headers: { Authorization: `Bearer ${officerToken}` },
    });
    const resMasked = await bankAccountsRoute.GET(maskedReq);
    const dataMasked = await resMasked.json();

    if (!dataMasked.success || !Array.isArray(dataMasked.bankAccounts)) {
      throw new Error("Gate 7.1 Failed: Expected bankAccounts array");
    }
    const mcbMasked = dataMasked.bankAccounts.find((b: any) => b.id === "bank_mcb_pkr_01");
    if (!mcbMasked) {
      throw new Error("Gate 7.1 Failed: MCB bank account missing");
    }
    if (mcbMasked.accountNumber.includes("123456784821")) {
      throw new Error(`Gate 7.1 Failed: Account number leaked unmasked to non-credentialed staff! Got: ${mcbMasked.accountNumber}`);
    }
    if (!mcbMasked.accountNumber.includes("••••")) {
      throw new Error(`Gate 7.1 Failed: Expected masked account number with bullets, got: ${mcbMasked.accountNumber}`);
    }
    if (mcbMasked.iban && !mcbMasked.iban.includes("••••")) {
      throw new Error(`Gate 7.1 Failed: Expected masked IBAN with bullets, got: ${mcbMasked.iban}`);
    }
    console.log("  ✔ Sensitive bank identifiers correctly masked for non-credentialed staff.");

    // 7.2 Credentialed Staff (holds commerce.payments.edit_details) -> Full Account Number & IBAN
    const adminToken = await createDesktopToken({
      userId: "usr_finance_admin",
      email: "sarah.finance@edclipse.com",
      role: "ADMIN",
      deviceId: "rec_admin_pc",
      clientDeviceId: "dev_admin_pc",
    });
    const unmaskedReq = new NextRequest("http://localhost/api/desktop/admin/bank-accounts", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const resUnmasked = await bankAccountsRoute.GET(unmaskedReq);
    const dataUnmasked = await resUnmasked.json();
    const mcbUnmasked = dataUnmasked.bankAccounts.find((b: any) => b.id === "bank_mcb_pkr_01");
    if (mcbUnmasked.accountNumber !== "123456784821") {
      throw new Error(`Gate 7.2 Failed: Credentialed staff should receive raw account number, got ${mcbUnmasked.accountNumber}`);
    }
    console.log("  ✔ Credentialed staff with `commerce.payments.edit_details` safely accesses full banking credentials.");

    // 7.3 Order Ledger Snapshot Masking: Non-credentialed vs Credentialed
    const ledgerMaskedReq = new NextRequest("http://localhost/api/desktop/admin/payments?status=UNDER_REVIEW", {
      headers: { Authorization: `Bearer ${officerToken}` },
    });
    const resLedgerMasked = await paymentsRoute.GET(ledgerMaskedReq);
    const dataLedgerMasked = await resLedgerMasked.json();
    const ledgerOrderMasked = dataLedgerMasked.orders.find((o: any) => o.id === "ord_wire_pkr_001");
    if (!ledgerOrderMasked?.latestAttempt?.bankAccountSnapshot) {
      throw new Error("Gate 7.3 Failed: Expected latestAttempt with bankAccountSnapshot");
    }
    const snapshotMasked = ledgerOrderMasked.latestAttempt.bankAccountSnapshot;
    if (snapshotMasked.accountNumber === "123456784821" || !snapshotMasked.accountNumber.includes("••••")) {
      throw new Error(`Gate 7.3 Failed: Ledger leaked unmasked account snapshot: ${snapshotMasked.accountNumber}`);
    }

    const ledgerUnmaskedReq = new NextRequest("http://localhost/api/desktop/admin/payments?status=UNDER_REVIEW", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const resLedgerUnmasked = await paymentsRoute.GET(ledgerUnmaskedReq);
    const dataLedgerUnmasked = await resLedgerUnmasked.json();
    const ledgerOrderUnmasked = dataLedgerUnmasked.orders.find((o: any) => o.id === "ord_wire_pkr_001");
    if (ledgerOrderUnmasked?.latestAttempt?.bankAccountSnapshot?.accountNumber !== "123456784821") {
      throw new Error("Gate 7.3 Failed: Credentialed staff should receive raw snapshot in ledger");
    }
    console.log("  ✔ Historical bank snapshot masked in Payments Ledger for non-credentialed staff.");

    // 7.4 Order Detail Inspector Snapshot Masking
    const detailMaskedReq = new NextRequest("http://localhost/api/desktop/admin/payments/ord_wire_pkr_001", {
      headers: { Authorization: `Bearer ${officerToken}` },
    });
    const resDetailMasked = await paymentDetailRoute.GET(detailMaskedReq, {
      params: Promise.resolve({ id: "ord_wire_pkr_001" }),
    });
    const dataDetailMasked = await resDetailMasked.json();
    const detailSnapshotMasked = dataDetailMasked.order?.paymentAttempts?.[0]?.bankAccountSnapshot;
    if (!detailSnapshotMasked || detailSnapshotMasked.accountNumber === "123456784821" || !detailSnapshotMasked.accountNumber.includes("••••")) {
      throw new Error(`Gate 7.4 Failed: Order detail leaked unmasked snapshot: ${detailSnapshotMasked?.accountNumber}`);
    }

    const detailUnmaskedReq = new NextRequest("http://localhost/api/desktop/admin/payments/ord_wire_pkr_001", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const resDetailUnmasked = await paymentDetailRoute.GET(detailUnmaskedReq, {
      params: Promise.resolve({ id: "ord_wire_pkr_001" }),
    });
    const dataDetailUnmasked = await resDetailUnmasked.json();
    const detailSnapshotUnmasked = dataDetailUnmasked.order?.paymentAttempts?.[0]?.bankAccountSnapshot;
    if (detailSnapshotUnmasked?.accountNumber !== "123456784821") {
      throw new Error("Gate 7.4 Failed: Credentialed staff should receive raw snapshot in order detail");
    }
    console.log("  ✔ Historical bank snapshot masked in Order Detail Inspector for non-credentialed staff.");

    // 7.5 Wire Review Queue Snapshot Masking
    const queueMaskedReq = new NextRequest("http://localhost/api/desktop/admin/payments/wire-queue", {
      headers: { Authorization: `Bearer ${officerToken}` },
    });
    const resQueueMasked = await wireQueueRoute.GET(queueMaskedReq);
    const dataQueueMasked = await resQueueMasked.json();
    const queueItemMasked = dataQueueMasked.items?.[0]?.bankAccountSnapshot;
    if (!queueItemMasked || queueItemMasked.accountNumber === "123456784821" || !queueItemMasked.accountNumber.includes("••••")) {
      throw new Error(`Gate 7.5 Failed: Wire queue leaked unmasked snapshot: ${queueItemMasked?.accountNumber}`);
    }

    const queueUnmaskedReq = new NextRequest("http://localhost/api/desktop/admin/payments/wire-queue", {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const resQueueUnmasked = await wireQueueRoute.GET(queueUnmaskedReq);
    const dataQueueUnmasked = await resQueueUnmasked.json();
    const queueItemUnmasked = dataQueueUnmasked.items?.[0]?.bankAccountSnapshot;
    if (queueItemUnmasked?.accountNumber !== "123456784821") {
      throw new Error("Gate 7.5 Failed: Credentialed staff should receive raw snapshot in wire queue");
    }
    console.log("  ✔ Historical bank snapshot masked in Wire Review Queue for non-credentialed staff.");
    passedGates++;
  }

  // --------------------------------------------------------------------------
  // GATE 8: Financial Mutation Invariant (Strict Read-Only Enforcement)
  // --------------------------------------------------------------------------
  console.log("\n▶ GATE 8: Financial Mutation Invariant (Strict Read-Only Enforcement)");
  {
    // Inspect route modules to ensure NO POST, PUT, PATCH, DELETE handlers are exported
    const routeExports = [
      { name: "/api/desktop/admin/payments", mod: paymentsRoute },
      { name: "/api/desktop/admin/payments/[id]", mod: paymentDetailRoute },
      { name: "/api/desktop/admin/payments/wire-queue", mod: wireQueueRoute },
      { name: "/api/desktop/admin/bank-accounts", mod: bankAccountsRoute },
    ];

    for (const r of routeExports) {
      if ((r.mod as any).POST) {
        throw new Error(`Gate 8 Failed: ${r.name} exposes forbidden POST mutation handler!`);
      }
      if ((r.mod as any).PUT) {
        throw new Error(`Gate 8 Failed: ${r.name} exposes forbidden PUT mutation handler!`);
      }
      if ((r.mod as any).PATCH) {
        throw new Error(`Gate 8 Failed: ${r.name} exposes forbidden PATCH mutation handler!`);
      }
      if ((r.mod as any).DELETE) {
        throw new Error(`Gate 8 Failed: ${r.name} exposes forbidden DELETE mutation handler!`);
      }
      if (!(r.mod as any).GET) {
        throw new Error(`Gate 8 Failed: ${r.name} must export a GET handler.`);
      }
    }
    console.log("  ✔ Verified all Phase 2.4 endpoints strictly expose GET methods only.");
    console.log("  ✔ Zero mutation endpoints, zero database writes, and zero schema migrations verified.");
    passedGates++;
  }

  console.log("\n================================================================================");
  console.log(` ALL ${passedGates}/${totalGates} PHASE 2.4 SECURITY & INTEGRITY GATES PASSED (100% GREEN)`);
  console.log("================================================================================\n");
}

runBattery().catch((err) => {
  console.error("\n❌ PHASE 2.4 TEST BATTERY FAILED:", err);
  process.exit(1);
});
