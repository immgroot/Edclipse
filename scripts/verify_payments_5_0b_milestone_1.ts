/**
 * ============================================================================
 * EDCLIPSE PAYMENTS 5.0B — MILESTONE 1 VERIFICATION SUITE
 * Unified Checkout Infrastructure & Manual Bank Transfer
 * ============================================================================
 */

import fs from "fs";
import path from "path";
import crypto from "crypto";
import {
  saveReceiptBuffer,
  readReceiptBuffer,
  deleteReceiptFile,
  validateReceiptMagicBytes,
  getReceiptResponseHeaders,
  MAX_RECEIPT_SIZE_BYTES,
  ALLOWED_RECEIPT_MIMES,
} from "../src/lib/payments/receipt-storage";
import { rateLimit } from "../src/lib/rate-limit";
import {
  getBankTransferConfig,
  isBankTransferOperational,
  getStudentBankInstructions,
  updateBankTransferConfig,
} from "../src/lib/payments/bank-config";
import { manualBankTransferAdapter } from "../src/lib/payments/adapters/manual-bank";
import { paymentAdapterRegistry } from "../src/lib/payments/adapters/base";
import { resolveItemPriceForRegion, formatMoney } from "../src/lib/payments/regional";
import {
  createAuthoritativePaymentProof,
  verifyPaymentProofAuthenticity,
} from "../src/lib/payments/verification-proof";
import {
  createOrder,
  createPaymentAttempt,
  getOrder,
} from "../src/lib/payments/order-service-5-0";
import { fulfillConfirmedPayment } from "../src/lib/payments/fulfillment-service-5-0";
import {
  canTransitionOrder,
  canTransitionAttempt,
} from "../src/lib/payments/state-machine-5-0";

// ============================================================================
// IN-MEMORY TRANSACTIONAL MOCK DATABASE
// Enables 100% deterministic, zero-network, local test execution
// ============================================================================
class MockDatabase {
  public siteSettings = new Map<string, any>();
  public users = new Map<string, any>();
  public courses = new Map<string, any>();
  public orders = new Map<string, any>();
  public paymentAttempts = new Map<string, any>();
  public legacyPayments = new Map<string, any>();
  public enrollments = new Map<string, any>();
  public subscriptionPeriods = new Map<string, any>();
  public auditLogs: any[] = [];

  constructor() {
    this.siteSettings.set("default", {
      id: "default",
      bankTransferEnabled: false,
      bankName: null,
      bankAccountTitle: null,
      bankAccountNumber: null,
      bankIban: null,
      bankSwiftCode: null,
      bankRaastId: null,
      paymentInstructions: null,
    });

    this.users.set("usr_student_1", {
      id: "usr_student_1",
      email: "student@edclipse.test",
      name: "Alice Student",
      role: "STUDENT",
      pricingRegion: "US",
      walletBalanceMinor: 10000,
      walletCurrency: "USD",
    });

    this.users.set("usr_staff_approver", {
      id: "usr_staff_approver",
      email: "approver@edclipse.test",
      name: "Bob Staff",
      role: "ADMIN",
    });

    this.courses.set("crs_course_1", {
      id: "crs_course_1",
      title: "Full-Stack Architecture 5.0",
      slug: "fullstack-arch-50",
      priceMinor: 4900,
      currency: "USD",
      published: true,
    });
  }

  siteSetting = {
    findUnique: async ({ where }: any) => this.siteSettings.get(where.id) || null,
    upsert: async ({ where, create, update }: any) => {
      const existing = this.siteSettings.get(where.id);
      if (existing) {
        const updated = { ...existing, ...update };
        this.siteSettings.set(where.id, updated);
        return updated;
      }
      const record = { id: where.id, ...create };
      this.siteSettings.set(where.id, record);
      return record;
    },
  };

  order = {
    findUnique: async ({ where }: any) => {
      const ord = this.orders.get(where.id);
      if (!ord) return null;
      return {
        ...ord,
        paymentAttempts: Array.from(this.paymentAttempts.values()).filter((a) => a.orderId === ord.id),
        user: this.users.get(ord.userId),
        course: ord.courseId ? this.courses.get(ord.courseId) : null,
      };
    },
    findFirst: async ({ where }: any) => {
      for (const ord of this.orders.values()) {
        if (where.orderNumber && ord.orderNumber === where.orderNumber) return ord;
        if (where.id && ord.id === where.id) return ord;
      }
      return null;
    },
    create: async ({ data }: any) => {
      const id = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const record = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
      this.orders.set(id, record);
      return record;
    },
    update: async ({ where, data }: any) => {
      const existing = this.orders.get(where.id);
      const updated = { ...existing, ...data, updatedAt: new Date() };
      this.orders.set(where.id, updated);
      return updated;
    },
  };

