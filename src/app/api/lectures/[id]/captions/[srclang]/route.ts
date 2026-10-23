import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, checkLectureEntitlement } from "@/lib/auth-server";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { isPlatformStaffRole } from "@/lib/types";
import { isValidBunnyVideoId, fetchBunnyCaptionFile } from "@/lib/bunny";
import { isValidLanguageCode } from "@/lib/subtitles";

export const dynamic = "force-dynamic";

/**
 * ============================================================================
 * GET /api/lectures/[id]/captions/[srclang]
 * ============================================================================
 *
 * Student-facing secure closed caption delivery endpoint.
 *
 * Security & Entitlements:
 * 1. Authenticates current user session via requireAuthenticatedUser().
 * 2. Enforces active course entitlement (enrollment, subscription, or staff preview).
 * 3. Validates requested ISO language code.
 * 4. Retrieves WebVTT caption file from Bunny Stream CDN or local attachments.
 * 5. Serves with valid Content-Type: "text/vtt; charset=utf-8".
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; srclang: string }> }
) {
  try {
    const { id: lectureId, srclang: rawSrclang } = await params;
    const srclang = rawSrclang?.trim().toLowerCase();

    // 1. Language Code Validation
    if (!isValidLanguageCode(srclang)) {
      return NextResponse.json(
        { error: "Invalid language code format.", code: "INVALID_LANGUAGE_CODE" },
        { status: 400 }
      );
    }

    // 2. User Authentication
    const auth = await requireAuthenticatedUser();
    if (!auth.user || !auth.user.id) {
      return NextResponse.json(
        { error: "Authentication required for caption access.", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }
    const user = auth.user;

    // 3. Resolve Lecture & Course Hierarchy
    const lecture = await prisma.lecture.findUnique({
      where: { id: lectureId },
      include: {
        section: {
          select: {
            id: true,
            courseId: true,
            status: true,
          },
        },
        attachments: {
          select: {
            id: true,
            title: true,
            fileType: true,
          },
        },
      },
    });

    if (!lecture) {
      return NextResponse.json(
        { error: "Lecture not found.", code: "LECTURE_NOT_FOUND" },
        { status: 404 }
      );
    }

    // 4. Authorize Access
    const isStaff = isPlatformStaffRole(user.role);
    let isAuthorized = false;

    if (isStaff) {
      const hasViewCap = await hasStaffCapability40(user.id, "courses.view");
      if (hasViewCap || ["ADMIN", "SUPER_ADMIN", "PLATFORM_ADMIN"].includes(user.role)) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      const entitlement = await checkLectureEntitlement(user.id, lecture.id);
      if (entitlement && entitlement.hasAccess) {
        isAuthorized = true;
      }
    }

    if (!isAuthorized) {
      return NextResponse.json(
        { error: "You are not enrolled in this course.", code: "FORBIDDEN" },
        { status: 403 }
      );
    }

    // 5. Fetch WebVTT Caption Content
    const bunnyVideoId = lecture.bunnyVideoId?.trim();
    if (bunnyVideoId && isValidBunnyVideoId(bunnyVideoId)) {
      const bunnyCaption = await fetchBunnyCaptionFile(bunnyVideoId, srclang);
      if (bunnyCaption.success && bunnyCaption.vttContent) {
        return new NextResponse(bunnyCaption.vttContent, {
          status: 200,
          headers: {
            "Content-Type": "text/vtt; charset=utf-8",
            "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
          },
        });
      }
    }

    // Fallback: Check lecture attachments with delimited token matching
    const escaped = srclang.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const langToken = new RegExp(`(^|[._\\-\\s])${escaped}([._\\-\\s]|$)`);
    const matchingAttachment = lecture.attachments.find((att) => {
      const t = att.title.toLowerCase();
      const ft = (att.fileType || "").toLowerCase();
      const isCaption =
        ft === "vtt" || ft === "srt" || t.endsWith(".vtt") || t.endsWith(".srt");
      return isCaption && langToken.test(t);
    });

    if (matchingAttachment) {
      return NextResponse.redirect(
        new URL(`/api/attachments/${matchingAttachment.id}?vtt=true`, req.url)
      );
    }

    return NextResponse.json(
      { error: "Caption track not found for this language.", code: "CAPTION_NOT_FOUND" },
      { status: 404 }
    );
  } catch (err: any) {
    console.error("Caption delivery error:", err);
    return NextResponse.json(
      { error: "Internal server error delivering caption track.", code: "INTERNAL_ERROR" },
      { status: 500 }
    );
  }
}
