-- ==============================================================================
-- EDCLIPSE ARCHITECTURE LOCK 2.0 — ADDITIVE MIGRATION SCRIPT
-- Strictly additive. No DROP TABLE, DROP COLUMN, or destructive operations.
-- ==============================================================================

-- 1. User Additions
ALTER TABLE "User"
ADD COLUMN IF NOT EXISTS "trialStatus" TEXT NOT NULL DEFAULT 'ELIGIBLE',
ADD COLUMN IF NOT EXISTS "trialCourseLimitOverride" INTEGER,
ADD COLUMN IF NOT EXISTS "trialDurationDaysOverride" INTEGER,
ADD COLUMN IF NOT EXISTS "trialDurationValueOverride" INTEGER,
ADD COLUMN IF NOT EXISTS "trialDurationUnitOverride" TEXT,
ADD COLUMN IF NOT EXISTS "trialDurationValueSnapshot" INTEGER,
ADD COLUMN IF NOT EXISTS "trialDurationUnitSnapshot" TEXT,
ADD COLUMN IF NOT EXISTS "trialCourseLimitSnapshot" INTEGER,
ADD COLUMN IF NOT EXISTS "trialAbuseScore" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN IF NOT EXISTS "trialAbuseFlags" TEXT;

-- 2. Course Additions
ALTER TABLE "Course"
ADD COLUMN IF NOT EXISTS "categoryId" TEXT;

CREATE INDEX IF NOT EXISTS "Course_categoryId_idx" ON "Course"("categoryId");

-- 3. CourseAccessRule Additions
ALTER TABLE "CourseAccessRule"
ADD COLUMN IF NOT EXISTS "isAllowanceEligible" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "allowanceCost" INTEGER NOT NULL DEFAULT 1;

-- 4. MembershipTier Additions
ALTER TABLE "MembershipTier"
ADD COLUMN IF NOT EXISTS "accessMode" TEXT NOT NULL DEFAULT 'SELECTED_COURSE_RULES';

-- 5. Enrollment Additions
ALTER TABLE "Enrollment"
ADD COLUMN IF NOT EXISTS "isTrialEnrollment" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "allowanceCost" INTEGER NOT NULL DEFAULT 1;

-- 6. New Model: CourseCategory
CREATE TABLE IF NOT EXISTS "CourseCategory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL UNIQUE,
    "slug" TEXT NOT NULL UNIQUE,
    "description" TEXT,
    "icon" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "CourseCategory_slug_idx" ON "CourseCategory"("slug");
CREATE INDEX IF NOT EXISTS "CourseCategory_displayOrder_idx" ON "CourseCategory"("displayOrder");
CREATE INDEX IF NOT EXISTS "CourseCategory_isActive_idx" ON "CourseCategory"("isActive");

-- Add foreign key constraint from Course to CourseCategory
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'Course_categoryId_fkey'
    ) THEN
        ALTER TABLE "Course" 
        ADD CONSTRAINT "Course_categoryId_fkey" 
        FOREIGN KEY ("categoryId") REFERENCES "CourseCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 7. New Model: HomepageRow
CREATE TABLE IF NOT EXISTS "HomepageRow" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "rowType" TEXT NOT NULL DEFAULT 'CURATED_COURSES',
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "configJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "HomepageRow_displayOrder_idx" ON "HomepageRow"("displayOrder");
CREATE INDEX IF NOT EXISTS "HomepageRow_isActive_idx" ON "HomepageRow"("isActive");

-- 8. New Model: HomepageRowCourse
CREATE TABLE IF NOT EXISTS "HomepageRowCourse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rowId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "HomepageRowCourse_rowId_fkey" FOREIGN KEY ("rowId") REFERENCES "HomepageRow"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HomepageRowCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "HomepageRowCourse_rowId_courseId_key" UNIQUE ("rowId", "courseId")
);

CREATE INDEX IF NOT EXISTS "HomepageRowCourse_rowId_idx" ON "HomepageRowCourse"("rowId");
CREATE INDEX IF NOT EXISTS "HomepageRowCourse_courseId_idx" ON "HomepageRowCourse"("courseId");
CREATE INDEX IF NOT EXISTS "HomepageRowCourse_sortOrder_idx" ON "HomepageRowCourse"("sortOrder");

