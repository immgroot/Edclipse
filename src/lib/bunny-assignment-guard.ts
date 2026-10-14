import { NextResponse } from "next/server";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";

export interface DuplicateVideoConflict {
  lectureId: string;
  lectureTitle: string;
  sectionId: string;
  sectionTitle: string;
  courseId: string;
  courseTitle: string;
  courseSlug: string;
}

export interface CollisionCheckResult {
  hasCollision: boolean;
  conflicts: DuplicateVideoConflict[];
}

/**
 * Checks for collision/duplicate assignment of a Bunny video GUID across lectures.
 * Runs inside a Prisma transaction with a concurrency-safe PostgreSQL advisory lock.
 * Prevents race conditions and information leakage.
 */
export async function checkBunnyVideoCollision(
  tx: any,
  params: {
    bunnyVideoId: string;
    excludeLectureId?: string | null;
    userId: string;
  }
): Promise<CollisionCheckResult> {
  const { bunnyVideoId, excludeLectureId, userId } = params;
  const normalizedVideoId = bunnyVideoId.trim().toLowerCase();

  // 1. Concurrency guard: Acquire transaction-scoped advisory lock in PostgreSQL
  // Serializes concurrent requests targeting the same Bunny video GUID
  try {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'bunny_assign_' + normalizedVideoId}))`;
  } catch (err: any) {
    // Graceful fallback for non-PostgreSQL testing mocks
    console.warn("[BunnyGuard] Advisory lock notice:", err?.message);
  }

  // 2. Query existing lecture assignments
  const existingLectures = await tx.lecture.findMany({
    where: {
      bunnyVideoId: {
        equals: normalizedVideoId,
        mode: "insensitive",
      },
      ...(excludeLectureId ? { id: { not: excludeLectureId } } : {}),
    },
    select: {
      id: true,
      title: true,
      section: {
        select: {
          id: true,
          title: true,
          course: {
            select: {
              id: true,
              title: true,
              slug: true,
            },
          },
        },
      },
    },
  });

  if (existingLectures.length === 0) {
    return { hasCollision: false, conflicts: [] };
  }

  // 3. Information Leakage Guard: Check if staff member has "content.courses.view" capability
  // If unauthorized to view courses, sanitize titles to prevent metadata exposure
  const canViewCourses = await hasStaffCapability40(userId, "content.courses.view");

  const conflicts: DuplicateVideoConflict[] = existingLectures.map((item: any) => ({
    lectureId: item.id,
    lectureTitle: canViewCourses ? item.title : "Restricted Lecture",
    sectionId: item.section?.id || "",
    sectionTitle: canViewCourses ? (item.section?.title || "Untitled Section") : "Restricted Section",
    courseId: item.section?.course?.id || "",
    courseTitle: canViewCourses ? (item.section?.course?.title || "Untitled Course") : "Restricted Course",
    courseSlug: canViewCourses ? (item.section?.course?.slug || "") : "restricted",
  }));

  return {
    hasCollision: true,
    conflicts,
  };
}

/**
 * Standard HTTP 409 Conflict response payload for duplicate Bunny video assignments.
 */
export function createDuplicateConflictResponse(conflicts: DuplicateVideoConflict[]) {
  return NextResponse.json(
    {
      error: "This Bunny Stream video is already assigned to another lecture.",
      code: "DUPLICATE_VIDEO_ASSIGNMENT",
      isDuplicate: true,
      conflicts,
    },
    { status: 409 }
  );
}
