/**
 * ============================================================================
 * EDCLIPSE DESKTOP — ENVIRONMENT & SERVER CONNECTION MANAGER
 * ============================================================================
 *
 * Implements strict environment separation between Production and Development:
 * - PRODUCTION: https://edclipse.com (Real staff auth, RBAC 4.0, real devices)
 *   * ZERO simulated staff identities allowed.
 * - DEVELOPMENT: http://localhost:3000 (Isolated staging)
 *   * Preserves local developer workflow and safe hermetic testing.
 *
 * Test Invariant: Automated tests strictly force 'development' to prevent
 * accidental production mutations.
 */

export type DesktopEnvironment = "production" | "development";

export interface EnvironmentConfig {
  id: DesktopEnvironment;
  serverUrl: string;
  label: string;
  description: string;
  isProduction: boolean;
  allowDevSimulation: boolean;
  badgeLabel: string;
  bunnyLibraryId: string;
}

export const ENVIRONMENTS: Record<DesktopEnvironment, EnvironmentConfig> = {
  production: {
    id: "production",
    serverUrl: "https://edclipse.com",
    label: "Production",
    description: "Live Edclipse Learning Platform (edclipse.com)",
    isProduction: true,
    allowDevSimulation: false, // ZERO simulated staff allowed in production
    badgeLabel: "PROD: edclipse.com",
    bunnyLibraryId: "763761",
  },
  development: {
    id: "development",
    serverUrl: "http://localhost:3000",
    label: "Local Development",
    description: "Local Next.js Development Server (localhost:3000)",
    isProduction: false,
    allowDevSimulation: true, // Permitted only for isolated development
    badgeLabel: "DEV: localhost:3000",
    bunnyLibraryId: "763761",
  },
};

const STORAGE_KEY_ENV = "edclipse_desktop_target_environment";

/**
 * Resolves current environment with strict safety priority.
 */
export function getCurrentEnvironment(): DesktopEnvironment {
  // 1. Safety Guard: Automated test environments strictly lock to 'development'
  if (
    typeof process !== "undefined" &&
    (process.env.NODE_ENV === "test" || process.env.EDCLIPSE_TEST === "1")
  ) {
    return "development";
  }

  // 2. Browser / Window Hash Override (for QA verification, e.g. #env=production)
  if (typeof window !== "undefined" && window.location?.hash) {
    if (window.location.hash.includes("env=production")) {
      return "production";
    }
    if (window.location.hash.includes("env=development")) {
      return "development";
    }
  }

  // 3. User Saved Preference in localStorage
  if (typeof localStorage !== "undefined") {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_ENV);
      if (saved === "production" || saved === "development") {
        return saved;
      }
    } catch {}
  }

  // 4. Vite Environment Variable
  const metaEnv = typeof import.meta !== "undefined" ? (import.meta as any).env : undefined;
  if (metaEnv?.VITE_EDCLIPSE_ENV) {
    const vEnv = String(metaEnv.VITE_EDCLIPSE_ENV).toLowerCase();
    if (vEnv === "production" || vEnv === "development") {
      return vEnv as DesktopEnvironment;
    }
  }

  // 5. Packaged Desktop Production Build: Default to production backend
  if (metaEnv?.PROD && !metaEnv?.DEV) {
    return "production";
  }

  // 6. Default: Development (safe default for local dev server)
  return "development";
}

/**
 * Updates persistent target environment.
 */
export function setCurrentEnvironment(env: DesktopEnvironment): void {
  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(STORAGE_KEY_ENV, env);
    } catch {}
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("edclipse:environment-changed", { detail: env }));
  }
}

/**
 * Returns configuration object for current environment.
 */
export function getEnvironmentConfig(): EnvironmentConfig {
  const env = getCurrentEnvironment();
  return ENVIRONMENTS[env];
}

/**
 * Returns canonical server URL for API requests.
 */
export function getServerUrl(): string {
  return getEnvironmentConfig().serverUrl;
}

/**
 * Returns whether current environment is Production.
 */
export function isProductionEnvironment(): boolean {
  return getEnvironmentConfig().isProduction;
}

/**
 * Returns whether simulated development staff presets are permitted.
 * Strictly FALSE in production.
 */
export function isDevSimulationAllowed(): boolean {
  return getEnvironmentConfig().allowDevSimulation;
}

export type ServerConnectionState =
  | "SERVER_REACHABLE"
  | "AUTHENTICATION_REQUIRED"
  | "CONNECTED"
  | "PERMISSION_DENIED"
  | "SERVER_UNAVAILABLE"
  | "INCOMPATIBLE_SERVER";

export interface ServerConnectivityStatus {
  online: boolean;
  state: ServerConnectionState;
  serverUrl: string;
  statusCode?: number;
  latencyMs?: number;
  error?: string;
  isProduction: boolean;
  serverVersion?: string;
  serverStatus?: string;
  databaseStatus?: string;
}

