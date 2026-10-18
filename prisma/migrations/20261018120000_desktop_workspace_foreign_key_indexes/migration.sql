-- ==============================================================================
-- EDCLIPSE 7.0 — PHASE 1J: DESKTOP WORKSPACE FOREIGN KEY INDEXES
-- Migration: 20261018120000_desktop_workspace_foreign_key_indexes
-- ==============================================================================
-- Provides leading-column B-Tree index coverage for unindexed foreign keys
-- introduced during the v1.2.1 Desktop Curriculum Workspace additions:
-- 1. Folder.parentId (self-referential hierarchy foreign key)
-- 2. WorkspaceUploadJob.targetFolderId (folder relation foreign key)
-- 3. WorkspaceUploadJob.assetId (asset relation foreign key)
--
-- Safety Guarantees:
-- - 100% Additive DDL.
-- - ZERO mutations, drops, or locks to existing tables.
-- - Idempotent via IF NOT EXISTS.
-- ==============================================================================

-- CreateIndex: Folder.parentId
CREATE INDEX IF NOT EXISTS "Folder_parentId_idx" ON "Folder"("parentId");

-- CreateIndex: WorkspaceUploadJob.targetFolderId
CREATE INDEX IF NOT EXISTS "WorkspaceUploadJob_targetFolderId_idx" ON "WorkspaceUploadJob"("targetFolderId");

-- CreateIndex: WorkspaceUploadJob.assetId
CREATE INDEX IF NOT EXISTS "WorkspaceUploadJob_assetId_idx" ON "WorkspaceUploadJob"("assetId");
