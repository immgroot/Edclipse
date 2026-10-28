import { NextResponse } from "next/server";
import { requireActiveUser, getPaginatedUserCourseEntitlements } from "@/lib/auth-server";
import { prisma } from "@/lib/db";
import { detectPricingRegionFromHeaders } from "@/lib/geoip";
import { resolveItemPriceForRegion, normalizePricingRegion } from "@/lib/payments/regional";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(req: Request) {
  const { user, error } = await requireActiveUser();

  // If user is authenticated but not active, reject with 403
  if (error === "ACCOUNT_PENDING" || error === "ACCOUNT_SUSPENDED" || error === "ACCOUNT_REJECTED") {
    return NextResponse.json({ error: `Account status restriction: ${error}` }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const q = searchParams.get("q")?.trim() || undefined;
    const category = searchParams.get("category")?.trim() || undefined;
    const tag = searchParams.get("tag")?.trim() || undefined;
    const status = searchParams.get("status")?.trim() || undefined;
    const sort = searchParams.get("sort")?.trim() || undefined;
    const enrolledOnly =
      searchParams.get("enrolledOnly") === "true" || searchParams.get("enrolled") === "true";
    const limitParam = searchParams.get("limit");
    const pageParam = searchParams.get("page");

    const limit = limitParam ? Math.min(Math.max(1, parseInt(limitParam, 10)), 100) : 12;
    const page = pageParam ? Math.max(1, parseInt(pageParam, 10)) : 1;

    // 1. Authenticated User Flow: compute full user-specific entitlements and progress
    if (user) {
      const result = await getPaginatedUserCourseEntitlements(user.id, {
        search: q,
        category,
        tag,
        status,
        sort,
        limit,
        page,
        enrolledOnly,
        preloadedUser: user,
      });

      return NextResponse.json(
        {
          courses: result.courses,
          count: result.courses.length,
          total: result.total,
          page: result.page,
          limit: result.limit,
          totalPages: result.totalPages,
          hasMore: result.hasMore,
        },
        {
          headers: {
            "Cache-Control": "private, no-cache, no-store, max-age=0, must-revalidate",
          },
        }
      );
    }

    // 2. Unauthenticated Guest Flow: return published course catalog with regional pricing
    if (enrolledOnly) {
      return NextResponse.json({
        courses: [],
        count: 0,
        total: 0,
        page: 1,
        limit,
        totalPages: 0,
        hasMore: false,
      });
    }

    const headerGeo = detectPricingRegionFromHeaders(req);
    const pricingRegion = user?.pricingRegion
      ? normalizePricingRegion(user.pricingRegion)
      : headerGeo.pricingRegion;
    const skip = (page - 1) * limit;

    const where: any = {
      status: "PUBLISHED",
    };
    if (q) {
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { tags: { contains: q, mode: "insensitive" } },
      ];
    }
    if (category && category !== "ALL") {
      where.category = { equals: category, mode: "insensitive" };
    }
    if (tag) {
      where.courseTags = { some: { tag: { slug: tag } } };
    }

    const guestOrderBy: any[] =
      sort === "TITLE" || sort === "title_asc"
        ? [{ title: "asc" }, { id: "asc" }]
        : sort === "title_desc"
        ? [{ title: "desc" }, { id: "asc" }]
        : [{ sortOrder: "asc" }, { id: "asc" }];

    const [total, rawCourses, activeTiers] = await Promise.all([
      prisma.course.count({ where }),
      prisma.course.findMany({
        where,
        skip,
        take: limit,
        orderBy: guestOrderBy,
        include: {
          courseTags: { include: { tag: true } },
          sections: {
            where: { status: "PUBLISHED" },
            select: {
              id: true,
              lectures: {
                where: { status: "PUBLISHED" },
                select: { id: true, duration: true },
              },
            },
          },
          accessRules: { include: { tier: true } },
        },
      }),
      prisma.membershipTier.findMany({
        where: { isActive: true },
        orderBy: [{ displayOrder: "asc" }, { priceMinor: "asc" }],
      }),
    ]);

    const courses = rawCourses.map((c) => {
      const priceResolution = resolveItemPriceForRegion({
        pricingRegion,
        basePriceMinor: c.priceMinor,
        baseCurrency: c.currency,
        pricePKRMinor: (c as any).pricePKRMinor,
        priceINRMinor: (c as any).priceINRMinor,
      });

      const totalLectures = c.sections.reduce((acc, s) => acc + s.lectures.length, 0);
      const totalDuration = c.sections.reduce(
        (acc, s) => acc + s.lectures.reduce((lacc, l) => lacc + (l.duration || 0), 0),
        0
      );
      const isFree = (c.priceMinor === 0 && !(c as any).pricePKRMinor && !(c as any).priceINRMinor) || priceResolution.effectivePriceMinor === 0;

      return {
        id: c.id,
        courseId: c.id,
        title: c.title,
        courseTitle: c.title,
        slug: c.slug,
        courseSlug: c.slug,
        description: c.description,
        thumbnailUrl: c.thumbnailUrl,
        category: c.category,
        tags: c.tags,
        courseTags: c.courseTags?.map((ct) => ({
          id: ct.tag.id,
          name: ct.tag.name,
          slug: ct.tag.slug,
          color: ct.tag.color,
        })) || [],
        sortOrder: c.sortOrder,
        priceMinor: priceResolution.effectivePriceMinor,
        currency: priceResolution.effectiveCurrency,
        formattedPrice: priceResolution.formattedPrice,
        isRegionalOverride: priceResolution.isRegionalOverride,
        pricingRegion: priceResolution.region,
        accessDurationDays: c.accessDurationDays,
        sectionsCount: c.sections.length,
        isEnrolled: false,
        hasAccess: false,
        isFree,
        membershipOptions: activeTiers.map((tier) => ({
          tierId: tier.id,
          tierName: tier.name,
          tierSlug: tier.slug,
          accessMode: tier.accessMode,
          relationship: tier.accessMode === "ALL_PUBLISHED_COURSES_INCLUDED" ? "ALL_ACCESS" : "NOT_INCLUDED",
          allowanceCost: 1,
          isCurrentTier: false,
        })),
        accessStatus: "NOT_ENROLLED",
        enrollmentType: "NONE",
        totalLectures,
        publishedLectures: totalLectures,
        completedLectures: 0,
        progressPercentage: 0,
        totalDuration,
        lastWatchedAt: null,
        lastWatchedLecture: null,
      };
    });

    const totalPages = Math.ceil(total / limit);

    return NextResponse.json(
      {
        courses,
        count: courses.length,
        total,
        page,
        limit,
        totalPages,
        hasMore: page < totalPages,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=120",
        },
      }
    );
  } catch (error) {
    console.error("Courses list fetch error:", error);
    return NextResponse.json({ error: "Failed to fetch courses" }, { status: 500 });
  }
}
