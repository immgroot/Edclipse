/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — REAL-TIME TELEMETRY & REVOCATION SERVICE (PHASE 2.5)
 * ============================================================================
 *
 * Implements the client-side Server-Sent Events (SSE) telemetry connection for
 * instantaneous (< 500ms) workstation revocation, staff role downgrade eviction,
 * and RBAC capability synchronization.
 *
 * Transports Authorization: Bearer <desktop_access_token> securely via standard
 * fetch ReadableStream, with zero credentials in query parameters or URLs.
 */

import {
  DesktopSession,
  DesktopTelemetryEvent,
  DesktopEventStreamStatus,
} from "../types";
import { getServerUrl } from "./desktopEnvironment";
import { refreshDesktopSession, clearSecureSession, cancelActiveSessionRefresh } from "./desktopAuth";
import { abortAllDesktopRequests } from "./desktopHttp";

export interface DesktopEventCallbacks {
  onRevocation: (event: DesktopTelemetryEvent) => void;
  onCapabilitiesUpdated?: (capabilities: Record<string, boolean>) => void;
  onStatusChange?: (status: DesktopEventStreamStatus) => void;
  onError?: (err: Error) => void;
}

// Module-level singletons managing active stream lifecycle
let activeAbortController: AbortController | null = null;
let currentStreamSession: DesktopSession | null = null;
let currentStatus: DesktopEventStreamStatus = "DISCONNECTED";
let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;
let heartbeatWatchdogTimer: ReturnType<typeof setTimeout> | null = null;
let reconnectAttempts = 0;
let isStoppingExplicitly = false;
let activeCallbacks: DesktopEventCallbacks | null = null;

// Latency & Telemetry Instrumentation (Phase 2.5)
export interface TelemetryMetrics {
  lastEventTimestamp: number;
  lastDispatchTimestamp?: number;
  lastLockoutTimestamp?: number;
  measuredLatencyMs?: number;
}

let latestTelemetryMetrics: TelemetryMetrics = {
  lastEventTimestamp: 0,
};

export function getLatestTelemetryMetrics(): TelemetryMetrics {
  return { ...latestTelemetryMetrics };
}

export function getDesktopEventStreamStatus(): DesktopEventStreamStatus {
  return currentStatus;
}

export function isDesktopEventStreamConnected(): boolean {
  return currentStatus === "CONNECTED";
}

function updateStatus(newStatus: DesktopEventStreamStatus) {
  if (currentStatus !== newStatus) {
    currentStatus = newStatus;
    activeCallbacks?.onStatusChange?.(newStatus);
  }
}

function resetHeartbeatWatchdog() {
  if (heartbeatWatchdogTimer) {
    clearTimeout(heartbeatWatchdogTimer);
    heartbeatWatchdogTimer = null;
  }
  // Server heartbeats every 15s. If no data arrives for 35s, consider the connection silent/dead.
  heartbeatWatchdogTimer = setTimeout(() => {
    console.warn("[DESKTOP_EVENTS] Silent connection detected (no heartbeat for 35s). Reconnecting...");
    if (activeAbortController) {
      activeAbortController.abort();
    }
  }, 35000);
}

function calculateBackoffDelay(attempt: number): number {
  const baseDelay = Math.min(1000 * Math.pow(2, attempt), 30000); // 1s, 2s, 4s, 8s, 16s, max 30s
  const jitter = baseDelay * (0.8 + Math.random() * 0.4); // +/- 20% jitter
  return Math.round(jitter);
}

/**
 * Starts the real-time Server-Sent Events stream for the active desktop session.
 * Closes any previous stream cleanly to prevent cross-account or stale event leakage.
 */
