import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isPlatformStaffRole } from "@/lib/types";
import { createAuditLog } from "@/lib/auth-server";
import {
  getAuthoritativeHomepageConfig,
  saveAuthoritativeHomepageConfig,
  DEFAULT_HOMEPAGE_CONFIG,
  HomepageConfig,
} from "@/lib/homepage-config";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/homepage
 * Fetches current homepage configuration.
 */
export async function GET() {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const config = await getAuthoritativeHomepageConfig();
  return NextResponse.json({ success: true, config });
}

/**
 * POST /api/admin/homepage
 * Updates homepage configuration (hero slides, section toggles).
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session || !isPlatformStaffRole(session.role)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = await req.json();
    const current = await getAuthoritativeHomepageConfig();

    const updatedConfig: HomepageConfig = {
      showHero: typeof body.showHero === "boolean" ? body.showHero : current.showHero,
      showExploreSkills:
        typeof body.showExploreSkills === "boolean"
          ? body.showExploreSkills
          : current.showExploreSkills,
      showTrendingCourses:
        typeof body.showTrendingCourses === "boolean"
          ? body.showTrendingCourses
          : current.showTrendingCourses,
      showMembershipBanner:
        typeof body.showMembershipBanner === "boolean"
          ? body.showMembershipBanner
          : current.showMembershipBanner,
      showTopicTabs:
        typeof body.showTopicTabs === "boolean"
          ? body.showTopicTabs
          : current.showTopicTabs,
      featuredCourseIds: Array.isArray(body.featuredCourseIds)
        ? body.featuredCourseIds
        : current.featuredCourseIds,
      heroSlides: Array.isArray(body.heroSlides) && body.heroSlides.length > 0
        ? body.heroSlides.map((s: any, idx: number) => ({
            id: s.id || `slide-${idx + 1}`,
            title: String(s.title || "Master Modern Tech").slice(0, 120),
            subtitle: String(s.subtitle || "").slice(0, 300),
            badge: s.badge ? String(s.badge).slice(0, 50) : undefined,
            primaryCtaText: String(s.primaryCtaText || "Explore Courses").slice(0, 30),
            primaryCtaLink: String(s.primaryCtaLink || "#courses").slice(0, 100),
            secondaryCtaText: s.secondaryCtaText ? String(s.secondaryCtaText).slice(0, 30) : undefined,
            secondaryCtaLink: s.secondaryCtaLink ? String(s.secondaryCtaLink).slice(0, 100) : undefined,
          }))
        : current.heroSlides,
      status: body.status === "DRAFT" ? "DRAFT" : "PUBLISHED",
      sections: Array.isArray(body.sections) && body.sections.length > 0
        ? body.sections.map((sec: any, idx: number) => ({
            id: String(sec.id),
            name: String(sec.name || sec.id),
            enabled: typeof sec.enabled === "boolean" ? sec.enabled : true,
            audience: [
              "EVERYONE",
              "GUESTS_ONLY",
              "AUTHENTICATED_STUDENTS",
              "NO_ACTIVE_MEMBERSHIP",
              "ANY_ACTIVE_MEMBERSHIP",
              "SPECIFIC_TIER",
              "ALL",
              "GUEST_ONLY",
              "STUDENT_ONLY",
              "PRO_ONLY",
            ].includes(sec.audience)
              ? sec.audience
              : "EVERYONE",
            order: typeof sec.order === "number" ? sec.order : idx,
            moduleType: sec.moduleType || "CUSTOM_COLLECTION",
            targetTierId: sec.targetTierId ? String(sec.targetTierId) : null,
            emptyHide: typeof sec.emptyHide === "boolean" ? sec.emptyHide : false,
            status: sec.status === "DRAFT" ? "DRAFT" : "PUBLISHED",
          }))
        : (current.sections || DEFAULT_HOMEPAGE_CONFIG.sections),
    };

    await saveAuthoritativeHomepageConfig(updatedConfig);

    await createAuditLog({
      action: "HOMEPAGE_CONFIG_UPDATED",
      userId: session.userId,
      metadata: JSON.stringify({
        slidesCount: updatedConfig.heroSlides.length,
        showHero: updatedConfig.showHero,
        showExploreSkills: updatedConfig.showExploreSkills,
      }),
    });

    return NextResponse.json({
      success: true,
      message: "Homepage configuration successfully saved.",
      config: updatedConfig,
    });
  } catch (err: any) {
    console.error("Failed to update homepage config:", err);
    return NextResponse.json(
      { error: err.message || "Failed to update homepage config" },
      { status: 500 }
    );
  }
}
