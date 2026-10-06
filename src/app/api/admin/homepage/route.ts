import { NextResponse } from "next/server";
import { isPlatformStaffRole } from "@/lib/types";
import { prisma } from "@/lib/db";
import { createAuditLog } from "@/lib/auth-server";
import {
  requireStaffCapability40,
  requireStaffAnyCapability40,
  hasStaffCapability40,
} from "@/lib/permissions/service-4-0";
import {
  getAuthoritativeHomepageConfig,
  saveAuthoritativeHomepageConfig,
  getAuthoritativeDraftBuilderConfig,
  saveAuthoritativeDraftBuilderConfig,
  publishDraftToLiveBuilder,
  getVersionHistoryBuilder,
  restoreVersionToDraftBuilder,
  getSectionTemplatesBuilder,
  saveSectionTemplateBuilder,
  deleteSectionTemplateBuilder,
  DEFAULT_HOMEPAGE_CONFIG,
  HomepageConfig,
  HomepageBuilderConfig,
} from "@/lib/homepage-config";
import { validateHomepageConfig } from "@/lib/homepage-validator";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/homepage
 * Fetches draft config, published config, version history, templates, active tiers, published courses, and diagnostics.
 */
export async function GET() {
  const auth = await requireStaffCapability40("content.homepage.view");
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const [draftConfig, publishedConfig, versions, templates, tiers, courses] =
      await Promise.all([
        getAuthoritativeDraftBuilderConfig(),
        getAuthoritativeHomepageConfig(),
        getVersionHistoryBuilder(),
        getSectionTemplatesBuilder(),
        prisma.membershipTier.findMany({
          where: { isActive: true },
          orderBy: { displayOrder: "asc" },
          select: {
            id: true,
            name: true,
            slug: true,
            accessMode: true,
            priceMinor: true,
            currency: true,
            badgeText: true,
          },
        }),
        prisma.course.findMany({
          where: { status: "PUBLISHED" },
          orderBy: { sortOrder: "asc" },
          select: {
            id: true,
            title: true,
            slug: true,
            category: true,
            priceMinor: true,
            currency: true,
          },
        }),
      ]);

    // Run health validation on current draft
    const validation = await validateHomepageConfig(draftConfig);

    return NextResponse.json({
      success: true,
      draftConfig,
      publishedConfig,
      config: publishedConfig, // backward-compat with 5.0
      versions,
      templates,
      tiers,
      courses,
      validation,
    });
  } catch (err: any) {
    console.error("Failed to load admin homepage data:", err);
    return NextResponse.json(
      { error: err.message || "Failed to load homepage data" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/homepage
 * Handles draft saving, live publishing, version restores, template management, and health validation.
 */
export async function POST(req: Request) {
  const auth = await requireStaffAnyCapability40([
    "content.homepage.view",
    "content.homepage.hero.edit",
    "content.homepage.rows.manage",
    "content.homepage.publish",
  ]);
  if (!auth.authorized) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const action = body.action;

    if (action === "VALIDATE") {
      const configToValidate = body.config || (await getAuthoritativeDraftBuilderConfig());
      const validation = await validateHomepageConfig(configToValidate);
      return NextResponse.json({ success: true, validation });
    }

    if (action === "PUBLISH" || action === "RESTORE_VERSION") {
      const canPublish = await hasStaffCapability40(auth.user.id, "content.homepage.publish");
      if (!canPublish) {
        return NextResponse.json(
          { error: "Access denied. You lack required capability: content.homepage.publish." },
          { status: 403 }
        );
      }
    } else {
      const canManageRows = await hasStaffCapability40(auth.user.id, "content.homepage.rows.manage");
      const canEditHero = await hasStaffCapability40(auth.user.id, "content.homepage.hero.edit");
      if (!canManageRows && !canEditHero) {
        return NextResponse.json(
          { error: "Access denied. You lack required capability: content.homepage.rows.manage or content.homepage.hero.edit." },
          { status: 403 }
        );
      }
    }

    // 1. SAVE DRAFT
    if (action === "SAVE_DRAFT") {
      if (!body.config || !Array.isArray(body.config.sections)) {
        return NextResponse.json(
          { error: "Invalid draft configuration. 'sections' array required." },
          { status: 400 }
        );
      }

      await saveAuthoritativeDraftBuilderConfig(body.config);

      await createAuditLog({
        action: "HOMEPAGE_DRAFT_SAVED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          sectionsCount: body.config.sections.length,
          timestamp: new Date().toISOString(),
        }),
      });

      return NextResponse.json({
        success: true,
        message: "Draft configuration saved successfully.",
      });
    }

    // 2. PUBLISH TO LIVE
    if (action === "PUBLISH") {
      const configToPublish = body.config || (await getAuthoritativeDraftBuilderConfig());

      // Pre-publish validation gate: Check for hard blocking errors
      const validation = await validateHomepageConfig(configToPublish);
      if (validation.hasErrors) {
        return NextResponse.json(
          {
            error: "Cannot publish homepage: configuration contains blocking errors.",
            validation,
          },
          { status: 400 }
        );
      }

      // If valid, save draft first then publish
      if (body.config) {
        await saveAuthoritativeDraftBuilderConfig(body.config);
      }

      const result = await publishDraftToLiveBuilder(
        auth.user.email || auth.user.name || auth.user.id,
        body.changeNote || "Published from Visual Storefront Builder"
      );

      if (!result.success) {
        return NextResponse.json(
          { error: result.error || "Failed to publish homepage draft." },
          { status: 500 }
        );
      }

      await createAuditLog({
        action: "HOMEPAGE_PUBLISHED",
        userId: auth.user.id,
        metadata: JSON.stringify({
          version: result.version,
          changeNote: body.changeNote || null,
          sectionsCount: configToPublish.sections.length,
        }),
      });

      return NextResponse.json({
        success: true,
        version: result.version,
        message: `Homepage version ${result.version} successfully published to live storefront.`,
      });
    }

    // 3. RESTORE HISTORICAL VERSION
    if (action === "RESTORE_VERSION") {
      const versionNumber = Number(body.versionNumber);
      if (!versionNumber || isNaN(versionNumber)) {
        return NextResponse.json(
          { error: "Valid 'versionNumber' parameter required." },
          { status: 400 }
        );
      }

      const restored = await restoreVersionToDraftBuilder(versionNumber);
      if (!restored) {
        return NextResponse.json(
          { error: `Version ${versionNumber} not found in history.` },
          { status: 404 }
        );
      }

      await createAuditLog({
        action: "HOMEPAGE_VERSION_RESTORED",
        userId: auth.user.id,
        metadata: JSON.stringify({ versionNumber }),
      });

      const updatedDraft = await getAuthoritativeDraftBuilderConfig();
      return NextResponse.json({
        success: true,
        message: `Version ${versionNumber} restored to working draft.`,
        draftConfig: updatedDraft,
      });
    }

    // 4. SAVE SECTION TEMPLATE
    if (action === "SAVE_TEMPLATE") {
      if (!body.template || !body.template.section) {
        return NextResponse.json(
          { error: "Valid template with section required." },
          { status: 400 }
        );
      }

      await saveSectionTemplateBuilder(body.template);
      const templates = await getSectionTemplatesBuilder();
      return NextResponse.json({
        success: true,
        message: "Template saved successfully.",
        templates,
      });
    }

    // 5. DELETE SECTION TEMPLATE
    if (action === "DELETE_TEMPLATE") {
      if (!body.templateId) {
        return NextResponse.json(
          { error: "templateId parameter required." },
          { status: 400 }
        );
      }

      await deleteSectionTemplateBuilder(body.templateId);
      const templates = await getSectionTemplatesBuilder();
      return NextResponse.json({
        success: true,
        message: "Template deleted successfully.",
        templates,
      });
    }

    // 6. HEALTH VALIDATION ON DEMAND
    if (action === "VALIDATE") {
      const configToValidate = body.config || (await getAuthoritativeDraftBuilderConfig());
      const validation = await validateHomepageConfig(configToValidate);
      return NextResponse.json({ success: true, validation });
    }

    // 7. BACKWARD COMPATIBILITY: 5.0 legacy update payload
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
        ? body.sections
        : (current.sections || DEFAULT_HOMEPAGE_CONFIG.sections),
    };

    await saveAuthoritativeHomepageConfig(updatedConfig);

    await createAuditLog({
      action: "HOMEPAGE_CONFIG_UPDATED",
      userId: auth.user.id,
      metadata: JSON.stringify({
        slidesCount: updatedConfig.heroSlides.length,
        showHero: updatedConfig.showHero,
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
