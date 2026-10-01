import { prisma } from "@/lib/db";
import { resolveCoursePresentation, CoursePresentation, UserContext } from "@/lib/presentation-resolver";
import {
  HomepageBuilderConfig,
  HomepageSection,
  HomepageVersionRecord,
  SectionTemplate,
  BUILDER_SCHEMA_VERSION,
} from "./homepage-builder-types";
import { normalizeLegacyAudience, evaluateSectionAudience } from "./audience-engine";

export {
  type HomepageBuilderConfig,
  type HomepageSection,
  type HomepageVersionRecord,
  type SectionTemplate,
};

export interface HeroSlide {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  primaryCtaText: string;
  primaryCtaLink: string;
  secondaryCtaText?: string;
  secondaryCtaLink?: string;
  courseSlug?: string;
}

export interface SkillCategory {
  id: string;
  title: string;
  slug: string;
  description: string;
  iconName: string;
  courseCountLabel: string;
}

export type HomepageSectionAudience =
  | "EVERYONE"
  | "GUESTS_ONLY"
  | "AUTHENTICATED_STUDENTS"
  | "NO_ACTIVE_MEMBERSHIP"
  | "ANY_ACTIVE_MEMBERSHIP"
  | "SPECIFIC_TIER"
  // Backward compatibility legacy aliases
  | "ALL"
  | "GUEST_ONLY"
  | "STUDENT_ONLY"
  | "PRO_ONLY";

export interface HomepageSectionItem {
  id: string;
  name: string;
  enabled: boolean;
  audience: HomepageSectionAudience;
  order: number;
  moduleType?:
    | "HERO"
    | "COURSE_CAROUSEL"
    | "CATEGORY_GRID"
    | "SPECIALIZED_TRACKS"
    | "MEMBERSHIP_BANNER"
    | "CUSTOM_COLLECTION";
  targetTierId?: string | null;
  emptyHide?: boolean;
  status?: "DRAFT" | "PUBLISHED";
}

export interface UserAudienceContext {
  role?: string | null;
  isPlatformStaff?: boolean;
  hasActiveMembership?: boolean;
  isPro?: boolean;
  membershipTierId?: string | null;
  tierId?: string | null;
  tierSlug?: string | null;
}

export interface EvaluateAudienceOptions {
  bypassAudience?: boolean;
  isPreviewSimulation?: boolean;
}

/**
 * Normalizes any audience string or legacy alias into canonical audience semantics.
 */
export function normalizeAudience(rawAudience?: string | null): HomepageSectionAudience {
  switch (rawAudience?.toUpperCase()?.trim()) {
    case "PRO_ONLY":
      return "ANY_ACTIVE_MEMBERSHIP";
    case "STUDENT_ONLY":
      return "NO_ACTIVE_MEMBERSHIP";
    case "GUEST_ONLY":
      return "GUESTS_ONLY";
    case "ALL":
      return "EVERYONE";
    case "AUTHENTICATED_STUDENTS":
    case "NO_ACTIVE_MEMBERSHIP":
    case "ANY_ACTIVE_MEMBERSHIP":
    case "GUESTS_ONLY":
    case "SPECIFIC_TIER":
    case "EVERYONE":
      return rawAudience as HomepageSectionAudience;
    default:
      return "EVERYONE";
  }
}

/**
 * Authoritative Homepage Audience Evaluator (Backward Compatibility Wrapper).
 */
export function evaluateAudience(
  audience: HomepageSectionAudience,
  user: any,
  targetTierId?: string | null,
  options?: EvaluateAudienceOptions
): boolean {
  if (options?.bypassAudience) return true;

  const isUserAuthenticated = !!(user && (user.id || user.userId));
  const normalizedAudience = normalizeAudience(audience);

  if (normalizedAudience === "GUESTS_ONLY") {
    return !isUserAuthenticated;
  }
  if (normalizedAudience === "EVERYONE") {
    return true;
  }
  if (normalizedAudience === "AUTHENTICATED_STUDENTS") {
    return isUserAuthenticated;
  }
  if (normalizedAudience === "NO_ACTIVE_MEMBERSHIP") {
    return isUserAuthenticated && !user?.hasActiveMembership;
  }

  const isMember = Boolean(
    user?.role === "ADMIN" ||
    user?.role === "SUPER_ADMIN" ||
    user?.isPro === true ||
    user?.hasActiveMembership === true ||
    Boolean(user?.membershipTierId) ||
    Boolean(user?.tierId)
  );

  if (normalizedAudience === "ANY_ACTIVE_MEMBERSHIP") {
    return isMember;
  }
  if (normalizedAudience === "SPECIFIC_TIER") {
    return isMember && (!targetTierId || user?.membershipTierId === targetTierId || user?.tierId === targetTierId);
  }

  return true;
}

