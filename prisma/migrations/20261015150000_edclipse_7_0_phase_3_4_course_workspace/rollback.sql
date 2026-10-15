-- ==============================================================================
-- EDCLIPSE 7.0 — PHASE 3.4 COURSE WORKSPACE DISASTER RECOVERY ROLLBACK SCRIPT
-- Migration: 20261015150000_edclipse_7_0_phase_3_4_course_workspace (EMERGENCY ABORT ONLY)
-- ==============================================================================
-- ⚠️ CAUTION: DO NOT USE THIS SCRIPT FOR STANDARD APPLICATION ROLLBACKS!
-- 
-- DEFAULT PRODUCTION RECOVERY PROCEDURE:
-- 1. Standard application rollback is NON-DESTRUCTIVE: Revert the application container
--    image to commit 6ce3335 (Phase D3.3.5 production stable).
-- 2. Because Phase D3.4 migration is 100% ADDITIVE, the 9 workspace tables remain
--    inert in PostgreSQL with zero interference to existing courses, users, or payments.
-- 3. Preserving the tables ensures ZERO DATA LOSS of uploaded assets, folder trees,
--    or audit logs created during testing or deployment.
--
-- THIS SCRIPT IS RESERVED ONLY FOR:
-- - Hard database corruption requiring a full schema wipe of Phase D3.4 tables.
-- - Explicit owner-mandated migration abort before production asset ingestion.
-- - Pre-existing core tables (Course, Lecture, User, Order, Payment) are NOT dropped.
-- ==============================================================================

BEGIN;

DROP TABLE IF EXISTS "WorkspaceAuditEvent" CASCADE;
DROP TABLE IF EXISTS "WorkspaceUploadJob" CASCADE;
DROP TABLE IF EXISTS "AssetVersion" CASCADE;
DROP TABLE IF EXISTS "LectureAssociation" CASCADE;
DROP TABLE IF EXISTS "CourseAssociation" CASCADE;
DROP TABLE IF EXISTS "AssetPlacement" CASCADE;
DROP TABLE IF EXISTS "Asset" CASCADE;
DROP TABLE IF EXISTS "Folder" CASCADE;
DROP TABLE IF EXISTS "Workspace" CASCADE;

COMMIT;
