-- AlterTable: Add email provider delivery tracking fields to Notification
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailProviderId" TEXT;
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailStatus" TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailDeliveredAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailBouncedAt" TIMESTAMP(3);
ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailBounceReason" TEXT;

-- CreateIndex: Index emailProviderId on Notification
CREATE INDEX IF NOT EXISTS "Notification_emailProviderId_idx" ON "Notification"("emailProviderId");

-- CreateTable: EmailWebhookEvent for Resend delivery event audit and deduplication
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
CREATE INDEX IF NOT EXISTS "EmailWebhookEvent_processedAt_idx" ON "EmailWebhookEvent"("processedAt");
