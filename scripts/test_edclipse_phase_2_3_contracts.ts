/**
 * ============================================================================
 * EDCLIPSE PHASE 2.3 — SHARED CONTRACT LAYER VERIFICATION BATTERY
 * ============================================================================
 *
 * Verifies:
 * 1. Package exports & subpath resolution for @edclipse/contracts
 * 2. Web compatibility & non-destructive re-exports in src/lib/types.ts
 * 3. Desktop compatibility & non-destructive re-exports in apps/edclipse-desktop/src/types/index.ts
 * 4. RBAC 4.0 role predicates and capability structures
 * 5. Payment methods & supported currencies invariants
 * 6. Zero secret leakage & environment isolation in contracts
 * 7. Standalone compilation & declaration file integrity (dist/*.d.ts)
 */

import fs from "fs";
import path from "path";
import assert from "assert";
import { execSync } from "child_process";

// 1. Direct package imports
import * as Contracts from "../packages/contracts/src";
import * as AuthContracts from "../packages/contracts/src/auth";
import * as RbacContracts from "../packages/contracts/src/rbac";
import * as CurriculumContracts from "../packages/contracts/src/curriculum";
import * as VideoContracts from "../packages/contracts/src/video";
import * as SupportContracts from "../packages/contracts/src/support";
import * as PaymentsContracts from "../packages/contracts/src/payments";
import * as CommonContracts from "../packages/contracts/src/common";

// 2. Web compatibility re-exports
import {
  isPlatformStaffRole,
  isSuperAdmin,
  isStaffBearingAccount,
  STAFF_ROLE_SET,
} from "../src/lib/types";

let passedCount = 0;
let failedCount = 0;

