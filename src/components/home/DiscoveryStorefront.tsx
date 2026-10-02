"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Compass,
  Sparkles,
  ArrowRight,
  Shield,
  Cpu,
  Code2,
  Cloud,
  Database,
  Layers,
  Clock,
  Play,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Zap,
  BookOpen,
  Search,
  Users,
  Award,
  ExternalLink,
} from "lucide-react";
import { SessionUser } from "@/lib/types";
import { formatDuration } from "@/lib/utils";
import {
  HomepageConfig,
  HeroSlide,
  SkillCategory,
  SKILL_CATEGORIES,
  evaluateAudience,
} from "@/lib/homepage-config";
import { PriceBadge } from "@/components/commerce/PriceBadge";
import { MembershipChips } from "@/components/commerce/MembershipChips";
import { usePlatformStateSync } from "@/lib/state-sync";

interface CourseItem {
  id: string;
  title: string;
  slug: string;
  description?: string;
  thumbnailUrl?: string;
  category?: string;
  tags?: string;
  priceMinor?: number;
  currency?: string;
  formattedPrice?: string;
  isEnrolled?: boolean;
  sectionsCount: number;
  totalLectures: number;
  totalDuration: number;
  progressPercentage?: number;
}

interface DiscoveryStorefrontProps {
  user: SessionUser | any | null;
  initialCourses?: CourseItem[];
  config: HomepageConfig;
}

