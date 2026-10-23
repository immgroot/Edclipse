-- CreateTable
CREATE TABLE IF NOT EXISTS "BunnyWebhookEvent" (
    "id" TEXT NOT NULL,
    "videoGuid" TEXT NOT NULL,
    "videoLibraryId" TEXT NOT NULL,
    "rawStatusCode" INTEGER NOT NULL,
    "statusName" TEXT,
    "payloadHash" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RECEIVED',
    "processingResult" TEXT,
    "error" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "BunnyWebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BunnyWebhookEvent_videoGuid_rawStatusCode_idx" ON "BunnyWebhookEvent"("videoGuid", "rawStatusCode");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BunnyWebhookEvent_payloadHash_idx" ON "BunnyWebhookEvent"("payloadHash");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BunnyWebhookEvent_status_idx" ON "BunnyWebhookEvent"("status");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "BunnyWebhookEvent_receivedAt_idx" ON "BunnyWebhookEvent"("receivedAt");
