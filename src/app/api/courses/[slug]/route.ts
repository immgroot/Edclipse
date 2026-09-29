import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkCourseEntitlement } from "@/lib/auth-server";
import { resolveCourseAccess } from "@/lib/course-access-resolver";
import { extractBunnyVideoId } from "@/lib/video-providers";
import { resolveItemPriceForRegion } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { user, error } = await requireActiveUser();
  if (error || !user) {
    const status = error === "ACCOUNT_PENDING" ? 403 : 401;
    return NextResponse.json({ error: error || "Unauthorized" }, { status });
  }

  const { slug } = await params;

  try {
    const course = await prisma.course.findUnique({
      where: { slug },
      include: {
        accessRules: {
          include: { tier: true },
        },
        courseTags: {
          include: { tag: true },
        },
        sections: {
          where: {
            status: {
              equals: "PUBLISHED",
              mode: "insensitive",
            },
          },
          orderBy: {
            sortOrder: "asc",
          },
          include: {
            lectures: {
              where: {
                status: {
                  equals: "PUBLISHED",
                  mode: "insensitive",
                },
              },
              orderBy: {
                sortOrder: "asc",
              },
              include: {
                attachments: true,
              },
            },
          },
        },
      },
    });

    if (!course || course.status?.toUpperCase() !== "PUBLISHED") {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    // Server-authoritative access & commercial resolution
    const access = await resolveCourseAccess(user.id, course.id, user.role);
    const entitlementResult = await checkCourseEntitlement(user.id, course.id, user.role);
    const isEnrolled = access.hasAccess;
    const canEnrollFree = access.canEnrollFree;
    const canUseAllowance = access.canUseAllowance;
    const canStartTrial = access.canStartTrial;

    // Get student progress for this course's lectures if enrolled
    const lectureIds = course.sections.flatMap((s) => s.lectures.map((l) => l.id));
    const userProgress = isEnrolled
      ? await prisma.progress.findMany({
          where: {
            userId: user.id,
            lectureId: { in: lectureIds },
          },
        })
      : [];

    const progressMap = new Map(userProgress.map((p) => [p.lectureId, p]));

    // Get user bookmarks for this course
    const bookmarks = isEnrolled
      ? await prisma.bookmark.findMany({
          where: {
            userId: user.id,
            courseId: course.id,
          },
        })
      : [];
    const bookmarkSet = new Set(bookmarks.map((b) => b.lectureId));

    let totalDuration = 0;
    let totalLectures = 0;
    let completedLectures = 0;
    let lastWatchedLecture = null;
    let mostRecentTimestamp = 0;

    const sectionsWithProgress = course.sections.map((section) => {
      let sectionDuration = 0;
      let sectionCompletedLectures = 0;

      const lectures = section.lectures.map((lecture) => {
        totalLectures++;
        totalDuration += lecture.duration || 0;
        sectionDuration += lecture.duration || 0;

        const p = progressMap.get(lecture.id);
        const isCompleted = p ? p.completed : false;
        if (isCompleted) {
          completedLectures++;
          sectionCompletedLectures++;
        }

        if (p && p.lastWatchedAt.getTime() > mostRecentTimestamp) {
          mostRecentTimestamp = p.lastWatchedAt.getTime();
          lastWatchedLecture = {
            id: lecture.id,
            title: lecture.title,
            currentPosition: p.currentPosition,
            duration: p.duration || lecture.duration,
          };
        }

        // If NOT enrolled: Do NOT expose playable video URLs or attachment endpoints!
        let maskedVideoUrl = "";
        let maskedEmbedUrl = "";
        let safeAttachments: any[] = [];

        // Detect authoritative video source availability (Bunny Stream exclusive)
        let bId = (lecture as any).bunnyVideoId;
        if (!bId && lecture.videoProvider === "bunny") {
          const extracted = extractBunnyVideoId(lecture.videoUrl);
          bId = extracted?.videoId || (lecture.videoUrl.includes("mediadelivery.net") ? lecture.videoUrl : null);
        }
        if (!bId && lecture.videoMetadata) {
          try {
            const parsed = JSON.parse(lecture.videoMetadata);
            bId = parsed.bunnyVideoId || parsed.bunny?.videoId || (parsed.provider === "bunny" ? parsed.videoId : null);
          } catch {}
        }
        const hasBunnySource = Boolean(bId);
        const defaultProvider: "bunny-embed" | null = hasBunnySource ? "bunny-embed" : null;

        if (isEnrolled) {
          const isDirectStream = lecture.videoProvider === "direct";
          maskedVideoUrl =
            !isPlatformStaffRole(user.role) && isDirectStream
              ? `/api/video/${lecture.id}`
              : lecture.videoUrl;
          maskedEmbedUrl = `/api/embed/${lecture.id}`;

          safeAttachments = lecture.attachments.map((att) => ({
            ...att,
            fileUrl: `/api/attachments/${att.id}`,
          }));
        }

        return {
          id: lecture.id,
          sectionId: lecture.sectionId,
          title: lecture.title,
          description: lecture.description,
          videoProvider: lecture.videoProvider,
          videoUrl: maskedVideoUrl,
          embedUrl: maskedEmbedUrl,
          videoMetadata: isEnrolled ? lecture.videoMetadata : null,
          hasBunnySource,
          hasGoogleSource: false,
          defaultProvider,
          bunnyVideoId: bId || null,
          googleDriveId: null,
          duration: lecture.duration,
          sortOrder: lecture.sortOrder,
          status: lecture.status,
          attachments: safeAttachments,
          isBookmarked: bookmarkSet.has(lecture.id),
          progress: p
            ? {
                currentPosition: p.currentPosition,
                duration: p.duration,
                completed: p.completed,
                lastWatchedAt: p.lastWatchedAt.toISOString(),
              }
            : null,
        };
      });

      return {
        id: section.id,
        courseId: section.courseId,
        title: section.title,
        description: section.description,
        sortOrder: section.sortOrder,
        totalDuration: sectionDuration,
        totalLectures: lectures.length,
        completedLectures: sectionCompletedLectures,
        lectures,
      };
    });

    const activeTiers = await prisma.membershipTier.findMany({
      where: { isActive: true },
      orderBy: [{ displayOrder: "asc" }, { priceMinor: "asc" }],
    });

    const membershipAccessOptions =
      (course as any).accessRules && (course as any).accessRules.length > 0
        ? (course as any).accessRules
            .filter((r: any) => r.tier && r.tier.isActive)
            .map((r: any) => {
              const tierPrice = resolveItemPriceForRegion({
                pricingRegion: (user as any).pricingRegion,
                basePriceMinor: r.tier.priceMinor,
                baseCurrency: r.tier.currency,
                pricePKRMinor: r.tier.pricePKRMinor,
                priceINRMinor: r.tier.priceINRMinor,
              });
              return {
                id: r.tier.id,
                name: r.tier.name,
                slug: r.tier.slug,
                priceMinor: tierPrice.effectivePriceMinor,
                currency: tierPrice.effectiveCurrency,
                formattedPrice: tierPrice.formattedPrice,
                isRegionalOverride: tierPrice.isRegionalOverride,
                durationDays: r.tier.durationDays,
                ruleType: r.ruleType,
                badgeText: r.tier.badgeText,
                isUnlimited: r.tier.isUnlimited,
              };
            })
        : activeTiers.map((t) => {
            const tierPrice = resolveItemPriceForRegion({
              pricingRegion: (user as any).pricingRegion,
              basePriceMinor: t.priceMinor,
              baseCurrency: t.currency,
              pricePKRMinor: (t as any).pricePKRMinor,
              priceINRMinor: (t as any).priceINRMinor,
            });
            return {
              id: t.id,
              name: t.name,
              slug: t.slug,
              priceMinor: tierPrice.effectivePriceMinor,
              currency: tierPrice.effectiveCurrency,
              formattedPrice: tierPrice.formattedPrice,
              isRegionalOverride: tierPrice.isRegionalOverride,
              durationDays: t.durationDays,
              ruleType: "ALL_COURSES",
              badgeText: t.badgeText,
              isUnlimited: t.isUnlimited,
            };
          });

    const progressPercentage =
      totalLectures > 0 ? Math.round((completedLectures / totalLectures) * 100) : 0;

    return NextResponse.json(
      {
        course: {
          id: course.id,
          title: course.title,
          slug: course.slug,
          description: course.description,
          thumbnailUrl: course.thumbnailUrl,
          category: course.category,
          tags: course.tags,
          courseTags: (course as any).courseTags?.map((ct: any) => ct.tag) || [],
          sortOrder: course.sortOrder,
          priceMinor: access.effectivePriceMinor,
          currency: access.currency,
          formattedPrice: access.formattedPrice,
          pricingRegion: access.pricingRegion,
          isRegionalOverride: access.isRegionalOverride,
          accessDurationDays: course.accessDurationDays,
          isEnrolled,
          access,
          membershipAccessOptions,
          canEnrollFree: access.canEnrollFree,
          canUseAllowance: access.canUseAllowance,
          canStartTrial: access.canStartTrial,
          canPurchase: access.canPurchase,
          effectivePriceMinor: access.effectivePriceMinor,
          freeCoursesUsed: 0,
          freeCourseAllowance: access.allowanceRemaining,
          isUnlimitedFreeCourses: access.isUnlimited,
          trialEligible: access.canStartTrial,
          trialUsed: Boolean(user.trialUsed),
          trialDurationDays: access.trialDurationDays,
          trialDurationValue: access.trialDurationValue ?? access.trialDurationDays,
          trialDurationUnit: access.trialDurationUnit || "DAYS",
          isTrialActive: isEnrolled && entitlementResult.enrollment?.enrollmentType === "TRIAL",
          trialExpiresAt: user.trialExpiresAt ? user.trialExpiresAt.toISOString() : null,
          entitlement: entitlementResult.enrollment
            ? {
                enrollmentType: entitlementResult.enrollment.enrollmentType,
                expiresAt: entitlementResult.enrollment.expiresAt
                  ? entitlementResult.enrollment.expiresAt.toISOString()
                  : null,
                isUnlimited: entitlementResult.enrollment.isUnlimited,
                status: entitlementResult.enrollment.status,
                consumesFreeSlot: entitlementResult.enrollment.consumesFreeSlot,
              }
            : null,
          totalDuration,
          totalLectures,
          completedLectures,
          progressPercentage,
          lastWatchedLecture,
          sections: sectionsWithProgress,
        },
      },
      {
        headers: {
          "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("Course fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch course" }, { status: 500 });
  }
}