export function startDesktopEventStream(
  session: DesktopSession,
  callbacks: DesktopEventCallbacks,
  serverUrl: string = getServerUrl()
): void {
  // If simulated offline dev session, do not initiate real network stream
  if (session.isSimulated) {
    updateStatus("DISCONNECTED");
    return;
  }

  // If already running for this exact session and user, retain existing connection
  if (
    currentStreamSession &&
    currentStreamSession.user?.id === session.user?.id &&
    currentStreamSession.device?.id === session.device?.id &&
    currentStatus === "CONNECTED"
  ) {
    activeCallbacks = callbacks;
    return;
  }

  // Clean up any existing stream before starting a new one
  stopDesktopEventStream();

  isStoppingExplicitly = false;
  currentStreamSession = session;
  activeCallbacks = callbacks;
  reconnectAttempts = 0;

  connectStream(session, serverUrl);
}

/**
 * Cleanly closes the real-time event stream on logout, account switch, or error.
 */
export function stopDesktopEventStream(): void {
  isStoppingExplicitly = true;

  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  if (heartbeatWatchdogTimer) {
    clearTimeout(heartbeatWatchdogTimer);
    heartbeatWatchdogTimer = null;
  }

  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }

  currentStreamSession = null;
  reconnectAttempts = 0;
  updateStatus("DISCONNECTED");
}

/**
 * Internal async stream loop using fetch with ReadableStream
 */
async function connectStream(session: DesktopSession, serverUrl: string): Promise<void> {
  if (isStoppingExplicitly) return;

  updateStatus(reconnectAttempts === 0 ? "CONNECTING" : "RECONNECTING");

  const controller = new AbortController();
  activeAbortController = controller;

  try {
    const response = await fetch(`${serverUrl}/api/desktop/events`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        Accept: "text/event-stream",
        "Cache-Control": "no-cache",
      },
      signal: controller.signal,
    });

    if (isStoppingExplicitly) {
      return;
    }

    // Handle Authorization Failures
    if (response.status === 401 || response.status === 403) {
      let errorData: any = null;
      try {
        errorData = await response.json();
      } catch {}

      const errorCode = errorData?.code || errorData?.error || "";

      // Explicit revocation at handshake
      if (
        errorCode === "DEVICE_REVOKED" ||
        errorCode === "STAFF_REVOKED" ||
        errorCode === "ACCOUNT_SUSPENDED"
      ) {
        handleAuthoritativeRevocation({
          type: errorCode as any,
          userId: session.user.id,
          clientDeviceId: session.device.id,
          reason: "HANDSHAKE_REVOKED",
          timestamp: Date.now(),
        });
        return;
      }

      // If token expired, attempt automatic token refresh
      try {
        const refreshedSession = await refreshDesktopSession(session, serverUrl);
        currentStreamSession = refreshedSession;
        reconnectAttempts = 0;
        // Re-try immediately with refreshed token
        connectStream(refreshedSession, serverUrl);
        return;
      } catch (refreshErr: any) {
        if (refreshErr?.message === "SESSION_REFRESH_CANCELLED") {
          return;
        }
        if (
          refreshErr?.message === "DEVICE_REVOKED" ||
          refreshErr?.message === "STAFF_ACCESS_REVOKED"
        ) {
          handleAuthoritativeRevocation({
            type: refreshErr.message === "DEVICE_REVOKED" ? "DEVICE_REVOKED" : "STAFF_REVOKED",
            userId: session.user.id,
            clientDeviceId: session.device.id,
            reason: "REFRESH_REJECTED",
            timestamp: Date.now(),
          });
          return;
        }
        // General refresh failure: schedule backoff reconnect
        scheduleReconnect(session, serverUrl);
        return;
      }
    }

    if (!response.ok || !response.body) {
      throw new Error(`SSE HTTP Error ${response.status}`);
    }

    // Successfully connected!
    updateStatus("CONNECTED");
    reconnectAttempts = 0;
    resetHeartbeatWatchdog();

    // Read SSE Chunks
    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }

      resetHeartbeatWatchdog();

      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split("\n\n");
      buffer = frames.pop() || "";

      for (const frame of frames) {
        if (!frame.trim()) continue;
        processSseFrame(frame, session);
      }
    }

    // Stream completed naturally (e.g., server closed connection)
    if (!isStoppingExplicitly) {
      scheduleReconnect(session, serverUrl);
    }
  } catch (err: any) {
    // Explicit stop or a newer connection replaced this controller: do not reconnect.
    if (isStoppingExplicitly || controller !== activeAbortController) {
      return;
    }
    // Network drop, server restart, or watchdog abort: schedule exponential reconnect
    scheduleReconnect(session, serverUrl);
  }
}

