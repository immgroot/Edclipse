import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  fetchDesktopAuditLogDetail,
  fetchDesktopAuditLogs,
  AuditDeviceRevokedError,
  AuditStaffRevokedError,
  AuditSessionExpiredError,
  AuditPermissionDeniedError,
  AuditApiError,
} from "../services/desktopAudit";
import * as desktopHttp from "../services/desktopHttp";
import * as desktopAuth from "../services/desktopAuth";
import { DesktopSession } from "../types";

vi.mock("../services/desktopHttp", () => ({
  desktopFetch: vi.fn(),
}));

vi.mock("../services/desktopAuth", () => ({
  clearSecureSession: vi.fn(),
  refreshDesktopSession: vi.fn(),
}));

describe("Desktop Audit Service - Token Refresh & Resilience", () => {
  const realSession: DesktopSession = {
    accessToken: "valid_access_token_123",
    refreshToken: "valid_refresh_token_456",
    expiresAt: Date.now() + 600_000,
    user: {
      id: "usr_admin_01",
      name: "Elena Rostova",
      email: "elena.r@edclipse.org",
      role: "HEAD_ADMINISTRATOR",
      isSuperAdmin: false,
    },
    device: {
      id: "dev_02_admin",
      label: "Admin ThinkPad X1",
      status: "ACTIVE",
      registeredAt: "2026-02-15T00:00:00.000Z",
      lastSeenAt: "2026-10-19T14:30:00.000Z",
    },
    capabilities: { "security.audit.view": true },
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fetchDesktopAuditLogDetail: preserves session on transient network failure during refresh", async () => {
    // 1st call returns 401 expired
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 401,
      data: { error: "TOKEN_EXPIRED", message: "Token has expired." },
    } as any);

    // Token refresh fails with transient network error (status 503)
    vi.mocked(desktopAuth.refreshDesktopSession).mockRejectedValueOnce({
      status: 503,
      message: "Service Unavailable",
    });

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditApiError);

    // Verify session was NOT cleared
    expect(desktopAuth.clearSecureSession).not.toHaveBeenCalled();
  });

  it("fetchDesktopAuditLogDetail: preserves session on server 500 error", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 500,
      data: { error: "INTERNAL_ERROR", message: "Database failure." },
    } as any);

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditApiError);

    expect(desktopAuth.clearSecureSession).not.toHaveBeenCalled();
  });

  it("fetchDesktopAuditLogDetail: evicts session on 401 with STAFF_REVOKED", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 401,
      data: { error: "STAFF_REVOKED", message: "Staff account standing has been revoked." },
    } as any);

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditStaffRevokedError);

    expect(desktopAuth.clearSecureSession).toHaveBeenCalledTimes(1);
    expect(desktopAuth.refreshDesktopSession).not.toHaveBeenCalled();
  });

  it("fetchDesktopAuditLogDetail: evicts session on 401 with DEVICE_REVOKED", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 401,
      data: { error: "DEVICE_REVOKED", message: "Device has been revoked." },
    } as any);

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditDeviceRevokedError);

    expect(desktopAuth.clearSecureSession).toHaveBeenCalledTimes(1);
    expect(desktopAuth.refreshDesktopSession).not.toHaveBeenCalled();
  });

  it("fetchDesktopAuditLogDetail: evicts session when refresh token is permanently rejected (401/403)", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 401,
      data: { error: "UNAUTHORIZED", message: "Access token expired." },
    } as any);

    vi.mocked(desktopAuth.refreshDesktopSession).mockRejectedValueOnce({
      status: 401,
      message: "Refresh token expired",
    });

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditSessionExpiredError);

    expect(desktopAuth.clearSecureSession).toHaveBeenCalledTimes(1);
  });

  it("fetchDesktopAuditLogDetail: retries once with new access token on successful refresh", async () => {
    // 1st call returns 401
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 401,
      data: { error: "TOKEN_EXPIRED", message: "Expired." },
    } as any);

    // Refresh succeeds
    const newSession: DesktopSession = {
      ...realSession,
      accessToken: "brand_new_token_789",
    };
    vi.mocked(desktopAuth.refreshDesktopSession).mockResolvedValueOnce(newSession);

    // Retry call returns 200 with detail
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 200,
      data: {
        success: true,
        log: {
          id: "aud_log_001",
          action: "DESKTOP_DEVICE_REVOKED",
          category: "SECURITY",
          severity: "CRITICAL",
        },
      },
    } as any);

    const onSessionUpdate = vi.fn();
    const result = await fetchDesktopAuditLogDetail(realSession, "aud_log_001", {
      onSessionUpdate,
    });

    expect(result.success).toBe(true);
    expect(result.log?.id).toBe("aud_log_001");
    expect(onSessionUpdate).toHaveBeenCalledWith(newSession);
    expect(desktopAuth.clearSecureSession).not.toHaveBeenCalled();
    expect(desktopHttp.desktopFetch).toHaveBeenCalledTimes(2);
  });

  it("fetchDesktopAuditLogs: fails closed without returning mock records for real staff sessions on network error", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockRejectedValueOnce(
      new Error("ECONNREFUSED")
    );

    await expect(
      fetchDesktopAuditLogs(realSession, { page: 1, limit: 25 })
    ).rejects.toThrow(AuditApiError);

    // Must never return simulated data
    expect(desktopAuth.clearSecureSession).not.toHaveBeenCalled();
  });

  it("fetchDesktopAuditLogDetail: evicts session on 403 with DEVICE_REVOKED", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 403,
      data: { error: "DEVICE_REVOKED", message: "Desktop device revoked by administrator." },
    } as any);

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditDeviceRevokedError);

    expect(desktopAuth.clearSecureSession).toHaveBeenCalledTimes(1);
  });

  it("fetchDesktopAuditLogDetail: evicts session on 403 with STAFF_REVOKED", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 403,
      data: { error: "STAFF_REVOKED", message: "Staff account suspended." },
    } as any);

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditStaffRevokedError);

    expect(desktopAuth.clearSecureSession).toHaveBeenCalledTimes(1);
  });

  it("fetchDesktopAuditLogs: evicts session on 403 with STAFF_REVOKED", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 403,
      data: { error: "STAFF_REVOKED", message: "Staff account standing revoked." },
    } as any);

    await expect(
      fetchDesktopAuditLogs(realSession, { page: 1, limit: 25 })
    ).rejects.toThrow(AuditStaffRevokedError);

    expect(desktopAuth.clearSecureSession).toHaveBeenCalledTimes(1);
  });

  it("fetchDesktopAuditLogDetail: throws AuditPermissionDeniedError on ordinary 403 without clearing session", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 403,
      data: {
        error: "INSUFFICIENT_CAPABILITY:security.audit.view",
        message: "Forbidden: Missing capability security.audit.view",
        requiredCapability: "security.audit.view",
      },
    } as any);

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditPermissionDeniedError);

    expect(desktopAuth.clearSecureSession).not.toHaveBeenCalled();
  });

  it("fetchDesktopAuditLogDetail: handles malformed error body on 403 gracefully without clearing session", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 403,
      data: null,
    } as any);

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditPermissionDeniedError);

    expect(desktopAuth.clearSecureSession).not.toHaveBeenCalled();
  });

  it("fetchDesktopAuditLogDetail: preserves session credentials on HTTP 500 error", async () => {
    vi.mocked(desktopHttp.desktopFetch).mockResolvedValueOnce({
      status: 500,
      data: { error: "INTERNAL_ERROR", message: "PostgreSQL query timeout." },
    } as any);

    await expect(
      fetchDesktopAuditLogDetail(realSession, "aud_log_001")
    ).rejects.toThrow(AuditApiError);

    expect(desktopAuth.clearSecureSession).not.toHaveBeenCalled();
  });
});
