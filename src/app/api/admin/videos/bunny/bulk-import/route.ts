import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireStaffCapability40, hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { isBunnyConfigured, isValidBunnyVideoId } from "@/lib/bunny";
import {
  checkBunnyVideoBatchCollisions,
  createBatchDuplicateConflictResponse,
} from "@/lib/bunny-assignment-guard";
import { createAuditLog } from "@/lib/auth-server";

export const dynamic = "force-dynamic";

export interface BulkImportLectureItem {
  bunnyVideoId: string;
  title: string;
  description?: string | null;
  duration?: number;
  thumbnailUrl?: string | null;
  status?: "DRAFT" | "PUBLISHED";
  allowDuplicate?: boolean;
}

/**
 * POST /api/admin/videos/bunny/bulk-import
 * Batch creates draft or published lectures within a target course section
 * from existing Bunny Stream library videos.
 *
 * Enforces:
 * 1. RBAC 4.0: content.curriculum.video.bulk_import, lectures.create, video.link.
 * 2. Strict library pinning to server-configured library.
 * 3. Batch size bounded to 1-50 items.
 * 4. All-or-nothing atomic Prisma transaction.
 * 5. Deadlock-free lexicographical advisory locking on video GUIDs and section-level lock.
 * 6. Phase 3.1C-1 collision protection & duplicate detection.
 */
