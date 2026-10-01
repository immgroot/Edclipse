"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import {
  Clock,
  Play,
  Star,
  Users,
  Search,
  ArrowRight,
  BookOpen,
  Sparkles,
  Layers,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Lock,
} from "lucide-react";
import { CourseCollectionConfig, CardPresentationPreset } from "@/lib/homepage-builder-types";
import { PriceBadge } from "@/components/commerce/PriceBadge";
import { MembershipChips } from "@/components/commerce/MembershipChips";
import { formatDuration } from "@/lib/utils";

interface CourseItem {
  id: string;
  courseId?: string;
  title: string;
  slug: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  category?: string | null;
  tags?: string | null;
  priceMinor?: number;
  currency?: string;
  formattedPrice?: string;
  sectionsCount?: number;
  totalLectures?: number;
  totalDuration?: number;
  hasAccess?: boolean;
  isEnrolled?: boolean;
  canPurchase?: boolean;
  canUseAllowance?: boolean;
  allowanceCost?: number;
  canStartTrial?: boolean;
  canEnrollFree?: boolean;
  trialDurationValue?: number;
  trialDurationUnit?: string;
  progressPercentage?: number;
  averageRating?: number;
  totalReviews?: number;
  lastWatchedLecture?: { id: string; title: string } | null;
  lastWatchedAt?: Date | string | null;
  viewedAt?: Date | string | null;
  enrollmentCount?: number;
  rating?: { count?: number; average?: number } | any;
  _count?: { enrollments?: number; reviews?: number } | any;
  membershipOptions?: any[];
  accessRules?: any[];
  createdAt?: string | Date;
}

interface CourseCollectionSectionProps {
  config?: CourseCollectionConfig;
  section?: any;
  courses?: CourseItem[];
  initialCourses?: CourseItem[];
  user?: any;
  isEditor?: boolean;
  sectionTitle?: string;
  sectionEyebrow?: string;
  sectionDescription?: string;
  emptyBehavior?: "AUTO_HIDE" | "SHOW_EMPTY_STATE";
  emptyStateTitle?: string;
  emptyStateDescription?: string;
  emptyStateCtaText?: string;
  emptyStateCtaLink?: string;
}

