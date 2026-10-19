/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — CLIENT AUTHENTICATION & DEVICE TRUST SERVICE
 * ============================================================================
 *
 * Implements client-side RFC 7636 PKCE derivation, ephemeral loopback listening,
 * token exchange, secure session caching, and authenticated API dispatch.
 */

import {
  DesktopSession,
  LoopbackCallbackResult,
  StaffProfile,
  DesktopDeviceInfo,
} from "../types";
import { isTauriEnvironment } from "./tauri";
import { APP_VERSION } from "../version";
import {
  getServerUrl,
  getCurrentEnvironment,
} from "./desktopEnvironment";
import { desktopFetch, abortAllDesktopRequests } from "./desktopHttp";

export const DEFAULT_SERVER_URL = "http://localhost:3000"; // fallback constant for legacy consumers
export const getActiveServerUrl = (): string => getServerUrl();

// Fallback Mock Staff for Browser Dev & Headless UI Testing
export const MOCK_STAFF_PROFILE: StaffProfile = {
  id: "usr_lead_admin",
  name: "Dr. Alex Vance",
  email: "alex.vance@edclipse.com",
  role: "ADMINISTRATOR",
  branchCode: "ACADEMIC_OPS",
  isSuperAdmin: false,
};

export const MOCK_DEVICE_INFO: DesktopDeviceInfo = {
  id: "dev_blackwell_9950x3d",
  label: "Windows Workstation (Ryzen 9 9950X3D / RTX 5080)",
  status: "ACTIVE",
  registeredAt: "2026-10-14T12:00:00.000Z",
  lastSeenAt: "2026-10-14T16:15:00.000Z",
};

export const MOCK_STAFF_CAPABILITIES: Record<string, boolean> = {
  "content.curriculum.subtitles.manage": true,
  "content.curriculum.view": true,
  "content.curriculum.video.bulk_import": true,
  "content.curriculum.video.browse": true,
  "content.curriculum.video.upload": true,
  "content.curriculum.video.link": true,
  "users.directory.view": true,
  "users.directory.export": false,
  "security.audit.view": true,
  "staff.roster.view": true,
  "staff.designer.overrides.edit": false,
};

/**
 * Generates high-entropy random URL-safe string using Web Crypto API.
 */
export function generateRandomString(length: number = 64): string {
  const charset = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const randomValues = new Uint8Array(length);
  window.crypto.getRandomValues(randomValues);
  return Array.from(randomValues)
    .map((val) => charset[val % charset.length])
    .join("");
}

/**
 * Computes SHA-256 hash using Web Crypto API and returns URL-safe Base64 string.
 */
export async function deriveCodeChallenge(verifier: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(verifier);
  const digest = await window.crypto.subtle.digest("SHA-256", data);
  const base64 = btoa(String.fromCharCode(...new Uint8Array(digest)));
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Gets or creates durable Client Device UUID.
 */
export function getOrCreateClientDeviceId(): string {
  const STORAGE_KEY = "edclipse_client_device_id";
  try {
    let id = localStorage.getItem(STORAGE_KEY);
    if (!id) {
      id = "dvc_" + window.crypto.randomUUID();
      localStorage.setItem(STORAGE_KEY, id);
    }
    return id;
  } catch {
    return "dvc_standalone_client";
  }
}

/**
 * Saves session securely on disk using Tauri IPC, or in-memory fallback.
 */
/**
 * Saves session securely on disk using Tauri IPC, with localStorage backup.
 */
export async function saveSecureSession(
  session: DesktopSession,
  serverUrl: string = getServerUrl()
): Promise<void> {
  const jsonStr = JSON.stringify(session);
  try {
    localStorage.setItem("edclipse_desktop_active_session", jsonStr);
  } catch {}
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("save_secure_session", { sessionJson: jsonStr, serverUrl });
    } catch (err) {
      console.error("Native session authoritative validation failed:", err);
      throw err;
    }
  }
}

/**
 * Loads session securely from disk using Tauri IPC, or localStorage fallback.
 */
