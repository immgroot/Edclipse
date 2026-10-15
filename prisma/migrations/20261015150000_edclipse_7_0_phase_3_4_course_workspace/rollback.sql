-- ==============================================================================
-- EDCLIPSE 7.0 — PHASE 3.4 COURSE WORKSPACE ROLLBACK SCRIPT
-- Migration: 20261015150000_edclipse_7_0_phase_3_4_course_workspace (ROLLBACK)
-- ==============================================================================
-- Safely removes all D3.4 workspace tables, indexes, and constraints.
-- Pre-existing core tables (Course, Lecture, User, Order, Payment) are 100% untouched.
-- Reverse dependency order ensures zero foreign key violation errors on drop.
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