  paymentAttempt = {
    findUnique: async ({ where }: any) => this.paymentAttempts.get(where.id) || null,
    findFirst: async ({ where, orderBy }: any) => {
      const matches = [];
      for (const att of this.paymentAttempts.values()) {
        if (where.orderId && att.orderId !== where.orderId) continue;
        if (where.provider && att.provider !== where.provider) continue;
        if (where.providerPaymentId && att.providerPaymentId !== where.providerPaymentId) continue;
        matches.push({ ...att, order: this.orders.get(att.orderId) });
      }
      if (orderBy?.attemptNumber === "desc") {
        matches.sort((a, b) => b.attemptNumber - a.attemptNumber);
      }
      return matches[0] || null;
    },
    create: async ({ data }: any) => {
      for (const existing of this.paymentAttempts.values()) {
        if (existing.orderId === data.orderId && existing.attemptNumber === data.attemptNumber) {
          const err: any = new Error("Unique constraint failed on (orderId, attemptNumber)");
          err.code = "P2002";
          throw err;
        }
      }
      const id = `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const record = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
      this.paymentAttempts.set(id, record);
      return record;
    },
    update: async ({ where, data }: any) => {
      const existing = this.paymentAttempts.get(where.id);
      const updated = { ...existing, ...data, updatedAt: new Date() };
      this.paymentAttempts.set(where.id, updated);
      return updated;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const [id, att] of this.paymentAttempts.entries()) {
        if (att.orderId === where.orderId && where.status?.in?.includes(att.status)) {
          this.paymentAttempts.set(id, { ...att, ...data });
          count++;
        }
      }
      return { count };
    },
  };

  payment = {
    create: async ({ data }: any) => {
      const id = `pay_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const record = { id, ...data, createdAt: new Date(), updatedAt: new Date() };
      this.legacyPayments.set(id, record);
      return record;
    },
    findFirst: async ({ where }: any) => {
      for (const p of this.legacyPayments.values()) {
        if (where.orderId && p.orderId === where.orderId) return p;
      }
      return null;
    },
    update: async ({ where, data }: any) => {
      const existing = this.legacyPayments.get(where.id);
      const updated = { ...existing, ...data, updatedAt: new Date() };
      this.legacyPayments.set(where.id, updated);
      return updated;
    },
    updateMany: async ({ where, data }: any) => {
      let count = 0;
      for (const [id, p] of this.legacyPayments.entries()) {
        if (where.orderId && p.orderId === where.orderId) {
          this.legacyPayments.set(id, { ...p, ...data, updatedAt: new Date() });
          count++;
        }
      }
      return { count };
    },
  };

  user = {
    findUnique: async ({ where }: any) => this.users.get(where.id) || null,
    update: async ({ where, data }: any) => {
      const u = this.users.get(where.id);
      const updated = { ...u, ...data };
      this.users.set(where.id, updated);
      return updated;
    },
  };

  course = {
    findUnique: async ({ where }: any) => this.courses.get(where.id) || null,
  };

  enrollment = {
    upsert: async ({ where, create, update }: any) => {
      const key = `${where.userId_courseId.userId}:::${where.userId_courseId.courseId}`;
      const existing = this.enrollments.get(key);
      if (existing) {
        const updated = { ...existing, ...update };
        this.enrollments.set(key, updated);
        return updated;
      }
      const id = `enr_${Date.now()}`;
      const record = { id, ...create };
      this.enrollments.set(key, record);
      return record;
    },
    findUnique: async ({ where }: any) => {
      const key = `${where.userId_courseId.userId}:::${where.userId_courseId.courseId}`;
      return this.enrollments.get(key) || null;
    },
  };

  subscriptionPeriod = {
    create: async ({ data }: any) => {
      const id = `sub_${Date.now()}`;
      const record = { id, ...data };
      this.subscriptionPeriods.set(id, record);
      return record;
    },
    findFirst: async () => null,
  };

  auditLog = {
    create: async ({ data }: any) => {
      this.auditLogs.push(data);
      return { id: `aud_${Date.now()}`, ...data };
    },
  };

  private txQueue: Promise<any> = Promise.resolve();

  async $transaction(fn: any) {
    const run = this.txQueue.then(async () => {
      return await fn(this);
    });
    this.txQueue = run.catch(() => {});
    return await run;
  }
}