export async function loadSecureSession(): Promise<DesktopSession | null> {
  let raw: string | null = null;
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      raw = await invoke<string | null>("load_secure_session");
    } catch {}
  }
  if (!raw && typeof localStorage !== "undefined") {
    try {
      raw = localStorage.getItem("edclipse_desktop_active_session");
    } catch {}
  }
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Clears secure session from disk and local memory.
 */
export async function clearSecureSession(): Promise<void> {
  try {
    localStorage.removeItem("edclipse_desktop_active_session");
    sessionStorage.removeItem("edclipse_desktop_active_session");
  } catch {}
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("clear_secure_session");
    } catch {}
  }
}


/**
 * Cancels any active loopback listener in Tauri.
 */
export async function cancelDesktopAuthorization(): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("cancel_auth_listener");
    } catch {}
  }
}

/**
 * Launches system browser to complete first-party web consent.
 */
export async function openSystemBrowser(url: string): Promise<void> {
  if (isTauriEnvironment()) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("open_external_url", { url });
      return;
    } catch {
      window.open(url, "_blank");
      return;
    }
  }
  window.open(url, "_blank");
}

/**
 * Initiates the complete Desktop PKCE authorization flow with dynamic port negotiation and timeout protection.
 */
export async function initiateDesktopAuthorization(
  serverUrl: string = getServerUrl(),
  onStatusChange?: (status: string) => void,
  onAuthUrlGenerated?: (url: string) => void
): Promise<DesktopSession> {
  const verifier = generateRandomString(64);
  const challenge = await deriveCodeChallenge(verifier);
  const state = generateRandomString(32);
  const clientDeviceId = getOrCreateClientDeviceId();
  const deviceLabel = "Windows Workstation (Ryzen 9 / RTX 5080)";

  onStatusChange?.("Preparing local authentication listener...");

  let loopbackResult: LoopbackCallbackResult;
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");

    // Phase 1: Bind and get the exact bound loopback port
    const port = await invoke<number>("prepare_auth_listener");

    const authUrl = `${serverUrl}/auth/desktop-authorize?code_challenge=${encodeURIComponent(
      challenge
    )}&state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(
      `http://127.0.0.1:${port}/callback`
    )}&client_device_id=${encodeURIComponent(
      clientDeviceId
    )}&device_label=${encodeURIComponent(deviceLabel)}`;

    onAuthUrlGenerated?.(authUrl);

    onStatusChange?.("Opening default system browser for staff authentication...");
    await openSystemBrowser(authUrl);

    onStatusChange?.("Waiting for browser authorization approval (up to 90s)...");
    loopbackResult = await invoke<LoopbackCallbackResult>("wait_for_auth_callback", {
      timeoutSecs: 90,
    });
  } else {
    // Browser mock / staging simulation
    onStatusChange?.("Simulating browser consent approval...");
    await new Promise((r) => setTimeout(r, 800));

    // Call authorize directly for mock simulation
    const authRes = await fetch(`${serverUrl}/api/desktop/auth/authorize`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code_challenge: challenge,
        state,
        redirect_uri: "http://127.0.0.1:48201/callback",
        client_device_id: clientDeviceId,
        device_label: deviceLabel,
      }),
    }).catch(() => null);

    let authCode = `edc_code_sim_${Date.now()}`;
    if (authRes && authRes.ok) {
      const data = await authRes.json();
      authCode = data.code || authCode;
    }

    loopbackResult = {
      port: 48201,
      code: authCode,
      state,
    };
  }

  // Validate state (anti-CSRF)
  if (loopbackResult.state !== state) {
    throw new Error("Security Error: Invalid authorization state received. CSRF protection triggered.");
  }

  onStatusChange?.("Exchanging authorization code for secure staff credentials...");

  // Exchange code via POST /api/desktop/auth/token using desktopFetch
  let tokenRes: any;
  try {
    tokenRes = await desktopFetch(`${serverUrl}/api/desktop/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: {
        code: loopbackResult.code,
        code_verifier: verifier,
        client_device_id: clientDeviceId,
        device_label: deviceLabel,
        os_version: "Windows 11 (build 26300)",
        app_version: APP_VERSION,
      },
    });
  } catch (err: any) {
    throw new Error(err?.message || "Failed to exchange authorization code with server.");
  }

  if (!tokenRes || !tokenRes.ok) {
    const errMessage =
      tokenRes?.data?.message ||
      tokenRes?.data?.error ||
      "Failed to exchange authorization code with server.";
    throw new Error(errMessage);
  }

  const data = tokenRes.data;
  const session: DesktopSession = {
    user: data.user,
    device: data.device,
    capabilities: data.capabilities || {},
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in || 900) * 1000,
    isSimulated: false,
    environment: getCurrentEnvironment(),
  };

  await saveSecureSession(session);
  onStatusChange?.("Authentication complete!");
  return session;
}

