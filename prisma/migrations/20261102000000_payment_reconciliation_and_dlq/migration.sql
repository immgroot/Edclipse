-- ==============================================================================
-- EDCLIPSE PHASE 4.2: COMMERCIAL PAYMENT RECONCILIATION & DEAD-LETTER QUEUE (DLQ)
-- Migration Name: 20261102000000_payment_reconciliation_and_dlq
-- Idempotent, forward-only additive DDL with strict PostgreSQL 16 integrity constraints
-- ==============================================================================

-- 1. CreateTable: PaymentReconciliationBatch
CREATE TABLE IF NOT EXISTS "PaymentReconciliationBatch" (
    "id" TEXT NOT NULL,
    "bankAccountId" TEXT NOT NULL,
    "uploadedByUserId" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "fileFormat" TEXT NOT NULL,
    "fileChecksum" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "statementStartDate" TIMESTAMP(3),
    "statementEndDate" TIMESTAMP(3),
    "totalLines" INTEGER NOT NULL DEFAULT 0,
    "totalCreditsMinor" BIGINT NOT NULL DEFAULT 0,
    "totalDebitsMinor" BIGINT NOT NULL DEFAULT 0,
    "matchedCount" INTEGER NOT NULL DEFAULT 0,
    "settledCount" INTEGER NOT NULL DEFAULT 0,
    "unmatchedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateLinesCount" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'PKR',
    "metadataJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReconciliationBatch_pkey" PRIMARY KEY ("id")
);

-- 2. CreateTable: PaymentReconciliationLine
CREATE TABLE IF NOT EXISTS "PaymentReconciliationLine" (
    "id" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "lineNumber" INTEGER NOT NULL,
    "lineFingerprint" TEXT NOT NULL,
    "fingerprintType" TEXT NOT NULL DEFAULT 'AUTHORITATIVE_TXID',
    "bankTransactionId" TEXT,
    "bookingDate" TIMESTAMP(3) NOT NULL,
    "valueDate" TIMESTAMP(3),
    "amountMinor" BIGINT NOT NULL,
    "balanceAfterMinor" BIGINT,
    "direction" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "rawNarrative" TEXT NOT NULL,
    "extractedReference" TEXT,
    "counterpartyName" TEXT,
    "counterpartyAccount" TEXT,
    "suggestedOrderId" TEXT,
    "suggestedPaymentAttemptId" TEXT,
    "matchConfidence" INTEGER,
    "matchReasonsJson" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UNMATCHED',
    "settledByUserId" TEXT,
    "settledAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReconciliationLine_pkey" PRIMARY KEY ("id")
);

-- 3. CreateTable: PaymentDeadLetterJob
CREATE TABLE IF NOT EXISTS "PaymentDeadLetterJob" (
    "id" TEXT NOT NULL,
    "jobType" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "orderId" TEXT,
    "paymentAttemptId" TEXT,
    "webhookEventId" TEXT,
    "payloadJson" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "maxAttempts" INTEGER NOT NULL DEFAULT 5,
    "backoffExponent" DOUBLE PRECISION NOT NULL DEFAULT 2.0,
    "nextRetryAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "errorCode" TEXT,
    "errorCategory" TEXT,
    "lastError" TEXT,
    "lastErrorDetailsJson" TEXT,
    "diagnosticMetadataJson" TEXT,
    "resolvedByUserId" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolutionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentDeadLetterJob_pkey" PRIMARY KEY ("id")
);

-- Indexes & Unique Constraints on PaymentReconciliationBatch
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_bankAccountId_createdAt_idx" ON "PaymentReconciliationBatch"("bankAccountId", "createdAt");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_uploadedByUserId_idx" ON "PaymentReconciliationBatch"("uploadedByUserId");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_fileChecksum_idx" ON "PaymentReconciliationBatch"("fileChecksum");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationBatch_status_idx" ON "PaymentReconciliationBatch"("status");

