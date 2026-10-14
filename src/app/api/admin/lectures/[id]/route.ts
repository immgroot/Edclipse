import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireStaffCapability40,
  requireStaffAnyCapability40,
  hasStaffCapability40,
} from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";
import { isValidBunnyVideoId } from "@/lib/bunny";
import { extractBunnyVideoId } from "@/lib/video-providers";
import {
  checkBunnyVideoCollision,
  createDuplicateConflictResponse,
  CollisionCheckResult,
} from "@/lib/bunny-assignment-guard";

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffAnyCapability40([
    "content.curriculum.lectures.edit",
    "content.curriculum.lectures.move",
  ]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const body = await req.json();
    const {
      title,
      description,
      videoProvider,
      videoUrl,
      bunnyVideoId,
      bunnyLibraryId,
      duration,
      thumbnailUrl,
      status,
      sectionId,
      sortOrder,
      allowDuplicate = false,
    } = body;

    const existing = await prisma.lecture.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
    }

    const trimmedVideoUrl = typeof videoUrl === "string" ? videoUrl.trim() : undefined;
    const rawBunnyVideoId =
      bunnyVideoId !== undefined
        ? typeof bunnyVideoId === "string" && bunnyVideoId.trim()
          ? bunnyVideoId.trim()
          : null
        : undefined;

    // Detect Bunny video references within incoming videoUrl (legacy embed or player URL)
    const urlExtracted = trimmedVideoUrl ? extractBunnyVideoId(trimmedVideoUrl) : null;

    // Detect conflicting payload between bunnyVideoId and videoUrl
    if (rawBunnyVideoId && urlExtracted?.videoId) {
      if (rawBunnyVideoId.toLowerCase() !== urlExtracted.videoId.toLowerCase()) {
        await createAuditLog({
          action: "SECURITY_SUSPICIOUS_PAYLOAD",
          userId: auth.user.id,
          adminId: auth.user.id,
          metadata: {
            endpoint: "PUT /api/admin/lectures/[id]",
            lectureId: id,
            reason: "Conflicting videoUrl and bunnyVideoId payloads",
            bunnyVideoId: rawBunnyVideoId,
            urlExtractedVideoId: urlExtracted.videoId,
          },
        });
        return NextResponse.json(
          { error: "Conflicting videoUrl and bunnyVideoId provided. Both reference different Bunny video identifiers." },
          { status: 400 }
        );
      }
    }

    // Determine target Bunny video identifier
    let targetBunnyVideoId: string | null | undefined = undefined;

    if (rawBunnyVideoId !== undefined) {
      targetBunnyVideoId = rawBunnyVideoId;
    } else if (trimmedVideoUrl !== undefined) {
      if (urlExtracted?.videoId) {
        targetBunnyVideoId = urlExtracted.videoId;
      } else if (!trimmedVideoUrl) {
        // Clearing video URL unlinks video
        targetBunnyVideoId = null;
      } else if (existing.bunnyVideoId) {
        // Supplying a non-Bunny external URL when a Bunny video was previously attached replaces it
        targetBunnyVideoId = null;
      }
    }

    let finalBunnyVideoId = existing.bunnyVideoId;
    let finalBunnyLibraryId = existing.bunnyLibraryId;

    if (targetBunnyVideoId !== undefined) {
      if (targetBunnyVideoId) {
        if (!isValidBunnyVideoId(targetBunnyVideoId)) {
          await createAuditLog({
            action: "SECURITY_INVALID_INPUT",
            userId: auth.user.id,
            adminId: auth.user.id,
            metadata: {
              endpoint: "PUT /api/admin/lectures/[id]",
              lectureId: id,
              reason: "Invalid Bunny video GUID format",
              attemptedVideoId: targetBunnyVideoId,
            },
          });
          return NextResponse.json(
            { error: "Invalid Bunny video GUID format. Expected standard UUID (8-4-4-4-12 hex format)." },
            { status: 400 }
          );
        }

        if (!existing.bunnyVideoId) {
          // Linking video for the first time
          const canLink = await hasStaffCapability40(auth.user.id, "content.curriculum.video.link");
          if (!canLink) {
            await createAuditLog({
              action: "SECURITY_UNAUTHORIZED_VIDEO_ACTION",
              userId: auth.user.id,
              adminId: auth.user.id,
              metadata: {
                endpoint: "PUT /api/admin/lectures/[id]",
                lectureId: id,
                attemptedAction: "LINK_VIDEO",
                targetBunnyVideoId,
                reason: "Missing content.curriculum.video.link capability",
              },
            });
            return NextResponse.json(
              { error: "Access denied. You lack required capability: content.curriculum.video.link to attach video assets." },
              { status: 403 }
            );
          }
        } else if (existing.bunnyVideoId.toLowerCase() !== targetBunnyVideoId.toLowerCase()) {
          // Replacing an existing video with a different video
          const canReplace = await hasStaffCapability40(auth.user.id, "content.curriculum.video.replace");
          if (!canReplace) {
            await createAuditLog({
              action: "SECURITY_UNAUTHORIZED_VIDEO_ACTION",
              userId: auth.user.id,
              adminId: auth.user.id,
              metadata: {
                endpoint: "PUT /api/admin/lectures/[id]",
                lectureId: id,
                attemptedAction: "REPLACE_VIDEO",
                existingBunnyVideoId: existing.bunnyVideoId,
                targetBunnyVideoId,
                reason: "Missing content.curriculum.video.replace capability",
              },
            });
            return NextResponse.json(
              { error: "Access denied. You lack required capability: content.curriculum.video.replace to replace assigned lecture video." },
              { status: 403 }
            );
          }
        }

        finalBunnyVideoId = targetBunnyVideoId;
        finalBunnyLibraryId =
          bunnyLibraryId && typeof bunnyLibraryId === "string" && bunnyLibraryId.trim()
            ? bunnyLibraryId.trim()
            : urlExtracted?.libraryId || existing.bunnyLibraryId || process.env.BUNNY_STREAM_LIBRARY_ID?.trim() || null;
      } else {
        // Unlinking video (null or empty string)
        if (existing.bunnyVideoId) {
          const canReplace = await hasStaffCapability40(auth.user.id, "content.curriculum.video.replace");
          if (!canReplace) {
            await createAuditLog({
              action: "SECURITY_UNAUTHORIZED_VIDEO_ACTION",
              userId: auth.user.id,
              adminId: auth.user.id,
              metadata: {
                endpoint: "PUT /api/admin/lectures/[id]",
                lectureId: id,
                attemptedAction: "UNLINK_VIDEO",
                existingBunnyVideoId: existing.bunnyVideoId,
                reason: "Missing content.curriculum.video.replace capability",
              },
            });
            return NextResponse.json(
              { error: "Access denied. You lack required capability: content.curriculum.video.replace to unlink assigned lecture video." },
              { status: 403 }
            );
          }
        }
        finalBunnyVideoId = null;
        finalBunnyLibraryId = null;
      }
    } else if (bunnyLibraryId !== undefined) {
      finalBunnyLibraryId =
        bunnyLibraryId && typeof bunnyLibraryId === "string" && bunnyLibraryId.trim()
          ? bunnyLibraryId.trim()
          : null;
    }

    const finalVideoUrl =
      trimmedVideoUrl !== undefined
        ? trimmedVideoUrl
        : finalBunnyVideoId && !existing.videoUrl
        ? `/api/video/${finalBunnyVideoId}`
        : existing.videoUrl;

    const isVideoChangedOrAttached = Boolean(
      targetBunnyVideoId &&
      (!existing.bunnyVideoId || existing.bunnyVideoId.toLowerCase() !== targetBunnyVideoId.toLowerCase())
    );

    const isAllowDuplicateConfirmed = Boolean(allowDuplicate);

    // Concurrency-safe lecture update and duplicate validation in a single transaction
    const updateResult = await prisma.$transaction(async (tx) => {
      let duplicateCollision: CollisionCheckResult = { hasCollision: false, conflicts: [] };

      if (isVideoChangedOrAttached && targetBunnyVideoId) {
        duplicateCollision = await checkBunnyVideoCollision(tx, {
          bunnyVideoId: targetBunnyVideoId,
          excludeLectureId: id,
          userId: auth.user.id,
        });

        if (duplicateCollision.hasCollision && !isAllowDuplicateConfirmed) {
          const err = new Error("DUPLICATE_VIDEO_ASSIGNMENT");
          (err as any).isDuplicate = true;
          (err as any).conflicts = duplicateCollision.conflicts;
          throw err;
        }
      }

      const updated = await tx.lecture.update({
        where: { id },
        data: {
          title: title !== undefined ? title.trim() : existing.title,
          description: description !== undefined ? description?.trim() || null : existing.description,
          videoProvider: videoProvider || existing.videoProvider,
          videoUrl: finalVideoUrl,
          bunnyVideoId: finalBunnyVideoId,
          bunnyLibraryId: finalBunnyLibraryId,
          duration: typeof duration === "number" ? Math.max(0, duration) : existing.duration,
          thumbnailUrl: thumbnailUrl !== undefined ? thumbnailUrl?.trim() || null : existing.thumbnailUrl,
          status: status || existing.status,
          sectionId: sectionId || existing.sectionId,
          sortOrder: typeof sortOrder === "number" ? sortOrder : existing.sortOrder,
        },
      });

      return { updated, duplicateCollision };
    });

    const { updated, duplicateCollision } = updateResult;

    // Emit audit log for confirmed intentional reuse if a duplicate was detected
    if (duplicateCollision.hasCollision && isAllowDuplicateConfirmed && targetBunnyVideoId) {
      await createAuditLog({
        action: "CONTENT_VIDEO_DUPLICATE_CONFIRMED",
        userId: auth.user.id,
        adminId: auth.user.id,
        metadata: {
          endpoint: "PUT /api/admin/lectures/[id]",
          lectureId: updated.id,
          bunnyVideoId: targetBunnyVideoId,
          conflictCount: duplicateCollision.conflicts.length,
          conflicts: duplicateCollision.conflicts.map((c) => ({
            lectureId: c.lectureId,
            courseTitle: c.courseTitle,
            sectionTitle: c.sectionTitle,
          })),
          reason: "Staff confirmed intentional duplicate video assignment on update",
        },
      });
    }

    await createAuditLog({
      action: "CONTENT_LECTURE_UPDATE",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        lectureId: updated.id,
        sectionId: updated.sectionId,
        title: updated.title,
        bunnyVideoId: updated.bunnyVideoId,
        bunnyLibraryId: updated.bunnyLibraryId,
        previousBunnyVideoId: existing.bunnyVideoId,
        videoChanged: existing.bunnyVideoId !== updated.bunnyVideoId,
        isDuplicateAssignment: duplicateCollision.hasCollision,
        status: updated.status,
      },
    });

    return NextResponse.json({ success: true, lecture: updated });
  } catch (error: any) {
    if (error?.isDuplicate && Array.isArray(error?.conflicts)) {
      return createDuplicateConflictResponse(error.conflicts);
    }
    console.error("Lecture update error:", error);
    return NextResponse.json({ error: "Failed to update lecture" }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCapability40("content.curriculum.lectures.delete");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { id } = await params;

  try {
    const existing = await prisma.lecture.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
    }

    await prisma.lecture.delete({
      where: { id },
    });

    await createAuditLog({
      action: "CONTENT_LECTURE_DELETE",
      userId: auth.user.id,
      adminId: auth.user.id,
      metadata: {
        lectureId: id,
        sectionId: existing.sectionId,
        title: existing.title,
        bunnyVideoId: existing.bunnyVideoId,
      },
    });

    return NextResponse.json({ success: true, message: "Lecture deleted successfully" });
  } catch (error) {
    console.error("Lecture delete error:", error);
    return NextResponse.json({ error: "Failed to delete lecture" }, { status: 500 });
  }
}