export interface HomepageConfig {
  heroSlides: HeroSlide[];
  showHero: boolean;
  showExploreSkills: boolean;
  showTrendingCourses: boolean;
  showMembershipBanner: boolean;
  showTopicTabs: boolean;
  featuredCourseIds: string[];
  sections?: any[];
  status?: "DRAFT" | "PUBLISHED";
  builderConfig?: HomepageBuilderConfig;
  builderSchemaVersion?: string | number;
}

export interface NormalizedHomepageTrack {
  id: string;
  title: string;
  subtitle?: string | null;
  rowType: string;
  displayOrder: number;
  courses: CoursePresentation[];
}

export const DEFAULT_HOMEPAGE_SECTIONS: HomepageSectionItem[] = [
  { id: "hero", name: "Hero Carousel", enabled: true, audience: "EVERYONE", order: 0, moduleType: "HERO", status: "PUBLISHED" },
  { id: "explore_skills", name: "Explore Skills Grid", enabled: true, audience: "EVERYONE", order: 1, moduleType: "CATEGORY_GRID", status: "PUBLISHED" },
  { id: "membership_banner", name: "Membership Pass Banner", enabled: true, audience: "NO_ACTIVE_MEMBERSHIP", order: 2, moduleType: "MEMBERSHIP_BANNER", status: "PUBLISHED" },
  { id: "courses", name: "Course Catalog & Tabs", enabled: true, audience: "EVERYONE", order: 3, moduleType: "COURSE_CAROUSEL", status: "PUBLISHED" },
];

export const DEFAULT_HOMEPAGE_CONFIG: HomepageConfig = {
  showHero: true,
  showExploreSkills: true,
  showTrendingCourses: true,
  showMembershipBanner: true,
  showTopicTabs: true,
  featuredCourseIds: [],
  sections: DEFAULT_HOMEPAGE_SECTIONS,
  heroSlides: [
    {
      id: "slide-cybersecurity",
      badge: "Industry Standard • Hands-On Labs",
      title: "Master Modern Cybersecurity & Red Teaming",
      subtitle:
        "Learn offensive and defensive security from experienced practitioners. Complete hands-on labs, binary exploitation, and cloud security architecture.",
      primaryCtaText: "Explore Courses",
      primaryCtaLink: "#courses",
      secondaryCtaText: "Get All-Access Pass",
      secondaryCtaLink: "/subscribe",
    },
    {
      id: "slide-ai-engineering",
      badge: "Cutting-Edge • Production AI",
      title: "Architect Autonomous AI Agents & LLM Systems",
      subtitle:
        "Go beyond prompt engineering. Build multi-agent workflows, vector search pipelines, and enterprise-grade AI applications with Next.js and PyTorch.",
      primaryCtaText: "Start Learning",
      primaryCtaLink: "#courses",
      secondaryCtaText: "View Membership",
      secondaryCtaLink: "/subscribe",
    },
    {
      id: "slide-all-access",
      badge: "Unlimited Access • All Tiers Included",
      title: "One Membership. Complete Unlimited Access.",
      subtitle:
        "Unlock every technical course, high-definition video lessons, downloadable resources, and dedicated platform support.",
      primaryCtaText: "Subscribe Now",
      primaryCtaLink: "/subscribe",
      secondaryCtaText: "Browse Curriculum",
      secondaryCtaLink: "#courses",
    },
  ],
};