export async function POST(req: NextRequest) {
  // 1. RBAC Guard: Bulk import requires content.curriculum.video.bulk_import
  const bulkAuth = await requireStaffCapability40("content.curriculum.video.bulk_import");
  if (!bulkAuth.authorized) {
    await createAuditLog({
      action: "SECURITY_UNAUTHORIZED_ACCESS",
      userId: bulkAuth.user?.id || null,
      adminId: bulkAuth.user?.id || null,
      metadata: {
        endpoint: "POST /api/admin/videos/bunny/bulk-import",
        attemptedAction: "BULK_IMPORT_VIDEOS",
        reason: bulkAuth.error || "Missing content.curriculum.video.bulk_import capability",
      },
    });
    return NextResponse.json({ error: bulkAuth.error }, { status: bulkAuth.status });
  }

  // 2. RBAC Co-requisites: lectures.create and video.link
  const canCreateLecture = await hasStaffCapability40(bulkAuth.user.id, "content.curriculum.lectures.create");
  if (!canCreateLecture) {
    return NextResponse.json(
      {
        error: "Access denied. You lack required capability: content.curriculum.lectures.create.",
        code: "MISSING_CAPABILITY",
      },
      { status: 403 }
    );
  }

  const canLinkVideo = await hasStaffCapability40(bulkAuth.user.id, "content.curriculum.video.link");
  if (!canLinkVideo) {
    return NextResponse.json(
      {
        error: "Access denied. You lack required capability: content.curriculum.video.link.",
        code: "MISSING_CAPABILITY",
      },
      { status: 403 }
    );
  }

  // 3. Server Configuration Check
  if (!isBunnyConfigured()) {
    return NextResponse.json(
      {
        error: "Bunny Stream is not configured on this server.",
        code: "BUNNY_NOT_CONFIGURED",
      },
      { status: 400 }
    );
  }

  const configuredLibraryId = process.env.BUNNY_STREAM_LIBRARY_ID?.trim() || null;

  try {
    const body = await req.json().catch(() => ({}));
    const { courseId, sectionId, defaultStatus = "DRAFT", items } = body;

    // 4. Validate Target Course and Section Presence
    if (!courseId || typeof courseId !== "string" || !courseId.trim()) {
      return NextResponse.json(
        { error: "Target courseId is required.", code: "INVALID_COURSE_ID" },
        { status: 400 }
      );
    }

    if (!sectionId || typeof sectionId !== "string" || !sectionId.trim()) {
      return NextResponse.json(
        { error: "Target sectionId is required.", code: "INVALID_SECTION_ID" },
        { status: 400 }
      );
    }

    // 5. Validate Items Array Bounds (1 to 50 items)
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Items array cannot be empty. At least one video must be selected.", code: "EMPTY_ITEMS_ARRAY" },
        { status: 400 }
      );
    }

    if (items.length > 50) {
      return NextResponse.json(
        {
          error: "Batch size cannot exceed 50 items per bulk import operation.",
          code: "BATCH_SIZE_EXCEEDED",
        },
        { status: 400 }
      );
    }

    // 6. Verify Target Section and Course in Database
    const targetSection = await prisma.section.findUnique({
      where: { id: sectionId.trim() },
      select: {
        id: true,
        courseId: true,
        title: true,
        course: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    });

    if (!targetSection) {
      return NextResponse.json(
        { error: "Target section not found.", code: "SECTION_NOT_FOUND" },
        { status: 404 }
      );
    }

    if (targetSection.courseId !== courseId.trim()) {
      return NextResponse.json(
        {
          error: "Target section does not belong to the specified course.",
          code: "SECTION_COURSE_MISMATCH",
        },
        { status: 400 }
      );
    }

    // 7. Validate Every Item's Bunny Video GUID & Title
    const seenGuidsInBatch = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || typeof item !== "object") {
        return NextResponse.json(
          { error: `Item at index ${i} is invalid.`, code: "INVALID_ITEM" },
          { status: 400 }
        );
      }

      if (!item.bunnyVideoId || !isValidBunnyVideoId(item.bunnyVideoId)) {
        return NextResponse.json(
          {
            error: `Invalid Bunny video GUID format at item index ${i}: "${item.bunnyVideoId}".`,
            code: "INVALID_VIDEO_ID",
          },
          { status: 400 }
        );
      }

      const normalizedGuid = item.bunnyVideoId.trim().toLowerCase();

      // Intra-batch duplicate check
      if (seenGuidsInBatch.has(normalizedGuid)) {
        if (!item.allowDuplicate) {
          return NextResponse.json(
            {
              error: `Duplicate Bunny video GUID detected within the import batch (${item.bunnyVideoId}). Confirm intentional reuse or remove duplicate items.`,
              code: "INTRA_BATCH_DUPLICATE",
              collidingVideoIds: [normalizedGuid],
            },
            { status: 400 }
          );
        }
      }
      seenGuidsInBatch.add(normalizedGuid);

      // Check capability if intentional reuse is requested
      if (item.allowDuplicate) {
        const canReplace = await hasStaffCapability40(bulkAuth.user.id, "content.curriculum.video.replace");
        if (!canReplace) {
          return NextResponse.json(
            {
              error: `Access denied. Confirming duplicate video assignment requires capability: content.curriculum.video.replace.`,
              code: "FORBIDDEN_DUPLICATE_CONFIRMATION",
            },
            { status: 403 }
          );
        }
      }
    }

    // 8. Atomic Database Transaction
    const txResult = await prisma.$transaction(async (tx) => {
      // 8.1 Batch collision detection with section lock and sorted lexicographical video locks
      const allVideoIds = items.map((i: BulkImportLectureItem) => i.bunnyVideoId);
      const collisionResult = await checkBunnyVideoBatchCollisions(tx, {
        videoIds: allVideoIds,
        sectionId: targetSection.id,
        userId: bulkAuth.user.id,
      });

      // Filter out collisions that were not explicitly confirmed with allowDuplicate: true
      const unconfirmedCollisions: string[] = [];
      for (const item of items) {
        const normId = item.bunnyVideoId.trim().toLowerCase();
        if (collisionResult.collidingVideoIds.includes(normId) && !item.allowDuplicate) {
          if (!unconfirmedCollisions.includes(normId)) {
            unconfirmedCollisions.push(normId);
          }
        }
      }

      if (unconfirmedCollisions.length > 0) {
        const err = new Error("DUPLICATE_VIDEO_ASSIGNMENT");
        (err as any).isDuplicate = true;
        (err as any).collidingVideoIds = unconfirmedCollisions;
        (err as any).conflictsByVideoId = collisionResult.conflictsByVideoId;
        throw err;
      }

      // 8.2 Determine continuous starting sortOrder under the active section advisory lock
      const startingCount = await tx.lecture.count({
        where: { sectionId: targetSection.id },
      });

      // 8.3 Sequentially insert lectures
      const createdLectures = [];
      for (let idx = 0; idx < items.length; idx++) {
        const item = items[idx];
        const trimmedGuid = item.bunnyVideoId.trim();
        const sanitizedTitle =
          typeof item.title === "string" && item.title.trim()
            ? item.title.replace(/<[^>]*>?/gm, "").trim().slice(0, 255) || `Lecture ${startingCount + idx + 1}`
            : `Lecture ${startingCount + idx + 1}`;

        const parsedDuration =
          typeof item.duration === "number" && item.duration > 0
            ? Math.floor(item.duration)
            : 0;

        const lecture = await tx.lecture.create({
          data: {
            sectionId: targetSection.id,
            title: sanitizedTitle,
            description: typeof item.description === "string" ? item.description.trim() || null : null,
            videoProvider: "bunny",
            videoUrl: `/api/video/${trimmedGuid}`,
            bunnyVideoId: trimmedGuid,
            bunnyLibraryId: configuredLibraryId,
            duration: parsedDuration,
            thumbnailUrl: typeof item.thumbnailUrl === "string" ? item.thumbnailUrl.trim() || null : null,
            status: item.status || defaultStatus || "DRAFT",
            sortOrder: startingCount + idx + 1,
          },
        });

        createdLectures.push(lecture);
      }

      return { createdLectures, collisionResult };
    });

    const { createdLectures, collisionResult } = txResult;

    // 9. Post-Commit Audit Logging
    // 9.1 Log individual intentional duplicate confirmations if any occurred
    for (const item of items) {
      const normId = item.bunnyVideoId.trim().toLowerCase();
      if (item.allowDuplicate && collisionResult.collidingVideoIds.includes(normId)) {
        await createAuditLog({
          action: "CONTENT_VIDEO_DUPLICATE_CONFIRMED",
          userId: bulkAuth.user.id,
          adminId: bulkAuth.user.id,
          metadata: {
            endpoint: "POST /api/admin/videos/bunny/bulk-import",
            bunnyVideoId: item.bunnyVideoId.trim(),
            sectionId: targetSection.id,
            courseId: targetSection.courseId,
            reason: "Staff confirmed intentional duplicate video assignment during bulk import",
          },
        });
      }
    }

    // 9.2 Log bulk import completion
    await createAuditLog({
      action: "CONTENT_BULK_VIDEO_IMPORT_COMPLETED",
      userId: bulkAuth.user.id,
      adminId: bulkAuth.user.id,
      courseId: targetSection.courseId,
      metadata: {
        endpoint: "POST /api/admin/videos/bunny/bulk-import",
        courseId: targetSection.courseId,
        sectionId: targetSection.id,
        courseTitle: targetSection.course?.title,
        sectionTitle: targetSection.title,
        importedCount: createdLectures.length,
        importedLectureIds: createdLectures.map((l) => l.id),
        bunnyVideoIds: createdLectures.map((l) => l.bunnyVideoId),
        libraryId: configuredLibraryId,
      },
    });

    return NextResponse.json({
      success: true,
      importedCount: createdLectures.length,
      lectures: createdLectures,
      courseId: targetSection.courseId,
      sectionId: targetSection.id,
    });
  } catch (error: any) {
    if (error?.isDuplicate && Array.isArray(error?.collidingVideoIds)) {
      return createBatchDuplicateConflictResponse(
        error.collidingVideoIds,
        error.conflictsByVideoId || {}
      );
    }
    console.error("[BulkImport] Transaction failed:", error);
    return NextResponse.json(
      { error: error.message || "Failed to execute bulk video import." },
      { status: 500 }
    );
  }
}