function processSseFrame(frame: string, session: DesktopSession) {
  const lines = frame.split("\n");
  let eventType = "message";
  let dataStr = "";

  for (const line of lines) {
    if (line.startsWith(":")) {
      // Comment / heartbeat ping
      resetHeartbeatWatchdog();
      continue;
    }
    if (line.startsWith("event:")) {
      eventType = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataStr += (dataStr ? "\n" : "") + line.slice(5).trim();
    }
  }

  if (eventType === "PING") {
    resetHeartbeatWatchdog();
    return;
  }

  if (!dataStr) return;

  try {
    const event = JSON.parse(dataStr) as DesktopTelemetryEvent;

    // Strict Cross-Account Protection: Reject stale events from previous sessions
    if (event.userId && event.userId !== session.user?.id) {
      console.warn("[DESKTOP_EVENTS] Rejected event for mismatched user ID.");
      return;
    }

    // Instrumentation: Record delivery timing
    const clientReceiveTime = Date.now();
    latestTelemetryMetrics = {
      lastEventTimestamp: event.timestamp || clientReceiveTime,
      lastDispatchTimestamp: event.timestamp,
    };

    switch (event.type) {
      case "CONNECTED":
        updateStatus("CONNECTED");
        if (event.capabilities && activeCallbacks?.onCapabilitiesUpdated) {
          activeCallbacks.onCapabilitiesUpdated(event.capabilities);
        }
        break;

      case "CAPABILITIES_UPDATED":
        if (event.capabilities && activeCallbacks?.onCapabilitiesUpdated) {
          activeCallbacks.onCapabilitiesUpdated(event.capabilities);
        }
        break;

      case "DEVICE_REVOKED":
      case "STAFF_REVOKED":
      case "ACCOUNT_SUSPENDED":
      case "SESSION_TERMINATED":
        handleAuthoritativeRevocation(event);
        break;

      default:
        break;
    }
  } catch (e) {
    // Non-JSON frame: ignore
  }
}

/**
 * Handles confirmed revocation with immediate client lockout and cleanup
 */
function handleAuthoritativeRevocation(event: DesktopTelemetryEvent): void {
  const lockoutStart = Date.now();

  // Cancel any active single-flight token refresh immediately
  cancelActiveSessionRefresh({ userId: event.userId });

  // Cancel all in-flight sensitive network requests immediately
  abortAllDesktopRequests();

  // Clear session from disk and local memory
  clearSecureSession().catch(() => {});

  // Instrumentation: Measure end-to-end latency
  if (event.timestamp) {
    latestTelemetryMetrics.measuredLatencyMs = lockoutStart - event.timestamp;
    latestTelemetryMetrics.lastLockoutTimestamp = lockoutStart;
  }

  // Stop active stream
  stopDesktopEventStream();

  // Notify UI
  if (activeCallbacks?.onRevocation) {
    activeCallbacks.onRevocation(event);
  }
}

function scheduleReconnect(session: DesktopSession, serverUrl: string) {
  if (isStoppingExplicitly) return;

  updateStatus("RECONNECTING");

  if (reconnectTimeout) {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = null;
  }

  const delay = calculateBackoffDelay(reconnectAttempts);
  reconnectAttempts++;

  reconnectTimeout = setTimeout(() => {
    connectStream(session, serverUrl);
  }, delay);
}