-- 9. New Model: CourseReview
CREATE TABLE IF NOT EXISTS "CourseReview" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "courseId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "title" TEXT,
    "content" TEXT NOT NULL,
    "verificationType" TEXT NOT NULL DEFAULT 'VERIFIED_PURCHASE',
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "helpfulCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CourseReview_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CourseReview_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CourseReview_courseId_userId_key" UNIQUE ("courseId", "userId")
);

CREATE INDEX IF NOT EXISTS "CourseReview_courseId_idx" ON "CourseReview"("courseId");
CREATE INDEX IF NOT EXISTS "CourseReview_userId_idx" ON "CourseReview"("userId");
CREATE INDEX IF NOT EXISTS "CourseReview_status_idx" ON "CourseReview"("status");
CREATE INDEX IF NOT EXISTS "CourseReview_rating_idx" ON "CourseReview"("rating");

-- 10. New Model: RecentlyViewedCourse
CREATE TABLE IF NOT EXISTS "RecentlyViewedCourse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "viewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RecentlyViewedCourse_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RecentlyViewedCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RecentlyViewedCourse_userId_courseId_key" UNIQUE ("userId", "courseId")
);

CREATE INDEX IF NOT EXISTS "RecentlyViewedCourse_userId_viewedAt_idx" ON "RecentlyViewedCourse"("userId", "viewedAt" DESC);
CREATE INDEX IF NOT EXISTS "RecentlyViewedCourse_courseId_idx" ON "RecentlyViewedCourse"("courseId");

-- 11. Idempotent Backfill: Ensure all published courses have fail-closed rules for all active tiers
INSERT INTO "CourseAccessRule" ("id", "courseId", "tierId", "isIncluded", "isAllowanceEligible", "allowanceCost", "isPurchasable", "isTrialEligible", "createdAt", "updatedAt")
SELECT 
    'car_' || substr(md5(random()::text || clock_timestamp()::text), 1, 24),
    c.id,
    t.id,
    false,
    false,
    1,
    true,
    true,
    NOW(),
    NOW()
FROM "Course" c
CROSS JOIN "MembershipTier" t
WHERE NOT EXISTS (
    SELECT 1 FROM "CourseAccessRule" car 
    WHERE car."courseId" = c.id AND car."tierId" = t.id
);

-- 12. Course Promotional Sale Pricing Additions
ALTER TABLE "Course"
ADD COLUMN IF NOT EXISTS "salePriceMinor" INTEGER,
ADD COLUMN IF NOT EXISTS "salePricePKRMinor" INTEGER,
ADD COLUMN IF NOT EXISTS "salePriceINRMinor" INTEGER,
ADD COLUMN IF NOT EXISTS "saleStartsAt" TIMESTAMP(3),
ADD COLUMN IF NOT EXISTS "saleEndsAt" TIMESTAMP(3);

-- 13. New Model: CourseWishlist
CREATE TABLE IF NOT EXISTS "CourseWishlist" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CourseWishlist_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CourseWishlist_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CourseWishlist_userId_courseId_key" UNIQUE ("userId", "courseId")
);

CREATE INDEX IF NOT EXISTS "CourseWishlist_userId_idx" ON "CourseWishlist"("userId");
CREATE INDEX IF NOT EXISTS "CourseWishlist_courseId_idx" ON "CourseWishlist"("courseId");

-- 14. New Models: LearningTrack & TrackCourse
CREATE TABLE IF NOT EXISTS "LearningTrack" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL UNIQUE,
    "description" TEXT,
    "icon" TEXT,
    "color" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "LearningTrack_slug_idx" ON "LearningTrack"("slug");
CREATE INDEX IF NOT EXISTS "LearningTrack_displayOrder_idx" ON "LearningTrack"("displayOrder");
CREATE INDEX IF NOT EXISTS "LearningTrack_isActive_idx" ON "LearningTrack"("isActive");

CREATE TABLE IF NOT EXISTS "TrackCourse" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "trackId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "TrackCourse_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "LearningTrack"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TrackCourse_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "TrackCourse_trackId_courseId_key" UNIQUE ("trackId", "courseId")
);

CREATE INDEX IF NOT EXISTS "TrackCourse_trackId_idx" ON "TrackCourse"("trackId");
CREATE INDEX IF NOT EXISTS "TrackCourse_courseId_idx" ON "TrackCourse"("courseId");
CREATE INDEX IF NOT EXISTS "TrackCourse_sortOrder_idx" ON "TrackCourse"("sortOrder");

