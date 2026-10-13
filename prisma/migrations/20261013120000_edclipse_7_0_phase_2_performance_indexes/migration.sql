-- ============================================================================
-- EDCLIPSE 7.0 — PHASE 2: DATABASE & PERFORMANCE OPTIMIZATION
-- Migration: 20261013120000_edclipse_7_0_phase_2_performance_indexes
-- ============================================================================
-- Additive, non-destructive index migration covering all 32 previously
-- unindexed foreign keys and high-impact composite query-path indexes.
--
-- OPERATIONAL NOTE FOR LARGE PRODUCTION TABLES:
-- Prisma Migrate wraps migration files in a transaction block, where PostgreSQL
-- does not permit CREATE INDEX CONCURRENTLY. Because every statement below uses
-- CREATE INDEX IF NOT EXISTS with Prisma's canonical index names, operators on
-- high-traffic / large-table deployments may optionally pre-create these
-- indexes online outside a transaction prior to running `prisma migrate deploy`
-- using:
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS "<IndexName>" ON "<Table>"(...);
-- When `prisma migrate deploy` subsequently runs this migration, PostgreSQL
-- will detect the pre-built indexes and complete in <5ms as a no-op.
-- ============================================================================

SET lock_timeout = '5s';
SET statement_timeout = '30s';

-- 1. User: Staff RBAC foreign keys & admin directory filter/sort composites
CREATE INDEX IF NOT EXISTS "User_staffBranchId_idx" ON "User"("staffBranchId");
CREATE INDEX IF NOT EXISTS "User_staffRoleId_idx" ON "User"("staffRoleId");
CREATE INDEX IF NOT EXISTS "User_role_status_idx" ON "User"("role", "status");
CREATE INDEX IF NOT EXISTS "User_status_createdAt_idx" ON "User"("status", "createdAt");

-- 2. Course: Catalog status + sortOrder and status + category composites
CREATE INDEX IF NOT EXISTS "Course_status_sortOrder_idx" ON "Course"("status", "sortOrder");
CREATE INDEX IF NOT EXISTS "Course_status_category_idx" ON "Course"("status", "category");

-- 3. Section & Lecture: Foreign keys + published curriculum ordering composites
CREATE INDEX IF NOT EXISTS "Section_courseId_status_sortOrder_idx" ON "Section"("courseId", "status", "sortOrder");
CREATE INDEX IF NOT EXISTS "Lecture_sectionId_status_sortOrder_idx" ON "Lecture"("sectionId", "status", "sortOrder");

-- 4. Progress, Note, Bookmark, Attachment: Learner activity foreign keys & composites
CREATE INDEX IF NOT EXISTS "Progress_lectureId_idx" ON "Progress"("lectureId");
CREATE INDEX IF NOT EXISTS "Progress_userId_lastWatchedAt_idx" ON "Progress"("userId", "lastWatchedAt");

CREATE INDEX IF NOT EXISTS "Note_userId_updatedAt_idx" ON "Note"("userId", "updatedAt");
CREATE INDEX IF NOT EXISTS "Note_lectureId_idx" ON "Note"("lectureId");
CREATE INDEX IF NOT EXISTS "Note_courseId_idx" ON "Note"("courseId");

CREATE INDEX IF NOT EXISTS "Bookmark_userId_courseId_idx" ON "Bookmark"("userId", "courseId");
CREATE INDEX IF NOT EXISTS "Bookmark_lectureId_idx" ON "Bookmark"("lectureId");
CREATE INDEX IF NOT EXISTS "Bookmark_courseId_idx" ON "Bookmark"("courseId");

CREATE INDEX IF NOT EXISTS "Attachment_lectureId_idx" ON "Attachment"("lectureId");

-- 5. Enrollment, Payment, Order, WalletTransaction, SubscriptionPeriod: Commerce & Entitlements
CREATE INDEX IF NOT EXISTS "Enrollment_userId_status_idx" ON "Enrollment"("userId", "status");
CREATE INDEX IF NOT EXISTS "Enrollment_paymentId_idx" ON "Enrollment"("paymentId");

CREATE INDEX IF NOT EXISTS "Payment_courseId_idx" ON "Payment"("courseId");
CREATE INDEX IF NOT EXISTS "Payment_offerId_idx" ON "Payment"("offerId");
CREATE INDEX IF NOT EXISTS "Payment_tierId_idx" ON "Payment"("tierId");

CREATE INDEX IF NOT EXISTS "Order_courseId_idx" ON "Order"("courseId");
CREATE INDEX IF NOT EXISTS "Order_tierId_idx" ON "Order"("tierId");
CREATE INDEX IF NOT EXISTS "Order_offerId_idx" ON "Order"("offerId");

CREATE INDEX IF NOT EXISTS "WalletTransaction_userId_createdAt_idx" ON "WalletTransaction"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "WalletTransaction_paymentId_idx" ON "WalletTransaction"("paymentId");

CREATE INDEX IF NOT EXISTS "SubscriptionPeriod_userId_status_expiresAt_idx" ON "SubscriptionPeriod"("userId", "status", "expiresAt");
CREATE INDEX IF NOT EXISTS "SubscriptionPeriod_offerId_idx" ON "SubscriptionPeriod"("offerId");
CREATE INDEX IF NOT EXISTS "SubscriptionPeriod_tierId_idx" ON "SubscriptionPeriod"("tierId");
CREATE INDEX IF NOT EXISTS "SubscriptionPeriod_paymentId_idx" ON "SubscriptionPeriod"("paymentId");

-- 6. Referral, RewardRedemption, Notification
CREATE INDEX IF NOT EXISTS "Referral_paymentId_idx" ON "Referral"("paymentId");
CREATE INDEX IF NOT EXISTS "RewardRedemption_subscriptionPeriodId_idx" ON "RewardRedemption"("subscriptionPeriodId");

CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_idx" ON "Notification"("userId", "isRead");
CREATE INDEX IF NOT EXISTS "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");

-- 7. Staff Operations 2.0 & Support Desk Foreign Keys & Composites
CREATE INDEX IF NOT EXISTS "PlatformInvitation_invitedByAdminId_idx" ON "PlatformInvitation"("invitedByAdminId");
CREATE INDEX IF NOT EXISTS "StaffTeam_teamLeadId_idx" ON "StaffTeam"("teamLeadId");
CREATE INDEX IF NOT EXISTS "TemporaryPermissionGrant_grantorId_idx" ON "TemporaryPermissionGrant"("grantorId");
CREATE INDEX IF NOT EXISTS "TemporaryPermissionGrant_revokedById_idx" ON "TemporaryPermissionGrant"("revokedById");
CREATE INDEX IF NOT EXISTS "PermissionRequest_reviewedById_idx" ON "PermissionRequest"("reviewedById");
CREATE INDEX IF NOT EXISTS "StaffDelegation_delegatorId_idx" ON "StaffDelegation"("delegatorId");
CREATE INDEX IF NOT EXISTS "SensitiveActionApproval_requesterId_idx" ON "SensitiveActionApproval"("requesterId");
CREATE INDEX IF NOT EXISTS "SensitiveActionApproval_approverId_idx" ON "SensitiveActionApproval"("approverId");

CREATE INDEX IF NOT EXISTS "SupportConversation_userId_updatedAt_idx" ON "SupportConversation"("userId", "updatedAt");
CREATE INDEX IF NOT EXISTS "SupportMessage_conversationId_isInternalNote_createdAt_idx" ON "SupportMessage"("conversationId", "isInternalNote", "createdAt");
