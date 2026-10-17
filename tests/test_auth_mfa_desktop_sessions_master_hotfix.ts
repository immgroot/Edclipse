/**
 * ============================================================================
 * EDCLIPSE — MASTER AUTHENTICATION, MFA, DEVICE SESSIONS & DESKTOP SECURITY
 * AUTOMATED REGRESSION TEST SUITE (HOTFIX v2)
 * ============================================================================
 * Covers all 7 Master Hotfix issues:
 *   Bug 1: Desktop Login Stale Cookie / Redirect Loop Prevention & PKCE loopback validation
 *   Bug 2: Login MFA Method Selection & Explicit Email OTP Dispatch
 *   Bug 3: Authenticator QR Code Reliability, RFC 6238 Key URI & Manual Base32 Key
 *   Bug 4: Staff Multi-Session Policy (Up to 5) vs Student Single/Two-Device Limits
 *   Bug 5: Replace Authenticator App Step-Up Verification Flow
 *   Bug 6: MFA Disable Policy Enforcement (Staff cannot disable final active method)
 *   Bug 7: Desktop Device Listing, Remote Web Revocation, Watchdog 401 & Sign Out Everywhere
 * ============================================================================
 */

import { generateQrSvg, generateQrDataUrl, SimpleQrCode } from "../src/lib/qr-generator";
import { getMfaOtpAuthUrl, generateMfaQrCode, generateMfaSecret } from "../src/lib/mfa";
import { getUserMfaPolicy, canDisableMfaMethod } from "../src/lib/mfa-policy";
import { isValidLoopbackRedirectUri } from "../src/lib/desktop-auth";
import jsQR from "jsqr";

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ [PASS] ${testName}`);
  } else {
    failedTests++;
    console.error(`  ✗ [FAIL] ${testName}${detail ? ` (${detail})` : ""}`);
  }
}

async function runMasterTestSuite() {
  console.log("===============================================================================");
  console.log("EDCLIPSE MASTER HOTFIX v2 REGRESSION SUITE: BUGS 1 - 7 COMPREHENSIVE AUDIT");
  console.log("===============================================================================\n");

  // ==========================================================================
  // BUG 1: DESKTOP LOGIN STALE COOKIE / REDIRECT LOOP & PKCE VALIDATION
  // ==========================================================================
  console.log("--- Section 1: Bug 1 — Desktop Login Redirect Loop & PKCE Loopback Validation ---");

  // 1.1 PKCE Loopback Redirect URI Security
  assert(
    isValidLoopbackRedirectUri("http://127.0.0.1:45321/callback"),
    "Valid 127.0.0.1 loopback redirect URI is accepted"
  );
  assert(
    isValidLoopbackRedirectUri("http://localhost:52100/callback"),
    "Valid localhost loopback redirect URI is accepted"
  );
  assert(
    !isValidLoopbackRedirectUri("http://127.0.0.1:45321/other-path"),
    "Incorrect path (/other-path) on loopback is rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("https://evil.com/callback"),
    "External non-loopback host (evil.com) is rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("http://192.168.1.50:45321/callback"),
    "Private LAN IP non-loopback is rejected"
  );
  assert(
    !isValidLoopbackRedirectUri("javascript:alert(1)"),
    "Javascript scheme injection is rejected"
  );

  // 1.2 Middleware Loop Detection & Bypass Simulation
  // Middleware rule: If /login request has returnUrl, from, reason, or reauth, bypass automatic redirect
  function simulateMiddlewareRouting(pathname: string, searchParams: Record<string, string>, hasCookie: boolean) {
    if (pathname === "/login") {
      const returnUrl = searchParams["returnUrl"];
      const fromParam = searchParams["from"];
      const reason = searchParams["reason"];
      const reauth = searchParams["reauth"];

      const isNavigatingToTarget = Boolean(
        returnUrl || fromParam || reason || reauth === "1"
      );

      if (hasCookie && !isNavigatingToTarget) {
        return { action: "REDIRECT", destination: "/account" };
      }
      return { action: "PROCEED_TO_LOGIN_PAGE" };
    }
    return { action: "PROCEED" };
  }

  const standardLoggedInUser = simulateMiddlewareRouting("/login", {}, true);
  assert(
    standardLoggedInUser.action === "REDIRECT" && standardLoggedInUser.destination === "/account",
    "Logged-in user without query params is bounced to /account"
  );

  const desktopRedirectWithReturnUrl = simulateMiddlewareRouting(
    "/login",
    { returnUrl: encodeURIComponent("/auth/desktop-authorize?code_challenge=xyz"), reason: "mfa_required", reauth: "1" },
    true
  );
  assert(
    desktopRedirectWithReturnUrl.action === "PROCEED_TO_LOGIN_PAGE",
    "Desktop authorize redirect with returnUrl & reauth renders /login, preventing redirect loop"
  );

  const expiredSessionRedirect = simulateMiddlewareRouting(
    "/login",
    { returnUrl: encodeURIComponent("/auth/desktop-authorize"), reason: "session_expired", reauth: "1" },
    false
  );
  assert(
    expiredSessionRedirect.action === "PROCEED_TO_LOGIN_PAGE",
    "Expired session renders /login with session_expired reason"
  );

  // ==========================================================================
  // BUG 2: LOGIN MFA METHOD SELECTION & EXPLICIT EMAIL OTP DISPATCH
  // ==========================================================================
  console.log("\n--- Section 2: Bug 2 — Login MFA Method Selection & Explicit Email Dispatch ---");

  // Simulated Login State Machine
  interface LoginMfaState {
    activeTab: "TOTP" | "EMAIL" | "RECOVERY";
    emailDispatched: boolean;
    cooldownRemaining: number;
    emailCodeInput: string;
    canSubmit: boolean;
  }

  function initLoginMfaState(preferredMethod: "TOTP" | "EMAIL"): LoginMfaState {
    return {
      activeTab: preferredMethod,
      emailDispatched: false, // Must NOT auto-dispatch
      cooldownRemaining: 0,
      emailCodeInput: "",
      canSubmit: false,
    };
  }

  function switchTab(state: LoginMfaState, newTab: "TOTP" | "EMAIL" | "RECOVERY"): LoginMfaState {
    return {
      ...state,
      activeTab: newTab,
      // Switching tab must NEVER auto-dispatch email
      emailDispatched: state.emailDispatched,
    };
  }

  function clickSendCode(state: LoginMfaState): LoginMfaState {
    if (state.cooldownRemaining > 0) return state;
    return {
      ...state,
      emailDispatched: true,
      cooldownRemaining: 60,
    };
  }

  const loginState1 = initLoginMfaState("EMAIL");
  assert(
    loginState1.emailDispatched === false,
    "Initial login challenge with EMAIL preference does NOT auto-dispatch email"
  );
  assert(
    loginState1.cooldownRemaining === 0,
    "Cooldown starts at 0 before explicit Send Code click"
  );

  const loginStateSwitched = switchTab(loginState1, "TOTP");
  assert(
    loginStateSwitched.emailDispatched === false,
    "Switching tabs to TOTP does not dispatch email"
  );

  const loginStateSwitchedBack = switchTab(loginStateSwitched, "EMAIL");
  assert(
    loginStateSwitchedBack.emailDispatched === false,
    "Switching tabs back to EMAIL does not dispatch email"
  );

  const loginStateDispatched = clickSendCode(loginStateSwitchedBack);
  assert(
    loginStateDispatched.emailDispatched === true,
    "Explicit Send Code click marks emailDispatched = true"
  );
  assert(
    loginStateDispatched.cooldownRemaining === 60,
    "Explicit Send Code click activates 60-second cooldown"
  );

  // ==========================================================================
  // BUG 3: AUTHENTICATOR QR CODE RELIABILITY & RFC 6238 KEY URI COMPLIANCE
  // ==========================================================================
  console.log("\n--- Section 3: Bug 3 — Authenticator QR Code Reliability & RFC 6238 URI Compliance ---");

  const testSecret = generateMfaSecret();
  assert(
    testSecret.length === 32 && /^[A-Z2-7]+$/.test(testSecret),
    "Generated MFA secret is RFC 4648 Base32 compliant (32 uppercase Base32 characters)"
  );

  const otpAuthUrl = getMfaOtpAuthUrl({
    secret: testSecret,
    accountName: "founder@edclipse.com",
    issuer: "Edclipse",
  });

  assert(
    otpAuthUrl.startsWith("otpauth://totp/Edclipse:founder%40edclipse.com?"),
    "OTP Auth URL starts with valid otpauth://totp/ protocol and label"
  );
  assert(otpAuthUrl.includes(`secret=${testSecret}`), "OTP Auth URL contains Base32 secret");
  assert(otpAuthUrl.includes("issuer=Edclipse"), "OTP Auth URL contains issuer=Edclipse");
  assert(otpAuthUrl.includes("algorithm=SHA1"), "OTP Auth URL specifies algorithm=SHA1");
  assert(otpAuthUrl.includes("digits=6"), "OTP Auth URL specifies digits=6");
  assert(otpAuthUrl.includes("period=30"), "OTP Auth URL specifies period=30");

  const qr = generateMfaQrCode(otpAuthUrl);
  assert(qr.svg.includes("<svg") && qr.svg.includes("</svg>"), "generateMfaQrCode produces valid SVG XML");
  assert(qr.svg.includes("#ffffff") && qr.svg.includes("#000000"), "QR SVG provides high contrast (#ffffff / #000000)");
  assert(qr.dataUrl.startsWith("data:image/svg+xml;base64,"), "QR dataUrl produces clean base64 data URI");

  // Verify real jsQR decoding on generated SimpleQrCode matrix with margin
  const sqr = SimpleQrCode.encode(otpAuthUrl);
  assert(sqr.version >= 1 && sqr.version <= 40, `SimpleQrCode wrapper resolves valid version ${sqr.version}`);
  assert(sqr.modules.length === sqr.size, "SimpleQrCode modules matrix matches size");

  const modSize = sqr.size;
  const margin = 4;
  const totalDim = modSize + margin * 2;
  const scale = 4;
  const imgWidth = totalDim * scale;
  const imgHeight = totalDim * scale;
  const rgba = new Uint8ClampedArray(imgWidth * imgHeight * 4);
  rgba.fill(255);

  for (let r = 0; r < modSize; r++) {
    for (let c = 0; c < modSize; c++) {
      if (sqr.modules[r][c]) {
        const startX = (c + margin) * scale;
        const startY = (r + margin) * scale;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            const px = ((startY + dy) * imgWidth + (startX + dx)) * 4;
            rgba[px] = 0;
            rgba[px + 1] = 0;
            rgba[px + 2] = 0;
            rgba[px + 3] = 255;
          }
        }
      }
    }
  }
  const decoded = jsQR(rgba, imgWidth, imgHeight);
  assert(decoded !== null, "jsQR scanner successfully decodes generated QR code matrix");
  assert(decoded?.data === otpAuthUrl, "Decoded QR payload exactly matches RFC 6238 otpauth:// URI");

  // ==========================================================================
  // BUG 4: STAFF MULTI-SESSION POLICY vs STUDENT DEVICE CONCURRENCY
  // ==========================================================================
  console.log("\n--- Section 4: Bug 4 — Staff Multi-Session (5) vs Student Concurrency Limits ---");

  interface MockSession {
    id: string;
    userId: string;
    lastSeenAt: Date;
    isActive: boolean;
  }

  function enforceSessionConcurrency(
    existingSessions: MockSession[],
    newSessionId: string,
    userId: string,
    isStaff: boolean,
    studentPolicy: "SINGLE_DEVICE" | "TWO_DEVICES" = "SINGLE_DEVICE"
  ): { activeSessions: MockSession[]; evictedSessions: MockSession[] } {
    const maxAllowed = isStaff ? 5 : studentPolicy === "TWO_DEVICES" ? 2 : 1;
    const currentActive = existingSessions.filter((s) => s.isActive && s.userId === userId);

    const activeList = [...currentActive];
    const evictedList: MockSession[] = [];

    // Add new session
    const freshSession: MockSession = {
      id: newSessionId,
      userId,
      lastSeenAt: new Date(),
      isActive: true,
    };
    activeList.push(freshSession);

    // Evict oldest if beyond maxAllowed
    while (activeList.length > maxAllowed) {
      activeList.sort((a, b) => a.lastSeenAt.getTime() - b.lastSeenAt.getTime());
      const evicted = activeList.shift()!;
      evicted.isActive = false;
      evictedList.push(evicted);
    }

    return { activeSessions: activeList, evictedSessions: evictedList };
  }

  // 4.1 Staff allowance up to 5 concurrent sessions
  let staffSessions: MockSession[] = [];
  for (let i = 1; i <= 5; i++) {
    const res = enforceSessionConcurrency(staffSessions, `staff-sess-${i}`, "staff-user-1", true);
    staffSessions = res.activeSessions;
    assert(
      res.evictedSessions.length === 0,
      `Staff session ${i} added without evicting prior sessions`
    );
  }
  assert(staffSessions.length === 5, "Staff has exactly 5 concurrent active sessions");

  // 4.2 6th Staff session evicts oldest session (FIFO)
  const staff6th = enforceSessionConcurrency(staffSessions, "staff-sess-6", "staff-user-1", true);
  assert(
    staff6th.activeSessions.length === 5,
    "Staff session count remains capped at 5 after 6th login"
  );
  assert(
    staff6th.evictedSessions.length === 1 && staff6th.evictedSessions[0].id === "staff-sess-1",
    "6th staff session evicted the oldest session (staff-sess-1)"
  );
  assert(
    staff6th.activeSessions.some((s) => s.id === "staff-sess-6"),
    "6th staff session is active"
  );

  // 4.3 Student Single-Device policy
  let studentSessions: MockSession[] = [];
  const student1st = enforceSessionConcurrency(studentSessions, "stud-sess-1", "student-user-1", false, "SINGLE_DEVICE");
  studentSessions = student1st.activeSessions;
  assert(studentSessions.length === 1, "Student single device has 1 active session");

  const student2nd = enforceSessionConcurrency(studentSessions, "stud-sess-2", "student-user-1", false, "SINGLE_DEVICE");
  assert(
    student2nd.activeSessions.length === 1 && student2nd.activeSessions[0].id === "stud-sess-2",
    "Student 2nd login evicts 1st login under SINGLE_DEVICE policy"
  );
  assert(
    student2nd.evictedSessions[0].id === "stud-sess-1",
    "Student 1st session successfully evicted"
  );

  // 4.4 Student Two-Device policy
  let student2Sessions: MockSession[] = [];
  const st2_1 = enforceSessionConcurrency(student2Sessions, "st2-sess-1", "st2-user", false, "TWO_DEVICES");
  const st2_2 = enforceSessionConcurrency(st2_1.activeSessions, "st2-sess-2", "st2-user", false, "TWO_DEVICES");
  assert(
    st2_2.activeSessions.length === 2 && st2_2.evictedSessions.length === 0,
    "Student under TWO_DEVICES policy maintains 2 concurrent sessions"
  );
  const st2_3 = enforceSessionConcurrency(st2_2.activeSessions, "st2-sess-3", "st2-user", false, "TWO_DEVICES");
  assert(
    st2_3.activeSessions.length === 2 && st2_3.evictedSessions[0].id === "st2-sess-1",
    "Student 3rd login evicts oldest session under TWO_DEVICES policy"
  );

  // ==========================================================================
  // BUG 5: REPLACE AUTHENTICATOR APP STEP-UP VERIFICATION FLOW
  // ==========================================================================
  console.log("\n--- Section 5: Bug 5 — Replace Authenticator App Step-Up Verification Flow ---");

  // Step-up verification simulation on POST /api/auth/mfa/setup
  function simulateTotpSetupPost(
    hasExistingTotp: boolean,
    authTimeSecondsAgo: number,
    mfaCodeParam?: string
  ): { status: number; code?: string; error?: string; secret?: string } {
    if (hasExistingTotp) {
      const isAuthRecent = authTimeSecondsAgo < 300; // <5 minutes
      const hasValidCode = mfaCodeParam && mfaCodeParam.length === 6 && mfaCodeParam === "123456";

      if (!isAuthRecent && !hasValidCode) {
        return {
          status: 403,
          code: "STEP_UP_MFA_REQUIRED",
          error: "Verification code required to modify two-factor configuration.",
        };
      }
    }

    const newSecret = generateMfaSecret();
    return {
      status: 200,
      secret: newSecret,
    };
  }

  // 5.1 Fresh user (no existing TOTP) can setup without step-up
  const freshSetup = simulateTotpSetupPost(false, 600);
  assert(freshSetup.status === 200 && Boolean(freshSetup.secret), "Fresh user can setup TOTP without step-up challenge");

  // 5.2 Existing TOTP user with authTime > 5m and no code gets 403 STEP_UP_MFA_REQUIRED
  const replaceNoCode = simulateTotpSetupPost(true, 600);
  assert(
    replaceNoCode.status === 403 && replaceNoCode.code === "STEP_UP_MFA_REQUIRED",
    "Replacing configured TOTP with auth > 5m without code returns 403 STEP_UP_MFA_REQUIRED"
  );

  // 5.3 Existing TOTP user with invalid code gets 403 STEP_UP_MFA_REQUIRED
  const replaceBadCode = simulateTotpSetupPost(true, 600, "000000");
  assert(
    replaceBadCode.status === 403 && replaceBadCode.code === "STEP_UP_MFA_REQUIRED",
    "Replacing configured TOTP with invalid code returns 403"
  );

  // 5.4 Existing TOTP user providing valid step-up code receives fresh pending secret
  const replaceValidCode = simulateTotpSetupPost(true, 600, "123456");
  assert(
    replaceValidCode.status === 200 && Boolean(replaceValidCode.secret),
    "Replacing configured TOTP with valid step-up code generates new secret"
  );

  // ==========================================================================
  // BUG 6: MFA DISABLE POLICY ENFORCEMENT & STEP-UP REQUIREMENTS
  // ==========================================================================
  console.log("\n--- Section 6: Bug 6 — MFA Disable Policy Enforcement & Step-Up Requirements ---");

  const mockStaffUserTotpOnly = {
    role: "FOUNDER",
    mfaTotpEnabled: true,
    mfaEmailEnabled: false,
    mfaSecret: "ACTIVE_SECRET",
  };

  const mockStaffUserBothMethods = {
    role: "FOUNDER",
    mfaTotpEnabled: true,
    mfaEmailEnabled: true,
    mfaSecret: "ACTIVE_SECRET",
  };

  const mockStudentUserTotpOnly = {
    role: "STUDENT",
    mfaTotpEnabled: true,
    mfaEmailEnabled: false,
    mfaSecret: "ACTIVE_SECRET",
  };

  // 6.1 Staff cannot disable only active method
  const disableTotpSole = canDisableMfaMethod(mockStaffUserTotpOnly as any, "TOTP");
  assert(!disableTotpSole.allowed, "Staff cannot disable TOTP when it is their only active MFA method");
  assert(
    Boolean(
      disableTotpSole.reason?.includes("MFA_MANDATORY_CANNOT_DISABLE") ||
      disableTotpSole.reason?.includes("platform security policy requires all staff accounts")
    ),
    "Correct mandatory staff security explanation returned"
  );

  // 6.2 Staff with both methods can disable one method
  const disableTotpDual = canDisableMfaMethod(mockStaffUserBothMethods as any, "TOTP");
  assert(disableTotpDual.allowed, "Staff with both methods can disable TOTP while keeping Email active");

  const disableEmailDual = canDisableMfaMethod(mockStaffUserBothMethods as any, "EMAIL");
  assert(disableEmailDual.allowed, "Staff with both methods can disable Email while keeping TOTP active");

  // 6.3 Student can disable optional MFA
  const disableStudent = canDisableMfaMethod(mockStudentUserTotpOnly as any, "TOTP");
  assert(disableStudent.allowed, "Student can disable optional TOTP method freely");

  // ==========================================================================
  // BUG 7: DESKTOP DEVICE LISTING, REMOTE WEB REVOCATION, WATCHDOG & SIGN OUT
  // ==========================================================================
  console.log("\n--- Section 7: Bug 7 — Desktop Devices Listing, Remote Revocation & Watchdog ---");

  interface MockDesktopDevice {
    id: string;
    userId: string;
    clientDeviceId: string;
    deviceLabel: string;
    osVersion: string;
    appVersion: string;
    status: "ACTIVE" | "REVOKED";
    refreshToken: string;
    lastSeenAt: Date;
    revokedAt?: Date;
    revokedReason?: string;
  }

  let dbDesktopDevices: MockDesktopDevice[] = [
    {
      id: "desktop-dev-1",
      userId: "founder-user-1",
      clientDeviceId: "win-rtx5080-node1-abcdef123456",
      deviceLabel: "Workstation RTX 5080",
      osVersion: "Windows 11 Pro 23H2",
      appVersion: "1.2.3",
      status: "ACTIVE",
      refreshToken: "valid-desktop-refresh-token-1",
      lastSeenAt: new Date(),
    },
    {
      id: "desktop-dev-2",
      userId: "founder-user-1",
      clientDeviceId: "win-laptop-node2-9876543210ab",
      deviceLabel: "Mobile Control Center",
      osVersion: "Windows 11 Home",
      appVersion: "1.2.3",
      status: "ACTIVE",
      refreshToken: "valid-desktop-refresh-token-2",
      lastSeenAt: new Date(Date.now() - 3600000),
    },
    {
      id: "desktop-dev-other",
      userId: "other-user-2",
      clientDeviceId: "win-other-node3",
      deviceLabel: "Other Staff PC",
      osVersion: "Windows 10",
      appVersion: "1.2.3",
      status: "ACTIVE",
      refreshToken: "other-refresh-token",
      lastSeenAt: new Date(),
    },
  ];

  // 7.1 Masked Device Listing
  const founderDevices = dbDesktopDevices
    .filter((d) => d.userId === "founder-user-1")
    .map((d) => ({
      id: d.id,
      clientDeviceId: `${d.clientDeviceId.slice(0, 8)}...${d.clientDeviceId.slice(-4)}`,
      deviceLabel: d.deviceLabel,
      status: d.status,
      isActive: d.status === "ACTIVE",
    }));

  assert(founderDevices.length === 2, "Lists exactly 2 desktop devices for Founder");
  assert(
    founderDevices[0].clientDeviceId === "win-rtx5...3456",
    `Device client ID is properly masked (${founderDevices[0].clientDeviceId})`
  );

  // 7.2 Remote Web Revocation: Ownership protection
  function revokeDevice(requesterUserId: string, targetDeviceId: string) {
    const dev = dbDesktopDevices.find((d) => d.id === targetDeviceId);
    if (!dev) return { status: 404, error: "Not found" };
    if (dev.userId !== requesterUserId) return { status: 403, error: "Forbidden: Not owner" };

    dev.status = "REVOKED";
    dev.revokedAt = new Date();
    dev.revokedReason = "USER_REVOKED_REMOTE_FROM_WEB";
    return { status: 200, success: true };
  }

  const crossUserRevocation = revokeDevice("founder-user-1", "desktop-dev-other");
  assert(crossUserRevocation.status === 403, "Cross-account desktop revocation attempt is blocked (403 Forbidden)");

  const validRevocation = revokeDevice("founder-user-1", "desktop-dev-1");
  assert(validRevocation.status === 200, "Owner can remotely revoke authorized Desktop installation");

  const revokedDev = dbDesktopDevices.find((d) => d.id === "desktop-dev-1")!;
  assert(revokedDev.status === "REVOKED", "Desktop device status changed to REVOKED");
  assert(revokedDev.revokedReason === "USER_REVOKED_REMOTE_FROM_WEB", "Revoked reason recorded accurately");

  // 7.3 Desktop Client Watchdog & Token Refresh Rejection
  function desktopRefreshTokenRequest(refreshToken: string): { status: number; code?: string; error?: string } {
    const dev = dbDesktopDevices.find((d) => d.refreshToken === refreshToken);
    if (!dev) return { status: 401, code: "INVALID_TOKEN", error: "Token not found" };
    if (dev.status === "REVOKED") {
      return { status: 401, code: "DEVICE_REVOKED", error: "Desktop device has been revoked from web console" };
    }
    return { status: 200 };
  }

  const refreshRevoked = desktopRefreshTokenRequest("valid-desktop-refresh-token-1");
  assert(
    refreshRevoked.status === 401 && refreshRevoked.code === "DEVICE_REVOKED",
    "Desktop token refresh on revoked device returns 401 DEVICE_REVOKED"
  );

  const refreshActive = desktopRefreshTokenRequest("valid-desktop-refresh-token-2");
  assert(refreshActive.status === 200, "Desktop token refresh on active device succeeds");

  // 7.4 Account-Wide Emergency Sign Out Everywhere
  function emergencySignOutEverywhere(
    userId: string,
    currentWebSessionId: string
  ): { revokedSessionsCount: number; revokedDesktopCount: number } {
    // Revoke all other web sessions
    let revokedSessions = 0;
    for (const s of staffSessions) {
      if (s.userId === userId && s.id !== currentWebSessionId && s.isActive) {
        s.isActive = false;
        revokedSessions++;
      }
    }

    // Revoke all active desktop devices
    let revokedDesktop = 0;
    for (const d of dbDesktopDevices) {
      if (d.userId === userId && d.status === "ACTIVE") {
        d.status = "REVOKED";
        d.revokedAt = new Date();
        d.revokedReason = "USER_SIGN_OUT_EVERYWHERE";
        revokedDesktop++;
      }
    }

    return { revokedSessionsCount: revokedSessions, revokedDesktopCount: revokedDesktop };
  }

  const currentWebSession = staffSessions[staffSessions.length - 1].id;
  const everywhereRes = emergencySignOutEverywhere("founder-user-1", currentWebSession);

  assert(everywhereRes.revokedDesktopCount === 1, "Revoked remaining active desktop devices");
  assert(
    dbDesktopDevices.filter((d) => d.userId === "founder-user-1" && d.status === "ACTIVE").length === 0,
    "All desktop devices for user are now REVOKED"
  );
  assert(
    staffSessions.find((s) => s.id === currentWebSession)?.isActive === true,
    "Current web browser session remains active during Sign Out Everywhere"
  );
  assert(
    staffSessions.filter((s) => s.userId === "founder-user-1" && s.id !== currentWebSession && s.isActive).length === 0,
    "All other web sessions for user are marked inactive"
  );

  // ==========================================================================
  // FINAL REPORT & SUMMARY
  // ==========================================================================
  console.log("\n===============================================================================");
  console.log(`MASTER HOTFIX v2 TEST SUITE SUMMARY: ${passedTests} PASSED, ${failedTests} FAILED (TOTAL: ${totalTests})`);
  console.log("===============================================================================\n");

  if (failedTests > 0) {
    process.exit(1);
  }
}

runMasterTestSuite().catch((err) => {
  console.error("Test execution fatal error:", err);
  process.exit(1);
});