-- Indexes & Unique Constraints on PaymentReconciliationLine
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_lineFingerprint_idx" ON "PaymentReconciliationLine"("lineFingerprint");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_batchId_status_idx" ON "PaymentReconciliationLine"("batchId", "status");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_suggestedOrderId_idx" ON "PaymentReconciliationLine"("suggestedOrderId");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_bookingDate_idx" ON "PaymentReconciliationLine"("bookingDate");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_status_idx" ON "PaymentReconciliationLine"("status");
CREATE INDEX IF NOT EXISTS "PaymentReconciliationLine_fingerprintType_idx" ON "PaymentReconciliationLine"("fingerprintType");

-- Partial Unique Indexes for Authoritative & Balance-Continuity Deduplication
-- Allows multiple AMBIGUOUS rows without uniqueness collision while strictly preventing duplicates for identifiable tiers
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliationLine_authoritative_txid_key" 
ON "PaymentReconciliationLine"("lineFingerprint") 
WHERE "fingerprintType" = 'AUTHORITATIVE_TXID';

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentReconciliationLine_balance_continuity_key" 
ON "PaymentReconciliationLine"("lineFingerprint") 
WHERE "fingerprintType" = 'BALANCE_CONTINUITY';

-- Indexes on PaymentDeadLetterJob
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_state_nextRetryAt_idx" ON "PaymentDeadLetterJob"("state", "nextRetryAt");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_orderId_idx" ON "PaymentDeadLetterJob"("orderId");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_paymentAttemptId_idx" ON "PaymentDeadLetterJob"("paymentAttemptId");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_webhookEventId_idx" ON "PaymentDeadLetterJob"("webhookEventId");
CREATE INDEX IF NOT EXISTS "PaymentDeadLetterJob_errorCode_idx" ON "PaymentDeadLetterJob"("errorCode");

-- Foreign Keys: PaymentReconciliationBatch -> BankAccount & User (RESTRICT: financial provenance preserved)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_bankAccountId_fkey'
    ) THEN
        ALTER TABLE "PaymentReconciliationBatch" 
        ADD CONSTRAINT "PaymentReconciliationBatch_bankAccountId_fkey" 
        FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_uploadedByUserId_fkey'
    ) THEN
        ALTER TABLE "PaymentReconciliationBatch" 
        ADD CONSTRAINT "PaymentReconciliationBatch_uploadedByUserId_fkey" 
        FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