// Single-flight refresh mutex & epoch tracking: Prevents concurrent refresh-token rotation race conditions and stale session resurrection
interface ActiveRefreshState {
  promise: Promise<DesktopSession>;
  userId: string;
  refreshToken: string;
  epoch: number;
}

let activeRefresh: ActiveRefreshState | null = null;
let globalRefreshEpoch = 0;

/**
 * Safely cancels or invalidates pending single-flight refresh operations.
 * If target filters are provided, only cancels if the active refresh matches them.
 * This guarantees cancellation cannot accidentally invalidate a newer session's refresh.
 */
export function cancelActiveSessionRefresh(target?: {
  userId?: string;
  refreshToken?: string;
}): void {
  if (!activeRefresh) return;

  if (target) {
    if (target.userId && activeRefresh.userId !== target.userId) {
      return;
    }
    if (target.refreshToken && activeRefresh.refreshToken !== target.refreshToken) {
      return;
    }
  }

  // Increment epoch to invalidate in-flight resolution callbacks
  globalRefreshEpoch++;
  activeRefresh = null;
}

/**
 * Refreshes an active session using the stored refresh token.
 * Protected by a single-flight mutex so concurrent 401s share a single refresh request.
 * Monotonically incremented epoch guarantees cancelled refreshes never resurrect revoked sessions.
 */
export async function refreshDesktopSession(
  session: DesktopSession,
  serverUrl: string = getServerUrl()
): Promise<DesktopSession> {
  const currentUserId = session.user?.id || "";
  const currentRefreshToken = session.refreshToken || "";

  // If a refresh is already in-flight for this EXACT same session/user, share the single flight
  if (
    activeRefresh &&
    activeRefresh.userId === currentUserId &&
    activeRefresh.refreshToken === currentRefreshToken
  ) {
    return await activeRefresh.promise;
  }

  const thisEpoch = ++globalRefreshEpoch;
  const clientDeviceId = getOrCreateClientDeviceId();

  const promise = (async () => {
    try {
      let res: any;
      let fetchError: any = null;
      try {
        res = await desktopFetch(`${serverUrl}/api/desktop/auth/refresh`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: {
            refresh_token: currentRefreshToken,
            client_device_id: clientDeviceId,
          },
        });
      } catch (err: any) {
        res = null;
        fetchError = err;
      }

      // Check if this refresh was cancelled or superseded while waiting for network
      if (globalRefreshEpoch !== thisEpoch) {
        throw new Error("SESSION_REFRESH_CANCELLED");
      }

      if (!res || !res.ok) {
        const err: any = new Error("SESSION_REFRESH_FAILED");
        err.status = res?.status ?? 0;
        err.data = res?.data;
        err.cause = fetchError;
        throw err;
      }

      const data = res.data;
      const updatedSession: DesktopSession = {
        ...session,
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        capabilities: data.capabilities || session.capabilities,
        expiresAt: Date.now() + (data.expires_in || 900) * 1000,
      };

      // Double-check cancellation before persisting credentials to disk
      if (globalRefreshEpoch !== thisEpoch) {
        throw new Error("SESSION_REFRESH_CANCELLED");
      }

      await saveSecureSession(updatedSession);
      return updatedSession;
    } finally {
      if (activeRefresh?.epoch === thisEpoch) {
        activeRefresh = null;
      }
    }
  })();

  activeRefresh = {
    promise,
    userId: currentUserId,
    refreshToken: currentRefreshToken,
    epoch: thisEpoch,
  };

  return await promise;
}