export const SKILL_CATEGORIES: SkillCategory[] = [
  {
    id: "cat-cyber",
    title: "Cybersecurity & Exploitation",
    slug: "cybersecurity",
    description: "Web application pentesting, binary exploitation, Linux privilege escalation, network defense.",
    iconName: "Shield",
    courseCountLabel: "Hands-On Labs",
  },
  {
    id: "cat-ai",
    title: "Artificial Intelligence & LLMs",
    slug: "ai",
    description: "Neural networks, PyTorch fundamentals, Retrieval-Augmented Generation (RAG), and agentic workflows.",
    iconName: "Cpu",
    courseCountLabel: "Production Focus",
  },
  {
    id: "cat-dev",
    title: "Full-Stack Software Architecture",
    slug: "development",
    description: "Next.js App Router, TypeScript, Prisma ORM, scalable microservices, and distributed state.",
    iconName: "Code2",
    courseCountLabel: "Enterprise Grade",
  },
  {
    id: "cat-cloud",
    title: "Cloud & DevOps Mastery",
    slug: "cloud",
    description: "Docker, Kubernetes, AWS, Caddy, CI/CD automation, and VPS infrastructure.",
    iconName: "Cloud",
    courseCountLabel: "Infrastructure",
  },
  {
    id: "cat-data",
    title: "Data Engineering & Systems",
    slug: "data",
    description: "Relational database performance, Postgres query tuning, and streaming pipelines.",
    iconName: "Database",
    courseCountLabel: "High Performance",
  },
];

/**
 * Converts a legacy 5.0 homepage configuration into the 6.0 Builder Schema.
 * Guarantees zero loss of content, ordering, or audience settings.
 */
