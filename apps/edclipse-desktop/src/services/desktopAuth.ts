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
export async function saveSecureSession(session: DesktopSession): Promise<void> {
  const jsonStr = JSON.stringify(session);
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("save_secure_session", { sessionJson: jsonStr });
    return;
  }
  try {
    sessionStorage.setItem("edclipse_desktop_active_session", jsonStr);
  } catch {}
}

/**
 * Loads session securely from disk using Tauri IPC, or in-memory fallback.
 */
export async function loadSecureSession(): Promise<DesktopSession | null> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    const raw = await invoke<string | null>("load_secure_session");
    if (raw) {
      try {
        return JSON.parse(raw);
      } catch {
        return null;
      }
    }
    return null;
  }
  try {
    const raw = sessionStorage.getItem("edclipse_desktop_active_session");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Clears secure session from disk and memory.
 */
export async function clearSecureSession(): Promise<void> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("clear_secure_session");
    return;
  }
  try {
    sessionStorage.removeItem("edclipse_desktop_active_session");
  } catch {}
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
 * Initiates the complete Desktop PKCE authorization flow.
 */
export async function initiateDesktopAuthorization(
  serverUrl: string = getServerUrl(),
  onStatusChange?: (status: string) => void
): Promise<DesktopSession> {
  const verifier = generateRandomString(64);
  const challenge = await deriveCodeChallenge(verifier);
  const state = generateRandomString(32);
  const clientDeviceId = getOrCreateClientDeviceId();
  const deviceLabel = "Windows Workstation (Ryzen 9 / RTX 5080)";

  onStatusChange?.("Starting local callback listener...");

  let loopbackResult: LoopbackCallbackResult;
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    const listenerPromise = invoke<LoopbackCallbackResult>("start_auth_listener");

    // Wait 100ms for listener to bind
    await new Promise((r) => setTimeout(r, 100));

    // For Tauri, retrieve port or default
    const authUrl = `${serverUrl}/auth/desktop-authorize?code_challenge=${encodeURIComponent(
      challenge
    )}&state=${encodeURIComponent(state)}&redirect_uri=${encodeURIComponent(
      "http://127.0.0.1:48201/callback"
    )}&client_device_id=${encodeURIComponent(
      clientDeviceId
    )}&device_label=${encodeURIComponent(deviceLabel)}`;

    onStatusChange?.("Opening default system browser for staff authentication...");
    await openSystemBrowser(authUrl);

    onStatusChange?.("Waiting for browser authorization approval...");
    loopbackResult = await listenerPromise;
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
        app_version: "1.0.0",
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

/**
 * Refreshes an active session using the stored refresh token.
 */
export async function refreshDesktopSession(
  session: DesktopSession,
  serverUrl: string = getServerUrl()
): Promise<DesktopSession> {
  const clientDeviceId = getOrCreateClientDeviceId();
  let res: any;
  try {
    res = await desktopFetch(`${serverUrl}/api/desktop/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: {
        refresh_token: session.refreshToken,
        client_device_id: clientDeviceId,
      },
    });
  } catch {
    res = null;
  }

  if (!res || !res.ok) {
    throw new Error("SESSION_REFRESH_FAILED");
  }

  const data = res.data;
  const updatedSession: DesktopSession = {
    ...session,
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    capabilities: data.capabilities || session.capabilities,
    expiresAt: Date.now() + (data.expires_in || 900) * 1000,
  };

  await saveSecureSession(updatedSession);
  return updatedSession;
}

/**
 * Explicitly revokes current desktop session and logs out.
 */
export async function logoutDesktopSession(
  session: DesktopSession | null,
  serverUrl: string = getServerUrl()
): Promise<void> {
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

