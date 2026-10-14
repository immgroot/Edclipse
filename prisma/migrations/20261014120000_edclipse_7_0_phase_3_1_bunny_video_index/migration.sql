-- ==============================================================================
-- EDCLIPSE 7.0 — PHASE 3.1: BUNNY VIDEO MANAGEMENT & GUID INDEX
-- Migration: 20261014120000_edclipse_7_0_phase_3_1_bunny_video_index
-- ==============================================================================
-- Additive DDL:
-- 1. Creates B-Tree index on Lecture(bunnyVideoId) for fast cross-referencing
--    and duplicate video attachment prevention.
-- Zero DROP TABLE, zero DROP COLUMN, zero data mutation.
-- ==============================================================================

-- CreateIndex
CREATE INDEX IF NOT EXISTS "Lecture_bunnyVideoId_idx" ON "Lecture"("bunnyVideoId");