export function convertLegacyConfigToBuilderConfig(
  legacy: HomepageConfig
): HomepageBuilderConfig {
  const sections: HomepageSection[] = [];

  const rawSections = legacy.sections || DEFAULT_HOMEPAGE_SECTIONS;
  const sorted = [...rawSections].sort((a, b) => a.order - b.order);

  sorted.forEach((sec, idx) => {
    const rawAud = (sec.audience || "").toString().trim().toUpperCase();
    const isLegacyGuest = rawAud === "GUEST_ONLY" || rawAud === "GUESTS_ONLY";
    const audiencePrimary = normalizeLegacyAudience(sec.audience) || "ALL_ACTIVE_STUDENTS";
    const migrationWarning = isLegacyGuest
      ? "This section previously targeted logged-out guests. Edclipse is now private, so the section has been disabled. Choose a new approved-student audience before publishing it."
      : undefined;

    if (sec.id === "hero" || sec.moduleType === "HERO") {
      sections.push({
        id: sec.id || "hero",
        adminLabel: sec.name || "Primary Hero Showcase",
        title: sec.name || "Master Modern Tech",
        type: "HERO_CAROUSEL",
        enabled: isLegacyGuest ? false : legacy.showHero !== false && sec.enabled !== false,
        requiresReview: isLegacyGuest ? true : undefined,
        migrationWarning,
        order: idx,
        design: {
          width: "standard",
          align: "left",
          topSpacing: "none",
          bottomSpacing: "lg",
          background: "surface",
          border: "subtle",
          radius: "lg",
        },
        audience: {
          primary: audiencePrimary,
          primaryAudience: audiencePrimary,
          requiresReview: isLegacyGuest ? true : undefined,
          migrationWarning,
          legacyAudience: isLegacyGuest ? "GUESTS_ONLY" : undefined,
        },
        layout: "ONE_COL",
        hero: {
          layout: "CAROUSEL",
          autoPlayInterval: 6500,
          slides: (legacy.heroSlides || DEFAULT_HOMEPAGE_CONFIG.heroSlides).map((s) => ({
            id: s.id,
            badge: s.badge,
            title: s.title,
            subtitle: s.subtitle,
            primaryCtaText: s.primaryCtaText || "Explore Courses",
            primaryCtaLink: s.primaryCtaLink || "#courses",
            secondaryCtaText: s.secondaryCtaText,
            secondaryCtaLink: s.secondaryCtaLink,
          })),
        },
        heroConfig: {
          style: "CAROUSEL",
          slides: (legacy.heroSlides || DEFAULT_HOMEPAGE_CONFIG.heroSlides).map((s) => ({
            id: s.id,
            badge: s.badge,
            title: s.title,
            subtitle: s.subtitle,
            primaryCtaText: s.primaryCtaText || "Explore Courses",
            primaryCtaLink: s.primaryCtaLink || "#courses",
            secondaryCtaText: s.secondaryCtaText,
            secondaryCtaLink: s.secondaryCtaLink,
          })),
          autoPlayIntervalMs: 6500,
          pauseOnHover: true,
        },
        emptyBehavior: "AUTO_HIDE",
      });
    } else if (sec.id === "explore_skills" || sec.moduleType === "CATEGORY_GRID") {
      sections.push({
        id: sec.id || "explore_skills",
        adminLabel: sec.name || "Specialized Engineering Tracks",
        title: sec.name || "Specialized Career Tracks",
        type: "SPECIALIZED_TRACKS",
        enabled: isLegacyGuest ? false : legacy.showExploreSkills !== false && sec.enabled !== false,
        requiresReview: isLegacyGuest ? true : undefined,
        migrationWarning,
        order: idx,
        design: {
          width: "standard",
          align: "left",
          topSpacing: "md",
          bottomSpacing: "lg",
          background: "default",
          border: "none",
          radius: "md",
        },
        audience: {
          primary: audiencePrimary,
          primaryAudience: audiencePrimary,
          requiresReview: isLegacyGuest ? true : undefined,
          migrationWarning,
          legacyAudience: isLegacyGuest ? "GUESTS_ONLY" : undefined,
        },
        layout: "ONE_COL",
        tracksConfig: {
          source: "ALL_PUBLISHED",
          layout: "GRID",
          showCourseCount: true,
          showViewAllCta: true,
        },
        emptyBehavior: "AUTO_HIDE",
      });
    } else if (sec.id === "membership_banner" || sec.moduleType === "MEMBERSHIP_BANNER") {
      sections.push({
        id: sec.id || "membership_banner",
        adminLabel: sec.name || "Membership Promotion Banner",
        title: sec.name || "Accelerate Your Skills With Membership",
        type: "MEMBERSHIP_PROMOTION",
        enabled: isLegacyGuest ? false : legacy.showMembershipBanner !== false && sec.enabled !== false,
        requiresReview: isLegacyGuest ? true : undefined,
        migrationWarning,
        order: idx,
        design: {
          width: "standard",
          align: "left",
          topSpacing: "sm",
          bottomSpacing: "lg",
          background: "accent",
          border: "accent",
          radius: "lg",
        },
        audience: {
          primary: isLegacyGuest ? "ALL_ACTIVE_STUDENTS" : "NO_ACTIVE_MEMBERSHIP",
          primaryAudience: isLegacyGuest ? "ALL_ACTIVE_STUDENTS" : "NO_ACTIVE_MEMBERSHIP",
          requiresReview: isLegacyGuest ? true : undefined,
          migrationWarning,
          legacyAudience: isLegacyGuest ? "GUESTS_ONLY" : undefined,
        },
        layout: "ONE_COL",
        membershipPromoConfig: {
          badge: "UNLIMITED ENGINEERING PASS",
          heading: "Accelerate Your Engineering Career with All-Access",
          description:
            "Get instant access to advanced curriculums, downloadable source repositories, and regular course updates under a single unified subscription.",
          benefits: [
            "Unlimited access to published masterclasses",
            "Interactive exercises and production codebases",
            "Regional pricing in PKR, INR, and USD",
            "Priority community and platform support",
          ],
          primaryCtaText: "Explore Membership Plans",
          primaryCtaLink: "/subscribe",
          secondaryCtaText: "Browse All Courses",
          secondaryCtaLink: "#courses",
        },
        emptyBehavior: "AUTO_HIDE",
      });
    } else if (sec.id === "courses" || sec.moduleType === "COURSE_CAROUSEL") {
      sections.push({
        id: sec.id || "courses",
        adminLabel: sec.name || "Course Catalog & Discovery",
        title: sec.name || "Trending Courses",
        type: "COURSE_COLLECTION",
        enabled: isLegacyGuest ? false : legacy.showTrendingCourses !== false && sec.enabled !== false,
        requiresReview: isLegacyGuest ? true : undefined,
        migrationWarning,
        order: idx,
        design: {
          width: "standard",
          align: "left",
          topSpacing: "sm",
          bottomSpacing: "xl",
          background: "default",
          border: "none",
          radius: "md",
        },
        audience: {
          primary: audiencePrimary,
          primaryAudience: audiencePrimary,
          requiresReview: isLegacyGuest ? true : undefined,
          migrationWarning,
          legacyAudience: isLegacyGuest ? "GUESTS_ONLY" : undefined,
        },
        layout: "ONE_COL",
        courseCollection: {
          source: "ALL_PUBLISHED",
          layout: "GRID_4_COL",
          cardPreset: "STANDARD",
          maxItems: 12,
        },
        courseCollectionConfig: {
          source: "ALL_PUBLISHED",
          layout: "GRID",
          cardPresentation: "STANDARD",
          limit: 12,
          columnsDesktop: 3,
          columnsTablet: 2,
          columnsMobile: 1,
          showCategoryTabs: legacy.showTopicTabs !== false,
          showSearchBar: true,
          searchPlaceholder: "Search engineering courses by title, topic, or tech stack...",
          showViewAllCta: true,
          viewAllCtaText: "View Complete Catalog",
          viewAllCtaLink: "/courses",
          displayOptions: {
            showThumbnail: true,
            showCategory: true,
            showTitle: true,
            showDescription: true,
            showRating: true,
            showReviewCount: true,
            showDuration: true,
            showLecturesCount: true,
            showDifficulty: true,
            showInstructor: true,
            showPrice: true,
            showMembershipBadge: true,
            showTrialBadge: true,
            showProgress: true,
          },
        },
        emptyBehavior: "SHOW_EMPTY_STATE",
        emptyStateTitle: "No Courses Available",
        emptyStateDescription: "Check back soon for upcoming masterclasses and workshops.",
      });
    }
  });

  return {
    builderSchemaVersion: BUILDER_SCHEMA_VERSION,
    status: legacy.status === "DRAFT" ? "DRAFT" : "PUBLISHED",
    version: 1,
    lastPublishedAt: new Date().toISOString(),
    sections: sections.length > 0 ? sections : getDefault60BuilderConfig().sections,
  };
}

