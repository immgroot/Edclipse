-- ==============================================================================
-- EDCLIPSE 7.0 — PHASE 3.4: COURSE WORKSPACE, UNIFIED ASSETS & CLOUD STORAGE
-- Migration: 20261015150000_edclipse_7_0_phase_3_4_course_workspace
-- ==============================================================================
-- Architecture:
-- 1. Workspace: Course-oriented storage boundaries & default workspaces
-- 2. Folder: Materialized path hierarchy with depth limits & soft-delete
-- 3. Asset: Canonical multi-provider educational asset repository (Bunny Stream, Bunny Storage, Local)
-- 4. AssetPlacement: Many-to-many folder-to-asset placements with custom names & sort order
-- 5. CourseAssociation: Course-level curriculum asset bindings
-- 6. LectureAssociation: Lecture-level video, attachment, and note links
-- 7. AssetVersion: Version history and revision tracking
-- 8. WorkspaceUploadJob: Asynchronous chunked/streaming upload job tracking
-- 9. WorkspaceAuditEvent: Cryptographic & RBAC audit trail for file/folder operations
--
-- Safety Guarantees:
-- - 100% Additive DDL.
-- - ZERO mutations or drops to existing tables (User, Course, Lecture, Order, Payment).
-- - Foreign key constraints reference existing Course(id) and Lecture(id) with safe cascades.
-- ==============================================================================

-- CreateTable: Workspace
CREATE TABLE IF NOT EXISTS "Workspace" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "courseId" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Workspace_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Folder
CREATE TABLE IF NOT EXISTS "Folder" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "depth" INTEGER NOT NULL DEFAULT 0,
    "color" TEXT,
    "icon" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Folder_pkey" PRIMARY KEY ("id")
);

-- CreateTable: Asset
CREATE TABLE IF NOT EXISTS "Asset" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'bunny_stream',
    "providerRef" TEXT NOT NULL,
    "providerLibraryId" TEXT,
    "fileName" TEXT,
    "fileSize" BIGINT NOT NULL DEFAULT 0,
    "mimeType" TEXT,
    "extension" TEXT,
    "duration" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "width" INTEGER NOT NULL DEFAULT 0,
    "height" INTEGER NOT NULL DEFAULT 0,
    "thumbnailUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'READY',
    "metadata" TEXT,
    "isDeleted" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AssetPlacement
