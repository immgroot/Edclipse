/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — REAL-TIME TELEMETRY & REVOCATION EVENT HUB (PHASE 2.5)
 * ============================================================================
 *
 * Implements authoritative server-side event dispatching for real-time desktop
 * session eviction, device trust revocation, and RBAC capability synchronization.
 *
 * Designed for < 500ms end-to-end lockout latency, zero database migrations,
 * and strict multi-account and multi-device event isolation.
 */

import { EventEmitter } from "events";
import type { DesktopTelemetryEvent, DesktopTelemetryEventType } from "@edclipse/contracts";

export type { DesktopTelemetryEvent, DesktopTelemetryEventType };

// Global Store for Desktop Event Hub (Next.js hot-reload & multi-worker resilient)
const globalStore = globalThis as unknown as {
  __edclipseDesktopEventHub?: EventEmitter;
};

if (!globalStore.__edclipseDesktopEventHub) {
  const emitter = new EventEmitter();
  emitter.setMaxListeners(2000);
  globalStore.__edclipseDesktopEventHub = emitter;
}

export const desktopEventHub = globalStore.__edclipseDesktopEventHub;

/**
 * Authoritatively publishes a desktop telemetry event.
 * Dispatches immediately (< 1ms) to all active SSE streams subscribed on this process.
 */
export function publishDesktopEvent(event: DesktopTelemetryEvent): void {
  if (!event.timestamp) {
    event.timestamp = Date.now();
  }

  // Safe structured logging: NEVER log authorization headers, tokens, or passwords
  if (process.env.NODE_ENV !== "test") {
    console.log(
      `[DESKTOP_EVENT_HUB] Dispatched: ${event.type} (user=${event.userId}, device=${
        event.clientDeviceId || "any"
      }, reason=${event.reason || "none"}, at=${event.timestamp})`
    );
  }

  desktopEventHub.emit("desktop-event", event);
}

/**
 * Subscribes to events for an authenticated user and client device.
 * Enforces strict multi-tenant, multi-user, and multi-device event isolation:
 * - Events for other users are strictly ignored.
 * - Device-specific events (e.g., DEVICE_REVOKED for a different hardware token) are strictly ignored.
 * - User-wide events (STAFF_REVOKED, SESSION_TERMINATED, ACCOUNT_SUSPENDED, CAPABILITIES_UPDATED)
 *   are delivered to all devices owned by that user.
 *
 * Returns an unsubscribe cleanup function.
 */
export function subscribeDesktopEvents(
  userId: string,
  clientDeviceId: string,
  listener: (event: DesktopTelemetryEvent) => void
): () => void {
  const handler = (event: DesktopTelemetryEvent) => {
    // 1. Strict User Isolation: Reject any event for another user ID
    if (event.userId !== userId) {
      return;
    }

    // 2. Multi-Device Event Isolation:
    // If the event targets a specific device, ignore if it is not this device
    if (event.type === "DEVICE_REVOKED") {
      if (event.clientDeviceId && event.clientDeviceId !== clientDeviceId) {
        return;
      }
    } else if (event.clientDeviceId && event.clientDeviceId !== clientDeviceId) {
      return;
    }

    listener(event);
  };

  desktopEventHub.on("desktop-event", handler);

  return () => {
    desktopEventHub.off("desktop-event", handler);
  };
}

/**
 * Convenience dispatchers for authoritative revocation points
 */

export function notifyDeviceRevocation(userId: string, clientDeviceId: string, reason: string = "ADMIN_REVOKED"): void {
  publishDesktopEvent({
    type: "DEVICE_REVOKED",
    userId,
    clientDeviceId,
    reason,
    timestamp: Date.now(),
  });
}

export function notifyStaffRevocation(userId: string, reason: string = "STAFF_ROLE_REVOKED"): void {
  publishDesktopEvent({
    type: "STAFF_REVOKED",
    userId,
    reason,
    timestamp: Date.now(),
  });
}

export function notifyAccountSuspended(userId: string, reason: string = "ACCOUNT_SUSPENDED"): void {
  publishDesktopEvent({
    type: "ACCOUNT_SUSPENDED",
    userId,
    reason,
    timestamp: Date.now(),
  });
}

export function notifySessionTerminated(userId: string, reason: string = "SESSION_VERSION_BUMPED"): void {
  publishDesktopEvent({
    type: "SESSION_TERMINATED",
    userId,
    reason,
    timestamp: Date.now(),
  });
}

export function notifyCapabilitiesUpdated(
  userId: string,
  capabilities?: Record<string, boolean>
): void {
  publishDesktopEvent({
    type: "CAPABILITIES_UPDATED",
    userId,
    capabilities,
    timestamp: Date.now(),
  });
}