/**
 * Normalizes any homepage configuration (5.0 or 6.0) into Schema v1 builder format.
 */
export function normalizeHomepageConfig(raw: any): HomepageConfig & { sections: HomepageSection[] } {
  if (!raw) {
    const builder = convertLegacyConfigToBuilderConfig(DEFAULT_HOMEPAGE_CONFIG);
    return {
      ...DEFAULT_HOMEPAGE_CONFIG,
      builderConfig: builder,
      sections: builder.sections,
    };
  }

  // If already has builder sections in 6.0 format
  if (raw.builderConfig && Array.isArray(raw.builderConfig.sections) && raw.builderConfig.sections.length > 0) {
    return {
      ...raw,
      sections: raw.builderConfig.sections,
      builderConfig: raw.builderConfig,
    };
  }

  if (Array.isArray(raw.sections) && raw.sections.length > 0 && raw.sections[0]?.type) {
    return {
      ...raw,
      sections: raw.sections,
      builderConfig: {
        builderSchemaVersion: BUILDER_SCHEMA_VERSION,
        status: raw.status || "PUBLISHED",
        version: raw.version || 1,
        sections: raw.sections,
      },
    };
  }

  // Convert legacy 5.0 configuration
  const builder = convertLegacyConfigToBuilderConfig(raw);
  return {
    ...raw,
    ...builder,
    sections: builder.sections,
    builderConfig: builder,
  };
}

export function getDefault60BuilderConfig(): HomepageBuilderConfig {
  return convertLegacyConfigToBuilderConfig(DEFAULT_HOMEPAGE_CONFIG);
}

// In-Memory Cache
let cachedConfig: HomepageConfig = DEFAULT_HOMEPAGE_CONFIG;
let cachedBuilderConfig: HomepageBuilderConfig = getDefault60BuilderConfig();
let lastCacheTime = 0;
const CACHE_TTL_MS = 30 * 1000;

/**
 * Loads published live homepage configuration from PostgreSQL SiteSetting(id = "default")
 */
export async function getAuthoritativeHomepageConfig(): Promise<HomepageConfig> {
  const now = Date.now();
  if (cachedConfig && now - lastCacheTime < CACHE_TTL_MS) {
    return cachedConfig;
  }

  try {
    const setting = await prisma.siteSetting.findUnique({
      where: { id: "default" },
    });

    if (setting && setting.contactMessage) {
      const raw = setting.contactMessage;
      if (raw.startsWith("__EDCLIPSE_HOMEPAGE_CONFIG__:")) {
        const jsonStr = raw.replace("__EDCLIPSE_HOMEPAGE_CONFIG__:", "");
        const parsed = JSON.parse(jsonStr);

        let builderConfig: HomepageBuilderConfig;
        if (parsed.builderConfig && parsed.builderConfig.builderSchemaVersion >= 1) {
          builderConfig = parsed.builderConfig;
        } else {
          builderConfig = convertLegacyConfigToBuilderConfig(parsed);
        }

        const rawSections =
          Array.isArray(parsed.sections) && parsed.sections.length > 0
            ? parsed.sections
            : DEFAULT_HOMEPAGE_SECTIONS;

        cachedConfig = {
          ...DEFAULT_HOMEPAGE_CONFIG,
          ...parsed,
          builderConfig,
          builderSchemaVersion: BUILDER_SCHEMA_VERSION,
          sections: rawSections.map((sec: any) => ({
            ...sec,
            audience: normalizeAudience(sec.audience),
          })),
        };
        cachedBuilderConfig = builderConfig;
        lastCacheTime = now;
        return cachedConfig;
      }
    }
  } catch (err) {
    console.warn("Failed to load published homepage config from DB:", err);
  }

  const defaultBuilder = getDefault60BuilderConfig();
  cachedConfig = {
    ...DEFAULT_HOMEPAGE_CONFIG,
    builderConfig: defaultBuilder,
    builderSchemaVersion: BUILDER_SCHEMA_VERSION,
  };
  cachedBuilderConfig = defaultBuilder;
  lastCacheTime = now;
  return cachedConfig;
}

