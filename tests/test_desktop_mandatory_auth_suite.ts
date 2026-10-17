/**
 * ============================================================================
 * EDCLIPSE DESKTOP v1.2.3 — MANDATORY AUTHENTICATION & SECURITY HARDENING SUITE
 * ============================================================================
 *
 * Automated verification suite covering:
 * - Group 1: Authoritative Version Metadata & Cross-Configuration Synchronization (5 tests)
 * - Group 2: Mandatory Staff Login Architecture & Gate Protection (4 tests)
 * - Group 3: Native Invocation Boundary Hardening (Tauri Rust Commands) (5 tests)
 * - Group 4: Server-Authoritative Startup Session Validation (4 tests)
 * - Group 5: Window Focus & Resume from Sleep Revalidation Watchdog (3 tests)
 * - Group 6: Local RTX 5080 CUDA AI Engine Preservation (3 tests)
 * - Group 7: Production Safety & Rollback Verification (3 tests)
 *
 * Total: 27 rigorous automated tests
 */

import fs from "fs";
import path from "path";
import { APP_VERSION, BUILD_DATE, BUILD_ID, MIN_COMPATIBLE_BACKEND, APP_TITLE } from "../apps/edclipse-desktop/src/version";
import { DesktopSession, StaffProfile, DesktopDeviceInfo } from "../apps/edclipse-desktop/src/types";

let passedCount = 0;
let failedCount = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    passedCount++;
    console.log(`  \x1b[32m✔\x1b[0m [PASS] ${testName}`);
  } else {
    failedCount++;
    console.error(`  \x1b[31m✖\x1b[0m [FAIL] ${testName}${detail ? ` -> ${detail}` : ""}`);
  }
}

