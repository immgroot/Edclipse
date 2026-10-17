import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireDesktopStaff } from "@/lib/desktop-auth";
import { rateLimit, getClientIp, RATE_LIMIT_CONFIGS } from "@/lib/rate-limit";
import { listBunnyVideos, isBunnyConfigured } from "@/lib/bunny";

export const dynamic = "force-dynamic";

export interface BulkSubtitleItem {
  lectureId: string;
  lectureTitle: string;
  sortOrder: number;
  sectionId: string;
  sectionTitle: string;
  bunnyVideoId: string | null;
  hasBunnyCaptions: boolean;
  hasWorkspaceTranscript: boolean;
  hasCaptions: boolean;
  captions: Array<{ srclang: string; label: string }>;
  transcripts: Array<{
    assetId: string;
    title: string;
    provider: string;
    providerRef: string;
    fileSize: number;
  }>;
}

/**
 * GET /api/desktop/curriculum/subtitles/bulk
 * High-performance, single-roundtrip subtitle detection across all course lectures.
 * Replaces N+1 individual HTTP requests by unifying Bunny Stream remote caption tracks
 * with PostgreSQL canonical TRANSCRIPT asset associations.
 *
 * Security: Staff Bearer token with 'content.curriculum.view' capability.
 */
export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = await rateLimit(`desktop:curriculum:subtitles:bulk:${ip}`, RATE_LIMIT_CONFIGS.general);
    if (!rate.success) {
      return NextResponse.json({ success: false, error: "TOO_MANY_REQUESTS" }, { status: 429 });
    }

    const auth = await requireDesktopStaff(req, "content.curriculum.view");
    if (!auth.authorized || !auth.user) {
      return NextResponse.json(
        { success: false, error: auth.error || "UNAUTHORIZED" },
        { status: auth.status || 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const courseId = searchParams.get("courseId")?.trim() || undefined;

    // 1. Fetch lectures with transcript associations from PostgreSQL
    const lectures = await prisma.lecture.findMany({
      where: courseId
        ? {
            section: {
              courseId: courseId,
            },
          }
        : {},
      select: {
        id: true,
        title: true,
        sortOrder: true,
        bunnyVideoId: true,
        sectionId: true,
        section: {
          select: {
            id: true,
            title: true,
            courseId: true,
          },
        },
        lectureAssociations: {
          where: {
            role: "TRANSCRIPT",
          },
          select: {
            id: true,
            role: true,
            asset: {
              select: {
                id: true,
                title: true,
                provider: true,
                providerRef: true,
                fileSize: true,
              },
            },
          },
        },
      },
      orderBy: [
        { section: { sortOrder: "asc" } },
        { sortOrder: "asc" },
      ],
    });

    // 2. Fetch Bunny Stream captions in bulk if Bunny is configured
    const bunnyCaptionsByGuid = new Map<string, Array<{ srclang: string; label: string }>>();
    if (isBunnyConfigured()) {
      try {
        // Fetch up to 2 pages of 100 items (covers 200 videos in 2 high-speed requests)
        let page = 1;
        let totalItems = 0;
        do {
          const listRes = await listBunnyVideos({ page, itemsPerPage: 100 });
          if (!listRes.success || !listRes.items) break;
          totalItems = listRes.totalItems;

          // Note: listBunnyVideos maps items; let's check raw or fetch directly if needed
          // Bunny's GET /library/{id}/videos includes `captions` on each video object
          for (const item of listRes.items) {
            const rawItem = item as any;
            if (rawItem.captions && Array.isArray(rawItem.captions) && rawItem.captions.length > 0) {
              const mapped = rawItem.captions.map((c: any) => ({
                srclang: String(c.srclang || "").trim().toLowerCase(),
                label: String(c.label || c.srclang || "English").trim(),
              })).filter((c: any) => Boolean(c.srclang));
              if (mapped.length > 0) {
                bunnyCaptionsByGuid.set(item.id, mapped);
              }
            }
          }

          if (page * 100 >= totalItems || listRes.items.length === 0) break;
          page++;
        } while (page <= 5); // Safety limit 5 pages (500 videos)
      } catch (bunnyErr) {
        console.warn("[Bulk Subtitles] Non-fatal Bunny Stream bulk list error:", bunnyErr);
      }
    }

    // 3. Assemble unified response and map
    const captionsMap: Record<string, Array<{ srclang: string; label: string }>> = {};
    const details: BulkSubtitleItem[] = [];
    let withCaptionsCount = 0;

    for (const lec of lectures) {
      const dbTranscripts = lec.lectureAssociations.map((la) => ({
        assetId: la.asset.id,
        title: la.asset.title,
        provider: la.asset.provider,
        providerRef: la.asset.providerRef,
        fileSize: Number(la.asset.fileSize),
      }));

      const remoteCaptions = (lec.bunnyVideoId ? bunnyCaptionsByGuid.get(lec.bunnyVideoId) : null) || [];
      const hasBunnyCaptions = remoteCaptions.length > 0;
      const hasWorkspaceTranscript = dbTranscripts.length > 0;
      const hasCaptions = hasBunnyCaptions || hasWorkspaceTranscript;

      let effectiveCaptions = remoteCaptions;
      if (effectiveCaptions.length === 0 && hasWorkspaceTranscript) {
        effectiveCaptions = [
          {
            srclang: "en",
            label: "English (Workspace Transcript)",
          },
        ];
      }

      if (hasCaptions) {
        withCaptionsCount++;
        captionsMap[lec.id] = effectiveCaptions;
      } else {
        captionsMap[lec.id] = [];
      }

      details.push({
        lectureId: lec.id,
        lectureTitle: lec.title,
        sortOrder: lec.sortOrder,
        sectionId: lec.sectionId,
        sectionTitle: lec.section.title,
        bunnyVideoId: lec.bunnyVideoId,
        hasBunnyCaptions,
        hasWorkspaceTranscript,
        hasCaptions,
        captions: effectiveCaptions,
        transcripts: dbTranscripts,
      });
    }

    const totalLectures = lectures.length;
    const missingSubtitlesCount = Math.max(0, totalLectures - withCaptionsCount);

    return NextResponse.json({
      success: true,
      courseId: courseId || null,
      totalLectures,
      lecturesWithSubtitlesCount: withCaptionsCount,
      missingSubtitlesCount,
      coveragePercent: totalLectures > 0 ? Math.round((withCaptionsCount / totalLectures) * 100) : 0,
      captionsMap,
      details,
    });
  } catch (error: any) {
    console.error("[Bulk Subtitles API Error]:", error);
    return NextResponse.json(
      { success: false, error: error.message || "Failed to retrieve bulk subtitles." },
      { status: 500 }
    );
  }
}