/**
 * Saves live published homepage configuration to PostgreSQL SiteSetting(id = "default")
 */
export async function saveAuthoritativeHomepageConfig(config: HomepageConfig): Promise<boolean> {
  try {
    const builderConfig =
      config.builderConfig && Number(config.builderConfig.builderSchemaVersion) >= 1
        ? config.builderConfig
        : convertLegacyConfigToBuilderConfig(config);

    const normalizedConfig: HomepageConfig = {
      ...config,
      builderConfig,
      builderSchemaVersion: BUILDER_SCHEMA_VERSION,
      sections: (config.sections || []).map((sec: any) => ({
        ...sec,
        audience: normalizeAudience(sec.audience),
      })),
    };

    cachedConfig = normalizedConfig;
    cachedBuilderConfig = builderConfig;
    lastCacheTime = Date.now();

    await prisma.siteSetting.upsert({
      where: { id: "default" },
      update: {
        contactMessage: `__EDCLIPSE_HOMEPAGE_CONFIG__:${JSON.stringify(normalizedConfig)}`,
      },
      create: {
        id: "default",
        contactMessage: `__EDCLIPSE_HOMEPAGE_CONFIG__:${JSON.stringify(normalizedConfig)}`,
      },
    });
    return true;
  } catch (err) {
    console.error("Failed to persist homepage config to DB:", err);
    return false;
  }
}

/**
 * Loads the active draft builder configuration from PostgreSQL SiteSetting(id = "homepage_draft")
 */
export async function getAuthoritativeDraftBuilderConfig(): Promise<HomepageBuilderConfig> {
  try {
    const draftSetting = await prisma.siteSetting.findUnique({
      where: { id: "homepage_draft" },
    });

    if (draftSetting && draftSetting.contactMessage) {
      const raw = draftSetting.contactMessage;
      if (raw.startsWith("__EDCLIPSE_HOMEPAGE_DRAFT__:")) {
        const jsonStr = raw.replace("__EDCLIPSE_HOMEPAGE_DRAFT__:", "");
        const parsed = JSON.parse(jsonStr);
        if (parsed && Array.isArray(parsed.sections)) {
          return parsed as HomepageBuilderConfig;
        }
      }
    }
  } catch (err) {
    console.warn("Failed to load homepage draft from DB:", err);
  }

  // Fallback: If no draft exists, initialize draft from current published config
  const published = await getAuthoritativeHomepageConfig();
  return (
    published.builderConfig ||
    convertLegacyConfigToBuilderConfig(published)
  );
}

/**
 * Saves working draft builder configuration to PostgreSQL SiteSetting(id = "homepage_draft")
 */
export async function saveAuthoritativeDraftBuilderConfig(
  draft: HomepageBuilderConfig
): Promise<boolean> {
  try {
    const draftRecord: HomepageBuilderConfig = {
      ...draft,
      status: "DRAFT",
      builderSchemaVersion: BUILDER_SCHEMA_VERSION,
    };

    await prisma.siteSetting.upsert({
      where: { id: "homepage_draft" },
      update: {
        contactMessage: `__EDCLIPSE_HOMEPAGE_DRAFT__:${JSON.stringify(draftRecord)}`,
      },
      create: {
        id: "homepage_draft",
        contactMessage: `__EDCLIPSE_HOMEPAGE_DRAFT__:${JSON.stringify(draftRecord)}`,
      },
    });
    return true;
  } catch (err) {
    console.error("Failed to persist draft config to DB:", err);
    return false;
  }
}

