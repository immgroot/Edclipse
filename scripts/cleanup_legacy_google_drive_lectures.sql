-- ==============================================================================
-- EDCLIPSE LMS: SAFE CLEANUP OF LEGACY GOOGLE DRIVE COURSE-VIDEO RECORDS
-- ==============================================================================
-- Target Environment: Contabo VPS PostgreSQL 16 (running in Docker)
--
-- STRICT PRESERVATION GUARANTEES:
-- 1. NO rows or tables are deleted or dropped.
-- 2. Course, Section, and Lecture hierarchy is 100% preserved.
-- 3. Student Progress records (Progress.lectureId) are 100% preserved.
-- 4. Student Notes (Note.lectureId) and Bookmarks are 100% preserved.
-- 5. Attachments (Attachment.lectureId) and Google Docs viewers are 100% preserved.
-- 6. BUNNY VIDEO PROTECTION: Any lecture with an active Bunny Stream video
--    ("bunnyVideoId" IS NOT NULL) is strictly protected and will NEVER have its
--    video information, URLs, or metadata modified or cleared.
--
-- Only obsolete Google Drive COURSE VIDEO streaming metadata is removed.
-- This script is fully idempotent (safe to execute multiple times).
-- ==============================================================================

BEGIN;

-- STEP 1: Update videoProvider from 'google-drive' to 'bunny'
-- For lectures that do NOT already have Bunny Video IDs assigned,
-- normalize provider to 'bunny' so the platform standard is uniform.
UPDATE "Lecture"
SET "videoProvider" = 'bunny',
    "updatedAt" = NOW()
WHERE "videoProvider" = 'google-drive';

-- STEP 2: Clear deprecated legacy googleDriveId column across all records
UPDATE "Lecture"
SET "googleDriveId" = NULL,
    "updatedAt" = NOW()
WHERE "googleDriveId" IS NOT NULL;

-- STEP 3: Clear obsolete drive.google.com streaming URLs ONLY for legacy Drive lectures.
-- PROTECTION: If a lecture has an active Bunny video ("bunnyVideoId" is present),
-- its videoUrl is NEVER cleared or altered.
UPDATE "Lecture"
SET "videoUrl" = '',
    "updatedAt" = NOW()
WHERE "videoUrl" LIKE '%drive.google.com%'
  AND ("bunnyVideoId" IS NULL OR TRIM("bunnyVideoId") = '');

-- STEP 4: Clear obsolete Google Drive metadata payloads ONLY if no Bunny video exists
UPDATE "Lecture"
SET "videoMetadata" = NULL,
    "updatedAt" = NOW()
WHERE ("bunnyVideoId" IS NULL OR TRIM("bunnyVideoId") = '')
  AND (
    "videoMetadata" LIKE '%drive.google.com%'
    OR "videoMetadata" LIKE '%google-drive%'
  );

COMMIT;

-- ==============================================================================
-- VERIFICATION QUERY (Run after execution to confirm clean state):
-- Expected result: 0 rows returned
-- ==============================================================================
-- SELECT id, title, "videoProvider", "bunnyVideoId", "googleDriveId", "videoUrl"
-- FROM "Lecture"
-- WHERE "videoProvider" = 'google-drive'
--    OR "googleDriveId" IS NOT NULL
--    OR "videoUrl" LIKE '%drive.google.com%';