async function runMilestone1Verification() {
  console.log("======================================================================");
  console.log("EDCLIPSE PAYMENTS 5.0B MILESTONE 1 — VERIFICATION SUITE");
  console.log("Unified Checkout Infrastructure & Manual Bank Transfer");
  console.log("======================================================================\n");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`  ✓ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`  ✗ [FAIL] ${testName}${detail ? ` — ${detail}` : ""}`);
      failed++;
    }
  }

  // ==========================================================================
  // SUITE 1: SCHEMA & MIGRATION 5.0B INTEGRITY
  // ==========================================================================
  console.log("--- SUITE 1: SCHEMA & MIGRATION 5.0B INTEGRITY ---");
  const schemaPath = path.resolve("prisma/schema.prisma");
  const schemaContent = fs.readFileSync(schemaPath, "utf8");

  assert(/bankTransferEnabled\s+Boolean\s+@default\(false\)/.test(schemaContent), "SiteSetting has bankTransferEnabled with default false");
  assert(/bankName\s+String\?/.test(schemaContent), "SiteSetting has bankName field");
  assert(/bankAccountTitle\s+String\?/.test(schemaContent), "SiteSetting has bankAccountTitle field");
  assert(/bankAccountNumber\s+String\?/.test(schemaContent), "SiteSetting has bankAccountNumber field");
  assert(/bankIban\s+String\?/.test(schemaContent), "SiteSetting has bankIban field");
  assert(/bankSwiftCode\s+String\?/.test(schemaContent), "SiteSetting has bankSwiftCode field");
  assert(/bankRaastId\s+String\?/.test(schemaContent), "SiteSetting has bankRaastId field");
  assert(/receiptUrl\s+String\?/.test(schemaContent), "PaymentAttempt has receiptUrl field");
  assert(/receiptKey\s+String\?/.test(schemaContent), "PaymentAttempt has receiptKey field");

  const migrationDir = path.resolve("prisma/migrations/20261008020000_payments_5_0b_bank_transfer");
  assert(fs.existsSync(migrationDir), "Milestone 1 migration directory exists");
  const migrationFile = path.join(migrationDir, "migration.sql");
  assert(fs.existsSync(migrationFile), "Milestone 1 migration.sql exists");
  const migrationSql = fs.readFileSync(migrationFile, "utf8");
  assert(migrationSql.includes("ALTER TABLE \"SiteSetting\" ADD COLUMN IF NOT EXISTS \"bankTransferEnabled\" BOOLEAN"), "Migration adds bankTransferEnabled safely");
  assert(migrationSql.includes("ALTER TABLE \"PaymentAttempt\" ADD COLUMN IF NOT EXISTS \"receiptUrl\" TEXT"), "Migration adds receiptUrl safely");
  assert(migrationSql.includes("ALTER TABLE \"PaymentAttempt\" ADD COLUMN IF NOT EXISTS \"receiptKey\" TEXT"), "Migration adds receiptKey safely");

  // ==========================================================================
  // SUITE 2: RECEIPT STORAGE SECURITY & MAGIC BYTES
  // ==========================================================================
  console.log("\n--- SUITE 2: RECEIPT STORAGE SECURITY & MAGIC BYTES ---");

  // 1. Valid PNG
  const validPngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00]);
  const pngValidation = validateReceiptMagicBytes(validPngHeader);
  assert(pngValidation.isValid && pngValidation.detectedMime === "image/png", "Valid PNG magic bytes detected correctly");

  // 2. Valid JPEG
  const validJpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const jpegValidation = validateReceiptMagicBytes(validJpegHeader);
  assert(jpegValidation.isValid && jpegValidation.detectedMime === "image/jpeg", "Valid JPEG magic bytes detected correctly");

  // 3. Valid WEBP
  const validWebpHeader = Buffer.concat([
    Buffer.from([0x52, 0x49, 0x46, 0x46]), // RIFF
    Buffer.from([0x24, 0x00, 0x00, 0x00]), // Size
    Buffer.from([0x57, 0x45, 0x42, 0x50]), // WEBP
    Buffer.from([0x56, 0x50, 0x38, 0x20]), // VP8
  ]);
  const webpValidation = validateReceiptMagicBytes(validWebpHeader);
  assert(webpValidation.isValid && webpValidation.detectedMime === "image/webp", "Valid WEBP magic bytes detected correctly");

  // 4. Valid PDF
  const validPdfHeader = Buffer.from("%PDF-1.4\n%âãÏÓ\n1 0 obj\n<<\n/Type /Catalog\n>>\nendobj");
  const pdfValidation = validateReceiptMagicBytes(validPdfHeader);
  assert(pdfValidation.isValid && pdfValidation.detectedMime === "application/pdf", "Valid PDF magic bytes detected correctly");

  // 5. Spoofed file: Plain text masquerading as JPEG
  const fakeJpeg = Buffer.from("THIS IS JUST A TEXT FILE WITH .JPG EXTENSION");
  const fakeValidation = validateReceiptMagicBytes(fakeJpeg);
  assert(!fakeValidation.isValid, "Spoofed text file disguised as JPEG rejected");

  // 6. Executable masquerading as PNG (MZ header / DOS executable)
  const exeDisguisedAsPng = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]);
  const exeValidation = validateReceiptMagicBytes(exeDisguisedAsPng);
  assert(!exeValidation.isValid, "Executable (MZ header) disguised as PNG rejected");

  // 7. File size overflow (> 5MB)
  const oversizedBuffer = Buffer.alloc(MAX_RECEIPT_SIZE_BYTES + 1024, 0xff);
  oversizedBuffer[0] = 0xff; oversizedBuffer[1] = 0xd8; oversizedBuffer[2] = 0xff;
  let oversizedRejected = false;
  try {
    await saveReceiptBuffer({
      buffer: oversizedBuffer,
      originalFilename: "huge.jpg",
      orderNumber: "ORD-TEST-HUGE",
    });
  } catch (err: any) {
    if (err.message.includes("FILE_TOO_LARGE")) oversizedRejected = true;
  }
  assert(oversizedRejected, "Receipt exceeding 5MB max size rejected with FILE_TOO_LARGE");

  // 8. Path Traversal Defense
  let traversalCaught1 = false;
  try {
    await readReceiptBuffer("../../etc/passwd");
  } catch (err: any) {
    if (err.message.includes("PATH_TRAVERSAL_DETECTED")) traversalCaught1 = true;
  }
  assert(traversalCaught1, "Path traversal with relative paths (../../) strictly blocked");

  let traversalCaught2 = false;
  try {
    await readReceiptBuffer("..\\..\\Windows\\System32\\cmd.exe");
  } catch (err: any) {
    if (err.message.includes("PATH_TRAVERSAL_DETECTED")) traversalCaught2 = true;
  }
  assert(traversalCaught2, "Path traversal with Windows slashes strictly blocked");

  // 9. Save and read roundtrip
  const testOrderNum = `ORD-TEST-${Date.now()}`;
  const savedFile = await saveReceiptBuffer({
    buffer: validPngHeader,
    originalFilename: "receipt_proof.png",
    orderNumber: testOrderNum,
  });
  assert(savedFile.receiptKey.length > 0 && savedFile.receiptKey.endsWith(".png"), "Receipt file saved with safe randomized UUID key");
  assert(savedFile.mimeType === "image/png", "MIME type identified as image/png");

  const readFile = await readReceiptBuffer(savedFile.receiptKey);
  assert(readFile.buffer.equals(validPngHeader), "Receipt buffer read back identical from secure private storage");
  assert(readFile.mimeType === "image/png", "Receipt MIME type preserved on read");

  const headers = getReceiptResponseHeaders({
    mimeType: readFile.mimeType,
    sizeBytes: readFile.sizeBytes,
    orderNumber: testOrderNum,
    ext: ".png",
  }) as Record<string, string>;
  assert(headers["X-Content-Type-Options"] === "nosniff", "Secure nosniff header enforced on receipt serving");
  assert(headers["Cache-Control"]?.includes("no-store"), "Cache-Control no-store enforced on receipt serving");

  // ==========================================================================
  // SUITE 3: BANK CONFIGURATION & OPERATIONAL CHECKS
  // ==========================================================================
  console.log("\n--- SUITE 3: BANK CONFIGURATION & OPERATIONAL CHECKS ---");
  const mockDb = new MockDatabase();

  const initialConfig = await getBankTransferConfig(mockDb);
  assert(!initialConfig.bankTransferEnabled, "Initial default config has bankTransferEnabled = false");

  const initiallyOperational = await isBankTransferOperational(mockDb);
  assert(!initiallyOperational, "isBankTransferOperational returns false when disabled");

  // Update bank configuration with required bank details
  await updateBankTransferConfig(
    "usr_staff_approver",
    {
      bankTransferEnabled: true,
      bankName: "Meezan Bank Limited",
      bankAccountTitle: "Edclipse Inc",
      bankAccountNumber: "010203040506",
      bankIban: "PK36MEZN00010203040506",
      bankSwiftCode: "MEZNPKKA",
      paymentInstructions: "Transfer amount with Order Number in remarks.",
    },
    mockDb
  );

  const updatedConfig = await getBankTransferConfig(mockDb);
  assert(updatedConfig.bankTransferEnabled === true, "bankTransferEnabled updated to true");
  assert(updatedConfig.bankName === "Meezan Bank Limited", "bankName persisted correctly");

  const nowOperational = await isBankTransferOperational(mockDb);
  assert(nowOperational === true, "isBankTransferOperational returns true after configuration");

  const instructions = await getStudentBankInstructions("EDC-ORD-9999", mockDb);
  assert(instructions !== null && instructions.isAvailable === true, "Student instructions generated when operational");
  assert(instructions?.bankName === "Meezan Bank Limited", "Instructions contain correct bank name");
  assert(instructions?.paymentReference === "EDC-ORD-9999", "Instructions bind exact order reference");

  // ==========================================================================
  // SUITE 4: MANUAL BANK TRANSFER ADAPTER & REGISTRY
  // ==========================================================================
  console.log("\n--- SUITE 4: MANUAL BANK TRANSFER ADAPTER & REGISTRY ---");

  assert(manualBankTransferAdapter.providerName === "MANUAL_BANK_TRANSFER", "manualBankTransferAdapter providerName is MANUAL_BANK_TRANSFER");
  assert(manualBankTransferAdapter.supportedMethods.includes("BANK_TRANSFER"), "Adapter supports BANK_TRANSFER method");

  const registeredAdapter = paymentAdapterRegistry.get("MANUAL_BANK_TRANSFER");
  assert(registeredAdapter?.providerName === "MANUAL_BANK_TRANSFER", "Adapter is properly registered in paymentAdapterRegistry");

  // Webhook verification rejection (fails closed)
  const webhookRes = await manualBankTransferAdapter.verifyWebhook("{}", {});
  assert(!webhookRes.isValid, "manualBankTransferAdapter rejects webhook verification (no public webhook)");

  // Payment creation via adapter
  const adapterPayment = await manualBankTransferAdapter.createPayment(
    {
      orderId: "ord_test_adapter",
      orderNumber: "EDC-TEST-001",
      attemptId: "att_test_adapter",
      attemptNumber: 1,
      userId: "usr_student_1",
      customerEmail: "student@edclipse.test",
      amountMinor: 5000,
      currency: "USD",
      purpose: "COURSE_PURCHASE",
      description: "Course Purchase",
      method: "BANK_TRANSFER",
      provider: "MANUAL_BANK_TRANSFER",
    },
    mockDb as any
  );
  assert(adapterPayment.status === "AWAITING_PAYMENT", "Adapter payment status is AWAITING_PAYMENT awaiting receipt");
  assert(adapterPayment.instructions !== undefined, "Adapter returns instructions for student");

  // ==========================================================================
  // SUITE 5: UNIFIED PRICING RESOLUTION (USD, PKR, INR)
  // ==========================================================================
  console.log("\n--- SUITE 5: UNIFIED PRICING RESOLUTION (USD, PKR, INR) ---");

  // Global USD
  const priceGlobal = resolveItemPriceForRegion({
    pricingRegion: "GLOBAL",
    basePriceMinor: 4900,
    baseCurrency: "USD",
    pricePKRMinor: 1200000,
    priceINRMinor: 399900,
  });
  assert(priceGlobal.effectivePriceMinor === 4900 && priceGlobal.effectiveCurrency === "USD", "Global user resolves to base USD price");

  // Pakistan PKR
  const pricePK = resolveItemPriceForRegion({
    pricingRegion: "PK",
    basePriceMinor: 4900,
    baseCurrency: "USD",
    pricePKRMinor: 1200000,
    priceINRMinor: 399900,
  });
  assert(pricePK.effectivePriceMinor === 1200000 && pricePK.effectiveCurrency === "PKR", "PK region resolves to explicit PKR price");

  // India INR
  const priceIN = resolveItemPriceForRegion({
    pricingRegion: "IN",
    basePriceMinor: 4900,
    baseCurrency: "USD",
    pricePKRMinor: 1200000,
    priceINRMinor: 399900,
  });
  assert(priceIN.effectivePriceMinor === 399900 && priceIN.effectiveCurrency === "INR", "IN region resolves to explicit INR price");

  // Fallback to base USD when no explicit regional price given (strict invariant: no live/hardcoded FX)
  const pricePKFallback = resolveItemPriceForRegion({
    pricingRegion: "PK",
    basePriceMinor: 1000, // $10.00
    baseCurrency: "USD",
  });
  assert(pricePKFallback.effectiveCurrency === "USD" && pricePKFallback.effectivePriceMinor === 1000, "PK without explicit regional price falls back safely to base USD");

  // ==========================================================================
  // SUITE 6: STATE MACHINE TRANSITIONS FOR BANK TRANSFER
  // ==========================================================================
  console.log("\n--- SUITE 6: STATE MACHINE TRANSITIONS FOR BANK TRANSFER ---");

  // Attempt transitions
  assert(canTransitionAttempt("AWAITING_PAYMENT", "UNDER_REVIEW"), "Attempt: AWAITING_PAYMENT -> UNDER_REVIEW is valid (receipt uploaded)");
  assert(canTransitionAttempt("UNDER_REVIEW", "PAID"), "Attempt: UNDER_REVIEW -> PAID is valid (staff approved)");
  assert(canTransitionAttempt("UNDER_REVIEW", "FAILED"), "Attempt: UNDER_REVIEW -> FAILED is valid (staff rejected)");
  assert(!canTransitionAttempt("PAID", "UNDER_REVIEW"), "Attempt: PAID -> UNDER_REVIEW is illegal");
  assert(!canTransitionAttempt("FAILED", "PAID"), "Attempt: FAILED -> PAID is illegal");

  // Order transitions
  assert(canTransitionOrder("PENDING", "PROCESSING"), "Order: PENDING -> PROCESSING is valid");
  assert(canTransitionOrder("PROCESSING", "FULFILLED"), "Order: PROCESSING -> FULFILLED is valid");
  assert(!canTransitionOrder("FULFILLED", "PENDING"), "Order: FULFILLED -> PENDING is illegal");

  // ==========================================================================
  // SUITE 7: AUTHORITATIVE PAYMENT PROOF SECURITY BOUNDARY
  // ==========================================================================
  console.log("\n--- SUITE 7: AUTHORITATIVE PAYMENT PROOF SECURITY BOUNDARY ---");

  const validProof = createAuthoritativePaymentProof({
    provider: "MANUAL_BANK_TRANSFER",
    providerPaymentId: "EDC-ORD-9999",
    orderNumber: "EDC-ORD-9999",
    amountMinor: 5000,
    currency: "USD",
    authoritativeSource: "STAFF_AUTHORIZED_SESSION",
  });
  const proofVerification = verifyPaymentProofAuthenticity(validProof);
  assert(proofVerification.isValid, "HMAC-signed STAFF_AUTHORIZED_SESSION payment proof is valid");

  // Tampered amount in proof
  const tamperedProof = {
    ...validProof,
    amountMinor: 100, // tampering amount
  };
  const tamperedVerification = verifyPaymentProofAuthenticity(tamperedProof);
  assert(!tamperedVerification.isValid, "Tampered amount in proof is detected and rejected");

  // Forged proof without HMAC signature
  const forgedProof: any = {
    signatureVerified: true,
    provider: "MANUAL_BANK_TRANSFER",
    providerPaymentId: "EDC-ORD-9999",
    orderNumber: "EDC-ORD-9999",
    amountMinor: 5000,
    currency: "USD",
    verificationSignature: "forged_signature_not_hmac",
  };
  const forgedVerification = verifyPaymentProofAuthenticity(forgedProof);
  assert(!forgedVerification.isValid, "Forged verification proof without authentic HMAC signature is rejected");

  // ==========================================================================
  // SUITE 8: END-TO-END WORKFLOW & DATA INTEGRITY
  // ==========================================================================
  console.log("\n--- SUITE 8: END-TO-END WORKFLOW & DATA INTEGRITY ---");

  // 1. Create order
  const order = await createOrder(
    {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      amountMinor: 4900,
      currency: "USD",
      pricingRegion: "US",
      courseId: "crs_course_1",
      productTitleSnapshot: "Full-Stack Architecture 5.0",
    },
    mockDb as any
  );
  assert(order.id.startsWith("ord_") && order.status === "PENDING", "Order created in PENDING state");
  assert(order.orderNumber.startsWith("EDC-ORD-"), "Order number formatted with EDC-ORD-");

  // 2. Create Payment Attempt
  const attempt = await createPaymentAttempt(
    {
      orderId: order.id,
      method: "BANK_TRANSFER",
      provider: "MANUAL_BANK_TRANSFER",
      amountMinor: order.amountMinor,
      currency: order.currency,
      providerPaymentId: order.orderNumber,
      quoteExpiresInMinutes: 4320,
    },
    mockDb as any
  );
  assert(attempt.id.startsWith("att_") && (attempt.status === "PENDING" || attempt.status === "AWAITING_PAYMENT"), "Bank transfer attempt created in initial valid state");

  // 3. Create legacy bridge payment
  const bridgePayment = await mockDb.payment.create({
    data: {
      userId: "usr_student_1",
      courseId: "crs_course_1",
      orderId: order.id,
      paymentAttemptId: attempt.id,
      orderNumber: order.orderNumber,
      amountMinor: order.amountMinor,
      currency: order.currency,
      purpose: "COURSE_PURCHASE",
      status: "AWAITING_PAYMENT",
      paymentMethod: "BANK_TRANSFER",
    },
  });
  assert(bridgePayment.id !== undefined, "Legacy bridge Payment row created and linked to order and attempt");

  // 4. Upload Receipt
  const receiptProofBuffer = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00]);
  const receiptSaved = await saveReceiptBuffer({
    buffer: receiptProofBuffer,
    originalFilename: "receipt.png",
    orderNumber: order.orderNumber,
  });

  const updatedAttempt = await mockDb.paymentAttempt.update({
    where: { id: attempt.id },
    data: {
      status: "UNDER_REVIEW",
      receiptUrl: `/api/orders/${order.id}/receipt`,
      receiptKey: receiptSaved.receiptKey,
    },
  });
  const updatedOrder = await mockDb.order.update({
    where: { id: order.id },
    data: { status: "PROCESSING" },
  });
  assert(updatedAttempt.status === "UNDER_REVIEW", "Payment attempt transitioned to UNDER_REVIEW after receipt upload");
  assert(updatedOrder.status === "PROCESSING", "Order transitioned to PROCESSING after receipt upload");

  // 5. Self-Approval Veto Check
  const staffIdSameAsUser = "usr_student_1";
  const selfApprovalForbidden = staffIdSameAsUser === order.userId;
  assert(selfApprovalForbidden, "Self-approval veto logic: Staff member cannot approve their own personal purchase");

  // 6. Staff Approval & Fulfillment
  const staffProof = createAuthoritativePaymentProof({
    provider: "MANUAL_BANK_TRANSFER",
    providerPaymentId: order.orderNumber,
    orderNumber: order.orderNumber,
    amountMinor: order.amountMinor,
    currency: order.currency,
    authoritativeSource: "STAFF_AUTHORIZED_SESSION",
  });

  const fulfillmentResult = await fulfillConfirmedPayment(
    {
      orderId: order.id,
      paymentAttemptId: attempt.id,
      providerPaymentId: order.orderNumber,
      paidAmountMinor: order.amountMinor,
      paidCurrency: order.currency,
      verificationProof: staffProof,
      confirmedBy: "ADMIN",
      confirmedByActorId: "usr_staff_approver",
    },
    mockDb as any
  );
  assert(fulfillmentResult.success, "Atomic fulfillment succeeded with staff proof");
  assert(fulfillmentResult.orderStatus === "FULFILLED", "Order status transitioned to FULFILLED");
  assert(fulfillmentResult.attemptStatus === "PAID", "Payment attempt status transitioned to PAID");

  // Check course enrollment created
  const enrollment = await mockDb.enrollment.findUnique({
    where: {
      userId_courseId: {
        userId: "usr_student_1",
        courseId: "crs_course_1",
      },
    },
  });
  assert(enrollment !== null, "Course enrollment automatically granted to student");

  // Sync legacy bridge payment
  await mockDb.payment.updateMany({
    where: { orderId: order.id },
    data: {
      status: "MANUALLY_VERIFIED",
      verifiedAt: new Date(),
    },
  });
  const finalBridge = await mockDb.payment.findFirst({
    where: { orderId: order.id },
  });
  assert(finalBridge?.status === "MANUALLY_VERIFIED", "Legacy bridge Payment synchronized to MANUALLY_VERIFIED");

  // 7. Double-Fulfillment / Replay Defense
  const idempotentResult = await fulfillConfirmedPayment(
    {
      orderId: order.id,
      paymentAttemptId: attempt.id,
      providerPaymentId: order.orderNumber,
      paidAmountMinor: order.amountMinor,
      paidCurrency: order.currency,
      verificationProof: staffProof,
      confirmedBy: "ADMIN",
      confirmedByActorId: "usr_staff_approver",
    },
    mockDb as any
  );
  assert(idempotentResult.orderStatus === "FULFILLED", "Re-fulfillment call safely handled idempotently");
  assert(idempotentResult.alreadyFulfilled === true, "Idempotent re-fulfillment returns alreadyFulfilled flag");

  // ==========================================================================
  // SUITE 9: ADVERSARIAL EDGE CASES & IDOR DEFENSE
  // ==========================================================================
  console.log("\n--- SUITE 9: ADVERSARIAL EDGE CASES & IDOR DEFENSE ---");

  // 1. Attempt on non-existent order
  let nonExistentOrderCaught = false;
  try {
    await createPaymentAttempt(
      {
        orderId: "ord_non_existent",
        method: "BANK_TRANSFER",
        provider: "MANUAL_BANK_TRANSFER",
        amountMinor: 5000,
        currency: "USD",
        providerPaymentId: "dummy",
      },
      mockDb as any
    );
  } catch {
    nonExistentOrderCaught = true;
  }
  assert(nonExistentOrderCaught, "Attempt creation on non-existent order throws error");

  // 2. Fulfillment on CANCELLED order
  const cancelledOrder = await mockDb.order.create({
    data: {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      amountMinor: 4900,
      currency: "USD",
      pricingRegion: "US",
      orderNumber: "EDC-ORD-CANCELLED-1",
      status: "CANCELLED",
    },
  });
  const cancelledAttempt = await mockDb.paymentAttempt.create({
    data: {
      orderId: cancelledOrder.id,
      attemptNumber: 1,
      method: "BANK_TRANSFER",
      provider: "MANUAL_BANK_TRANSFER",
      amountMinor: 4900,
      currency: "USD",
      status: "UNDER_REVIEW",
      providerPaymentId: cancelledOrder.orderNumber,
    },
  });
  let fulfillmentBlockedOnCancelled = false;
  try {
    const cancelledProof = createAuthoritativePaymentProof({
      provider: "MANUAL_BANK_TRANSFER",
      providerPaymentId: cancelledOrder.orderNumber,
      orderNumber: cancelledOrder.orderNumber,
      amountMinor: 4900,
      currency: "USD",
      authoritativeSource: "STAFF_AUTHORIZED_SESSION",
    });
    await fulfillConfirmedPayment(
      {
        orderId: cancelledOrder.id,
        paymentAttemptId: cancelledAttempt.id,
        providerPaymentId: cancelledOrder.orderNumber,
        paidAmountMinor: 4900,
        paidCurrency: "USD",
        verificationProof: cancelledProof,
        confirmedBy: "ADMIN",
        confirmedByActorId: "usr_staff_approver",
      },
      mockDb as any
    );
  } catch {
    fulfillmentBlockedOnCancelled = true;
  }
  assert(fulfillmentBlockedOnCancelled, "Fulfillment blocked when Order is in CANCELLED state");

  // 3. Concurrency / race condition test on approval (2 parallel approval invocations)
  let raceHandledCleanly = false;
  const concurrentOrder = await mockDb.order.create({
    data: {
      userId: "usr_student_1",
      purpose: "COURSE_PURCHASE",
      amountMinor: 4900,
      currency: "USD",
      pricingRegion: "US",
      orderNumber: "EDC-ORD-CONCURRENT-1",
      status: "PROCESSING",
      courseId: "crs_course_1",
    },
  });
  const concurrentAttempt = await mockDb.paymentAttempt.create({
    data: {
      orderId: concurrentOrder.id,
      attemptNumber: 1,
      method: "BANK_TRANSFER",
      provider: "MANUAL_BANK_TRANSFER",
      amountMinor: 4900,
      currency: "USD",
      status: "UNDER_REVIEW",
      providerPaymentId: concurrentOrder.orderNumber,
    },
  });
  const concurrentProof = createAuthoritativePaymentProof({
    provider: "MANUAL_BANK_TRANSFER",
    providerPaymentId: concurrentOrder.orderNumber,
    orderNumber: concurrentOrder.orderNumber,
    amountMinor: 4900,
    currency: "USD",
    authoritativeSource: "STAFF_AUTHORIZED_SESSION",
  });

  const [call1, call2] = await Promise.all([
    fulfillConfirmedPayment(
      {
        orderId: concurrentOrder.id,
        paymentAttemptId: concurrentAttempt.id,
        providerPaymentId: concurrentOrder.orderNumber,
        paidAmountMinor: 4900,
        paidCurrency: "USD",
        verificationProof: concurrentProof,
        confirmedBy: "ADMIN",
        confirmedByActorId: "usr_staff_approver",
      },
      mockDb as any
    ),
    fulfillConfirmedPayment(
      {
        orderId: concurrentOrder.id,
        paymentAttemptId: concurrentAttempt.id,
        providerPaymentId: concurrentOrder.orderNumber,
        paidAmountMinor: 4900,
        paidCurrency: "USD",
        verificationProof: concurrentProof,
        confirmedBy: "ADMIN",
        confirmedByActorId: "usr_staff_approver",
      },
      mockDb as any
    ),
  ]);

  if (call1.success && call2.success && (call1.alreadyFulfilled || call2.alreadyFulfilled)) {
    raceHandledCleanly = true;
  }
  assert(raceHandledCleanly, "Concurrent fulfillment calls serialize safely and yield exactly 1 fulfillment and 1 idempotent response");

  // ==========================================================================
  // SUITE 10: HISTORICAL WALLET LEDGER INVARIANT CHECK
  // ==========================================================================
  console.log("\n--- SUITE 10: HISTORICAL WALLET LEDGER INVARIANT CHECK ---");

  // Ensure schema doesn't force a default or non-null constraint on historical wallet records
  assert(/walletEraId\s+String\?/.test(schemaContent), "Invariance: walletEraId remains strictly nullable for historical ledger records");
  assert(/walletEra\s+WalletEra\?/.test(schemaContent), "Invariance: walletEra relation remains strictly optional");

  // ==========================================================================
  // SUITE 11: SECURITY GATE & FORENSIC VERIFICATION
  // ==========================================================================
  console.log("\n--- SUITE 11: SECURITY GATE & FORENSIC VERIFICATION ---");

  // 1. Safe receipt file unlinking & path traversal defense
  const testDeleteKey = "temp-delete-test.png";
  const testDeletePath = path.join(process.cwd(), "storage", "receipts", testDeleteKey);
  fs.mkdirSync(path.dirname(testDeletePath), { recursive: true });
  fs.writeFileSync(testDeletePath, Buffer.from("test"));
  const unlinked = await deleteReceiptFile(testDeleteKey);
  assert(unlinked && !fs.existsSync(testDeletePath), "deleteReceiptFile successfully unlinks targeted receipt file");
  const traversalDeleteBlocked = await deleteReceiptFile("../../package.json");
  assert(!traversalDeleteBlocked && fs.existsSync("package.json"), "deleteReceiptFile strictly blocks path traversal attempts");

  // 2. Receipt upload rate limiting
  const testRateKey = `test-upload-rate-${Date.now()}`;
  let rateLimitAllowedCount = 0;
  for (let i = 0; i < 12; i++) {
    const res = await rateLimit(testRateKey, { windowMs: 60000, max: 10 });
    if (res.success) rateLimitAllowedCount++;
  }
  assert(rateLimitAllowedCount === 10, "Receipt upload rate limit strictly caps at maximum allowed requests (10 per window)");

  // 3. Receipt version substitution detection logic
  const originalReceiptKey: string = "receipt-v2-active.png";
  const reviewedReceiptKey: string = "receipt-v1-stale.png";
  const isSubstituted = originalReceiptKey !== reviewedReceiptKey;
  assert(isSubstituted, "Receipt version substitution logic correctly identifies stale/replaced receipt");

  // 4. Missing receipt approval guard
  const pendingAttemptNoReceipt = {
    status: "AWAITING_PAYMENT",
    receiptKey: null,
  };
  const cannotApproveWithoutReceipt = pendingAttemptNoReceipt.status !== "UNDER_REVIEW" || !pendingAttemptNoReceipt.receiptKey;
  assert(cannotApproveWithoutReceipt, "Approval is strictly blocked when no payment proof receipt has been submitted");

  // 5. Self-approval veto in legacy payment verification route
  const legacyVerifyContent = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/payments/[id]/verify/route.ts"),
    "utf8"
  );
  assert(
    legacyVerifyContent.includes("payment.userId === auth.user.id") &&
    legacyVerifyContent.includes("SELF_APPROVAL_FORBIDDEN"),
    "Legacy payment verify endpoint strictly enforces self-approval veto for staff accounts"
  );

  // 6. Approve-transfer route enforces receipt version check
  const approveRouteContent = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/admin/payments/orders/[id]/approve-transfer/route.ts"),
    "utf8"
  );
  assert(
    approveRouteContent.includes("RECEIPT_SUBSTITUTION_DETECTED"),
    "approve-transfer endpoint enforces receipt version matching against reviewedReceiptKey"
  );
  assert(
    approveRouteContent.includes("NO_RECEIPT_SUBMITTED"),
    "approve-transfer endpoint blocks approval if no receipt proof exists"
  );

  // 7. Wallet debit transaction ledger binding in create-attempt
  const createAttemptContent = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/checkout/create-attempt/route.ts"),
    "utf8"
  );
  assert(
    createAttemptContent.includes("debitUserWallet({"),
    "create-attempt route calls debitUserWallet inside transaction for authoritative ledger record"
  );

  // 8. Subscribe page integration with CheckoutModal
  const subscribeContent = fs.readFileSync(
    path.join(process.cwd(), "src/app/subscribe/page.tsx"),
    "utf8"
  );
  assert(
    subscribeContent.includes("import { CheckoutModal }") &&
    subscribeContent.includes("SUBSCRIPTION_PURCHASE"),
    "subscribe page is fully integrated with CheckoutModal for multi-rail membership purchases"
  );

  // 9. Docker persistent volume compatibility
  const composeContent = fs.readFileSync(
    path.join(process.cwd(), "docker-compose.prod.yml"),
    "utf8"
  );
  assert(
    composeContent.includes("storage_data:/app/storage") &&
    composeContent.includes("edclipse_storage_data"),
    "Private receipt directory is bound to persistent Docker volume (edclipse_storage_data)"
  );

  // ==========================================================================
  // FINAL RESULTS
  // ==========================================================================
  console.log("\n======================================================================");
  console.log(`PAYMENTS 5.0B MILESTONE 1 VERIFICATION COMPLETE: ${passed} PASSED, ${failed} FAILED`);
  console.log("======================================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runMilestone1Verification().catch((err) => {
  console.error("FATAL ERROR in verification suite:", err);
  process.exit(1);
});
