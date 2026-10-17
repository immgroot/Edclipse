import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  validateDesktopSession,
  refreshDesktopSession,
  logoutDesktopSession,
  saveSecureSession,
  loadSecureSession,
} from "../services/desktopAuth";
import * as desktopHttp from "../services/desktopHttp";
import { DesktopSession } from "../types";

describe("Desktop Session Expiry, Refresh & Revocation", () => {
  const baseSession: DesktopSession = {
    accessToken: "valid_access_token",
    refreshToken: "valid_refresh_token",
    expiresAt: Date.now() + 900000,
    user: {
      id: "usr_instructor_1",
      email: "instructor@edclipse.com",
      name: "Lead Instructor",
      role: "INSTRUCTOR",
      isSuperAdmin: false,
    },
    device: {
      id: "dvc_studio_workstation",
      label: "Studio Workstation",
      status: "ACTIVE",
      registeredAt: new Date().toISOString(),
      lastSeenAt: new Date().toISOString(),
    },
    capabilities: {
      "content.curriculum.view": true,
      "content.curriculum.sections.create": true,
    },
    isSimulated: false,
  };

  beforeEach(async () => {
    localStorage.clear();
    await saveSecureSession(baseSession);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates active session and updates capabilities on 200 OK", async () => {
    vi.spyOn(desktopHttp, "desktopFetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      text: "{}",
      data: {
        user: { ...baseSession.user, name: "Updated Instructor Name" },
        device: { ...baseSession.device, status: "ACTIVE" },
        capabilities: { ...baseSession.capabilities, "security.audit.view": true },
      },
    });

    const result = await validateDesktopSession(baseSession, "https://edclipse.com");
    expect(result.valid).toBe(true);
    expect(result.session?.user.name).toBe("Updated Instructor Name");
    expect(result.session?.capabilities["security.audit.view"]).toBe(true);

    const saved = await loadSecureSession();
    expect(saved?.user.name).toBe("Updated Instructor Name");
  });

  it("auto-refreshes session when initial validation returns 401 Unauthorized", async () => {
    // 1st call: /api/desktop/me returns 401
    // 2nd call: /api/desktop/auth/refresh returns 200 with new tokens
    // 3rd call: /api/desktop/me retry with new token returns 200
    const desktopFetchSpy = vi.spyOn(desktopHttp, "desktopFetch")
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        text: '{"error":"TOKEN_EXPIRED"}',
        data: { error: "TOKEN_EXPIRED" },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: {},
        text: "{}",
        data: {
          access_token: "new_fresh_access_token",
          refresh_token: "new_fresh_refresh_token",
          expires_in: 900,
          capabilities: baseSession.capabilities,
        },
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: "OK",
        headers: {},
        text: "{}",
        data: {
          user: baseSession.user,
          device: baseSession.device,
          capabilities: baseSession.capabilities,
        },
      });

    const result = await validateDesktopSession(baseSession, "https://edclipse.com");
    expect(result.valid).toBe(true);
    expect(result.session?.accessToken).toBe("new_fresh_access_token");
    expect(result.session?.refreshToken).toBe("new_fresh_refresh_token");

    const saved = await loadSecureSession();
    expect(saved?.accessToken).toBe("new_fresh_access_token");
    expect(desktopFetchSpy).toHaveBeenCalledTimes(3);
  });

  it("fails validation when token refresh is rejected (device revoked)", async () => {
    // 1st call: /api/desktop/me returns 401
    // 2nd call: /api/desktop/auth/refresh returns 401 DEVICE_REVOKED
    vi.spyOn(desktopHttp, "desktopFetch")
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        text: '{"error":"DEVICE_REVOKED"}',
        data: { error: "DEVICE_REVOKED" },
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: "Unauthorized",
        headers: {},
        text: '{"error":"DEVICE_REVOKED"}',
        data: { error: "DEVICE_REVOKED" },
      });

    const result = await validateDesktopSession(baseSession, "https://edclipse.com");
    expect(result.valid).toBe(false);
    expect(result.reason).toBe("REFRESH_FAILED");
  });

  it("deduplicates concurrent refresh calls via single-flight mutex", async () => {
    const desktopFetchSpy = vi.spyOn(desktopHttp, "desktopFetch").mockImplementation(async () => {
      await new Promise((r) => setTimeout(r, 50));
      return {
        ok: true,
        status: 200,
        statusText: "OK",
        headers: {},
        text: "{}",
        data: {
          access_token: "mutex_shared_token",
          refresh_token: "mutex_shared_refresh",
          expires_in: 900,
        },
      };
    });

    // Launch 3 parallel refreshDesktopSession calls
    const [res1, res2, res3] = await Promise.all([
      refreshDesktopSession(baseSession, "https://edclipse.com"),
      refreshDesktopSession(baseSession, "https://edclipse.com"),
      refreshDesktopSession(baseSession, "https://edclipse.com"),
    ]);

    expect(res1.accessToken).toBe("mutex_shared_token");
    expect(res2.accessToken).toBe("mutex_shared_token");
    expect(res3.accessToken).toBe("mutex_shared_token");
    // Ensure only 1 HTTP request was dispatched across all 3 concurrent requests
    expect(desktopFetchSpy).toHaveBeenCalledTimes(1);
  });

  it("preserves session offline on server 5xx errors or network disconnection", async () => {
    // Server returns 503 Service Unavailable
    vi.spyOn(desktopHttp, "desktopFetch").mockResolvedValueOnce({
      ok: false,
      status: 503,
      statusText: "Service Unavailable",
      headers: {},
      text: "Server Maintenance",
      data: null,
    });

    const res503 = await validateDesktopSession(baseSession, "https://edclipse.com");
    expect(res503.valid).toBe(true);
    expect(res503.offline).toBe(true);

    // Network connection throws TypeError: Failed to fetch
    vi.spyOn(desktopHttp, "desktopFetch").mockRejectedValueOnce(new Error("Failed to fetch"));
    const resNetError = await validateDesktopSession(baseSession, "https://edclipse.com");
    expect(resNetError.valid).toBe(true);
    expect(resNetError.offline).toBe(true);
  });

  it("logoutDesktopSession aborts in-flight requests and purges session from disk", async () => {
    const abortSpy = vi.spyOn(desktopHttp, "abortAllDesktopRequests");
    const fetchSpy = vi.spyOn(desktopHttp, "desktopFetch").mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: "OK",
      headers: {},
      text: "{}",
      data: { success: true },
    });

    await logoutDesktopSession(baseSession, "https://edclipse.com");

    expect(abortSpy).toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://edclipse.com/api/desktop/auth/logout",
      expect.objectContaining({ method: "POST" })
    );
    expect(await loadSecureSession()).toBeNull();
  });
});
