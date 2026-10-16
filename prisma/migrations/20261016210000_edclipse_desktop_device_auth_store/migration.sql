-- ==============================================================================
-- EDCLIPSE 7.0 — DESKTOP DEVICE TRUST & RFC 7636 PKCE AUTHENTICATION STORE
-- Migration: 20261016210000_edclipse_desktop_device_auth_store
-- ==============================================================================
-- Architecture:
-- 1. DesktopAuthCode: Ephemeral, single-use, PKCE-bound authorization codes (2m TTL)
-- 2. DesktopDevice: Privacy-conscious workstation registration & 30-day rotating refresh tokens
--
-- Safety Guarantees:
-- - 100% Additive DDL with IF NOT EXISTS.
-- - ZERO mutations or drops to existing tables (User, UserSession, TrustedDevice, Course).
-- - Foreign key constraints reference existing User(id) with safe cascades.
-- - Tokens stored exclusively as SHA-256 hashes (never plaintext).
-- ==============================================================================

-- CreateTable: DesktopAuthCode
CREATE TABLE IF NOT EXISTS "DesktopAuthCode" (
    "id" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "codeChallenge" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientDeviceId" TEXT NOT NULL,
    "deviceLabel" TEXT NOT NULL,
    "redirectUri" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DesktopAuthCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable: DesktopDevice
CREATE TABLE IF NOT EXISTS "DesktopDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clientDeviceId" TEXT NOT NULL,
    "deviceLabel" TEXT NOT NULL,
    "osVersion" TEXT,
    "appVersion" TEXT,
    "ipAddress" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "refreshTokenHash" TEXT,
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" TEXT,

    CONSTRAINT "DesktopDevice_pkey" PRIMARY KEY ("id")
);

-- Indices for DesktopAuthCode
CREATE UNIQUE INDEX IF NOT EXISTS "DesktopAuthCode_codeHash_key" ON "DesktopAuthCode"("codeHash");
CREATE INDEX IF NOT EXISTS "DesktopAuthCode_codeHash_idx" ON "DesktopAuthCode"("codeHash");
CREATE INDEX IF NOT EXISTS "DesktopAuthCode_expiresAt_idx" ON "DesktopAuthCode"("expiresAt");
CREATE INDEX IF NOT EXISTS "DesktopAuthCode_userId_idx" ON "DesktopAuthCode"("userId");

-- Indices for DesktopDevice
CREATE UNIQUE INDEX IF NOT EXISTS "DesktopDevice_refreshTokenHash_key" ON "DesktopDevice"("refreshTokenHash");
CREATE UNIQUE INDEX IF NOT EXISTS "DesktopDevice_userId_clientDeviceId_key" ON "DesktopDevice"("userId", "clientDeviceId");
CREATE INDEX IF NOT EXISTS "DesktopDevice_userId_idx" ON "DesktopDevice"("userId");
CREATE INDEX IF NOT EXISTS "DesktopDevice_clientDeviceId_idx" ON "DesktopDevice"("clientDeviceId");
CREATE INDEX IF NOT EXISTS "DesktopDevice_refreshTokenHash_idx" ON "DesktopDevice"("refreshTokenHash");
CREATE INDEX IF NOT EXISTS "DesktopDevice_status_idx" ON "DesktopDevice"("status");

-- AddForeignKey DesktopAuthCode -> User
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'DesktopAuthCode_userId_fkey'
    ) THEN
        ALTER TABLE "DesktopAuthCode" ADD CONSTRAINT "DesktopAuthCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- AddForeignKey DesktopDevice -> User
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'DesktopDevice_userId_fkey'
    ) THEN
        ALTER TABLE "DesktopDevice" ADD CONSTRAINT "DesktopDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