function test(description: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${description}`);
    passedCount++;
  } catch (err: any) {
    console.error(`  ✗ ${description}`);
    console.error(`    Error: ${err.message}`);
    failedCount++;
  }
}

async function runBattery() {
  console.log("================================================================================");
  console.log("EDCLIPSE PHASE 2.3 — SHARED CONTRACT LAYER (@edclipse/contracts) BATTERY");
  console.log("================================================================================\n");

  // GATE 1: Package Structure & Subpath Exports
  console.log("--- GATE 1: Package Structure & Subpath Exports ---");

  test("1.1 Package manifest exists and declares proper @edclipse/contracts metadata", () => {
    const pkgPath = path.resolve(__dirname, "../packages/contracts/package.json");
    assert(fs.existsSync(pkgPath), "package.json missing");
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8"));
    assert.strictEqual(pkg.name, "@edclipse/contracts");
    assert.strictEqual(pkg.private, true);
    assert(pkg.exports["."], "Root export missing");
    assert(pkg.exports["./auth"], "./auth subpath export missing");
    assert(pkg.exports["./rbac"], "./rbac subpath export missing");
    assert(pkg.exports["./curriculum"], "./curriculum subpath export missing");
    assert(pkg.exports["./video"], "./video subpath export missing");
    assert(pkg.exports["./support"], "./support subpath export missing");
    assert(pkg.exports["./payments"], "./payments subpath export missing");
    assert(pkg.exports["./common"], "./common subpath export missing");
  });

  test("1.2 Root barrel exports re-export all domain modules", () => {
    assert(Contracts.isPlatformStaffRole, "isPlatformStaffRole missing from root");
    assert(Contracts.isSuperAdmin, "isSuperAdmin missing from root");
    assert(Contracts.isStaffBearingAccount, "isStaffBearingAccount missing from root");
    assert(Contracts.STAFF_ROLE_SET, "STAFF_ROLE_SET missing from root");
    assert(Contracts.ALL_PAYMENT_METHODS, "ALL_PAYMENT_METHODS missing from root");
    assert(Contracts.SUPPORTED_BANK_CURRENCIES, "SUPPORTED_BANK_CURRENCIES missing from root");
  });

  test("1.3 Subpath modules are strictly isolated by domain", () => {
    assert(!("isPlatformStaffRole" in (AuthContracts as any)), "Rbac function leaked into Auth");
    assert(typeof RbacContracts.isPlatformStaffRole === "function", "Rbac function missing");
    assert(Array.isArray(PaymentsContracts.ALL_PAYMENT_METHODS), "Payments constants missing");
  });

  // GATE 2: Web Compatibility & Re-export Invariants
  console.log("\n--- GATE 2: Web Compatibility & Re-export Invariants ---");

  test("2.1 src/lib/types.ts re-exports isPlatformStaffRole and matches @edclipse/contracts", () => {
    assert.strictEqual(isPlatformStaffRole("FOUNDER"), true);
    assert.strictEqual(isPlatformStaffRole("SUPER_ADMIN"), true);
    assert.strictEqual(isPlatformStaffRole("SUPPORT"), true);
    assert.strictEqual(isPlatformStaffRole("STUDENT"), false);
    assert.strictEqual(isPlatformStaffRole(null), false);
    assert.strictEqual(isPlatformStaffRole(undefined), false);
  });

  test("2.2 src/lib/types.ts re-exports isSuperAdmin with strict founder/super-admin semantics", () => {
    assert.strictEqual(isSuperAdmin("FOUNDER"), true);
    assert.strictEqual(isSuperAdmin("SUPER_ADMIN"), true);
    assert.strictEqual(isSuperAdmin("CO_FOUNDER"), false);
    assert.strictEqual(isSuperAdmin("ADMIN"), false);
    assert.strictEqual(isSuperAdmin("SUPPORT"), false);
    assert.strictEqual(isSuperAdmin("STUDENT"), false);
  });

  test("2.3 src/lib/types.ts re-exports isStaffBearingAccount with 4-pillar verification", () => {
    // 1. Durable super admin claim
    assert.strictEqual(isStaffBearingAccount({ superAdminClaimedAt: new Date() }), true);
    // 2. Non-student role
    assert.strictEqual(isStaffBearingAccount({ role: "ADMINISTRATOR" }), true);
    assert.strictEqual(isStaffBearingAccount({ role: "STUDENT" }), false);
    // 3. Assigned staff role
    assert.strictEqual(isStaffBearingAccount({ role: "STUDENT", staffRoleId: "role_123" }), true);
    // 4. Assigned staff branch
    assert.strictEqual(isStaffBearingAccount({ role: "STUDENT", staffBranchId: "branch_456" }), true);
    // Student with none
    assert.strictEqual(isStaffBearingAccount({ role: "STUDENT" }), false);
    assert.strictEqual(isStaffBearingAccount(null), false);
    assert.strictEqual(isStaffBearingAccount(undefined), false);
  });

  test("2.4 STAFF_ROLE_SET contains exact canonical 12 staff roles", () => {
    assert.strictEqual(STAFF_ROLE_SET.size, 12);
    assert(STAFF_ROLE_SET.has("FOUNDER"));
    assert(STAFF_ROLE_SET.has("CO_FOUNDER"));
    assert(STAFF_ROLE_SET.has("HEAD_ADMINISTRATOR"));
    assert(STAFF_ROLE_SET.has("ADMINISTRATOR"));
    assert(STAFF_ROLE_SET.has("HEAD_MODERATOR"));
    assert(STAFF_ROLE_SET.has("MODERATOR"));
    assert(STAFF_ROLE_SET.has("SUPPORT"));
    assert(STAFF_ROLE_SET.has("SUPPORT_AGENT"));
    assert(STAFF_ROLE_SET.has("BILLING_ADMIN"));
    assert(STAFF_ROLE_SET.has("PLATFORM_ADMIN"));
    assert(STAFF_ROLE_SET.has("SUPER_ADMIN"));
    assert(STAFF_ROLE_SET.has("ADMIN"));
    assert(!STAFF_ROLE_SET.has("STUDENT"));
  });

  // GATE 3: Desktop Compatibility & Re-export Invariants
  console.log("\n--- GATE 3: Desktop Compatibility & Re-export Invariants ---");

  test("3.1 apps/edclipse-desktop/src/types/index.ts re-exports @edclipse/contracts", () => {
    const desktopTypesPath = path.resolve(__dirname, "../apps/edclipse-desktop/src/types/index.ts");
    const content = fs.readFileSync(desktopTypesPath, "utf-8");
    assert(content.includes('from "@edclipse/contracts"'), "Missing @edclipse/contracts re-export in desktop types");
    assert(content.includes("DesktopSession"), "Missing DesktopSession in desktop types");
    assert(content.includes("DesktopVideoItem"), "Missing DesktopVideoItem in desktop types");
    assert(content.includes("CurriculumCourseItem"), "Missing CurriculumCourseItem in desktop types");
    assert(content.includes("ImporterQueueItem"), "Missing ImporterQueueItem in desktop types");
  });

  test("3.2 apps/edclipse-desktop/src/types/index.ts preserves desktop-only UI & native types", () => {
    const desktopTypesPath = path.resolve(__dirname, "../apps/edclipse-desktop/src/types/index.ts");
    const content = fs.readFileSync(desktopTypesPath, "utf-8");
    assert(content.includes("export interface HardwareInfo"), "HardwareInfo missing");
    assert(content.includes("export interface WhisperModelItem"), "WhisperModelItem missing");
    assert(content.includes("export interface SubtitleCue"), "SubtitleCue missing");
    assert(content.includes("export interface TranscribeRequest"), "TranscribeRequest missing");
    assert(content.includes("export interface AppSettings"), "AppSettings missing");
    assert(content.includes("export interface SubtitleBatchJob"), "SubtitleBatchJob missing");
    assert(content.includes("export type ActiveView ="), "ActiveView missing");
  });

  test("3.3 Desktop vite.config.ts and tsconfig.json properly map @edclipse/contracts alias", () => {
    const viteConfigPath = path.resolve(__dirname, "../apps/edclipse-desktop/vite.config.ts");
    const viteConfig = fs.readFileSync(viteConfigPath, "utf-8");
    assert(viteConfig.includes('"@edclipse/contracts"'), "Vite alias missing for @edclipse/contracts");

    const tsconfigPath = path.resolve(__dirname, "../apps/edclipse-desktop/tsconfig.json");
    const tsconfig = JSON.parse(fs.readFileSync(tsconfigPath, "utf-8"));
    assert(tsconfig.compilerOptions.paths["@edclipse/contracts"], "tsconfig path alias missing");
  });

  // GATE 4: RBAC & Role Predicate Integrity
  console.log("\n--- GATE 4: RBAC & Role Predicate Integrity ---");

  test("4.1 Contracts role helpers match exact reference implementations", () => {
    assert.strictEqual(RbacContracts.isPlatformStaffRole("BILLING_ADMIN"), true);
    assert.strictEqual(RbacContracts.isPlatformStaffRole("GUEST"), false);
    assert.strictEqual(RbacContracts.isSuperAdmin("SUPER_ADMIN"), true);
    assert.strictEqual(RbacContracts.isSuperAdmin("HEAD_ADMINISTRATOR"), false);
  });

  test("4.2 Staff bearing account evaluates all 4 truth tables consistently", () => {
    assert.strictEqual(RbacContracts.isStaffBearingAccount({ superAdminClaimedAt: "2026-10-18T00:00:00.000Z" }), true);
    assert.strictEqual(RbacContracts.isStaffBearingAccount({ role: "SUPPORT" }), true);
    assert.strictEqual(RbacContracts.isStaffBearingAccount({ role: "STUDENT", staffRoleId: "srole_1" }), true);
    assert.strictEqual(RbacContracts.isStaffBearingAccount({ role: "STUDENT", staffBranchId: "sbranch_1" }), true);
    assert.strictEqual(RbacContracts.isStaffBearingAccount({ role: "STUDENT", staffRoleId: null, staffBranchId: null, superAdminClaimedAt: null }), false);
  });

  // GATE 5: Financial & Currency Invariants
  console.log("\n--- GATE 5: Financial & Currency Invariants ---");

  test("5.1 Supported bank currencies strictly match PKR, USD, and INR", () => {
    assert.strictEqual(PaymentsContracts.SUPPORTED_BANK_CURRENCIES.length, 3);
    assert(PaymentsContracts.SUPPORTED_BANK_CURRENCIES.includes("PKR"));
    assert(PaymentsContracts.SUPPORTED_BANK_CURRENCIES.includes("USD"));
    assert(PaymentsContracts.SUPPORTED_BANK_CURRENCIES.includes("INR"));
  });

  test("5.2 All payment methods include WALLET, CARD, TELEGRAM_STARS, CRYPTO, BANK_TRANSFER", () => {
    assert.strictEqual(PaymentsContracts.ALL_PAYMENT_METHODS.length, 5);
    assert(PaymentsContracts.ALL_PAYMENT_METHODS.includes("WALLET"));
    assert(PaymentsContracts.ALL_PAYMENT_METHODS.includes("CARD"));
    assert(PaymentsContracts.ALL_PAYMENT_METHODS.includes("TELEGRAM_STARS"));
    assert(PaymentsContracts.ALL_PAYMENT_METHODS.includes("CRYPTO"));
    assert(PaymentsContracts.ALL_PAYMENT_METHODS.includes("BANK_TRANSFER"));
  });

  // GATE 6: Zero Secret Leakage & Pure Contract Boundary
  console.log("\n--- GATE 6: Zero Secret Leakage & Pure Contract Boundary ---");

  test("6.1 No process.env, JWT secret, DB connection or private key in packages/contracts", () => {
    const contractsDir = path.resolve(__dirname, "../packages/contracts/src");
    const scanDir = (dir: string) => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          scanDir(fullPath);
        } else if (entry.isFile() && entry.name.endsWith(".ts")) {
          const content = fs.readFileSync(fullPath, "utf-8");
          assert(!/\bprocess\.env\b/.test(content), `process.env found in ${entry.name}`);
          assert(!/\bprisma\b/i.test(content), `prisma found in ${entry.name}`);
          assert(!/\bDATABASE_URL\b/.test(content), `DATABASE_URL found in ${entry.name}`);
          assert(!/\bjwtVerify\b/.test(content), `jwtVerify found in ${entry.name}`);
          assert(!/\bSignJWT\b/.test(content), `SignJWT found in ${entry.name}`);
          assert(!/\bfrom\s+["']fs["']|\bfs\./.test(content), `fs module found in ${entry.name}`);
        }
      }
    };
    scanDir(contractsDir);
  });

  // GATE 7: Dist & Declaration Output Integrity
  console.log("\n--- GATE 7: Dist & Declaration Output Integrity ---");

  test("7.1 packages/contracts builds cleanly and outputs .d.ts declarations with SSO models", () => {
    const contractsRoot = path.resolve(__dirname, "../packages/contracts");
    const distDir = path.resolve(contractsRoot, "dist");
    const isWin = process.platform === "win32";
    const tscCmd = isWin ? "npx.cmd tsc -p tsconfig.json" : "npx tsc -p tsconfig.json";

    // Always compile declarations to avoid trusting stale dist artifacts, surfacing compiler errors
    execSync(tscCmd, { cwd: contractsRoot, encoding: "utf-8", stdio: "pipe" });

    assert(fs.existsSync(distDir), "dist directory missing");
    assert(fs.existsSync(path.join(distDir, "index.d.ts")), "index.d.ts missing");
    assert(fs.existsSync(path.join(distDir, "auth/index.d.ts")), "auth/index.d.ts missing");
    assert(fs.existsSync(path.join(distDir, "rbac/index.d.ts")), "rbac/index.d.ts missing");
    assert(fs.existsSync(path.join(distDir, "curriculum/index.d.ts")), "curriculum/index.d.ts missing");
    assert(fs.existsSync(path.join(distDir, "video/index.d.ts")), "video/index.d.ts missing");
    assert(fs.existsSync(path.join(distDir, "support/index.d.ts")), "support/index.d.ts missing");
    assert(fs.existsSync(path.join(distDir, "payments/index.d.ts")), "payments/index.d.ts missing");
    assert(fs.existsSync(path.join(distDir, "common/index.d.ts")), "common/index.d.ts missing");

    // Verify emitted declaration integrity for SSO contracts
    const authDts = fs.readFileSync(path.join(distDir, "auth/index.d.ts"), "utf-8");
    assert(authDts.includes("export interface SsoRedemptionResponse"), "SsoRedemptionResponse missing from auth/index.d.ts");
    assert(authDts.includes("currentAccount?: SsoAccountInfo"), "currentAccount missing from auth/index.d.ts");
    assert(authDts.includes("incomingAccount?: SsoAccountInfo"), "incomingAccount missing from auth/index.d.ts");
    assert(authDts.includes("export interface DesktopSsoDispatchRequest"), "DesktopSsoDispatchRequest missing from auth/index.d.ts");
    assert(authDts.includes("export interface DesktopSsoDispatchResponse"), "DesktopSsoDispatchResponse missing from auth/index.d.ts");
  });

  // GATE 8: SSO Contracts & Authoritative Runtime Parity
  console.log("\n--- GATE 8: SSO Contracts & Authoritative Runtime Parity ---");

  test("8.1 SsoRedemptionResponse accurately types all Phase 2.1 runtime outcomes without drift", () => {
    // 1. Direct verified session
    const directSuccess: Contracts.SsoRedemptionResponse = {
      success: true,
      destination: "/admin/support",
      mfaVerified: true,
    };
    assert.strictEqual(directSuccess.success, true);
    assert.strictEqual(directSuccess.mfaVerified, true);
    assert.strictEqual(directSuccess.destination, "/admin/support");

    // 2. Cross-account switch confirmation
    const crossAccountConflict: Contracts.SsoRedemptionResponse = {
      success: false,
      requiresConfirmation: true,
      currentAccount: {
        userId: "usr_active_student_123",
        email: "student@example.com",
        name: "Student Account",
        role: "STUDENT",
      },
      incomingAccount: {
        userId: "usr_desktop_staff_456",
        email: "staff@example.com",
        name: "Founder Account",
        role: "FOUNDER",
      },
      destination: "/admin/support",
      message: "An active session for a different account was detected in this browser. Please confirm switching accounts.",
    };
    assert.strictEqual(crossAccountConflict.success, false);
    assert.strictEqual(crossAccountConflict.requiresConfirmation, true);
    assert.strictEqual(crossAccountConflict.currentAccount?.userId, "usr_active_student_123");
    assert.strictEqual(crossAccountConflict.incomingAccount?.userId, "usr_desktop_staff_456");

    // 3. MFA challenge required
    const mfaChallenge: Contracts.SsoRedemptionResponse = {
      success: true,
      requiresMfa: true,
      mfaToken: "synthetic_mfa_challenge_token_jwt",
      methods: ["TOTP", "RECOVERY_CODE"],
      preferredMethod: "TOTP",
      maskedEmail: "s***@example.com",
      destination: "/admin/payments",
      message: "Two-factor authentication code is required.",
    };
    assert.strictEqual(mfaChallenge.success, true);
    assert.strictEqual(mfaChallenge.requiresMfa, true);
    assert.strictEqual(mfaChallenge.preferredMethod, "TOTP");

    // 4. Mandatory MFA setup
    const mfaSetup: Contracts.SsoRedemptionResponse = {
      success: true,
      requiresMfaSetup: true,
      setupToken: "synthetic_mfa_setup_token_jwt",
      redirectTo: "/auth/mfa/setup",
      destination: "/admin/access-matrix",
      message: "Two-factor authentication setup is mandatory for your staff account.",
    };
    assert.strictEqual(mfaSetup.success, true);
    assert.strictEqual(mfaSetup.requiresMfaSetup, true);
    assert.strictEqual(mfaSetup.redirectTo, "/auth/mfa/setup");

    // 5. Error response
    const errorResponse: Contracts.SsoRedemptionResponse = {
      success: false,
      error: "TICKET_ALREADY_USED",
      message: "SSO ticket could not be redeemed.",
    };
    assert.strictEqual(errorResponse.success, false);
    assert.strictEqual(errorResponse.error, "TICKET_ALREADY_USED");
  });

  test("8.2 SsoAccountInfo strictly enforces userId identifier matching Phase 2.1 API", () => {
    const account: Contracts.SsoAccountInfo = {
      userId: "usr_test_999",
      email: "test@domain.com",
      name: "Staff User",
      role: "SUPPORT",
    };
    assert.strictEqual(account.userId, "usr_test_999");
    assert("userId" in account, "SsoAccountInfo must have userId property");
  });

  test("8.3 DesktopSsoDispatch contracts match POST /api/desktop/auth/sso dispatch API", () => {
    const dispatchReq: Contracts.DesktopSsoDispatchRequest = {
      destination: "/admin/support",
    };
    assert.strictEqual(dispatchReq.destination, "/admin/support");

    const dispatchSuccess: Contracts.DesktopSsoDispatchResponse = {
      success: true,
      ssoPath: "/auth/sso/redeem#ticket=test_raw_ticket_hex",
      expiresInSeconds: 60,
      destination: "/admin/support",
    };
    assert.strictEqual(dispatchSuccess.success, true);
    assert(dispatchSuccess.ssoPath?.startsWith("/auth/sso/redeem#ticket="));
    assert.strictEqual(dispatchSuccess.expiresInSeconds, 60);

    const dispatchError: Contracts.DesktopSsoDispatchResponse = {
      success: false,
      error: "INSUFFICIENT_CAPABILITY",
      requiredCapability: "CAN_VIEW_PAYMENTS",
      message: "Staff member lacks permission to access destination (CAN_VIEW_PAYMENTS).",
    };
    assert.strictEqual(dispatchError.success, false);
    assert.strictEqual(dispatchError.error, "INSUFFICIENT_CAPABILITY");
  });

  console.log("\n================================================================================");
  console.log(`RESULTS: ${passedCount} PASSED / ${failedCount} FAILED`);
  console.log("================================================================================");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runBattery().catch((err) => {
  console.error("Fatal error running contracts battery:", err);
  process.exit(1);
});
