import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  startDesktopEventStream,
  stopDesktopEventStream,
  getDesktopEventStreamStatus,
  isDesktopEventStreamConnected,
  getLatestTelemetryMetrics,
} from "../services/desktopEvents";
import * as desktopAuth from "../services/desktopAuth";
import * as desktopHttp from "../services/desktopHttp";
import { DesktopSession, DesktopTelemetryEvent } from "../types";

const mockTestSession: DesktopSession = {
  accessToken: "mock.access.token.123",
  refreshToken: "mock.refresh.token.456",
  expiresAt: Date.now() + 3600000,
  user: {
    id: "usr_staff_alpha",
    name: "Alpha Staff",
    email: "alpha@edclipse.com",
    role: "ADMINISTRATOR",
    isSuperAdmin: false,
  },
  device: {
    id: "dev_hardware_alpha_001",
    label: "Staff Laptop",
    status: "ACTIVE",
    registeredAt: new Date().toISOString(),
    lastSeenAt: new Date().toISOString(),
  },
  capabilities: {
    "support.view": true,
  },
  isSimulated: false,
};

describe("DesktopEvents Service (Phase 2.5 Real-Time Telemetry & Revocation)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    stopDesktopEventStream();
    vi.spyOn(desktopAuth, "clearSecureSession").mockResolvedValue();
    vi.spyOn(desktopHttp, "abortAllDesktopRequests").mockImplementation(() => {});
  });

  afterEach(() => {
    stopDesktopEventStream();
    vi.restoreAllMocks();
  });

  it("1. Does not initiate network stream for simulated offline dev sessions", () => {
    const simulatedSession: DesktopSession = {
      ...mockTestSession,
      isSimulated: true,
    };
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    startDesktopEventStream(simulatedSession, {
      onRevocation: vi.fn(),
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(isDesktopEventStreamConnected()).toBe(false);
    expect(getDesktopEventStreamStatus()).toBe("DISCONNECTED");
  });

  it("2. Initiates stream with standard Authorization Bearer header and zero URL secrets", async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c;
      },
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      body: readable,
    } as any);

    const onStatusChange = vi.fn();
    startDesktopEventStream(mockTestSession, {
      onRevocation: vi.fn(),
      onStatusChange,
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/desktop/events"),
      expect.objectContaining({
        method: "GET",
        headers: expect.objectContaining({
          Authorization: `Bearer ${mockTestSession.accessToken}`,
          Accept: "text/event-stream",
        }),
      })
    );

    // Initial CONNECTED frame
    const connectedEvent: DesktopTelemetryEvent = {
      type: "CONNECTED",
      userId: mockTestSession.user.id,
      clientDeviceId: mockTestSession.device.id,
      timestamp: Date.now(),
      capabilities: { "support.view": true },
    };

    streamController!.enqueue(encoder.encode(`event: CONNECTED\ndata: ${JSON.stringify(connectedEvent)}\n\n`));

    // Allow microtasks to execute
    await new Promise((r) => setTimeout(r, 20));

    expect(getDesktopEventStreamStatus()).toBe("CONNECTED");
    expect(isDesktopEventStreamConnected()).toBe(true);
  });

  it("3. Immediately triggers lockout and cancels requests on DEVICE_REVOKED event", async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c;
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      body: readable,
    } as any);

    const onRevocation = vi.fn();
    startDesktopEventStream(mockTestSession, { onRevocation });

    await new Promise((r) => setTimeout(r, 20));

    const tCommit = Date.now();
    const revocationEvent: DesktopTelemetryEvent = {
      type: "DEVICE_REVOKED",
      userId: mockTestSession.user.id,
      clientDeviceId: mockTestSession.device.id,
      reason: "ADMIN_REMOTE_KILLSWITCH",
      timestamp: tCommit,
    };

    streamController!.enqueue(
      encoder.encode(`event: DEVICE_REVOKED\ndata: ${JSON.stringify(revocationEvent)}\n\n`)
    );

    await new Promise((r) => setTimeout(r, 30));

    expect(onRevocation).toHaveBeenCalledWith(expect.objectContaining({
      type: "DEVICE_REVOKED",
      reason: "ADMIN_REMOTE_KILLSWITCH",
    }));

    // Invariants: Aborts all in-flight requests, clears secure session, marks disconnected
    expect(desktopHttp.abortAllDesktopRequests).toHaveBeenCalled();
    expect(desktopAuth.clearSecureSession).toHaveBeenCalled();
    expect(getDesktopEventStreamStatus()).toBe("DISCONNECTED");

    // Latency metrics measured
    const metrics = getLatestTelemetryMetrics();
    expect(metrics.measuredLatencyMs).toBeDefined();
    expect(metrics.measuredLatencyMs).toBeGreaterThanOrEqual(0);
    expect(metrics.measuredLatencyMs).toBeLessThan(500); // Target < 500ms
  });

  it("4. Strictly rejects and ignores events targeting a different user (tenant isolation)", async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c;
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      body: readable,
    } as any);

    const onRevocation = vi.fn();
    startDesktopEventStream(mockTestSession, { onRevocation });

    await new Promise((r) => setTimeout(r, 20));

    // Event targeting a DIFFERENT user
    const foreignEvent: DesktopTelemetryEvent = {
      type: "DEVICE_REVOKED",
      userId: "usr_someone_else_999",
      clientDeviceId: "dev_foreign_device",
      reason: "ATTACK_ATTEMPT",
      timestamp: Date.now(),
    };

    streamController!.enqueue(
      encoder.encode(`event: DEVICE_REVOKED\ndata: ${JSON.stringify(foreignEvent)}\n\n`)
    );

    await new Promise((r) => setTimeout(r, 30));

    // Must NOT trigger revocation for current user
    expect(onRevocation).not.toHaveBeenCalled();
    expect(desktopAuth.clearSecureSession).not.toHaveBeenCalled();
    expect(isDesktopEventStreamConnected()).toBe(true);
  });

  it("5. Updates capabilities dynamically on CAPABILITIES_UPDATED without terminating session", async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c;
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      body: readable,
    } as any);

    const onCapabilitiesUpdated = vi.fn();
    const onRevocation = vi.fn();

    startDesktopEventStream(mockTestSession, {
      onRevocation,
      onCapabilitiesUpdated,
    });

    await new Promise((r) => setTimeout(r, 20));

    const updatedCaps = { "support.view": true, "commerce.payments.view": true };
    const capEvent: DesktopTelemetryEvent = {
      type: "CAPABILITIES_UPDATED",
      userId: mockTestSession.user.id,
      capabilities: updatedCaps,
      timestamp: Date.now(),
    };

    streamController!.enqueue(
      encoder.encode(`event: CAPABILITIES_UPDATED\ndata: ${JSON.stringify(capEvent)}\n\n`)
    );

    await new Promise((r) => setTimeout(r, 30));

    expect(onCapabilitiesUpdated).toHaveBeenCalledWith(updatedCaps);
    expect(onRevocation).not.toHaveBeenCalled();
    expect(isDesktopEventStreamConnected()).toBe(true);
  });

  it("6. Explicit stopDesktopEventStream aborts fetch and cleans up state", () => {
    const abortSpy = vi.spyOn(AbortController.prototype, "abort");
    vi.spyOn(globalThis, "fetch").mockReturnValue(new Promise(() => {}));

    startDesktopEventStream(mockTestSession, { onRevocation: vi.fn() });
    expect(getDesktopEventStreamStatus()).toBe("CONNECTING");

    stopDesktopEventStream();

    expect(abortSpy).toHaveBeenCalled();
    expect(getDesktopEventStreamStatus()).toBe("DISCONNECTED");
  });
});