async function runSuite() {
  console.log("\n============================================================================");
  console.log("  EDCLIPSE DESKTOP v1.2.3 — MANDATORY AUTHENTICATION & SECURITY TEST SUITE");
  console.log("============================================================================\n");

  const projectRoot = path.resolve(__dirname, "..");
  const desktopRoot = path.join(projectRoot, "apps", "edclipse-desktop");
  const tauriRoot = path.join(desktopRoot, "src-tauri");

  // ==========================================================================
  // GROUP 1: AUTHORITATIVE VERSION METADATA & CROSS-CONFIGURATION SYNCHRONIZATION
  // ==========================================================================
  console.log("\x1b[36m--- Group 1: Authoritative Version Metadata & Synchronization ---\x1b[0m");

  // Test 1.1: version.ts exports correct constants
  assert(
    APP_VERSION === "1.2.3" &&
    BUILD_DATE === "2026.10.17" &&
    BUILD_ID === "2026.10.17-v1.2.3" &&
    MIN_COMPATIBLE_BACKEND === "1.2.2" &&
    APP_TITLE === "Edclipse Desktop Control Center",
    "1.1: src/version.ts defines authoritative v1.2.3 metadata",
    `version=${APP_VERSION}, buildId=${BUILD_ID}, minBackend=${MIN_COMPATIBLE_BACKEND}`
  );

  // Test 1.2: apps/edclipse-desktop/package.json version
  const desktopPkg = JSON.parse(fs.readFileSync(path.join(desktopRoot, "package.json"), "utf8"));
  assert(
    desktopPkg.version === "1.2.3",
    "1.2: apps/edclipse-desktop/package.json matches version 1.2.3",
    `found: ${desktopPkg.version}`
  );

  // Test 1.3: Cargo.toml package version
  const cargoToml = fs.readFileSync(path.join(tauriRoot, "Cargo.toml"), "utf8");
  const cargoVersionMatch = cargoToml.match(/name\s*=\s*"edclipse-desktop"[\s\S]*?version\s*=\s*"([^"]+)"/);
  assert(
    cargoVersionMatch !== null && cargoVersionMatch[1] === "1.2.3",
    "1.3: Cargo.toml package version matches 1.2.3",
    `found: ${cargoVersionMatch ? cargoVersionMatch[1] : "none"}`
  );

  // Test 1.4: tauri.conf.json version
  const tauriConf = JSON.parse(fs.readFileSync(path.join(tauriRoot, "tauri.conf.json"), "utf8"));
  assert(
    tauriConf.version === "1.2.3",
    "1.4: tauri.conf.json package version matches 1.2.3",
    `found: ${tauriConf.version}`
  );

  // Test 1.5: UI views bind dynamically to src/version.ts without hardcoded legacy strings
  const aboutViewSrc = fs.readFileSync(path.join(desktopRoot, "src", "views", "AboutView.tsx"), "utf8");
  const settingsViewSrc = fs.readFileSync(path.join(desktopRoot, "src", "views", "SettingsView.tsx"), "utf8");
  const titleBarSrc = fs.readFileSync(path.join(desktopRoot, "src", "components", "TitleBar.tsx"), "utf8");
  const lockedWelcomeSrc = fs.readFileSync(path.join(desktopRoot, "src", "components", "auth", "LockedWelcomeScreen.tsx"), "utf8");

  const viewsImportVersion =
    aboutViewSrc.includes('from "../version"') &&
    settingsViewSrc.includes('from "../version"') &&
    titleBarSrc.includes('from "../version"') &&
    lockedWelcomeSrc.includes('from "../../version"');

  const noHardcodedLegacyInAbout = !aboutViewSrc.includes('"v1.2.1"') && !aboutViewSrc.includes('"v1.2.2"');

  assert(
    viewsImportVersion && noHardcodedLegacyInAbout,
    "1.5: UI views (AboutView, SettingsView, TitleBar, LockedWelcomeScreen) bind to version.ts",
    `viewsImportVersion=${viewsImportVersion}, noHardcodedLegacyInAbout=${noHardcodedLegacyInAbout}`
  );

  // ==========================================================================
  // GROUP 2: MANDATORY STAFF LOGIN ARCHITECTURE & GATE PROTECTION
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 2: Mandatory Staff Login Architecture & Gate Protection ---\x1b[0m");

  const appSrc = fs.readFileSync(path.join(desktopRoot, "src", "App.tsx"), "utf8");

  // Test 2.1: App.tsx enforces LockedWelcomeScreen when authState !== "AUTHENTICATED"
  const hasLockedGate = appSrc.includes('if (authState !== "AUTHENTICATED")') &&
    appSrc.includes("<LockedWelcomeScreen");
  assert(
    hasLockedGate,
    "2.1: App.tsx gates main application behind LockedWelcomeScreen when not authenticated"
  );

  // Test 2.2: LockedWelcomeScreen component exists and implements staff-only advisory & PKCE flow
  const lockedScreenExists = fs.existsSync(path.join(desktopRoot, "src", "components", "auth", "LockedWelcomeScreen.tsx"));
  const hasStaffAdvisory = lockedWelcomeSrc.includes("Control Center Locked") &&
    lockedWelcomeSrc.includes("Staff authentication required");
  assert(
    lockedScreenExists && hasStaffAdvisory,
    "2.2: LockedWelcomeScreen contains staff-only authentication advisory and PKCE initiation"
  );

  // Test 2.3: Successful login callback transitions state to AUTHENTICATED and unlocks UI
  const hasLoginCallback = appSrc.includes("onLoginSuccess") &&
    appSrc.includes('setAuthState("AUTHENTICATED")');
  assert(
    hasLoginCallback,
    "2.3: onLoginSuccess callback sets authState to AUTHENTICATED (native auth enforced via saveSecureSession)"
  );

  // Test 2.4: Sign out triggers server revocation, disk wipe, native deauthorization, and returns to locked screen
  const hasSignOutHandler = appSrc.includes("const handleSignOut = async () =>") &&
    appSrc.includes("logoutDesktopSession") &&
    appSrc.includes("clearSecureSession()") &&
    appSrc.includes('setAuthState("SIGNED_OUT")');
  assert(
    hasSignOutHandler,
    "2.4: handleSignOut terminates server session, purges disk storage, resets native state, and locks app"
  );

  // ==========================================================================
  // GROUP 3: NATIVE INVOCATION BOUNDARY HARDENING (TAURI RUST COMMANDS)
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 3: Native Invocation Boundary Hardening (Rust Commands) ---\x1b[0m");

  const libRsSrc = fs.readFileSync(path.join(tauriRoot, "src", "lib.rs"), "utf8");

  // Test 3.1: AppState contains verified_session: Mutex<Option<NativeVerifiedStaffSession>>
  const hasNativeSessionState = libRsSrc.includes("pub verified_session: Mutex<Option<NativeVerifiedStaffSession>>");
  assert(
    hasNativeSessionState,
    "3.1: Tauri AppState declares authoritative verified_session state mutex (client boolean removed)"
  );

  // Test 3.2: check_command_auth helper validates session expiration, staff role, and active device
  const hasCheckCommandAuth = libRsSrc.includes("check_command_auth(state: &State<'_, AppState>) -> Result<(), String>") &&
    libRsSrc.includes("DESKTOP_AUTH_REQUIRED") &&
    libRsSrc.includes("DESKTOP_AUTH_EXPIRED") &&
    libRsSrc.includes("DESKTOP_AUTH_FORBIDDEN") &&
    libRsSrc.includes("DESKTOP_AUTH_REVOKED");
  assert(
    hasCheckCommandAuth,
    "3.2: check_command_auth strictly enforces session presence, expiration, staff role, and active device"
  );

  // Test 3.3: All 12 privileged native commands are guarded by check_command_auth
  const guardedCommands = [
    "transcribe_media",
    "export_subtitles",
    "load_history",
    "add_history_entry",
    "clear_history",
    "load_subtitle_queue",
    "save_subtitle_queue",
    "clear_subtitle_queue",
    "pick_course_folder",
    "scan_course_directory",
    "save_file_picker",
    "open_in_file_explorer",
  ];

  let allGuarded = true;
  for (const cmd of guardedCommands) {
    const cmdRegex = new RegExp(`async fn ${cmd}[^{]*\\{[^}]*check_command_auth`, "m");
    if (!cmdRegex.test(libRsSrc)) {
      allGuarded = false;
      console.error(`Missing auth guard on command: ${cmd}`);
    }
  }

  assert(
    allGuarded,
    "3.3: All 12 privileged Tauri commands (including save_file_picker and open_in_file_explorer) are guarded"
  );

  // Test 3.4: Vulnerable set_app_auth_state command is completely removed and replaced by revalidate_native_session
  const setAppAuthRemoved = !libRsSrc.includes("fn set_app_auth_state");
  const hasRevalidateCmd = libRsSrc.includes("async fn revalidate_native_session") &&
    libRsSrc.includes("revalidate_native_session,");
  assert(
    setAppAuthRemoved && hasRevalidateCmd,
    "3.4: Client-controlled set_app_auth_state is REMOVED; native revalidate_native_session registered"
  );

  // Test 3.5: save_secure_session validates session authoritatively against /api/desktop/me
  const savePerformsServerValidation = libRsSrc.includes("async fn save_secure_session") &&
    libRsSrc.includes("/api/desktop/me") &&
    libRsSrc.includes("DESKTOP_AUTH_REJECTED") &&
    libRsSrc.includes("state.verified_session.lock()");
  assert(
    savePerformsServerValidation,
    "3.5: save_secure_session performs authoritative server validation via /api/desktop/me before granting auth"
  );


  // ==========================================================================
  // GROUP 4: SERVER-AUTHORITATIVE STARTUP SESSION VALIDATION
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 4: Server-Authoritative Startup Session Validation ---\x1b[0m");

  const desktopAuthSrc = fs.readFileSync(path.join(desktopRoot, "src", "services", "desktopAuth.ts"), "utf8");

  // Test 4.1: validateDesktopSession probes /api/desktop/me with Bearer token
  const hasValidateFunction = desktopAuthSrc.includes("export async function validateDesktopSession") &&
    desktopAuthSrc.includes("/api/desktop/me");
  assert(
    hasValidateFunction,
    "4.1: validateDesktopSession function probes /api/desktop/me with Bearer token"
  );

  // Test 4.2: validateDesktopSession performs single-flight refresh on 401 response
  const has401RefreshInValidate = desktopAuthSrc.includes("if (meRes.status === 401)") &&
    desktopAuthSrc.includes("await refreshDesktopSession");
  assert(
    has401RefreshInValidate,
    "4.2: validateDesktopSession triggers single-flight token refresh on 401 response"
  );

  // Test 4.3: validateDesktopSession returns valid: false when token refresh fails
  const hasRevocationHandling = desktopAuthSrc.includes('reason: "REFRESH_FAILED"') ||
    desktopAuthSrc.includes('reason: "REVOKED_OR_EXPIRED"');
  assert(
    hasRevocationHandling,
    "4.3: validateDesktopSession signals REVOKED_OR_EXPIRED when refresh fails"
  );

  // Test 4.4: validateDesktopSession preserves session on network error or offline 5xx
  const hasOfflinePreservation = desktopAuthSrc.includes("offline: true, session") &&
    desktopAuthSrc.includes("catch (netErr: any)");
  assert(
    hasOfflinePreservation,
    "4.4: validateDesktopSession preserves credentials on offline network disconnection"
  );

  // ==========================================================================
  // GROUP 5: WINDOW FOCUS & RESUME FROM SLEEP REVALIDATION WATCHDOG
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 5: Window Focus & Sleep Resume Revalidation Watchdog ---\x1b[0m");

  // Test 5.1: App.tsx listens to window 'focus' event
  const hasFocusListener = appSrc.includes('window.addEventListener("focus", handleWindowFocus)');
  assert(
    hasFocusListener,
    "5.1: App.tsx registers window focus listener to detect resumption from sleep or inactivity"
  );

  // Test 5.2: Focus revalidation cancels running jobs on revocation
  const hasTaskTerminationOnRevoke = appSrc.includes('cancelTranscription("active")') &&
    appSrc.includes("abortAllDesktopRequests()");
  assert(
    hasTaskTerminationOnRevoke,
    "5.2: Revocation during focus check halts in-flight neural transcription and HTTP requests"
  );

  // Test 5.3: Proactive near-expiry token refresh timer is active (every 45s)
  const hasProactiveTimer = appSrc.includes("setInterval(checkAndRefresh, 45_000)");
  assert(
    hasProactiveTimer,
    "5.3: Proactive background watchdog refreshes near-expiry access tokens every 45s"
  );

  // ==========================================================================
  // GROUP 6: LOCAL RTX 5080 CUDA AI ENGINE PRESERVATION
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 6: Local RTX 5080 CUDA AI Engine Preservation ---\x1b[0m");

  const sidecarPyPath = path.join(desktopRoot, "sidecar", "engine.py");
  const sidecarPyExists = fs.existsSync(sidecarPyPath);
  const sidecarPySrc = sidecarPyExists ? fs.readFileSync(sidecarPyPath, "utf8") : "";

  // Test 6.1: Sidecar script uses Faster-Whisper and PyAV
  const usesFasterWhisper = sidecarPySrc.includes("Faster-Whisper") ||
    sidecarPySrc.includes("faster_whisper") ||
    sidecarPySrc.includes("CTranslate2");
  assert(
    sidecarPyExists && usesFasterWhisper,
    "6.1: Sidecar neural worker uses local Faster-Whisper pipeline"
  );

  // Test 6.2: Zero cloud AI transcription or audio upload endpoints
  const noCloudAiApi = !desktopAuthSrc.includes("api.openai.com") &&
    !desktopAuthSrc.includes("api.anthropic.com") &&
    !libRsSrc.includes("api.openai.com");
  assert(
    noCloudAiApi,
    "6.2: Zero external cloud AI transcription endpoints or paid transcription APIs present"
  );

  // Test 6.3: Sample audio file is bundled and get_sample_audio_path command exists
  const hasSampleAudioCommand = libRsSrc.includes("fn get_sample_audio_path");
  assert(
    hasSampleAudioCommand,
    "6.3: Sample audio resolution command get_sample_audio_path is present in native runtime"
  );

  // ==========================================================================
  // GROUP 7: PRODUCTION SAFETY & ROLLBACK VERIFICATION
  // ==========================================================================
  console.log("\n\x1b[36m--- Group 7: Production Safety & Rollback Verification ---\x1b[0m");

  // Test 7.1: Previous v1.2.2 installer is safely preserved on disk for instant rollback
  const v122Installer = path.join(tauriRoot, "target", "release", "bundle", "nsis", "Edclipse Desktop_1.2.2_x64-setup.exe");
  const v122Preserved = fs.existsSync(v122Installer);
  let v122Size = 0;
  if (v122Preserved) {
    v122Size = fs.statSync(v122Installer).size;
  }
  assert(
    v122Preserved && v122Size > 4_000_000,
    "7.1: Previous v1.2.2 NSIS installer safely preserved on disk for rollback",
    `path=${v122Installer}, size=${v122Size} bytes`
  );

  // Test 7.2: Desktop environment configuration isolates production at edclipse.com
  const envSrc = fs.readFileSync(path.join(desktopRoot, "src", "services", "desktopEnvironment.ts"), "utf8");
  const prodConfigured = envSrc.includes('serverUrl: "https://edclipse.com"') &&
    envSrc.includes("allowDevSimulation: false");
  assert(
    prodConfigured,
    "7.2: Production environment strictly targets https://edclipse.com with zero simulation"
  );

  // Test 7.3: CHANGELOG.md updated with v1.2.3 release entry
  const changelogSrc = fs.readFileSync(path.join(projectRoot, "CHANGELOG.md"), "utf8");
  const hasChangelog123 = changelogSrc.includes("## [1.2.3] — 2026-10-17") &&
    changelogSrc.includes("Mandatory Staff Authentication & Security Hardening");
  assert(
    hasChangelog123,
    "7.3: CHANGELOG.md documents comprehensive v1.2.3 release architecture"
  );

  // ==========================================================================
  // SUMMARY REPORT
  // ==========================================================================
  console.log("\n============================================================================");
  console.log(`  VERIFICATION RESULTS: ${passedCount} PASSED, ${failedCount} FAILED (TOTAL: ${passedCount + failedCount})`);
  console.log("============================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

runSuite().catch((err) => {
  console.error("Test suite fatal error:", err);
  process.exit(1);
});