-- Foreign Keys: PaymentReconciliationLine -> Batch & Order
-- Note: batchId FK uses ON DELETE RESTRICT to guarantee financial transaction records are never silently cascaded away
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_batchId_fkey'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine" 
        ADD CONSTRAINT "PaymentReconciliationLine_batchId_fkey" 
        FOREIGN KEY ("batchId") REFERENCES "PaymentReconciliationBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_suggestedOrderId_fkey'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine" 
        ADD CONSTRAINT "PaymentReconciliationLine_suggestedOrderId_fkey" 
        FOREIGN KEY ("suggestedOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- Foreign Keys: PaymentDeadLetterJob -> Order, PaymentAttempt, PaymentWebhookEvent (SET NULL: preserves DLQ records for audit)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_orderId_fkey'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob" 
        ADD CONSTRAINT "PaymentDeadLetterJob_orderId_fkey" 
        FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_paymentAttemptId_fkey'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob" 
        ADD CONSTRAINT "PaymentDeadLetterJob_paymentAttemptId_fkey" 
        FOREIGN KEY ("paymentAttemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_webhookEventId_fkey'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob" 
        ADD CONSTRAINT "PaymentDeadLetterJob_webhookEventId_fkey" 
        FOREIGN KEY ("webhookEventId") REFERENCES "PaymentWebhookEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- ==============================================================================
-- FINANCIAL INTEGRITY CHECK CONSTRAINTS
-- ==============================================================================

-- 1. Batch Status Check Constraint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_status_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationBatch"
        ADD CONSTRAINT "PaymentReconciliationBatch_status_check"
        CHECK (status IN ('UPLOADED', 'PARSED', 'PROCESSING', 'COMPLETED', 'FAILED'));
    END IF;
END $$;

-- 2. Batch Currency Check Constraint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_currency_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationBatch"
        ADD CONSTRAINT "PaymentReconciliationBatch_currency_check"
        CHECK (currency IN ('USD', 'PKR', 'INR'));
    END IF;
END $$;

-- 3. Batch Totals Non-Negative Check Constraint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationBatch_totals_positive_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationBatch"
        ADD CONSTRAINT "PaymentReconciliationBatch_totals_positive_check"
        CHECK ("totalCreditsMinor" >= 0 AND "totalDebitsMinor" >= 0);
    END IF;
END $$;

-- 4. Line Status Check Constraint (Includes AMBIGUOUS_DUPLICATE)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_status_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine"
        ADD CONSTRAINT "PaymentReconciliationLine_status_check"
        CHECK (status IN ('UNMATCHED', 'SUGGESTED', 'MANUALLY_MATCHED', 'SETTLED', 'IGNORED', 'DUPLICATE', 'AMBIGUOUS_DUPLICATE'));
    END IF;
END $$;

-- 5. Line Direction Check Constraint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_direction_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine"
        ADD CONSTRAINT "PaymentReconciliationLine_direction_check"
        CHECK (direction IN ('CREDIT', 'DEBIT'));
    END IF;
END $$;

-- 6. Line Currency Check Constraint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_currency_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine"
        ADD CONSTRAINT "PaymentReconciliationLine_currency_check"
        CHECK (currency IN ('USD', 'PKR', 'INR'));
    END IF;
END $$;

-- 7. Line Amount Positive Check Constraint (Financial invariant: minor unit amount must be strictly positive)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_amountMinor_positive_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine"
        ADD CONSTRAINT "PaymentReconciliationLine_amountMinor_positive_check"
        CHECK ("amountMinor" > 0);
    END IF;
END $$;

-- 8. Line Match Confidence Range Check (0 to 100 or NULL)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_matchConfidence_range_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine"
        ADD CONSTRAINT "PaymentReconciliationLine_matchConfidence_range_check"
        CHECK ("matchConfidence" IS NULL OR ("matchConfidence" >= 0 AND "matchConfidence" <= 100));
    END IF;
END $$;

-- 9. Line Fingerprint Type Check Constraint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentReconciliationLine_fingerprintType_check'
    ) THEN
        ALTER TABLE "PaymentReconciliationLine"
        ADD CONSTRAINT "PaymentReconciliationLine_fingerprintType_check"
        CHECK ("fingerprintType" IN ('AUTHORITATIVE_TXID', 'BALANCE_CONTINUITY', 'AMBIGUOUS'));
    END IF;
END $$;

-- 10. DLQ Job Type Check Constraint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_jobType_check'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob"
        ADD CONSTRAINT "PaymentDeadLetterJob_jobType_check"
        CHECK ("jobType" IN ('WEBHOOK_FULFILLMENT', 'ASYNC_PROVISIONING', 'RECONCILIATION_SYNC'));
    END IF;
END $$;

-- 11. DLQ State Check Constraint
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_state_check'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob"
        ADD CONSTRAINT "PaymentDeadLetterJob_state_check"
        CHECK (state IN ('PENDING', 'PROCESSING', 'RETRYING', 'EXHAUSTED_QUARANTINED', 'RESOLVED', 'DISCARDED'));
    END IF;
END $$;

-- 12. DLQ Attempts Bounded Range Check (0 <= attempts <= maxAttempts)
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_attempts_bounds_check'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob"
        ADD CONSTRAINT "PaymentDeadLetterJob_attempts_bounds_check"
        CHECK (attempts >= 0 AND attempts <= "maxAttempts");
    END IF;
END $$;

-- 13. DLQ Max Attempts Positive Check
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_maxAttempts_positive_check'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob"
        ADD CONSTRAINT "PaymentDeadLetterJob_maxAttempts_positive_check"
        CHECK ("maxAttempts" > 0);
    END IF;
END $$;

-- 14. DLQ Error Category Check
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'PaymentDeadLetterJob_errorCategory_check'
    ) THEN
        ALTER TABLE "PaymentDeadLetterJob"
        ADD CONSTRAINT "PaymentDeadLetterJob_errorCategory_check"
        CHECK ("errorCategory" IS NULL OR "errorCategory" IN ('TRANSIENT_INFRASTRUCTURE', 'CONCURRENCY_CONFLICT', 'BUSINESS_REJECTION', 'UPSTREAM_PROVIDER'));
    END IF;
END $$;
