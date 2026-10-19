/**
 * ============================================================================
 * EDCLIPSE 7.0 DESKTOP — REAL-TIME TELEMETRY & REVOCATION SSE ENDPOINT (PHASE 2.5)
 * ============================================================================
 *
 * GET /api/desktop/events
 *
 * Provides real-time Server-Sent Events (SSE) telemetry pushing instantaneous
 * (< 500ms) revocation and RBAC capability synchronization events to active
 * Tauri desktop workstations.
 *
 * Security Invariants:
 * 1. Authenticates via Authorization: Bearer <desktop_access_token> header.
 *    ZERO tokens, secrets, or refresh credentials in URLs or query strings.
 * 2. Strictly enforces device trust, staff standing, and session version.
 * 3. Strict multi-user and multi-device event isolation (zero cross-tenant leakage).
 * 4. Hybrid delivery: Instant in-process dispatch (< 1ms) + authoritative DB reconciliation.
 * 5. Safe 15-second heartbeat pings to keep reverse-proxies (Caddy/Nginx) open.
 * 6. Non-cacheable: Cache-Control: no-cache, no-transform, X-Accel-Buffering: no.
 */

import { requireDesktopStaff, getDesktopDevice } from "@/lib/desktop-auth";
import { subscribeDesktopEvents, DesktopTelemetryEvent } from "@/lib/desktop-events";
import { prisma } from "@/lib/db";
import { isPlatformStaffRole, isStaffBearingAccount } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // 1. Authoritative Desktop Authentication & Device Trust Guard
  const auth = await requireDesktopStaff(req);
  if (!auth.authorized || !auth.user || !auth.device) {
    return new Response(
      JSON.stringify({
        error: auth.error || "UNAUTHORIZED",
        code: auth.error || "DESKTOP_AUTH_REQUIRED",
      }),
      {
        status: auth.status || 401,
        headers: { "Content-Type": "application/json" },
      }
    );
  }

  const userId = auth.user.id;
  const clientDeviceId = auth.device.clientDeviceId;
  const tokenSessionVersion = auth.user.sessionVersion || 1;

  const encoder = new TextEncoder();
  let isClosed = false;
  let heartbeatTimer: NodeJS.Timeout | null = null;
  let dbCheckTimer: NodeJS.Timeout | null = null;
  let unsubscribeEvents: (() => void) | null = null;

  const stream = new ReadableStream({
    async start(controller) {
      const safeEnqueue = (text: string) => {
        if (isClosed) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };

      const cleanup = () => {
        if (isClosed) return;
        isClosed = true;

        if (heartbeatTimer) {
          clearInterval(heartbeatTimer);
          heartbeatTimer = null;
        }
        if (dbCheckTimer) {
          clearInterval(dbCheckTimer);
          dbCheckTimer = null;
        }
        if (unsubscribeEvents) {
          try {
            unsubscribeEvents();
          } catch {}
          unsubscribeEvents = null;
        }
        try {
          controller.close();
        } catch {}
      };

      // 2. Send initial CONNECTED frame
      const initialPayload: DesktopTelemetryEvent = {
        type: "CONNECTED",
        userId,
        clientDeviceId,
        timestamp: Date.now(),
        capabilities: auth.capabilities,
      };
      safeEnqueue(`event: CONNECTED\ndata: ${JSON.stringify(initialPayload)}\n\n`);

      // 3. Subscribe to Real-Time In-Process Event Hub
      unsubscribeEvents = subscribeDesktopEvents(userId, clientDeviceId, (event) => {
        if (isClosed) return;

        safeEnqueue(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);

        // If this is a termination event, cleanly terminate the stream
        if (
          event.type === "DEVICE_REVOKED" ||
          event.type === "STAFF_REVOKED" ||
          event.type === "ACCOUNT_SUSPENDED" ||
          event.type === "SESSION_TERMINATED"
        ) {
          cleanup();
        }
      });

      // 4. Secondary Authoritative DB Reconciliation Loop (Every 2500ms)
      // Guarantees cross-process sync if changes occurred outside the local process or directly in DB
      let dbCheckInFlight = false;
      dbCheckTimer = setInterval(async () => {
        if (isClosed || dbCheckInFlight) return;
        dbCheckInFlight = true;

        try {
          // Check Device Status
          const device = await getDesktopDevice(userId, clientDeviceId);
          if (!device || device.status === "REVOKED") {
            const ev: DesktopTelemetryEvent = {
              type: "DEVICE_REVOKED",
              userId,
              clientDeviceId,
              reason: device?.revokedReason || "DEVICE_REVOKED_AUTHORITATIVE",
              timestamp: Date.now(),
            };
            safeEnqueue(`event: DEVICE_REVOKED\ndata: ${JSON.stringify(ev)}\n\n`);
            cleanup();
            return;
          }

          // Check User Account & Session Version
          const user = await prisma.user.findUnique({
            where: { id: userId },
            select: {
              status: true,
              staffStatus: true,
              role: true,
              sessionVersion: true,
            },
          });

          if (!user) {
            const ev: DesktopTelemetryEvent = {
              type: "STAFF_REVOKED",
              userId,
              reason: "ACCOUNT_NOT_FOUND",
              timestamp: Date.now(),
            };
            safeEnqueue(`event: STAFF_REVOKED\ndata: ${JSON.stringify(ev)}\n\n`);
            cleanup();
            return;
          }

          if (user.status !== "ACTIVE" || (user.staffStatus && user.staffStatus !== "ACTIVE")) {
            const ev: DesktopTelemetryEvent = {
              type: user.status === "SUSPENDED" ? "ACCOUNT_SUSPENDED" : "STAFF_REVOKED",
              userId,
              reason: "ACCOUNT_STATUS_INACTIVE",
              timestamp: Date.now(),
            };
            safeEnqueue(`event: ${ev.type}\ndata: ${JSON.stringify(ev)}\n\n`);
            cleanup();
            return;
          }

          const isStaff = isPlatformStaffRole(user.role) && isStaffBearingAccount(user);
          if (!isStaff) {
            const ev: DesktopTelemetryEvent = {
              type: "STAFF_REVOKED",
              userId,
              reason: "NOT_STAFF_ROLE",
              timestamp: Date.now(),
            };
            safeEnqueue(`event: STAFF_REVOKED\ndata: ${JSON.stringify(ev)}\n\n`);
            cleanup();
            return;
          }

          if (user.sessionVersion !== tokenSessionVersion) {
            const ev: DesktopTelemetryEvent = {
              type: "SESSION_TERMINATED",
              userId,
              reason: "SESSION_VERSION_MISMATCH",
              timestamp: Date.now(),
            };
            safeEnqueue(`event: SESSION_TERMINATED\ndata: ${JSON.stringify(ev)}\n\n`);
            cleanup();
            return;
          }
        } catch {
          // Non-blocking query failure — preserve stream
        } finally {
          dbCheckInFlight = false;
        }
      }, 2500);

      // 5. Heartbeat Ping Timer (Every 15s)
      heartbeatTimer = setInterval(() => {
        if (isClosed) return;
        const pingPayload: DesktopTelemetryEvent = {
          type: "PING",
          userId,
          timestamp: Date.now(),
        };
        safeEnqueue(`event: PING\ndata: ${JSON.stringify(pingPayload)}\n\n`);
        safeEnqueue(`: ping\n\n`);
      }, 15000);

      // 6. Handle client disconnect / cancellation
      req.signal.addEventListener("abort", () => {
        cleanup();
      });
    },
    cancel() {
      isClosed = true;
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      if (dbCheckTimer) clearInterval(dbCheckTimer);
      if (unsubscribeEvents) {
        try {
          unsubscribeEvents();
        } catch {}
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