CREATE TABLE IF NOT EXISTS "AssetPlacement" (
    "id" TEXT NOT NULL,
    "folderId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "customName" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssetPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateTable: CourseAssociation
CREATE TABLE IF NOT EXISTS "CourseAssociation" (
    "id" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'PRIMARY',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CourseAssociation_pkey" PRIMARY KEY ("id")
);

-- CreateTable: LectureAssociation
CREATE TABLE IF NOT EXISTS "LectureAssociation" (
    "id" TEXT NOT NULL,
    "lectureId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'PRIMARY_VIDEO',
    "isDownloadable" BOOLEAN NOT NULL DEFAULT false,
    "studentVisibility" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LectureAssociation_pkey" PRIMARY KEY ("id")
);

-- CreateTable: AssetVersion
CREATE TABLE IF NOT EXISTS "AssetVersion" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL DEFAULT 1,
    "fileSize" BIGINT NOT NULL DEFAULT 0,
    "providerRef" TEXT NOT NULL,
    "changeSummary" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable: WorkspaceUploadJob
CREATE TABLE IF NOT EXISTS "WorkspaceUploadJob" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "targetFolderId" TEXT,
    "assetId" TEXT,
    "fileName" TEXT NOT NULL,
    "fileSize" BIGINT NOT NULL DEFAULT 0,
    "mimeType" TEXT,
    "provider" TEXT NOT NULL,
    "providerTicket" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "progressPct" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceUploadJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable: WorkspaceAuditEvent
CREATE TABLE IF NOT EXISTS "WorkspaceAuditEvent" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" TEXT,
    "actorId" TEXT,
    "actorEmail" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkspaceAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndexes
CREATE UNIQUE INDEX IF NOT EXISTS "Workspace_slug_key" ON "Workspace"("slug");
CREATE INDEX IF NOT EXISTS "Workspace_courseId_idx" ON "Workspace"("courseId");

CREATE INDEX IF NOT EXISTS "Folder_workspaceId_parentId_idx" ON "Folder"("workspaceId", "parentId");
CREATE INDEX IF NOT EXISTS "Folder_path_idx" ON "Folder"("path");
CREATE INDEX IF NOT EXISTS "Folder_isDeleted_idx" ON "Folder"("isDeleted");

CREATE INDEX IF NOT EXISTS "Asset_workspaceId_type_status_idx" ON "Asset"("workspaceId", "type", "status");
CREATE INDEX IF NOT EXISTS "Asset_provider_providerRef_idx" ON "Asset"("provider", "providerRef");
CREATE INDEX IF NOT EXISTS "Asset_isDeleted_idx" ON "Asset"("isDeleted");

CREATE INDEX IF NOT EXISTS "AssetPlacement_folderId_sortOrder_idx" ON "AssetPlacement"("folderId", "sortOrder");
CREATE INDEX IF NOT EXISTS "AssetPlacement_assetId_idx" ON "AssetPlacement"("assetId");
CREATE UNIQUE INDEX IF NOT EXISTS "AssetPlacement_folderId_assetId_key" ON "AssetPlacement"("folderId", "assetId");

CREATE INDEX IF NOT EXISTS "CourseAssociation_courseId_idx" ON "CourseAssociation"("courseId");
CREATE INDEX IF NOT EXISTS "CourseAssociation_assetId_idx" ON "CourseAssociation"("assetId");
CREATE UNIQUE INDEX IF NOT EXISTS "CourseAssociation_courseId_assetId_key" ON "CourseAssociation"("courseId", "assetId");

CREATE INDEX IF NOT EXISTS "LectureAssociation_lectureId_idx" ON "LectureAssociation"("lectureId");
CREATE INDEX IF NOT EXISTS "LectureAssociation_assetId_idx" ON "LectureAssociation"("assetId");
CREATE UNIQUE INDEX IF NOT EXISTS "LectureAssociation_lectureId_assetId_key" ON "LectureAssociation"("lectureId", "assetId");

CREATE INDEX IF NOT EXISTS "AssetVersion_assetId_idx" ON "AssetVersion"("assetId");
CREATE UNIQUE INDEX IF NOT EXISTS "AssetVersion_assetId_versionNumber_key" ON "AssetVersion"("assetId", "versionNumber");

CREATE INDEX IF NOT EXISTS "WorkspaceUploadJob_workspaceId_status_idx" ON "WorkspaceUploadJob"("workspaceId", "status");

CREATE INDEX IF NOT EXISTS "WorkspaceAuditEvent_workspaceId_createdAt_idx" ON "WorkspaceAuditEvent"("workspaceId", "createdAt");
CREATE INDEX IF NOT EXISTS "WorkspaceAuditEvent_entityId_idx" ON "WorkspaceAuditEvent"("entityId");

-- AddForeignKeys (wrapped with DO blocks for idempotency)
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Workspace_courseId_fkey') THEN
        ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Folder_workspaceId_fkey') THEN
        ALTER TABLE "Folder" ADD CONSTRAINT "Folder_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Folder_parentId_fkey') THEN
        ALTER TABLE "Folder" ADD CONSTRAINT "Folder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Folder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'Asset_workspaceId_fkey') THEN
        ALTER TABLE "Asset" ADD CONSTRAINT "Asset_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AssetPlacement_folderId_fkey') THEN
        ALTER TABLE "AssetPlacement" ADD CONSTRAINT "AssetPlacement_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "Folder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AssetPlacement_assetId_fkey') THEN
        ALTER TABLE "AssetPlacement" ADD CONSTRAINT "AssetPlacement_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CourseAssociation_courseId_fkey') THEN
        ALTER TABLE "CourseAssociation" ADD CONSTRAINT "CourseAssociation_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'CourseAssociation_assetId_fkey') THEN
        ALTER TABLE "CourseAssociation" ADD CONSTRAINT "CourseAssociation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LectureAssociation_lectureId_fkey') THEN
        ALTER TABLE "LectureAssociation" ADD CONSTRAINT "LectureAssociation_lectureId_fkey" FOREIGN KEY ("lectureId") REFERENCES "Lecture"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'LectureAssociation_assetId_fkey') THEN
        ALTER TABLE "LectureAssociation" ADD CONSTRAINT "LectureAssociation_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'AssetVersion_assetId_fkey') THEN
        ALTER TABLE "AssetVersion" ADD CONSTRAINT "AssetVersion_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WorkspaceUploadJob_workspaceId_fkey') THEN
        ALTER TABLE "WorkspaceUploadJob" ADD CONSTRAINT "WorkspaceUploadJob_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WorkspaceUploadJob_targetFolderId_fkey') THEN
        ALTER TABLE "WorkspaceUploadJob" ADD CONSTRAINT "WorkspaceUploadJob_targetFolderId_fkey" FOREIGN KEY ("targetFolderId") REFERENCES "Folder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WorkspaceUploadJob_assetId_fkey') THEN
        ALTER TABLE "WorkspaceUploadJob" ADD CONSTRAINT "WorkspaceUploadJob_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WorkspaceAuditEvent_workspaceId_fkey') THEN
        ALTER TABLE "WorkspaceAuditEvent" ADD CONSTRAINT "WorkspaceAuditEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;