export function CourseCollectionSection({
  config: propConfig,
  section,
  courses: propCourses,
  initialCourses = [],
  user,
  isEditor = false,
  sectionTitle: propTitle,
  sectionEyebrow,
  sectionDescription: propDesc,
  emptyBehavior = "AUTO_HIDE",
  emptyStateTitle = "No courses available",
  emptyStateDescription = "Check back soon for new curriculum releases.",
  emptyStateCtaText,
  emptyStateCtaLink,
}: CourseCollectionSectionProps) {
  const config = propConfig || section?.courseCollection || section?.courseCollectionConfig;
  const courses = propCourses || initialCourses || [];
  const sectionTitle = propTitle || section?.title;
  const sectionDescription = propDesc || section?.subtitle;
  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [carouselIndex, setCarouselIndex] = useState(0);

  const safeConfig: CourseCollectionConfig = config || {
    source: "ALL_PUBLISHED",
    layout: "GRID",
    cardPresentation: "STANDARD",
    limit: 12,
    columnsDesktop: 3,
    columnsTablet: 2,
    columnsMobile: 1,
    showCategoryTabs: true,
    showSearchBar: true,
    showViewAllCta: true,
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
  };

  // 1. Source Filtering
  const sourceFilteredCourses = useMemo(() => {
    let list = [...courses];

    switch (safeConfig.source) {
      case "MANUAL":
      case "PINNED_MANUAL":
      case "FEATURED_CURATED":
        if (safeConfig.selectedCourseIds && safeConfig.selectedCourseIds.length > 0) {
          const idSet = new Set(safeConfig.selectedCourseIds);
          list = list.filter((c) => idSet.has(c.id) || idSet.has(c.courseId || ""));
        }
        break;

      case "CATEGORY":
      case "CATEGORY_FILTERED":
        if (safeConfig.selectedCategorySlug) {
          const target = safeConfig.selectedCategorySlug.toLowerCase();
          list = list.filter((c) => (c.category || "").toLowerCase() === target);
        }
        break;

      case "CONTINUE_LEARNING":
        // Real learning progress only: active student enrolled/access with recorded progress
        list = list
          .filter(
            (c) =>
              (c.hasAccess || c.isEnrolled) &&
              ((c.progressPercentage !== undefined && c.progressPercentage > 0) || c.lastWatchedAt)
          )
          .sort((a, b) => {
            const tA = a.lastWatchedAt ? new Date(a.lastWatchedAt).getTime() : 0;
            const tB = b.lastWatchedAt ? new Date(b.lastWatchedAt).getTime() : 0;
            return tB - tA;
          });
        break;

      case "RECENTLY_VIEWED":
        // Real database viewedAt or lastWatchedAt timestamps
        list = list
          .filter((c) => c.lastWatchedAt || c.viewedAt)
          .sort((a, b) => {
            const valA = a.lastWatchedAt || a.viewedAt;
            const valB = b.lastWatchedAt || b.viewedAt;
            const tA = valA ? new Date(valA).getTime() : 0;
            const tB = valB ? new Date(valB).getTime() : 0;
            return tB - tA;
          });
        break;

      case "ACCESSIBLE_WITH_CURRENT_MEMBERSHIP":
      case "MEMBERSHIP_ACCESSIBLE":
        // Authoritative: evaluates current student's actual membership access rules
        if (!user || !user.hasActiveMembership) {
          list = [];
        } else {
          list = list.filter((c) => c.hasAccess || c.canUseAllowance);
        }
        break;

      case "INCLUDED_IN_ANY_MEMBERSHIP":
        list = list.filter((c) => c.membershipOptions && c.membershipOptions.length > 0);
        break;

      case "SPECIFIC_MEMBERSHIP_TIER":
        if (safeConfig.selectedTrackId) {
          list = list.filter((c) =>
            (c.accessRules || []).some(
              (r: any) => r.tierId === safeConfig.selectedTrackId && (r.isIncluded || r.isAllowanceEligible)
            )
          );
        }
        break;

      case "USER_ENROLLED":
        list = list.filter((c) => c.hasAccess || c.isEnrolled);
        break;

      case "TRENDING_POPULAR":
        // Truthful metric formula: genuine enrollment count + rating count. Zero fabricated scores.
        list = [...list].sort((a, b) => {
          const enrollA = a.enrollmentCount || a._count?.enrollments || 0;
          const enrollB = b.enrollmentCount || b._count?.enrollments || 0;
          if (enrollB !== enrollA) return enrollB - enrollA;
          const revA = a.rating?.count || a._count?.reviews || 0;
          const revB = b.rating?.count || b._count?.reviews || 0;
          return revB - revA;
        });
        break;

      case "NEW_RELEASES":
      case "RECENTLY_ADDED":
        list = [...list].sort((a, b) => {
          const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return tB - tA;
        });
        break;

      case "TRIAL_ELIGIBLE":
        list = list.filter((c) => c.canStartTrial);
        break;

      case "FREE":
        list = list.filter((c) => c.priceMinor === 0 || c.canEnrollFree);
        break;

      case "PAID":
      case "PAID_COURSES":
        list = list.filter((c) => (c.priceMinor ?? 0) > 0);
        break;

      case "ALL_PUBLISHED":
      default:
        break;
    }

    return list;
  }, [courses, safeConfig]);

  // 2. Extract Categories for Filter Tabs
  const uniqueCategories = useMemo(() => {
    const set = new Set<string>();
    sourceFilteredCourses.forEach((c) => {
      if (c.category && c.category.trim()) {
        set.add(c.category.trim());
      }
    });
    return Array.from(set);
  }, [sourceFilteredCourses]);

  // 3. Category & Search Query Filtering
  const displayedCourses = useMemo(() => {
    return sourceFilteredCourses
      .filter((course) => {
        // Category Tab filter
        if (activeCategory !== "ALL") {
          if ((course.category || "").toLowerCase() !== activeCategory.toLowerCase()) {
            return false;
          }
        }

        // Search bar query filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const matchTitle = (course.title || "").toLowerCase().includes(q);
          const matchDesc = (course.description || "").toLowerCase().includes(q);
          const matchCat = (course.category || "").toLowerCase().includes(q);
          const matchTags = (course.tags || "").toLowerCase().includes(q);
          if (!matchTitle && !matchDesc && !matchCat && !matchTags) return false;
        }

        return true;
      })
      .slice(0, safeConfig.limit || 12);
  }, [sourceFilteredCourses, activeCategory, searchQuery, safeConfig.limit]);

  // Handle empty collection
  if (displayedCourses.length === 0) {
    if (emptyBehavior === "AUTO_HIDE" && !isEditor) {
      return null;
    }

    return (
      <div className="py-12 px-6 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 text-center max-w-xl mx-auto">
        <BookOpen className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
        <h4 className="text-base font-semibold text-zinc-200">{emptyStateTitle}</h4>
        <p className="text-xs text-zinc-400 mt-1 max-w-md mx-auto">{emptyStateDescription}</p>
        {emptyStateCtaText && (
          <Link
            href={emptyStateCtaLink || "/courses"}
            className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium transition-colors"
          >
            <span>{emptyStateCtaText}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        )}
      </div>
    );
  }

  // Column class mappings
  const gridColClass = {
    2: "grid-cols-1 md:grid-cols-2",
    3: "grid-cols-1 md:grid-cols-2 lg:grid-cols-3",
    4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
    5: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5",
  }[safeConfig.columnsDesktop || 3];

  return (
    <div className="space-y-6">
      {/* Header Eyebrow, Title, Description */}
      {(sectionEyebrow || sectionTitle || sectionDescription) && (
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            {sectionEyebrow && (
              <p className="text-xs font-bold uppercase tracking-wider text-violet-400 mb-1">
                {sectionEyebrow}
              </p>
            )}
            {sectionTitle && (
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-zinc-100 tracking-tight">
                {sectionTitle}
              </h2>
            )}
            {sectionDescription && (
              <p className="text-xs sm:text-sm text-zinc-400 mt-1 max-w-2xl">
                {sectionDescription}
              </p>
            )}
          </div>

          {safeConfig.showViewAllCta && (
            <Link
              href={safeConfig.viewAllCtaLink || "/courses"}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-400 hover:text-violet-300 transition-colors shrink-0"
            >
              <span>{safeConfig.viewAllCtaText || "View All Courses"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      )}

      {/* Category Tabs & Search Bar */}
      {(safeConfig.showCategoryTabs || safeConfig.showSearchBar) && (
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-2">
          {safeConfig.showCategoryTabs && uniqueCategories.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
              <button
                onClick={() => setActiveCategory("ALL")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  activeCategory === "ALL"
                    ? "bg-violet-600 text-white shadow-md shadow-violet-600/20"
                    : "bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800/80"
                }`}
              >
                All Curriculums
              </button>
              {uniqueCategories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                    activeCategory.toLowerCase() === cat.toLowerCase()
                      ? "bg-violet-600 text-white shadow-md shadow-violet-600/20"
                      : "bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800/80"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          {safeConfig.showSearchBar && (
            <div className="relative min-w-[240px] max-w-sm">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={safeConfig.searchPlaceholder || "Search courses..."}
                className="w-full pl-9 pr-4 py-1.5 rounded-lg bg-zinc-900/90 border border-zinc-800 text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-violet-500 transition-colors"
              />
            </div>
          )}
        </div>
      )}

      {/* Render Course Cards according to Layout Preset */}
      {safeConfig.layout === "CAROUSEL" ? (
        <div className="relative group">
          <div className="flex items-stretch gap-4 overflow-x-auto pb-4 scrollbar-none snap-x snap-mandatory">
            {displayedCourses.map((course) => (
              <div key={course.id} className="min-w-[280px] max-w-[320px] shrink-0 snap-start">
                <CourseCardItem
                  course={course}
                  presentation={safeConfig.cardPresentation || "STANDARD"}
                  displayOptions={safeConfig.displayOptions}
                />
              </div>
            ))}
          </div>
        </div>
      ) : safeConfig.layout === "COMPACT_LIST" ? (
        <div className="divide-y divide-zinc-800/80 rounded-2xl bg-zinc-950/40 border border-zinc-800/80 overflow-hidden">
          {displayedCourses.map((course) => (
            <CourseCompactListItem key={course.id} course={course} />
          ))}
        </div>
      ) : (
        /* GRID Layout */
        <div className={`grid ${gridColClass} gap-5`}>
          {displayedCourses.map((course) => (
            <CourseCardItem
              key={course.id}
              course={course}
              presentation={safeConfig.cardPresentation || "STANDARD"}
              displayOptions={safeConfig.displayOptions}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Standard Course Card Item
 */
function CourseCardItem({
  course,
  presentation = "STANDARD",
  displayOptions,
}: {
  course: CourseItem;
  presentation: CardPresentationPreset;
  displayOptions?: any;
}) {
  const targetLink =
    course.hasAccess && course.lastWatchedLecture
      ? `/learn/${course.slug}/${course.lastWatchedLecture.id}`
      : `/courses/${course.slug}`;

  const buttonText = course.hasAccess
    ? course.progressPercentage !== undefined && course.progressPercentage > 0
      ? "Continue Learning"
      : "Start Course"
    : course.canUseAllowance
    ? `Use ${course.allowanceCost || 1} Credit`
    : course.canStartTrial
    ? "Start Free Trial"
    : course.priceMinor === 0
    ? "Enroll Free"
    : course.formattedPrice
    ? `Buy — ${course.formattedPrice}`
    : "View Course";

  return (
    <div className="flex flex-col h-full rounded-2xl bg-zinc-900/60 hover:bg-zinc-900/90 border border-zinc-800/80 hover:border-violet-500/40 shadow-lg transition-all duration-200 group overflow-hidden">
      {/* Thumbnail */}
      {displayOptions?.showThumbnail !== false && (
        <Link href={targetLink} className="relative aspect-video w-full overflow-hidden bg-zinc-950 block">
          {course.thumbnailUrl ? (
            <img
              src={course.thumbnailUrl}
              alt={course.title}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-violet-950/30 to-zinc-900">
              <BookOpen className="w-8 h-8 text-zinc-600" />
            </div>
          )}

          {/* Badges Overlay */}
          <div className="absolute top-2.5 left-2.5 flex flex-wrap gap-1.5 z-10">
            {course.hasAccess && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/90 text-white backdrop-blur-sm shadow">
                <CheckCircle2 className="w-3 h-3" />
                <span>UNLOCKED</span>
              </span>
            )}
            {course.canStartTrial && !course.hasAccess && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-violet-600/90 text-white backdrop-blur-sm shadow">
                <Sparkles className="w-3 h-3" />
                <span>FREE TRIAL</span>
              </span>
            )}
          </div>
        </Link>
      )}

      {/* Body Content */}
      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
        <div className="space-y-1.5">
          {/* Category */}
          {displayOptions?.showCategory !== false && course.category && (
            <p className="text-[10px] font-bold uppercase tracking-wider text-violet-400">
              {course.category}
            </p>
          )}

          {/* Title */}
          <Link href={targetLink}>
            <h3 className="text-sm font-semibold text-zinc-100 group-hover:text-violet-300 transition-colors line-clamp-2 leading-snug">
              {course.title}
            </h3>
          </Link>

          {/* Description */}
          {displayOptions?.showDescription !== false && course.description && (
            <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
              {course.description}
            </p>
          )}
        </div>

        {/* Course Meta (Duration, Rating) */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            {displayOptions?.showDuration !== false && course.totalDuration !== undefined && (
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3 h-3 text-zinc-500" />
                <span>{formatDuration(course.totalDuration)}</span>
              </span>
            )}
            {displayOptions?.showRating !== false && (
              <span className="inline-flex items-center gap-1">
                <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                <span>
                  {course.totalReviews && course.totalReviews > 0
                    ? Number(course.averageRating || 5).toFixed(1)
                    : "New"}
                </span>
                {course.totalReviews && course.totalReviews > 0 && (
                  <span className="text-zinc-500">({course.totalReviews})</span>
                )}
              </span>
            )}
          </div>

          {/* Progress bar if enrolled */}
          {course.hasAccess && course.progressPercentage !== undefined && (
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] text-zinc-400 font-medium">
                <span>Progress</span>
                <span>{course.progressPercentage}%</span>
              </div>
              <div className="w-full h-1.5 bg-zinc-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${course.progressPercentage}%` }}
                />
              </div>
            </div>
          )}

          {/* Price & Action Button */}
          <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
            {!course.hasAccess && (
              <div>
                <PriceBadge
                  priceMinor={course.priceMinor ?? 0}
                  currency={course.currency}
                  formattedPrice={course.formattedPrice}
                />
              </div>
            )}

            <Link
              href={targetLink}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                course.hasAccess
                  ? "bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/30 ml-auto"
                  : course.canUseAllowance
                  ? "bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-600/20"
                  : "bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
              }`}
            >
              <span>{buttonText}</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Compact horizontal list item format
 */
function CourseCompactListItem({ course }: { course: CourseItem }) {
  const targetLink = `/courses/${course.slug}`;

  return (
    <div className="flex items-center justify-between p-3.5 hover:bg-zinc-900/60 transition-colors gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-12 h-12 rounded-lg bg-zinc-800 overflow-hidden shrink-0">
          {course.thumbnailUrl ? (
            <img src={course.thumbnailUrl} alt={course.title} className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-zinc-500" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          {course.category && (
            <p className="text-[10px] font-bold uppercase tracking-wider text-violet-400 leading-tight">
              {course.category}
            </p>
          )}
          <Link href={targetLink} className="text-xs font-semibold text-zinc-200 hover:text-white truncate block">
            {course.title}
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {!course.hasAccess && (
          <PriceBadge priceMinor={course.priceMinor ?? 0} formattedPrice={course.formattedPrice} />
        )}
        <Link
          href={targetLink}
          className="px-3 py-1 rounded-md text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
        >
          {course.hasAccess ? "Open" : "View"}
        </Link>
      </div>
    </div>
  );
}