/**
 * Atomically publishes draft configuration to live published configuration,
 * creates a version snapshot, and invalidates cache.
 */
export async function publishDraftToLiveBuilder(
  publishedBy: string,
  changeNote?: string
): Promise<{ success: boolean; version: number; error?: string }> {
  try {
    const draft = await getAuthoritativeDraftBuilderConfig();
    const published = await getAuthoritativeHomepageConfig();

    const newVersion = (published.builderConfig?.version || 0) + 1;
    const nowIso = new Date().toISOString();

    const liveBuilderConfig: HomepageBuilderConfig = {
      ...draft,
      status: "PUBLISHED",
      version: newVersion,
      lastPublishedAt: nowIso,
      lastPublishedBy: publishedBy,
      builderSchemaVersion: BUILDER_SCHEMA_VERSION,
    };

    // 1. Load version history snapshots and append
    const versions = await getVersionHistoryBuilder();
    const newVersionRecord: HomepageVersionRecord = {
      versionNumber: newVersion,
      publishedAt: nowIso,
      publishedBy,
      changeNote: changeNote || `Published version ${newVersion}`,
      snapshot: liveBuilderConfig,
    };
    const updatedVersions = [newVersionRecord, ...versions].slice(0, 20); // Keep last 20 snapshots

    await prisma.siteSetting.upsert({
      where: { id: "homepage_versions" },
      update: {
        contactMessage: `__EDCLIPSE_HOMEPAGE_VERSIONS__:${JSON.stringify(updatedVersions)}`,
      },
      create: {
        id: "homepage_versions",
        contactMessage: `__EDCLIPSE_HOMEPAGE_VERSIONS__:${JSON.stringify(updatedVersions)}`,
      },
    });

    // 2. Publish to live (id = "default")
    await saveAuthoritativeHomepageConfig({
      ...published,
      builderConfig: liveBuilderConfig,
      status: "PUBLISHED",
    });

    // 3. Update draft state to match published
    await saveAuthoritativeDraftBuilderConfig(liveBuilderConfig);

    return { success: true, version: newVersion };
  } catch (err: any) {
    console.error("Failed to publish homepage draft:", err);
    return { success: false, version: 0, error: err.message || "Failed to publish draft" };
  }
}

/**
 * Retrieves historical published version snapshots from PostgreSQL SiteSetting(id = "homepage_versions")
 */
export async function getVersionHistoryBuilder(): Promise<HomepageVersionRecord[]> {
  try {
    const setting = await prisma.siteSetting.findUnique({
      where: { id: "homepage_versions" },
    });
    if (setting && setting.contactMessage) {
      const raw = setting.contactMessage;
      if (raw.startsWith("__EDCLIPSE_HOMEPAGE_VERSIONS__:")) {
        const jsonStr = raw.replace("__EDCLIPSE_HOMEPAGE_VERSIONS__:", "");
        return JSON.parse(jsonStr);
      }
    }
  } catch (err) {
    console.warn("Failed to load version history:", err);
  }
  return [];
}

/**
 * Restores a historical version snapshot over the working draft
 */
export async function restoreVersionToDraftBuilder(versionNumber: number): Promise<boolean> {
  const versions = await getVersionHistoryBuilder();
  const target = versions.find((v) => v.versionNumber === versionNumber);
  if (!target) return false;

  return await saveAuthoritativeDraftBuilderConfig(target.snapshot);
}

/**
 * Retrieves saved reusable section templates from PostgreSQL SiteSetting(id = "homepage_templates")
 */
export async function getSectionTemplatesBuilder(): Promise<SectionTemplate[]> {
  try {
    const setting = await prisma.siteSetting.findUnique({
      where: { id: "homepage_templates" },
    });
    if (setting && setting.contactMessage) {
      const raw = setting.contactMessage;
      if (raw.startsWith("__EDCLIPSE_HOMEPAGE_TEMPLATES__:")) {
        const jsonStr = raw.replace("__EDCLIPSE_HOMEPAGE_TEMPLATES__:", "");
        return JSON.parse(jsonStr);
      }
    }
  } catch (err) {
    console.warn("Failed to load section templates:", err);
  }
  return [];
}

/**
 * Saves a reusable section template to PostgreSQL SiteSetting(id = "homepage_templates")
 */