export function DiscoveryStorefront({
  user,
  initialCourses = [],
  config,
}: DiscoveryStorefrontProps) {
  const [courses, setCourses] = useState<CourseItem[]>(initialCourses);
  const [isLoading, setIsLoading] = useState(initialCourses.length === 0);
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<string>("ALL");
  const [visibleCourseCount, setVisibleCourseCount] = useState<number>(8);

  // Reset pagination threshold when filters change
  useEffect(() => {
    setVisibleCourseCount(8);
  }, [searchQuery, activeCategory]);

  const slides = config.heroSlides || [];
  const courseSectionRef = useRef<HTMLDivElement>(null);

  // Fetch real-time course catalog
  const loadCourses = async () => {
    try {
      const res = await fetch("/api/courses", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setCourses(data.courses || []);
      }
    } catch {
      // Fallback to initialCourses
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadCourses();
  }, []);

  // Hook into platform state synchronization bus:
  // When a course is purchased, allowance redeemed, membership subscribed, or homepage published,
  // dynamically re-fetch without requiring full browser window.location.reload()!
  usePlatformStateSync((event) => {
    console.log("[DiscoveryStorefront] Received platform state sync event:", event.type);
    loadCourses();
  });

  // Hero carousel auto-advance timer (pauses on hover)
  useEffect(() => {
    if (slides.length <= 1 || isPaused) return;

    const timer = setInterval(() => {
      setActiveSlideIndex((prev) => (prev + 1) % slides.length);
    }, 6500);

    return () => clearInterval(timer);
  }, [slides.length, isPaused]);

  const handleNextSlide = () => {
    setActiveSlideIndex((prev) => (prev + 1) % slides.length);
  };

  const handlePrevSlide = () => {
    setActiveSlideIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleSelectCategory = (categorySlug: string) => {
    setActiveCategory(categorySlug);
    // Smooth scroll to courses section
    if (courseSectionRef.current) {
      courseSectionRef.current.scrollIntoView({ behavior: "smooth" });
    }
  };

  // Filter courses by category and search query
  const filteredCourses = courses.filter((course) => {
    const matchesSearch =
      !searchQuery.trim() ||
      course.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (course.description &&
        course.description.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (course.category &&
        course.category.toLowerCase().includes(searchQuery.toLowerCase()));

    if (!matchesSearch) return false;

    if (activeCategory === "ALL") return true;

    const catNormalized = (course.category || "").toLowerCase();
    if (activeCategory === "cybersecurity") {
      return (
        catNormalized.includes("cyber") ||
        catNormalized.includes("security") ||
        catNormalized.includes("pentest") ||
        catNormalized.includes("hacking")
      );
    }
    if (activeCategory === "ai") {
      return (
        catNormalized.includes("ai") ||
        catNormalized.includes("llm") ||
        catNormalized.includes("machine") ||
        catNormalized.includes("intelligence")
      );
    }
    if (activeCategory === "development") {
      return (
        catNormalized.includes("dev") ||
        catNormalized.includes("web") ||
        catNormalized.includes("code") ||
        catNormalized.includes("stack")
      );
    }
    if (activeCategory === "cloud") {
      return (
        catNormalized.includes("cloud") ||
        catNormalized.includes("devops") ||
        catNormalized.includes("docker") ||
        catNormalized.includes("kubernetes")
      );
    }
    if (activeCategory === "data") {
      return (
        catNormalized.includes("data") ||
        catNormalized.includes("sql") ||
        catNormalized.includes("database")
      );
    }

    return true;
  });

  const getCategoryIcon = (iconName: string) => {
    switch (iconName) {
      case "Shield":
        return <Shield className="w-5 h-5 text-violet-400" />;
      case "Cpu":
        return <Cpu className="w-5 h-5 text-indigo-400" />;
      case "Code2":
        return <Code2 className="w-5 h-5 text-emerald-400" />;
      case "Cloud":
        return <Cloud className="w-5 h-5 text-sky-400" />;
      case "Database":
        return <Database className="w-5 h-5 text-amber-400" />;
      default:
        return <Layers className="w-5 h-5 text-violet-400" />;
    }
  };

  const currentSlide = slides[activeSlideIndex] || slides[0];

  const isUserPro =
    user?.role === "ADMIN" ||
    user?.role === "SUPER_ADMIN" ||
    (user as any)?.isPro === true ||
    (user as any)?.hasActiveMembership === true ||
    !!(user as any)?.membershipTierId;

  const isSectionAllowed = (sectionId: string): boolean => {
    const sec = config.sections?.find((s: any) => s.id === sectionId);
    if (sec) {
      if (sec.enabled === false) return false;
      const isStaff =
        user?.role === "ADMIN" ||
        user?.role === "SUPER_ADMIN" ||
        (user as any)?.isPlatformStaff === true;
      if (sec.status === "DRAFT" && !isStaff) return false;
      if (!evaluateAudience(sec.audience, user, sec.targetTierId)) return false;
      if (sec.emptyHide) {
        if (sectionId === "hero" && slides.length === 0) return false;
        if (sectionId === "courses" && courses.length === 0) return false;
      }
    }

    if (sectionId === "hero" && config.showHero === false) return false;
    if (sectionId === "explore_skills" && config.showExploreSkills === false) return false;
    if (sectionId === "membership_banner" && config.showMembershipBanner === false) return false;
    if (sectionId === "courses" && config.showTrendingCourses === false) return false;

    return true;
  };

  const sortedSectionIds = React.useMemo(() => {
    const defaultOrder = ["hero", "explore_skills", "membership_banner", "courses"];
    if (!config.sections || !Array.isArray(config.sections) || config.sections.length === 0) {
      return defaultOrder;
    }
    const coreIds = new Set(defaultOrder);
    const sorted = [...config.sections]
      .sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0))
      .map((s: any) => s.id)
      .filter((id) => typeof id === "string");

    const hasAnyCore = sorted.some((id) => coreIds.has(id));
    if (!hasAnyCore) {
      return defaultOrder;
    }

    for (const coreId of defaultOrder) {
      if (!sorted.includes(coreId)) {
        sorted.push(coreId);
      }
    }
    return sorted;
  }, [config.sections]);

  const renderSection = (sectionId: string) => {
    if (!isSectionAllowed(sectionId)) return null;

    switch (sectionId) {
      case "hero":
        if (slides.length === 0) return null;
        return (
          <div
            key="hero"
            className="relative rounded-3xl overflow-hidden bg-zinc-950 border border-zinc-800/90 shadow-2xl"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
          >
            {/* Subtle gradient backdrop */}
            <div className="absolute inset-0 bg-gradient-to-r from-violet-950/40 via-zinc-900/60 to-zinc-950/80 pointer-events-none" />

            {/* Slide Content */}
            <div className="relative z-10 px-6 sm:px-10 lg:px-16 py-12 sm:py-16 lg:py-20 max-w-4xl">
              {currentSlide.badge && (
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-violet-950/60 border border-violet-800/50 text-violet-300 mb-4 animate-fade-in">
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                  <span>{currentSlide.badge}</span>
                </div>
              )}

              <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-zinc-100 tracking-tight leading-tight sm:leading-tight animate-fade-in">
                {currentSlide.title}
              </h1>

              <p className="mt-4 sm:mt-6 text-sm sm:text-base text-zinc-300 leading-relaxed max-w-2xl animate-fade-in">
                {currentSlide.subtitle}
              </p>

              {/* CTAs */}
              <div className="mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
                <Link
                  href={currentSlide.primaryCtaLink}
                  className="px-6 py-3.5 rounded-xl font-semibold text-sm bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-600/30 transition-all flex items-center gap-2"
                >
                  <span>{currentSlide.primaryCtaText}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                {currentSlide.secondaryCtaText && currentSlide.secondaryCtaLink && (
                  <Link
                    href={currentSlide.secondaryCtaLink}
                    className="px-5 py-3.5 rounded-xl font-semibold text-sm bg-zinc-800/80 hover:bg-zinc-800 text-zinc-200 border border-zinc-700/80 transition-all flex items-center gap-2"
                  >
                    <Zap className="w-4 h-4 text-violet-400" />
                    <span>{currentSlide.secondaryCtaText}</span>
                  </Link>
                )}

                {user && (
                  <Link
                    href="/my-learning"
                    className="px-5 py-3.5 rounded-xl font-medium text-sm text-zinc-400 hover:text-zinc-200 transition-colors flex items-center gap-2"
                  >
                    <BookOpen className="w-4 h-4" />
                    <span>Go to My Learning</span>
                  </Link>
                )}
              </div>
            </div>

            {/* Carousel Navigation Controls */}
            {slides.length > 1 && (
              <div className="absolute bottom-5 right-6 sm:bottom-8 sm:right-10 z-20 flex items-center gap-3">
                <div className="flex items-center gap-1.5 mr-2">
                  {slides.map((slide, idx) => (
                    <button
                      key={slide.id}
                      onClick={() => setActiveSlideIndex(idx)}
                      aria-label={`Go to slide ${idx + 1}`}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        activeSlideIndex === idx
                          ? "w-6 bg-violet-500"
                          : "w-2 bg-zinc-700 hover:bg-zinc-500"
                      }`}
                    />
                  ))}
                </div>

                <button
                  onClick={handlePrevSlide}
                  aria-label="Previous slide"
                  className="p-2 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 border border-zinc-700/80 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={handleNextSlide}
                  aria-label="Next slide"
                  className="p-2 rounded-xl bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 border border-zinc-700/80 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        );

      case "explore_skills":
        return (
          <section key="explore_skills" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400">
                  <Compass className="w-3.5 h-3.5" />
                  <span>Specialized Tracks</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-zinc-100 mt-1">
                  Explore Core Technical Skills
                </h2>
              </div>
              <p className="text-xs text-zinc-400 max-w-sm">
                Deep curriculum paths structured by senior engineers and security practitioners.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {SKILL_CATEGORIES.map((cat) => {
                const isSelected = activeCategory === cat.slug;
                return (
                  <button
                    key={cat.id}
                    onClick={() => handleSelectCategory(isSelected ? "ALL" : cat.slug)}
                    className={`text-left p-4 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between space-y-3 group ${
                      isSelected
                        ? "bg-violet-950/40 border-violet-500/60 shadow-lg shadow-violet-900/20"
                        : "bg-zinc-900/70 hover:bg-zinc-850 border-zinc-800/80 hover:border-zinc-700"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="p-2.5 rounded-xl bg-zinc-950/80 border border-zinc-800/80 group-hover:scale-105 transition-transform">
                        {getCategoryIcon(cat.iconName)}
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-zinc-800/60 text-zinc-400 border border-zinc-700/50">
                        {cat.courseCountLabel}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-zinc-100 group-hover:text-violet-300 transition-colors">
                        {cat.title}
                      </h3>
                      <p className="text-xs text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
                        {cat.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        );

      case "membership_banner":
        return (
          <section
            key="membership_banner"
            className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-violet-950/60 via-zinc-900/90 to-zinc-950 border border-violet-800/40 p-6 sm:p-10 shadow-2xl"
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-violet-600 text-white">
                  <Zap className="w-3 h-3 fill-current" />
                  <span>Edclipse All-Access Pass</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-zinc-100">
                  Unlock Every Technical Course with One Subscription
                </h2>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  Zero individual course paywalls. Gain full streaming access to technical courses, downloadable resources, self-paced progress tracking, and dedicated support.
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-xs text-zinc-300">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>All Curricula</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>HD Streaming</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Code & Notes</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>Course Access</span>
                  </div>
                </div>
              </div>

              <div className="shrink-0 flex flex-col sm:flex-row items-center gap-3">
                <Link
                  href="/subscribe"
                  className="w-full sm:w-auto px-6 py-3.5 rounded-xl font-bold text-sm bg-violet-600 hover:bg-violet-500 text-white shadow-xl shadow-violet-600/30 transition-transform active:scale-95 text-center flex items-center justify-center gap-2"
                >
                  <span>View Membership Plans</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </section>
        );

      case "courses":
        return (
          <section key="courses" ref={courseSectionRef} id="courses" className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-400">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Full Curriculum</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-zinc-100 mt-0.5">
                  Available Engineering Courses
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  href="/courses"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-violet-400 hover:text-violet-300 bg-violet-950/40 border border-violet-800/40 hover:bg-violet-950/70 transition-all shrink-0"
                >
                  <span>Explore Full Catalog ({courses.length})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>

                {/* Search bar */}
                <div className="relative w-full sm:w-64 md:w-72">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search courses or topics..."
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            </div>

            {/* Topic filter tabs */}
            {config.showTopicTabs && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {[
                  { id: "ALL", label: "All Courses" },
                  { id: "cybersecurity", label: "Cybersecurity" },
                  { id: "ai", label: "AI & ML" },
                  { id: "development", label: "Full-Stack Dev" },
                  { id: "cloud", label: "Cloud & DevOps" },
                  { id: "data", label: "Data Engineering" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setActiveCategory(tab.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                      activeCategory === tab.id
                        ? "bg-violet-600 text-white shadow-sm"
                        : "bg-zinc-900 text-zinc-400 hover:text-zinc-200 border border-zinc-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Course cards grid */}
            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <div
                    key={i}
                    className="h-80 rounded-2xl bg-zinc-900/60 border border-zinc-800/80 animate-pulse"
                  />
                ))}
              </div>
            ) : filteredCourses.length === 0 ? (
              <div className="text-center py-16 px-4 rounded-2xl bg-zinc-900/30 border border-zinc-800/50">
                <BookOpen className="w-10 h-10 text-zinc-600 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-zinc-200">No courses match your criteria</h3>
                <p className="text-xs text-zinc-400 mt-1 max-w-sm mx-auto">
                  Try adjusting your search query or selecting a different category filter.
                </p>
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setActiveCategory("ALL");
                  }}
                  className="mt-4 px-4 py-2 rounded-xl text-xs font-medium text-violet-400 hover:text-violet-300 bg-violet-950/40 border border-violet-800/40 transition-colors"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                {filteredCourses.slice(0, visibleCourseCount).map((course) => (
                  <Link
                    key={course.id}
                    href={`/courses/${course.slug}`}
                    className="group rounded-2xl bg-zinc-900/70 border border-zinc-800/80 hover:border-zinc-700/90 overflow-hidden flex flex-col justify-between transition-all hover:-translate-y-1 hover:shadow-xl hover:shadow-violet-950/20"
                  >
                    <div>
                      {/* Course Thumbnail */}
                      <div className="relative aspect-video w-full bg-zinc-950 overflow-hidden">
                        {course.thumbnailUrl ? (
                          <img
                            src={course.thumbnailUrl}
                            alt={course.title}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-900 to-zinc-950 text-zinc-700">
                            <BookOpen className="w-10 h-10 stroke-[1.5]" />
                          </div>
                        )}

                        {course.isEnrolled && (
                          <div className="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/90 text-zinc-950 shadow-md">
                            Enrolled
                          </div>
                        )}
                      </div>

                      {/* Course Info */}
                      <div className="p-4 space-y-2">
                        {course.category && (
                          <span className="text-[10px] font-mono uppercase tracking-wider text-violet-400 block">
                            {course.category}
                          </span>
                        )}

                        <h3 className="text-sm font-bold text-zinc-100 group-hover:text-violet-300 transition-colors line-clamp-2 leading-snug">
                          {course.title}
                        </h3>

                        {course.description && (
                          <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                            {course.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Footer / Meta & Price */}
                    <div className="p-4 pt-0 space-y-3">
                      <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono border-t border-zinc-800/80 pt-3">
                        <div className="flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-zinc-500" />
                          <span>{course.totalLectures} lessons</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-zinc-500" />
                          <span>{formatDuration(course.totalDuration)}</span>
                        </div>
                      </div>

                      {/* Truthful membership eligibility chips (omitted for free courses) */}
                      {!course.isEnrolled && (
                        <MembershipChips
                          membershipOptions={(course as any).membershipOptions || (course as any).membershipAccessOptions}
                          isFree={course.priceMinor === 0 || (course as any).isFree}
                        />
                      )}

                      <div className="flex items-center justify-between pt-1">
                        <PriceBadge
                          formattedPrice={course.formattedPrice}
                          priceMinor={course.priceMinor}
                          currency={course.currency}
                          isEnrolled={course.isEnrolled}
                        />

                        <span className="text-xs font-semibold text-violet-400 group-hover:text-violet-300 transition-colors flex items-center gap-1">
                          <span>View Details</span>
                          <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>

              {/* Show More & Explore Full Catalog Section */}
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-zinc-800/80">
                {visibleCourseCount < filteredCourses.length && visibleCourseCount < 24 && (
                  <button
                    type="button"
                    onClick={() => setVisibleCourseCount((prev) => Math.min(prev + 8, 24))}
                    className="px-5 py-2.5 rounded-xl text-xs font-semibold text-zinc-200 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 transition-all cursor-pointer flex items-center gap-2"
                  >
                    <span>Show More Courses (+8)</span>
                    <span className="text-zinc-500 font-mono text-[11px]">
                      ({Math.min(visibleCourseCount, filteredCourses.length)} of {filteredCourses.length})
                    </span>
                  </button>
                )}
                <Link
                  href="/courses"
                  className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-violet-600 hover:bg-violet-500 shadow-md shadow-violet-950/40 transition-all flex items-center gap-1.5"
                >
                  <span>Explore Full Catalog ({courses.length})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </>
          )}
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <div className="space-y-12 sm:space-y-16 pb-12">
      {sortedSectionIds.map((id: string) => renderSection(id))}
      {/* 5. COMMUNITY & SUPPORT BOX */}
      <section className="rounded-3xl bg-zinc-900/40 border border-zinc-800 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-emerald-400">
            <Users className="w-3.5 h-3.5" />
            <span>Community & Support</span>
          </div>
          <h3 className="text-lg font-bold text-zinc-100">
            Join the Edclipse Community & Support Channels
          </h3>
          <p className="text-xs text-zinc-400 max-w-xl leading-relaxed">
            Connect with fellow learners, get answers to technical questions, report platform issues, and stay updated on new curriculum releases.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            href="/contact"
            className="px-4 py-2.5 rounded-xl text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800 hover:bg-zinc-700 transition-colors"
          >
            Contact Support
          </Link>
          <a
            href="https://discord.gg/edclipse"
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-500 transition-colors flex items-center gap-1.5 shadow-lg shadow-indigo-600/20"
          >
            <span>Join Discord</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </section>
    </div>
  );
}
