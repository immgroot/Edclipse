import { prisma } from "@/lib/db";
import { resolveCoursePresentation, CoursePresentation, UserContext } from "@/lib/presentation-resolver";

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
  id: string; // "hero" | "explore_skills" | "membership_banner" | "courses" | "specialized_tracks" | custom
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
 * Normalizes any audience string or legacy alias into canonical 5.0 audience semantics.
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
 * Authoritative Homepage Audience Evaluator (Edclipse 5.0)
 * Evaluates whether a module or section is visible to the given user context.
 * Purges legacy "No Pro" semantics while maintaining 100% backward compatibility.
 * Platform staff viewing the storefront experience genuine audience evaluation unless
 * an explicit simulation bypass option is provided.
 */
export function evaluateAudience(
  audience: HomepageSectionAudience,
  user: any,
  targetTierId?: string | null,
  options?: EvaluateAudienceOptions
): boolean {
  // Only bypass audience filtering if explicitly configured for simulation/preview
  if (options?.bypassAudience) return true;

  const isUserAuthenticated = Boolean(user);
  const isMember = Boolean(
    user?.hasActiveMembership === true ||
    user?.isPro === true ||
    user?.membership?.isActive === true ||
    user?.membershipTierId ||
    user?.tierId
  );

  switch (audience) {
    case "EVERYONE":
    case "ALL":
      return true;

    case "GUESTS_ONLY":
    case "GUEST_ONLY":
      return !isUserAuthenticated;

    case "AUTHENTICATED_STUDENTS":
      return isUserAuthenticated;

    case "NO_ACTIVE_MEMBERSHIP":
    case "STUDENT_ONLY": // Legacy upsell banner shown to non-subscribers
      return isUserAuthenticated && !isMember;

    case "ANY_ACTIVE_MEMBERSHIP":
    case "PRO_ONLY": // Legacy alias: subscribers with active membership
      return isUserAuthenticated && isMember;

    case "SPECIFIC_TIER": {
      if (!isUserAuthenticated || !isMember || !targetTierId) return false;
      const userTier = (user?.membershipTierId || user?.tierId || user?.tierSlug || "").toLowerCase();
      return userTier === targetTierId.toLowerCase();
    }

    default:
      return true;
  }
}

export interface HomepageConfig {
  heroSlides: HeroSlide[];
  showHero: boolean;
  showExploreSkills: boolean;
  showTrendingCourses: boolean;
  showMembershipBanner: boolean;
  showTopicTabs: boolean;
  featuredCourseIds: string[];
  sections?: HomepageSectionItem[];
  status?: "DRAFT" | "PUBLISHED";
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
    id: "cat-cybersecurity",
    title: "Cybersecurity & Pentesting",
    slug: "cybersecurity",
    description: "Network penetration, web vulnerabilities, threat emulation, and malware triage.",
    iconName: "Shield",
    courseCountLabel: "Practical Labs",
  },
  {
    id: "cat-ai",
    title: "AI Engineering & LLMs",
    slug: "ai",
    description: "Fine-tuning models, vector databases, RAG architecture, and agent orchestration.",
    iconName: "Cpu",
    courseCountLabel: "Next-Gen Tech",
  },
  {
    id: "cat-dev",
    title: "Full-Stack Development",
    slug: "development",
    description: "Next.js 15, TypeScript, Node.js, distributed databases, and high-scale APIs.",
    iconName: "Code2",
    courseCountLabel: "Modern Stack",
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

let cachedConfig: HomepageConfig = DEFAULT_HOMEPAGE_CONFIG;
let lastCacheTime = 0;
const CACHE_TTL_MS = 60 * 1000;

export async function getAuthoritativeHomepageConfig(): Promise<HomepageConfig> {
  const now = Date.now();
  if (cachedConfig && now - lastCacheTime < CACHE_TTL_MS) {
    return cachedConfig;
  }

  try {
    const setting = await prisma.siteSetting.findUnique({
      where: { id: "default" },
    });

    if (setting && (setting as any).contactMessage) {
      const raw = (setting as any).contactMessage;
      if (raw && raw.startsWith("__EDCLIPSE_HOMEPAGE_CONFIG__:")) {
        const jsonStr = raw.replace("__EDCLIPSE_HOMEPAGE_CONFIG__:", "");
        const parsed = JSON.parse(jsonStr);
        const rawSections =
          Array.isArray(parsed.sections) && parsed.sections.length > 0
            ? parsed.sections
            : DEFAULT_HOMEPAGE_SECTIONS;

        cachedConfig = {
          ...DEFAULT_HOMEPAGE_CONFIG,
          ...parsed,
          sections: rawSections.map((sec: any) => ({
            ...sec,
            audience: normalizeAudience(sec.audience),
          })),
        };
        lastCacheTime = now;
        return cachedConfig;
      }
    }
  } catch {
    // Database fallback
  }

  cachedConfig = DEFAULT_HOMEPAGE_CONFIG;
  lastCacheTime = now;
  return cachedConfig;
}

export async function saveAuthoritativeHomepageConfig(config: HomepageConfig): Promise<boolean> {
  try {
    const normalizedConfig: HomepageConfig = {
      ...config,
      sections: (config.sections || []).map((sec) => ({
        ...sec,
        audience: normalizeAudience(sec.audience),
      })),
    };

    cachedConfig = normalizedConfig;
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
 * Authoritative Homepage Tracks Resolver (Architecture Lock 2.0).
 * Queries relational HomepageRow and HomepageRowCourse models, transforming each course
 * into the standardized CoursePresentation contract.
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