/**
 * Explicitly revokes current desktop session and logs out.
 */
export async function logoutDesktopSession(
  session: DesktopSession | null,
  serverUrl: string = getServerUrl()
): Promise<void> {
  cancelActiveSessionRefresh(
    session ? { userId: session.user?.id } : undefined
  );
  abortAllDesktopRequests();
  if (session && session.accessToken) {
    await desktopFetch(`${serverUrl}/api/desktop/auth/logout`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        "Content-Type": "application/json",
      },
    }).catch(() => null);
  }
  await clearSecureSession();
}

/**
 * Explicitly revokes current desktop device trust.
 */
export async function revokeCurrentDevice(
  session: DesktopSession | null,
  serverUrl: string = getServerUrl()
): Promise<void> {
  cancelActiveSessionRefresh(
    session ? { userId: session.user?.id } : undefined
  );
  abortAllDesktopRequests();
  if (session && session.accessToken) {
    await desktopFetch(`${serverUrl}/api/desktop/device/revoke`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        "Content-Type": "application/json",
      },
      body: { reason: "STAFF_EXPLICIT_REVOCATION" },
    }).catch(() => null);
  }
  await clearSecureSession();
}

export interface SessionValidationResult {
  valid: boolean;
  session?: DesktopSession;
  offline?: boolean;
  reason?: string;
}

/**
 * Validates saved desktop session against server authoritative GET /api/desktop/me.
 * Auto-refreshes if 401 is received, and preserves offline credentials on network drops.
 */
export async function validateDesktopSession(
  session: DesktopSession,
  serverUrl: string = getServerUrl()
): Promise<SessionValidationResult> {
  if (session.isSimulated) {
    return { valid: true, session };
  }

  try {
    const meRes = await desktopFetch(`${serverUrl}/api/desktop/me`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
      },
      timeoutMs: 10000,
    });

    if (meRes.ok && meRes.data && meRes.data.user) {
      const updatedSession: DesktopSession = {
        ...session,
        user: meRes.data.user,
        device: meRes.data.device || session.device,
        capabilities: meRes.data.capabilities || session.capabilities,
      };
      await saveSecureSession(updatedSession);
      return { valid: true, session: updatedSession };
    }

    if (meRes.status === 401) {
      try {
        const refreshed = await refreshDesktopSession(session, serverUrl);
        const retryRes = await desktopFetch(`${serverUrl}/api/desktop/me`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${refreshed.accessToken}`,
          },
          timeoutMs: 10000,
        });

        if (retryRes.ok && retryRes.data && retryRes.data.user) {
          const finalSession: DesktopSession = {
            ...refreshed,
            user: retryRes.data.user,
            device: retryRes.data.device || refreshed.device,
            capabilities: retryRes.data.capabilities || refreshed.capabilities,
          };
          await saveSecureSession(finalSession);
          return { valid: true, session: finalSession };
        } else if (retryRes.status === 401) {
          return { valid: false, reason: "REVOKED_OR_EXPIRED" };
        }
      } catch (refreshErr: any) {
        if (refreshErr?.message === "SESSION_REFRESH_CANCELLED") {
          return { valid: false, reason: "REFRESH_CANCELLED" };
        }
        return { valid: false, reason: "REFRESH_FAILED" };
      }
    }

    // Server-side non-401 errors (e.g. 502/503/504) -> preserve offline session
    return { valid: true, offline: true, session };
  } catch (netErr: any) {
    // Network failure / offline -> preserve session
    return { valid: true, offline: true, session };
  }
}