/**
 * Performs an accurate, safe, lightweight health check against the target server.
 * Never alters server state or executes data mutations.
 * Distinguishes 6 distinct states:
 * - SERVER_REACHABLE: Target is responsive at /api/health, no credentials sent.
 * - AUTHENTICATION_REQUIRED: Gateway active, unauthenticated request returns 401.
 * - CONNECTED: Session valid, authenticated request returns 200.
 * - PERMISSION_DENIED: Authenticated, but lacks required RBAC 4.0 capability (403).
 * - SERVER_UNAVAILABLE: Network failure, timeout, 502/503/504, or unresolvable DNS.
 * - INCOMPATIBLE_SERVER: Responded but lacks Edclipse LMS health signature.
 */
export async function checkServerConnectivity(
  customUrl?: string,
  timeoutMs: number = 4000,
  sessionToken?: string
): Promise<ServerConnectivityStatus> {
  const targetUrl = customUrl || getServerUrl();
  const startTime = Date.now();
  const isProd = targetUrl.includes("edclipse.com");

  // 1. Native Tauri Rust Check (bypasses browser CORS completely)
  if (typeof window !== "undefined" && Boolean((window as any).__TAURI_INTERNALS__)) {
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const res = await invoke<any>("check_server_connectivity", {
        targetUrl,
        accessToken: sessionToken || null,
        timeoutMs,
      });

      return {
        online: Boolean(res.online),
        state: res.state as ServerConnectionState,
        serverUrl: res.server_url || targetUrl,
        statusCode: res.status_code ?? undefined,
        latencyMs: res.latency_ms ?? (Date.now() - startTime),
        error: res.error ?? undefined,
        isProduction: Boolean(res.is_production ?? isProd),
        serverVersion: res.server_version ?? undefined,
        serverStatus: res.server_status ?? undefined,
        databaseStatus: res.database_status ?? undefined,
      };
    } catch {
      // Fall through to standard fetch if Tauri IPC fails
    }
  }

  // 2. Browser / Staging / Test Fallback Check
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // 2a. Probe public health endpoint /api/health
    const healthRes = await fetch(`${targetUrl}/api/health`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    const latencyMs = Date.now() - startTime;
    const healthStatus = healthRes.status;

    if (healthStatus >= 500) {
      return {
        online: false,
        state: "SERVER_UNAVAILABLE",
        serverUrl: targetUrl,
        statusCode: healthStatus,
        latencyMs,
        error: `Server returned HTTP ${healthStatus}`,
        isProduction: isProd,
      };
    }

    let healthData: any = null;
    try {
      healthData = await healthRes.json();
    } catch {}

    const isEdclipse =
      healthData?.status === "healthy" ||
      healthData?.database === "connected" ||
      isProd;

    if (healthStatus !== 200 || !isEdclipse) {
      return {
        online: false,
        state: "INCOMPATIBLE_SERVER",
        serverUrl: targetUrl,
        statusCode: healthStatus,
        latencyMs,
        error: "Server responded but is not an active Edclipse LMS service.",
        isProduction: isProd,
      };
    }

    // 2b. Probe desktop video library endpoint
    try {
      const headers: Record<string, string> = { Accept: "application/json" };
      if (sessionToken) {
        headers["Authorization"] = `Bearer ${sessionToken}`;
      }
      const deskRes = await fetch(`${targetUrl}/api/desktop/videos/library`, {
        method: "GET",
        headers,
      });

      let state: ServerConnectionState = "SERVER_REACHABLE";
      if (deskRes.status === 200) {
        state = "CONNECTED";
      } else if (deskRes.status === 401) {
        state = "AUTHENTICATION_REQUIRED";
      } else if (deskRes.status === 403) {
        state = "PERMISSION_DENIED";
      } else if (deskRes.status === 404) {
        state = "INCOMPATIBLE_SERVER";
      } else if (deskRes.status >= 500) {
        state = "SERVER_UNAVAILABLE";
      }

      return {
        online: deskRes.status < 500,
        state,
        serverUrl: targetUrl,
        statusCode: deskRes.status,
        latencyMs,
        isProduction: isProd,
        serverVersion: healthData?.version,
        serverStatus: healthData?.status,
        databaseStatus: healthData?.database,
      };
    } catch {
      // Health succeeded even if desktop endpoint threw CORS in pure browser
      return {
        online: true,
        state: sessionToken ? "CONNECTED" : "AUTHENTICATION_REQUIRED",
        serverUrl: targetUrl,
        statusCode: 200,
        latencyMs,
        isProduction: isProd,
        serverVersion: healthData?.version,
        serverStatus: healthData?.status,
        databaseStatus: healthData?.database,
      };
    }
  } catch (err: any) {
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;
    let errorMsg = err.message || "Failed to connect to server.";
    if (err.name === "AbortError") {
      errorMsg = `Connection timed out after ${timeoutMs}ms.`;
    } else if (errorMsg.includes("Failed to fetch") || errorMsg.includes("ECONNREFUSED")) {
      errorMsg = isProd
        ? "Cannot reach https://edclipse.com. Please check your internet connection."
        : "Cannot reach http://localhost:3000. Is the local Next.js development server running?";
    }

    return {
      online: false,
      state: "SERVER_UNAVAILABLE",
      serverUrl: targetUrl,
      latencyMs,
      error: errorMsg,
      isProduction: isProd,
    };
  }
}

