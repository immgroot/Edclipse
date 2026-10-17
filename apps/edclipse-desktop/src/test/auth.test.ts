import { describe, it, expect, beforeEach } from "vitest";
import {
  generateRandomString,
  deriveCodeChallenge,
  getOrCreateClientDeviceId,
  saveSecureSession,
  loadSecureSession,
  clearSecureSession,
} from "../services/desktopAuth";
import { DesktopSession } from "../types";

describe("Desktop Authentication State Management", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  describe("RFC 7636 PKCE Derivation", () => {
    it("generates random high-entropy strings of specified length", () => {
      const verifier64 = generateRandomString(64);
      expect(verifier64).toHaveLength(64);
      expect(verifier64).toMatch(/^[A-Za-z0-9\-._~]+$/);

      const verifier32 = generateRandomString(32);
      expect(verifier32).toHaveLength(32);
      expect(verifier64).not.toEqual(verifier32);
    });

    it("derives deterministic URL-safe Base64 SHA-256 code challenge from verifier", async () => {
      const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
      const challenge = await deriveCodeChallenge(verifier);

      expect(challenge).toBeTruthy();
      expect(typeof challenge).toBe("string");
      // Must be URL-safe (no +, /, or =)
      expect(challenge).not.toContain("+");
      expect(challenge).not.toContain("/");
      expect(challenge).not.toContain("=");

      // Re-derivation with same verifier produces exact match
      const challenge2 = await deriveCodeChallenge(verifier);
      expect(challenge2).toBe(challenge);
    });

    it("produces distinct challenges for distinct verifiers", async () => {
      const v1 = generateRandomString(64);
      const v2 = generateRandomString(64);

      const c1 = await deriveCodeChallenge(v1);
      const c2 = await deriveCodeChallenge(v2);

      expect(c1).not.toBe(c2);
    });
  });

  describe("Client Device ID Generation & Persistence", () => {
    it("generates a new client device ID on first call and persists in localStorage", () => {
      expect(localStorage.getItem("edclipse_client_device_id")).toBeNull();

      const deviceId = getOrCreateClientDeviceId();
      expect(deviceId).toMatch(/^dvc_/);
      expect(localStorage.getItem("edclipse_client_device_id")).toBe(deviceId);

      // Subsequent call returns identical persisted ID
      const secondCall = getOrCreateClientDeviceId();
      expect(secondCall).toBe(deviceId);
    });
  });

  describe("Secure Session Storage & Clearance", () => {
    const mockSession: DesktopSession = {
      accessToken: "mock.jwt.access.token",
      refreshToken: "mock_refresh_token_uuid",
      expiresAt: Math.floor(Date.now() / 1000) + 900, // 15 mins
      user: {
        id: "usr_founder_1",
        email: "founder@edclipse.com",
        name: "Edclipse Founder",
        role: "FOUNDER",
        isSuperAdmin: true,
      },
      device: {
        id: "dvc_workstation_1",
        label: "Windows Workstation (RTX 5080)",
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

    it("saves and loads desktop session accurately", async () => {
      await saveSecureSession(mockSession);

      const loaded = await loadSecureSession();
      expect(loaded).not.toBeNull();
      expect(loaded?.accessToken).toBe(mockSession.accessToken);
      expect(loaded?.user.email).toBe("founder@edclipse.com");
      expect(loaded?.user.role).toBe("FOUNDER");
      expect(loaded?.device?.status).toBe("ACTIVE");
      expect(loaded?.capabilities["content.curriculum.view"]).toBe(true);
    });

    it("clears desktop session and purges local credentials", async () => {
      await saveSecureSession(mockSession);
      expect(await loadSecureSession()).not.toBeNull();

      await clearSecureSession();
      const loadedAfterClear = await loadSecureSession();
      expect(loadedAfterClear).toBeNull();
      expect(localStorage.getItem("edclipse_desktop_active_session")).toBeNull();
    });
  });
});
