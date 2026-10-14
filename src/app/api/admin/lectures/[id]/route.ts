import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  requireStaffCapability40,
  requireStaffAnyCapability40,
  hasStaffCapability40,
} from "@/lib/permissions/service-4-0";
import { createAuditLog } from "@/lib/auth-server";
import { isValidBunnyVideoId } from "@/lib/bunny";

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
    } = body;

    const existing = await prisma.lecture.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Lecture not found" }, { status: 404 });
    }

    // Determine video changes
    let finalBunnyVideoId = existing.bunnyVideoId;
    let finalBunnyLibraryId = existing.bunnyLibraryId;

    if (bunnyVideoId !== undefined) {
      const trimmedBunnyId = typeof bunnyVideoId === "string" ? bunnyVideoId.trim() : null;
      if (trimmedBunnyId) {
        if (!isValidBunnyVideoId(trimmedBunnyId)) {
          return NextResponse.json(
            { error: "Invalid Bunny video GUID format. Expected standard UUID (8-4-4-4-12 hex format)." },
            { status: 400 }
          );
        }

        if (!existing.bunnyVideoId) {
          // Linking video for the first time
          const canLink = await hasStaffCapability40(auth.user.id, "content.curriculum.video.link");
          if (!canLink) {
            return NextResponse.json(
              { error: "Access denied. You lack required capability: content.curriculum.video.link to attach video assets." },
              { status: 403 }
            );
          }
        } else if (existing.bunnyVideoId !== trimmedBunnyId) {
          // Replacing an existing video with a different video
          const canReplace = await hasStaffCapability40(auth.user.id, "content.curriculum.video.replace");
          if (!canReplace) {
            return NextResponse.json(
              { error: "Access denied. You lack required capability: content.curriculum.video.replace to replace assigned lecture video." },
              { status: 403 }
            );
          }
        }

        finalBunnyVideoId = trimmedBunnyId;
        finalBunnyLibraryId =
          bunnyLibraryId && typeof bunnyLibraryId === "string" && bunnyLibraryId.trim()
            ? bunnyLibraryId.trim()
            : existing.bunnyLibraryId || process.env.BUNNY_STREAM_LIBRARY_ID?.trim() || null;
      } else {
        // Unlinking video (null or empty string)
        if (existing.bunnyVideoId) {
          const canReplace = await hasStaffCapability40(auth.user.id, "content.curriculum.video.replace");
          if (!canReplace) {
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

    const updated = await prisma.lecture.update({
      where: { id },
      data: {
        title: title !== undefined ? title.trim() : existing.title,
        description: description !== undefined ? description?.trim() || null : existing.description,
        videoProvider: videoProvider || existing.videoProvider,
        videoUrl: videoUrl !== undefined ? videoUrl.trim() : existing.videoUrl,
        bunnyVideoId: finalBunnyVideoId,
        bunnyLibraryId: finalBunnyLibraryId,
        duration: typeof duration === "number" ? Math.max(0, duration) : existing.duration,
        thumbnailUrl: thumbnailUrl !== undefined ? thumbnailUrl?.trim() || null : existing.thumbnailUrl,
        status: status || existing.status,
        sectionId: sectionId || existing.sectionId,
        sortOrder: typeof sortOrder === "number" ? sortOrder : existing.sortOrder,
      },
    });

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
        status: updated.status,
      },
    });

    return NextResponse.json({ success: true, lecture: updated });
  } catch (error) {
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
