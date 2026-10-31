-- ==============================================================================
-- EDCLIPSE PHASE 4.1: RESEND DELIVERY OBSERVABILITY & CORRELATION MIGRATION
-- Migration Name: 20261101120000_email_webhook_events
-- Idempotent, forward-only DDL for PostgreSQL 16
-- ==============================================================================

-- 1. AlterTable: Add delivery tracking summary fields to Notification
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailProviderId" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailStatus" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailDeliveredAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailBouncedAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailBounceReason" TEXT;

-- CreateIndex: Index emailProviderId on Notification
CREATE INDEX IF NOT EXISTS "Notification_emailProviderId_idx" ON "Notification"("emailProviderId");

-- 2. CreateTable: EmailDeliveryAttempt for preserving per-attempt retry history and provider correlation
CREATE TABLE IF NOT EXISTS "EmailDeliveryAttempt" (
    "id" TEXT NOT NULL,
    "notificationId" TEXT NOT NULL,
    "attemptNumber" INTEGER NOT NULL DEFAULT 1,
    "providerMessageId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "recipientMasked" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "bouncedAt" TIMESTAMP(3),
    "bounceReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailDeliveryAttempt_pkey" PRIMARY KEY ("id")
);

-- Foreign Key: EmailDeliveryAttempt -> Notification (Cascade delete on user cleanup)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'EmailDeliveryAttempt_notificationId_fkey'
    ) THEN
        ALTER TABLE "EmailDeliveryAttempt" 
        ADD CONSTRAINT "EmailDeliveryAttempt_notificationId_fkey" 
        FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- CreateIndex: Unique providerMessageId on EmailDeliveryAttempt
CREATE UNIQUE INDEX IF NOT EXISTS "EmailDeliveryAttempt_providerMessageId_key" ON "EmailDeliveryAttempt"("providerMessageId");

-- CreateIndex: Indexes on EmailDeliveryAttempt
CREATE INDEX IF NOT EXISTS "EmailDeliveryAttempt_notificationId_idx" ON "EmailDeliveryAttempt"("notificationId");
CREATE INDEX IF NOT EXISTS "EmailDeliveryAttempt_providerMessageId_idx" ON "EmailDeliveryAttempt"("providerMessageId");
CREATE INDEX IF NOT EXISTS "EmailDeliveryAttempt_status_idx" ON "EmailDeliveryAttempt"("status");

-- 3. CreateTable: EmailWebhookEvent for Resend delivery audit and deduplication
CREATE TABLE IF NOT EXISTS "EmailWebhookEvent" (
    "id" TEXT NOT NULL,
    "svixId" TEXT NOT NULL,
    "emailProviderId" TEXT,
    "eventType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROCESSED',
    "recipientMasked" TEXT,
    "bounceType" TEXT,
    "bounceMessage" TEXT,
    "notificationId" TEXT,
    "attemptId" TEXT,
    "eventCreatedAt" TIMESTAMP(3) NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "errorMessage" TEXT,

    CONSTRAINT "EmailWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: Unique svixId for idempotent replay defense
CREATE UNIQUE INDEX IF NOT EXISTS "EmailWebhookEvent_svixId_key" ON "EmailWebhookEvent"("svixId");

-- CreateIndex: Indexes for lookup and retention pruning
CREATE INDEX IF NOT EXISTS "EmailWebhookEvent_emailProviderId_idx" ON "EmailWebhookEvent"("emailProviderId");
CREATE INDEX IF NOT EXISTS "EmailWebhookEvent_eventType_idx" ON "EmailWebhookEvent"("eventType");
CREATE INDEX IF NOT EXISTS "EmailWebhookEvent_notificationId_idx" ON "EmailWebhookEvent"("notificationId");
CREATE INDEX IF NOT EXISTS "EmailWebhookEvent_attemptId_idx" ON "EmailWebhookEvent"("attemptId");
CREATE INDEX IF NOT EXISTS "EmailWebhookEvent_processedAt_idx" ON "EmailWebhookEvent"("processedAt");
