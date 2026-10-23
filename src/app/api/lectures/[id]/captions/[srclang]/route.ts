import { NextRequest, NextResponse } from "next/server";
import { promises as fsPromises } from "fs";
import { prisma } from "@/lib/db";
import { requireAuthenticatedUser, checkLectureEntitlement } from "@/lib/auth-server";
import { hasStaffCapability40 } from "@/lib/permissions/service-4-0";
import { isPlatformStaffRole } from "@/lib/types";
import { isValidBunnyVideoId, fetchBunnyCaptionFile } from "@/lib/bunny";
import { isValidLanguageCode, parseAndValidateSubtitle } from "@/lib/subtitles";
import { getSafeAttachmentPath } from "@/lib/storage";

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
 * 3. Enforces publication status for non-staff students (lecture & section must be PUBLISHED).
 * 4. Validates requested ISO language code.
 * 5. Retrieves WebVTT caption file from Bunny Stream CDN or local attachments.
 * 6. Sanitizes all cue text and enforces WebVTT compliance via parseAndValidateSubtitle.
 * 7. Streams validated WebVTT directly (Content-Type: text/vtt; charset=utf-8) without 302 redirects.
 */
/**
 * Restricts external caption URLs to HTTPS on configured Bunny CDN / Storage hostnames
 * to prevent SSRF and unbounded internal network probing.
 */
function isAllowedCaptionHost(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    const allowed = [
      process.env.BUNNY_STREAM_CDN_HOSTNAME,
      process.env.BUNNY_STORAGE_CDN_HOSTNAME,
    ]
      .filter(Boolean)
      .map((h) => h!.replace(/^https?:\/\//, "").replace(/\/+$/, "").toLowerCase());
    return allowed.includes(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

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
            fileUrl: true,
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
      // Publication enforcement: non-staff students cannot access unpublished lectures
      const isLecturePublished = lecture.status?.toUpperCase() === "PUBLISHED";
      const isSectionPublished = lecture.section.status?.toUpperCase() === "PUBLISHED";
      if (!isLecturePublished || !isSectionPublished) {
        return NextResponse.json(
          { error: "Lecture is not published.", code: "LECTURE_NOT_PUBLISHED" },
          { status: 403 }
        );
      }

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

    // 5. Fetch WebVTT Caption Content from Bunny CDN
    const bunnyVideoId = lecture.bunnyVideoId?.trim();
    if (bunnyVideoId && isValidBunnyVideoId(bunnyVideoId)) {
      const bunnyCaption = await fetchBunnyCaptionFile(bunnyVideoId, srclang);
      if (bunnyCaption.success && bunnyCaption.vttContent) {
        // Enforce XSS sanitization and WebVTT standard compliance
        const validation = parseAndValidateSubtitle(bunnyCaption.vttContent);
        if (validation.valid && validation.parsed?.vttContent) {
          return new NextResponse(validation.parsed.vttContent, {
            status: 200,
            headers: {
              "Content-Type": "text/vtt; charset=utf-8",
              "Content-Disposition": "inline",
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
            },
          });
        }
      }
    }

    // 6. Direct Streaming Fallback: Check lecture attachments with delimited token matching
    // Streams validated WebVTT directly without HTTP 302 redirects to eliminate player dropouts
    const escaped = srclang.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const langToken = new RegExp(`(^|[._\\-\\s])${escaped}([._\\-\\s]|$)`);
    const matchingAttachment = lecture.attachments.find((att) => {
      const t = att.title.toLowerCase();
      const ft = (att.fileType || "").toLowerCase();
      const isCaption =
        ft === "vtt" || ft === "srt" || t.endsWith(".vtt") || t.endsWith(".srt");
      return isCaption && langToken.test(t);
    });

    if (matchingAttachment && matchingAttachment.fileUrl) {
      let rawText: string | null = null;
      const MAX_BYTES = 2 * 1024 * 1024; // 2 MB strict size ceiling

      if (matchingAttachment.fileUrl.startsWith("local:")) {
        const filePath = getSafeAttachmentPath(matchingAttachment.fileUrl);
        if (filePath) {
          try {
            const stat = await fsPromises.stat(filePath);
            if (stat.isFile() && stat.size <= MAX_BYTES) {
              rawText = await fsPromises.readFile(filePath, "utf8");
            }
          } catch {
            rawText = null;
          }
        }
      } else if (isAllowedCaptionHost(matchingAttachment.fileUrl)) {
        try {
          const res = await fetch(matchingAttachment.fileUrl, {
            signal: AbortSignal.timeout(5000),
            redirect: "error",
          });
          const declaredLength = Number(res.headers.get("content-length") || 0);
          if (res.ok && res.body && declaredLength <= MAX_BYTES) {
            const reader = res.body.getReader();
            const chunks: Uint8Array[] = [];
            let total = 0;
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              total += value.byteLength;
              if (total > MAX_BYTES) {
                await reader.cancel();
                chunks.length = 0;
                break;
              }
              chunks.push(value);
            }
            if (chunks.length > 0) {
              rawText = Buffer.concat(chunks).toString("utf8");
            }
          }
        } catch {
          rawText = null;
        }
      }

      if (rawText) {
        const validation = parseAndValidateSubtitle(rawText);
        if (validation.valid && validation.parsed?.vttContent) {
          return new NextResponse(validation.parsed.vttContent, {
            status: 200,
            headers: {
              "Content-Type": "text/vtt; charset=utf-8",
              "Content-Disposition": "inline",
              "X-Content-Type-Options": "nosniff",
              "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
            },
          });
        }
      }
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