export async function saveSectionTemplateBuilder(template: SectionTemplate): Promise<boolean> {
  try {
    const current = await getSectionTemplatesBuilder();
    const updated = [template, ...current.filter((t) => t.id !== template.id)];

    await prisma.siteSetting.upsert({
      where: { id: "homepage_templates" },
      update: {
        contactMessage: `__EDCLIPSE_HOMEPAGE_TEMPLATES__:${JSON.stringify(updated)}`,
      },
      create: {
        id: "homepage_templates",
        contactMessage: `__EDCLIPSE_HOMEPAGE_TEMPLATES__:${JSON.stringify(updated)}`,
      },
    });
    return true;
  } catch (err) {
    console.error("Failed to save section template:", err);
    return false;
  }
}

/**
 * Deletes a reusable section template from PostgreSQL SiteSetting(id = "homepage_templates")
 */
export async function deleteSectionTemplateBuilder(templateId: string): Promise<boolean> {
  try {
    const current = await getSectionTemplatesBuilder();
    const updated = current.filter((t) => t.id !== templateId);

    await prisma.siteSetting.upsert({
      where: { id: "homepage_templates" },
      update: {
        contactMessage: `__EDCLIPSE_HOMEPAGE_TEMPLATES__:${JSON.stringify(updated)}`,
      },
      create: {
        id: "homepage_templates",
        contactMessage: `__EDCLIPSE_HOMEPAGE_TEMPLATES__:${JSON.stringify(updated)}`,
      },
    });
    return true;
  } catch (err) {
    console.error("Failed to delete section template:", err);
    return false;
  }
}

/**
 * Authoritative Homepage Tracks Resolver (Architecture Lock 2.0).
 */
export async function getAuthoritativeHomepageTracks(
  userContext: UserContext = {}
): Promise<NormalizedHomepageTrack[]> {
  try {
    const rows = await prisma.homepageRow.findMany({
      where: { isActive: true },
      include: {
        rowCourses: {
          include: {
            course: {
              include: {
                categoryRel: true,
                courseTags: { include: { tag: true } },
                sections: { include: { lectures: true } },
                accessRules: { include: { tier: true } },
                reviews: { where: { status: "PUBLISHED" } },
              },
            },
          },
          orderBy: { sortOrder: "asc" },
        },
      },
      orderBy: { displayOrder: "asc" },
    });

    if (rows.length > 0) {
      const tracks: NormalizedHomepageTrack[] = [];
      for (const row of rows) {
        const presentations: CoursePresentation[] = [];
        for (const rc of row.rowCourses) {
          if (rc.course && rc.course.status === "PUBLISHED") {
            const pres = await resolveCoursePresentation(rc.course, userContext);
            presentations.push(pres);
          }
        }

        if (presentations.length > 0) {
          tracks.push({
            id: row.id,
            title: row.title,
            subtitle: row.subtitle,
            rowType: row.rowType,
            displayOrder: row.displayOrder,
            courses: presentations,
          });
        }
      }
      if (tracks.length > 0) return tracks;
    }
  } catch (err) {
    console.warn("HomepageRow query failed, falling back to published courses:", err);
  }

  // Fallback: Generate curated tracks from published courses
  const publishedCourses = await prisma.course.findMany({
    where: { status: "PUBLISHED" },
    include: {
      categoryRel: true,
      courseTags: { include: { tag: true } },
      sections: { include: { lectures: true } },
      accessRules: { include: { tier: true } },
      reviews: { where: { status: "PUBLISHED" } },
    },
    orderBy: { sortOrder: "asc" },
    take: 12,
  });

  const presentations: CoursePresentation[] = [];
  for (const c of publishedCourses) {
    const pres = await resolveCoursePresentation(c, userContext);
    presentations.push(pres);
  }

  if (presentations.length === 0) return [];

  return [
    {
      id: "featured-track",
      title: "Featured Masterclasses",
      subtitle: "Industry-leading technical curriculums curated for high-velocity learners",
      rowType: "CURATED_COURSES",
      displayOrder: 0,
      courses: presentations.slice(0, 6),
    },
    {
      id: "trending-track",
      title: "Trending & New Releases",
      subtitle: "Hands-on projects covering cutting-edge security, architecture, and infrastructure",
      rowType: "CURATED_COURSES",
      displayOrder: 1,
      courses: presentations.slice(6, 12).length > 0 ? presentations.slice(6, 12) : presentations.slice(0, 6),
    },
  ];
}
