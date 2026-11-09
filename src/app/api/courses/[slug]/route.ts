import { isPlatformStaffRole } from "@/lib/types";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireActiveUser, checkCourseEntitlement } from "@/lib/auth-server";
import { resolveCourseAccess } from "@/lib/course-access-resolver";
import { extractBunnyVideoId } from "@/lib/video-providers";
import {
  getFxPricingConfig,
  isValidCheckoutCurrency,
  normalizePricingRegion,
  regionToDefaultCurrency,
  resolveAllCurrencyPricesForItem,
  resolveItemPriceForRegion,
} from "@/lib/payments/regional";
import { detectPricingRegionFromHeaders, resolvePricingRegionFromCountry } from "@/lib/geoip";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { user, error } = await requireActiveUser();
  if (
    error === "ACCOUNT_PENDING" ||
    error === "ACCOUNT_UNVERIFIED" ||
    error === "ACCOUNT_SUSPENDED" ||
    error === "ACCOUNT_REJECTED"
  ) {
    return NextResponse.json({ error: `Account status restriction: ${error}` }, { status: 403 });
  }

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const { slug } = await params;

  try {
    const url = new URL(req.url);
    const queryCurrency = url.searchParams.get("currency")?.trim().toUpperCase();
    const cookieHeader = req.headers.get("cookie") || "";
    const cookieMatch = cookieHeader.match(/(?:^|;\s*)edclipse_currency=([A-Za-z]{3})/);
    const cookieCurrency = cookieMatch ? cookieMatch[1].toUpperCase() : null;

    const userPricingRegion = (user as any)?.pricingRegion ? normalizePricingRegion((user as any).pricingRegion) : null;
    const headerGeo = detectPricingRegionFromHeaders(req);
    const detectedRegion = userPricingRegion || headerGeo.pricingRegion;
    const defaultCurrency = regionToDefaultCurrency(detectedRegion);
    // In Payments 5.3.2, course catalog pricing strictly follows authoritative user region
    const selectedCurrency = defaultCurrency;

    const [course, siteSettings] = await Promise.all([
      prisma.course.findUnique({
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
                  lectureAssociations: {
                    where: { studentVisibility: true },
                    include: {
                      asset: true,
                    },
                  },
                },
              },
            },
          },
        },
      }),
      prisma.siteSetting.findFirst(),
    ]);

    if (!course || course.status?.toUpperCase() !== "PUBLISHED") {
      return NextResponse.json({ error: "Course not found" }, { status: 404 });
    }

    const fxConfig = await getFxPricingConfig(siteSettings);

    const currencyOptions = resolveAllCurrencyPricesForItem({
      basePriceMinor: course.priceMinor,
      baseCurrency: course.currency || "USD",
      pricePKRMinor: (course as any).pricePKRMinor,
      priceINRMinor: (course as any).priceINRMinor,
      fxConfig,
    });

    const priceResolution = resolveItemPriceForRegion({
      pricingRegion: detectedRegion,
      basePriceMinor: course.priceMinor,
      baseCurrency: course.currency,
      pricePKRMinor: (course as any).pricePKRMinor,
      priceINRMinor: (course as any).priceINRMinor,
    });
    const isCourseFree =
      (course.priceMinor === 0 && !(course as any).pricePKRMinor && !(course as any).priceINRMinor) ||
      priceResolution.effectivePriceMinor === 0;

    // Server-authoritative access & commercial resolution (reusing preloaded course, siteSettings, fxConfig, and userRecord)
    const access = user
      ? await resolveCourseAccess(user.id, course.id, user.role, selectedCurrency, {
          course,
          siteSettings,
          fxConfig,
          userRecord: user,
        })
      : {
          hasAccess: false,
          accessType: "NONE" as const,
          isEnrolled: false,
          canEnrollFree: isCourseFree,
          canUseAllowance: false,
          canStartTrial: false,
          canPurchase: !isCourseFree,
          effectivePriceMinor: priceResolution.effectivePriceMinor,
          effectiveCurrency: priceResolution.effectiveCurrency,
          formattedPrice: priceResolution.formattedPrice,
          pricingRegion: priceResolution.region,
          isRegionalOverride: priceResolution.isRegionalOverride,
          reason: isCourseFree ? "Course is free to enroll" : "Enrollment requires course purchase or membership plan",
          isFree: isCourseFree,
          accessSource: "NONE" as const,
          accessExpiresAt: null,
          canonical: null,
          membershipOptions: [],
          allowanceCost: 1,
          allowanceRemaining: 0,
          isUnlimited: false,
          currency: priceResolution.effectiveCurrency,
          trialDurationDays: (course as any).trialDurationDays || 3,
          trialDurationValue: (course as any).trialDurationDays || 3,
          trialDurationUnit: "DAYS",
        };

    const entitlementResult = user
      ? {
          hasAccess: access.hasAccess,
          enrollment: (access as any).enrollment || null,
        }
      : null;
    const isPlatformStaff = user ? isPlatformStaffRole(user.role) : false;
    const isEntitled = Boolean(user && (access.hasAccess || isPlatformStaff || entitlementResult?.hasAccess));
    const isEnrolled = access.hasAccess;
    const canEnrollFree = access.canEnrollFree;
    const canUseAllowance = access.canUseAllowance;
    const canStartTrial = access.canStartTrial;

    // Get student progress and bookmarks concurrently for this course's lectures if enrolled
    const lectureIds = course.sections.flatMap((s) => s.lectures.map((l) => l.id));
    const [userProgress, bookmarks] =
      isEnrolled && user
        ? await Promise.all([
            prisma.progress.findMany({
              where: {
                userId: user.id,
                lectureId: { in: lectureIds },
              },
            }),
            prisma.bookmark.findMany({
              where: {
                userId: user.id,
                courseId: course.id,
              },
            }),
          ])
        : [[], []];

    const progressMap = new Map(userProgress.map((p) => [p.lectureId, p]));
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

        // If NOT entitled (guests or un-enrolled students):
        // Strictly do NOT expose private Bunny video IDs, playback URLs,
        // internal video metadata, signed tokens, or private attachment links!
        let maskedVideoUrl = "";
        let maskedEmbedUrl = "";
        let safeAttachments: any[] = [];
        let safeResources: any[] = [];
        let returnedBunnyVideoId: string | null = null;
        let returnedBunnyLibraryId: string | null = null;
        let returnedVideoMetadata: string | null = null;
        let returnedVideoProvider: string | null = null;
        let returnedDefaultProvider: "bunny-embed" | null = null;
        let returnedHasBunnySource = false;

        const isLecturePreview = Boolean((lecture as any).isPreview || (lecture as any).isFreePreview || (lecture as any).preview);
        const canStreamLecture = Boolean((isEntitled && user) || isLecturePreview);

        if (canStreamLecture) {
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
          returnedHasBunnySource = hasBunnySource;
          returnedDefaultProvider = hasBunnySource ? "bunny-embed" : null;
          returnedBunnyVideoId = bId || null;
          returnedBunnyLibraryId = (lecture as any).bunnyLibraryId || null;
          returnedVideoMetadata = lecture.videoMetadata;
          returnedVideoProvider = lecture.videoProvider;

          const isDirectStream = lecture.videoProvider === "direct";
          maskedVideoUrl =
            !isPlatformStaff && isDirectStream
              ? `/api/video/${lecture.id}`
              : lecture.videoUrl;
          maskedEmbedUrl = `/api/embed/${lecture.id}`;

          if (isEntitled && user) {
            safeAttachments = lecture.attachments.map((att) => ({
            ...att,
            fileUrl: `/api/attachments/${att.id}`,
          }));

          safeResources = ((lecture as any).lectureAssociations || [])
            .filter(
              (assoc: any) =>
                assoc.studentVisibility &&
                assoc.asset &&
                !assoc.asset.isDeleted &&
                assoc.asset.status === "READY" &&
                assoc.role !== "PRIMARY_VIDEO"
            )
            .map((assoc: any) => ({
              id: assoc.asset.id,
              associationId: assoc.id,
              title: assoc.asset.title,
              fileName: assoc.asset.fileName || `${assoc.asset.title}.bin`,
              fileSize: Number(assoc.asset.fileSize),
              mimeType: assoc.asset.mimeType,
              type: assoc.asset.type,
              role: assoc.role,
              isDownloadable: assoc.isDownloadable,
              fileUrl: `/api/resources/${assoc.asset.id}/download`,
            }));
          }
        }

        return {
          id: lecture.id,
          sectionId: lecture.sectionId,
          title: lecture.title,
          description: lecture.description,
          videoProvider: returnedVideoProvider,
          videoUrl: maskedVideoUrl,
          embedUrl: maskedEmbedUrl,
          videoMetadata: returnedVideoMetadata,
          hasBunnySource: returnedHasBunnySource,
          hasGoogleSource: false,
          defaultProvider: returnedDefaultProvider,
          bunnyVideoId: returnedBunnyVideoId,
          bunnyLibraryId: returnedBunnyLibraryId,
          googleDriveId: null,
          duration: lecture.duration,
          sortOrder: lecture.sortOrder,
          status: lecture.status,
          isPreview: isLecturePreview,
          attachments: safeAttachments,
          resources: safeResources,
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

    const membershipAccessOptions = (access.membershipOptions || []).map((mo) => ({
      id: mo.tierId,
      name: mo.tierName,
      slug: mo.tierSlug,
      priceMinor: mo.priceMinor,
      currency: mo.currency,
      formattedPrice: mo.formattedPrice,
      isRegionalOverride: false,
      durationDays: mo.durationDays,
      ruleType: mo.relationship,
      relationship: mo.relationship,
      allowanceCost: mo.allowanceCost,
      isCurrentTier: mo.isCurrentPlan,
      badgeText: mo.badgeText,
      isUnlimited: mo.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED",
    }));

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
          defaultCurrency,
          selectedCurrency: access.currency || selectedCurrency,
          currencyOptions,
          isRegionalOverride: access.isRegionalOverride,
          accessDurationDays: course.accessDurationDays,
          isEnrolled,
          isEntitled,
          isFree: access.isFree,
          accessSource: access.accessSource,
          accessExpiresAt: access.accessExpiresAt,
          access,
          canonical: access.canonical,
          membershipOptions: access.membershipOptions,
          membershipAccessOptions,
          canEnrollFree: access.canEnrollFree,
          canUseAllowance: access.canUseAllowance,
          canStartTrial: access.canStartTrial,
          canPurchase: access.canPurchase,
          allowanceCost: access.allowanceCost,
          effectivePriceMinor: access.effectivePriceMinor,
          freeCoursesUsed: 0,
          freeCourseAllowance: access.allowanceRemaining,
          isUnlimitedFreeCourses: access.isUnlimited,
          trialEligible: access.canStartTrial,
          trialUsed: Boolean(user?.trialUsed),
          trialDurationDays: access.trialDurationDays,
          trialDurationValue: access.trialDurationValue ?? access.trialDurationDays,
          trialDurationUnit: access.trialDurationUnit || "DAYS",
          isTrialActive: isEnrolled && entitlementResult?.enrollment?.enrollmentType === "TRIAL",
          trialExpiresAt: user?.trialExpiresAt ? user.trialExpiresAt.toISOString() : null,
          entitlement: entitlementResult?.enrollment
            ? {
                enrollmentType: entitlementResult.enrollment.enrollmentType,
                expiresAt: entitlementResult.enrollment.expiresAt
                  ? entitlementResult.enrollment.expiresAt.toISOString()
                  : null,
                isUnlimited: entitlementResult.enrollment.isUnlimited,
                status: entitlementResult.enrollment.status,
                consumesFreeSlot: entitlementResult.enrollment.consumesFreeSlot,
                isAdExempt:
                  entitlementResult.enrollment.enrollmentType === "PAID" ||
                  entitlementResult.enrollment.enrollmentType === "ADMIN_PAID" ||
                  entitlementResult.enrollment.enrollmentType === "ADMIN_COMPLIMENTARY" ||
                  user?.role === "ADMIN" ||
                  user?.role === "SUPER_ADMIN",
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