describe("Authentication Race Condition & Session Resurrection Prevention (Step 2)", () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    localStorage.clear();
    await desktopAuth.saveSecureSession(mockTestSession);
  });

  afterEach(() => {
    desktopAuth.cancelActiveSessionRefresh();
    stopDesktopEventStream();
    vi.restoreAllMocks();
  });

  it("1. Normal successful refresh updates tokens and persists to storage", async () => {
    vi.spyOn(desktopHttp, "desktopFetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      text: "{}",
      data: {
        access_token: "refreshed_access_token_1",
        refresh_token: "refreshed_refresh_token_1",
        expires_in: 900,
        capabilities: mockTestSession.capabilities,
      },
    });

    const refreshed = await desktopAuth.refreshDesktopSession(mockTestSession);
    expect(refreshed.accessToken).toBe("refreshed_access_token_1");
    expect(refreshed.refreshToken).toBe("refreshed_refresh_token_1");

    const saved = await desktopAuth.loadSecureSession();
    expect(saved?.accessToken).toBe("refreshed_access_token_1");
  });

  it("2. Multiple simultaneous refresh callers share single-flight mutex safely", async () => {
    let callCount = 0;
    vi.spyOn(desktopHttp, "desktopFetch").mockImplementation(async () => {
      callCount++;
      await new Promise((r) => setTimeout(r, 20));
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        headers: {},
        text: "{}",
        data: {
          access_token: "single_flight_access_token",
          refresh_token: "single_flight_refresh_token",
          expires_in: 900,
        },
      };
    });

    const [res1, res2, res3] = await Promise.all([
      desktopAuth.refreshDesktopSession(mockTestSession),
      desktopAuth.refreshDesktopSession(mockTestSession),
      desktopAuth.refreshDesktopSession(mockTestSession),
    ]);

    expect(callCount).toBe(1);
    expect(res1.accessToken).toBe("single_flight_access_token");
    expect(res2.accessToken).toBe("single_flight_access_token");
    expect(res3.accessToken).toBe("single_flight_access_token");
  });

  it("3. Revocation while token refresh is pending cancels refresh and rejects", async () => {
    let resolveFetch: any;
    vi.spyOn(desktopHttp, "desktopFetch").mockImplementation(() => {
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    });

    // Start in-flight refresh
    const refreshPromise = desktopAuth.refreshDesktopSession(mockTestSession);

    // Revocation arrives while fetch is pending
    desktopAuth.cancelActiveSessionRefresh({ userId: mockTestSession.user.id });

    // Now simulated server response arrives with new tokens
    resolveFetch({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      text: "{}",
      data: {
        access_token: "stale_resurrected_token",
        refresh_token: "stale_resurrected_refresh",
        expires_in: 900,
      },
    });

    // Refresh must reject with SESSION_REFRESH_CANCELLED
    await expect(refreshPromise).rejects.toThrow("SESSION_REFRESH_CANCELLED");
  });

  it("4. Refresh completing after revocation does NOT resurrect or save session to storage", async () => {
    let resolveFetch: any;
    vi.spyOn(desktopHttp, "desktopFetch").mockImplementation(() => {
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    });

    // Start in-flight refresh
    const refreshPromise = desktopAuth.refreshDesktopSession(mockTestSession);

    // Authoritative revocation clears secure session and cancels refresh
    await desktopAuth.clearSecureSession();
    desktopAuth.cancelActiveSessionRefresh({ userId: mockTestSession.user.id });

    // Now delayed fetch resolves
    resolveFetch({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      text: "{}",
      data: {
        access_token: "resurrection_attempt_token",
        refresh_token: "resurrection_attempt_refresh",
        expires_in: 900,
      },
    });

    await expect(refreshPromise).rejects.toThrow("SESSION_REFRESH_CANCELLED");

    // Secure storage MUST remain null and NOT be overwritten with refreshed tokens
    const saved = await desktopAuth.loadSecureSession();
    expect(saved).toBeNull();
  });

  it("5. Logout while refresh is pending cancels refresh and leaves session cleared", async () => {
    let resolveRefreshFetch: any;
    vi.spyOn(desktopHttp, "desktopFetch").mockImplementation((url: string) => {
      if (url.includes("/logout")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          statusText: "OK",
          headers: {},
          text: "{}",
          data: { success: true },
        } as any);
      }
      return new Promise((resolve) => {
        resolveRefreshFetch = resolve;
      });
    });

    const refreshPromise = desktopAuth.refreshDesktopSession(mockTestSession);

    // User explicitly logs out
    await desktopAuth.logoutDesktopSession(mockTestSession);

    // Delayed network response returns
    resolveRefreshFetch({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      text: "{}",
      data: {
        access_token: "logout_race_token",
        refresh_token: "logout_race_refresh",
        expires_in: 900,
      },
    });

    await expect(refreshPromise).rejects.toThrow("SESSION_REFRESH_CANCELLED");
    expect(await desktopAuth.loadSecureSession()).toBeNull();
  });

  it("6. Account switching during refresh discards old user refresh and allows new user", async () => {
    const sessionUser2: DesktopSession = {
      ...mockTestSession,
      user: {
        id: "usr_staff_beta_002",
        name: "Beta Staff",
        email: "beta@edclipse.com",
        role: "ADMINISTRATOR",
        isSuperAdmin: false,
      },
      refreshToken: "refresh_token_user2",
    };

    let resolveFetchUser1: any;
    let resolveFetchUser2: any;

    vi.spyOn(desktopHttp, "desktopFetch").mockImplementation((_url: string, options: any) => {
      const body = typeof options?.body === "string" ? JSON.parse(options.body) : options?.body;
      if (body?.refresh_token === mockTestSession.refreshToken) {
        return new Promise((resolve) => {
          resolveFetchUser1 = resolve;
        });
      }
      return new Promise((resolve) => {
        resolveFetchUser2 = resolve;
      });
    });

    // User 1 starts refresh
    const refresh1 = desktopAuth.refreshDesktopSession(mockTestSession);

    // Account switches to User 2: cancel User 1
    desktopAuth.cancelActiveSessionRefresh({ userId: mockTestSession.user.id });

    // User 2 starts refresh
    const refresh2 = desktopAuth.refreshDesktopSession(sessionUser2);

    // User 1 fetch resolves
    resolveFetchUser1({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      text: "{}",
      data: {
        access_token: "access_user1_stale",
        refresh_token: "refresh_user1_stale",
        expires_in: 900,
      },
    });

    // User 2 fetch resolves
    resolveFetchUser2({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      text: "{}",
      data: {
        access_token: "access_user2_valid",
        refresh_token: "refresh_user2_valid",
        expires_in: 900,
      },
    });

    // User 1's refresh was cancelled
    await expect(refresh1).rejects.toThrow("SESSION_REFRESH_CANCELLED");

    // User 2's refresh succeeded
    const user2Result = await refresh2;
    expect(user2Result.accessToken).toBe("access_user2_valid");
    expect(user2Result.user.id).toBe("usr_staff_beta_002");
  });

  it("7. Revocation during reconnect loop cleanly terminates reconnect", async () => {
    // 1st fetch returns 401 Unauthorized with explicit revocation code
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: false,
      status: 401,
      json: async () => ({ code: "DEVICE_REVOKED" }),
    } as any);

    const onRevocation = vi.fn();
    startDesktopEventStream(mockTestSession, { onRevocation });

    await new Promise((r) => setTimeout(r, 20));

    expect(onRevocation).toHaveBeenCalledWith(expect.objectContaining({
      type: "DEVICE_REVOKED",
    }));
    expect(getDesktopEventStreamStatus()).toBe("DISCONNECTED");
  });

  it("8. Device-specific revocation isolation triggers lockout only for target device", async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c;
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      body: readable,
    } as any);

    const onRevocation = vi.fn();
    startDesktopEventStream(mockTestSession, { onRevocation });
    await new Promise((r) => setTimeout(r, 20));

    // Send DEVICE_REVOKED for current user and current device
    const targetEvent: DesktopTelemetryEvent = {
      type: "DEVICE_REVOKED",
      userId: mockTestSession.user.id,
      clientDeviceId: mockTestSession.device.id,
      reason: "EXPLICIT_ADMIN_REVOKE",
      timestamp: Date.now(),
    };

    streamController!.enqueue(
      encoder.encode(`event: DEVICE_REVOKED\ndata: ${JSON.stringify(targetEvent)}\n\n`)
    );
    await new Promise((r) => setTimeout(r, 20));

    expect(onRevocation).toHaveBeenCalledWith(expect.objectContaining({
      type: "DEVICE_REVOKED",
      clientDeviceId: mockTestSession.device.id,
    }));
    expect(getDesktopEventStreamStatus()).toBe("DISCONNECTED");
  });

  it("9. Staff-wide revocation terminates stream and cancels in-flight work", async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c;
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      body: readable,
    } as any);

    const onRevocation = vi.fn();
    startDesktopEventStream(mockTestSession, { onRevocation });
    await new Promise((r) => setTimeout(r, 20));

    const staffRevokeEvent: DesktopTelemetryEvent = {
      type: "STAFF_REVOKED",
      userId: mockTestSession.user.id,
      reason: "STAFF_SUSPENDED_BY_SUPERADMIN",
      timestamp: Date.now(),
    };

    streamController!.enqueue(
      encoder.encode(`event: STAFF_REVOKED\ndata: ${JSON.stringify(staffRevokeEvent)}\n\n`)
    );
    await new Promise((r) => setTimeout(r, 20));

    expect(onRevocation).toHaveBeenCalledWith(expect.objectContaining({
      type: "STAFF_REVOKED",
    }));
    expect(getDesktopEventStreamStatus()).toBe("DISCONNECTED");
  });

  it("10. Stale events from a previous session are strictly discarded", async () => {
    const encoder = new TextEncoder();
    let streamController: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c;
      },
    });

    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      body: readable,
    } as any);

    const onRevocation = vi.fn();
    startDesktopEventStream(mockTestSession, { onRevocation });
    await new Promise((r) => setTimeout(r, 20));

    // Frame with mismatched user ID from prior session
    const staleEvent: DesktopTelemetryEvent = {
      type: "DEVICE_REVOKED",
      userId: "usr_previous_session_old_user",
      clientDeviceId: mockTestSession.device.id,
      reason: "STALE_FRAME",
      timestamp: Date.now() - 50000,
    };

    streamController!.enqueue(
      encoder.encode(`event: DEVICE_REVOKED\ndata: ${JSON.stringify(staleEvent)}\n\n`)
    );
    await new Promise((r) => setTimeout(r, 20));

    expect(onRevocation).not.toHaveBeenCalled();
    expect(isDesktopEventStreamConnected()).toBe(true);
  });

  it("11. Network failure triggers RECONNECTING state without destroying valid session", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Network drop"));

    startDesktopEventStream(mockTestSession, { onRevocation: vi.fn() });
    await new Promise((r) => setTimeout(r, 20));

    expect(getDesktopEventStreamStatus()).toBe("RECONNECTING");
    // Session is NOT wiped on transient network failure
    const saved = await desktopAuth.loadSecureSession();
    expect(saved).not.toBeNull();
  });

  it("12. Silent connection watchdog abort triggers reconnect rather than remaining permanently dead", async () => {
    vi.useFakeTimers();
    let aborted = false;
    let streamController: ReadableStreamDefaultController<Uint8Array>;
    const readable = new ReadableStream<Uint8Array>({
      start(c) {
        streamController = c;
      },
    });

    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init: any) => {
      init?.signal?.addEventListener("abort", () => {
        aborted = true;
        try {
          streamController?.error(new Error("The operation was aborted."));
        } catch {}
      });
      return Promise.resolve({
        ok: true,
        status: 200,
        body: readable,
      } as any);
    });

    startDesktopEventStream(mockTestSession, { onRevocation: vi.fn() });

    // Fast-forward 36 seconds past the 35s watchdog
    await vi.advanceTimersByTimeAsync(36000);

    expect(aborted).toBe(true);
    expect(getDesktopEventStreamStatus()).toBe("RECONNECTING");
    vi.useRealTimers();
  });
});

