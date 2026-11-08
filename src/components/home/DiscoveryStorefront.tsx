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
  Monitor,
  MessageSquare,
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
import { CourseCardBase } from "@/components/ui/CourseCardBase";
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
  accessMode?: string;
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
            className="relative rounded-3xl overflow-hidden bg-white dark:bg-zinc-950 border border-stone-200/90 dark:border-zinc-800/90 shadow-xl dark:shadow-2xl transition-colors"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
          >
            {/* Subtle gradient backdrop */}
            <div className="absolute inset-0 bg-gradient-to-r from-violet-100/60 via-stone-50/40 to-transparent dark:from-violet-950/40 dark:via-zinc-900/60 dark:to-zinc-950/80 pointer-events-none" />

            {/* Slide Content */}
            <div className="relative z-10 px-6 sm:px-10 lg:px-16 py-12 sm:py-16 lg:py-20 max-w-4xl">
              {currentSlide.badge && (
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-violet-100 dark:bg-violet-950/60 border border-violet-300 dark:border-violet-800/50 text-violet-800 dark:text-violet-300 mb-4 animate-fade-in">
                  <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  <span>{currentSlide.badge}</span>
                </div>
              )}

              <h1 className="text-2xl sm:text-4xl lg:text-5xl font-extrabold text-stone-900 dark:text-zinc-100 tracking-tight leading-tight sm:leading-tight animate-fade-in">
                {currentSlide.title}
              </h1>

              <p className="mt-4 sm:mt-6 text-sm sm:text-base text-stone-600 dark:text-zinc-300 leading-relaxed max-w-2xl animate-fade-in">
                {currentSlide.subtitle}
              </p>

              {/* CTAs */}
              <div className="mt-8 flex flex-wrap items-center gap-3 sm:gap-4">
                <Link
                  href={currentSlide.primaryCtaLink}
                  className="px-6 py-3.5 rounded-xl font-semibold text-sm bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white shadow-lg shadow-violet-600/30 transition-all flex items-center gap-2"
                >
                  <span>{currentSlide.primaryCtaText}</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>

                {currentSlide.secondaryCtaText && currentSlide.secondaryCtaLink && (
                  <Link
                    href={currentSlide.secondaryCtaLink}
                    className="px-5 py-3.5 rounded-xl font-semibold text-sm bg-stone-100 hover:bg-stone-200 dark:bg-zinc-800/80 dark:hover:bg-zinc-800 text-stone-800 dark:text-zinc-200 border border-stone-300 dark:border-zinc-700/80 transition-all flex items-center gap-2"
                  >
                    <Zap className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                    <span>{currentSlide.secondaryCtaText}</span>
                  </Link>
                )}

                {user && (
                  <Link
                    href="/my-learning"
                    className="px-5 py-3.5 rounded-xl font-medium text-sm text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 transition-colors flex items-center gap-2"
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
                          ? "w-6 bg-violet-600 dark:bg-violet-500"
                          : "w-2 bg-stone-300 hover:bg-stone-400 dark:bg-zinc-700 dark:hover:bg-zinc-500"
                      }`}
                    />
                  ))}
                </div>

                <button
                  onClick={handlePrevSlide}
                  aria-label="Previous slide"
                  className="p-2 rounded-xl bg-white/80 hover:bg-white dark:bg-zinc-900/80 dark:hover:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700/80 transition-colors cursor-pointer shadow-xs"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={handleNextSlide}
                  aria-label="Next slide"
                  className="p-2 rounded-xl bg-white/80 hover:bg-white dark:bg-zinc-900/80 dark:hover:bg-zinc-800 text-stone-700 dark:text-zinc-300 border border-stone-200 dark:border-zinc-700/80 transition-colors cursor-pointer shadow-xs"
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
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-700 dark:text-violet-400 font-bold">
                  <Compass className="w-3.5 h-3.5" />
                  <span>Specialized Tracks</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-zinc-100 mt-1">
                  Explore Core Technical Skills
                </h2>
              </div>
              <p className="text-xs text-stone-600 dark:text-zinc-400 max-w-sm">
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
                        ? "bg-violet-50 dark:bg-violet-950/40 border-violet-500/60 shadow-lg shadow-violet-900/10 dark:shadow-violet-900/20"
                        : "bg-white hover:bg-stone-50 dark:bg-zinc-900/70 dark:hover:bg-zinc-850 border-stone-200/90 dark:border-zinc-800/80 hover:border-stone-300 dark:hover:border-zinc-700 shadow-xs"
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <div className="p-2.5 rounded-xl bg-stone-100 dark:bg-zinc-950/80 border border-stone-200 dark:border-zinc-800/80 group-hover:scale-105 transition-transform">
                        {getCategoryIcon(cat.iconName)}
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-stone-100 dark:bg-zinc-800/60 text-stone-600 dark:text-zinc-400 border border-stone-200 dark:border-zinc-700/50">
                        {cat.courseCountLabel}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-sm font-bold text-stone-900 dark:text-zinc-100 group-hover:text-violet-700 dark:group-hover:text-violet-300 transition-colors">
                        {cat.title}
                      </h3>
                      <p className="text-xs text-stone-600 dark:text-zinc-400 mt-1 line-clamp-2 leading-relaxed">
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
            id="membership-section"
            className="relative rounded-2xl sm:rounded-3xl overflow-hidden bg-gradient-to-r from-violet-900/10 via-purple-900/5 to-white dark:from-violet-950/60 dark:via-[#181824] dark:to-[#12121a] border border-violet-300 dark:border-violet-800/40 p-6 sm:p-10 shadow-xl transition-all"
          >
            <div className="space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-2 max-w-2xl">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-violet-600 text-white shadow-sm">
                    <Zap className="w-3.5 h-3.5 fill-current" />
                    <span>30-Day Platform Memberships (DEC-001)</span>
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold text-stone-900 dark:text-white tracking-tight">
                    Authentic Tier Plans &amp; Credit Allowances
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-600 dark:text-zinc-300 leading-relaxed">
                    Standardized 30-day periods across all tiers. Fixed 1-credit course redemptions. Displayed tier pricing and credit allowances reflect admin-configurable starting proposals (<code className="text-violet-600 dark:text-violet-400 font-mono">OPEN-DEC-05</code>).
                  </p>
                </div>

                {/* Regional Pricing Notice Badge */}
                <div className="shrink-0 p-3 rounded-xl bg-white/70 dark:bg-black/40 border border-stone-200 dark:border-zinc-800 text-[11px] text-stone-600 dark:text-zinc-400 max-w-xs">
                  <span className="font-bold text-stone-800 dark:text-zinc-200 block mb-0.5">Regional Currency Binding:</span>
                  <span>Prices automatically resolve to USD, PKR, or INR based on client geolocation. No manual currency toggle on buyer surfaces.</span>
                </div>
              </div>

              {/* Authentic 4-Tier Comparison Cards (Starter, Core, Plus, Elite) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
                {/* Tier 1: Starter Free (DEC-004) */}
                <div className="p-4 rounded-2xl bg-white/80 dark:bg-black/30 border border-stone-200 dark:border-zinc-800 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-800 dark:text-zinc-200">Starter Tier</span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-400">PERMANENT FREE</span>
                    </div>
                    <div className="text-lg font-mono font-extrabold text-stone-900 dark:text-white mt-1">$0.00 <span className="text-[10px] text-stone-500 font-normal">/ 30 days</span></div>
                    <ul className="text-[11px] text-stone-600 dark:text-zinc-400 mt-2 space-y-1.5">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>1 credit upon verification</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>1 credit/30d (non-stacking, max 1)</span>
                      </li>
                      <li className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400">
                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                        <span>Pre &amp; 50% mid-roll ads (DEC-005)</span>
                      </li>
                    </ul>
                  </div>
                  <div className="text-[10px] text-stone-400 border-t border-stone-100 dark:border-zinc-800 pt-2">
                    *Viewing ads never awards credits (DEC-006)
                  </div>
                </div>

                {/* Tier 2: Core Pass */}
                <div className="p-4 rounded-2xl bg-white/80 dark:bg-black/30 border border-stone-200 dark:border-zinc-800 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-800 dark:text-zinc-200">Core Pass</span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950 text-violet-700 dark:text-violet-300">AD-FREE</span>
                    </div>
                    <div className="text-lg font-mono font-extrabold text-violet-700 dark:text-violet-400 mt-1">$2.49 <span className="text-[10px] text-stone-500 font-normal">/ 30 days</span></div>
                    <ul className="text-[11px] text-stone-600 dark:text-zinc-400 mt-2 space-y-1.5">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>2 credits 1st purchase (Prop.)</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>1 renewal credit / 30 days</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>100% Ad-Free Video Playback</span>
                      </li>
                    </ul>
                  </div>
                  <div className="text-[10px] text-stone-400 border-t border-stone-100 dark:border-zinc-800 pt-2">
                    Core-eligible course redemptions
                  </div>
                </div>

                {/* Tier 3: Plus Pass (Popular) */}
                <div className="p-4 rounded-2xl bg-violet-50/80 dark:bg-violet-950/40 border border-violet-300 dark:border-violet-700/60 relative flex flex-col justify-between space-y-3">
                  <span className="absolute -top-2.5 right-3 text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-violet-600 text-white shadow-sm">MOST POPULAR</span>
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-violet-900 dark:text-violet-200">Plus Pass</span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-violet-200 dark:bg-violet-900/60 text-violet-800 dark:text-violet-200">1080p HD</span>
                    </div>
                    <div className="text-lg font-mono font-extrabold text-violet-700 dark:text-violet-300 mt-1">$3.99 <span className="text-[10px] text-stone-500 font-normal">/ 30 days</span></div>
                    <ul className="text-[11px] text-stone-700 dark:text-zinc-300 mt-2 space-y-1.5">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>5 credits 1st purchase (Prop.)</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>3 renewal credits / 30 days</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>Core + Plus Course Eligibility</span>
                      </li>
                    </ul>
                  </div>
                  <div className="text-[10px] text-violet-700 dark:text-violet-400 border-t border-violet-200 dark:border-violet-800/60 pt-2 font-medium">
                    Offline notes &amp; high-bitrate stream
                  </div>
                </div>

                {/* Tier 4: Elite Pass */}
                <div className="p-4 rounded-2xl bg-white/80 dark:bg-black/30 border border-stone-200 dark:border-zinc-800 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-stone-800 dark:text-zinc-200">Elite Pass</span>
                      <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">MAX ACCESS</span>
                    </div>
                    <div className="text-lg font-mono font-extrabold text-violet-700 dark:text-violet-400 mt-1">$7.49 <span className="text-[10px] text-stone-500 font-normal">/ 30 days</span></div>
                    <ul className="text-[11px] text-stone-600 dark:text-zinc-400 mt-2 space-y-1.5">
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>8 credits 1st purchase (Prop.)</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>5 renewal credits / 30 days</span>
                      </li>
                      <li className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                        <span>All Published Courses Eligible</span>
                      </li>
                    </ul>
                  </div>
                  <div className="text-[10px] text-stone-400 border-t border-stone-100 dark:border-zinc-800 pt-2">
                    Priority instructor support &amp; lab review
                  </div>
                </div>
              </div>

              {/* Compare Plans CTA Button */}
              <div className="pt-2 flex justify-center">
                <Link
                  href="/subscribe"
                  className="px-6 py-3 rounded-xl font-bold text-xs bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 text-white shadow-lg shadow-violet-600/20 transition-all flex items-center gap-2"
                >
                  <span>Compare All Plans &amp; Subscribe</span>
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
                <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-violet-700 dark:text-violet-400 font-bold">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Full Curriculum</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-zinc-100 mt-0.5">
                  Available Engineering Courses
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <Link
                  href="/courses"
                  className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-violet-700 dark:text-violet-400 hover:text-violet-800 dark:hover:text-violet-300 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/40 hover:bg-violet-100 dark:hover:bg-violet-950/70 transition-all shrink-0"
                >
                  <span>Explore Full Catalog ({courses.length})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>

                {/* Search bar */}
                <div className="relative w-full sm:w-64 md:w-72">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 dark:text-zinc-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search courses or topics..."
                    className="w-full bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-violet-600 focus:border-transparent transition-all shadow-xs"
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
                        ? "bg-violet-700 dark:bg-violet-600 text-white shadow-sm"
                        : "bg-white dark:bg-zinc-900 text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 border border-stone-200 dark:border-zinc-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}

            {/* Course cards grid (Max 8 courses per shelf, 4 cols x 2 rows on desktop) */}
            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                  <div
                    key={i}
                    className="h-80 rounded-2xl bg-stone-100 dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800/80 animate-pulse"
                  />
                ))}
              </div>
            ) : filteredCourses.length === 0 ? (
              <div className="text-center py-16 px-4 rounded-2xl bg-white dark:bg-zinc-900/30 border border-stone-200 dark:border-zinc-800/50 shadow-xs">
                <BookOpen className="w-10 h-10 text-stone-400 dark:text-zinc-600 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-stone-900 dark:text-zinc-200">No courses match your criteria</h3>
                <p className="text-xs text-stone-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto">
                  Try adjusting your search query or selecting a different category filter.
                </p>
                <button
                  onClick={() => {
                    setSearchQuery("");
                    setActiveCategory("ALL");
                  }}
                  className="mt-4 px-4 py-2 rounded-xl text-xs font-semibold text-violet-700 dark:text-violet-400 hover:text-violet-800 dark:hover:text-violet-300 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/40 transition-colors cursor-pointer"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {filteredCourses.slice(0, visibleCourseCount).map((course) => (
                    <CourseCardBase
                      key={course.id}
                      title={course.title}
                      href={`/courses/${course.slug}`}
                      thumbnailUrl={course.thumbnailUrl || undefined}
                      category={course.category || undefined}
                      duration={formatDuration(course.totalDuration)}
                      lessonsCount={course.totalLectures}
                      accessMode={(course as any).accessMode || (course.priceMinor === 0 || (course as any).isFree ? "FREE" : "PAID_OR_CREDITS")}
                      isEnrolled={course.isEnrolled}
                      price={
                        <PriceBadge
                          formattedPrice={course.formattedPrice}
                          priceMinor={course.priceMinor}
                          currency={course.currency}
                          isEnrolled={course.isEnrolled}
                          size="sm"
                        />
                      }
                      actionSlot={
                        <span className="text-xs font-semibold text-violet-700 dark:text-violet-400 group-hover:text-violet-800 dark:group-hover:text-violet-300 transition-colors flex items-center gap-1">
                          <span>Details</span>
                          <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      }
                    >
                      {course.description && (
                        <p className="text-xs text-stone-600 dark:text-zinc-400 line-clamp-2 mt-2 leading-relaxed">
                          {course.description}
                        </p>
                      )}
                      {!course.isEnrolled && (
                        <div className="mt-2.5">
                          <MembershipChips
                            membershipOptions={(course as any).membershipOptions || (course as any).membershipAccessOptions}
                            isFree={course.priceMinor === 0 || (course as any).isFree}
                          />
                        </div>
                      )}
                    </CourseCardBase>
                  ))}
                </div>

                {/* Show More & Explore Full Catalog Section */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-4 border-t border-stone-200 dark:border-zinc-800/80">
                  {visibleCourseCount < filteredCourses.length && visibleCourseCount < 24 && (
                    <button
                      type="button"
                      onClick={() => setVisibleCourseCount((prev) => Math.min(prev + 8, 24))}
                      className="px-5 py-2.5 rounded-xl text-xs font-semibold text-stone-800 dark:text-zinc-200 bg-stone-100 hover:bg-stone-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 border border-stone-300 dark:border-zinc-700/80 transition-all cursor-pointer flex items-center gap-2"
                    >
                      <span>Show More Courses (+8)</span>
                      <span className="text-stone-500 dark:text-zinc-500 font-mono text-[11px]">
                        ({Math.min(visibleCourseCount, filteredCourses.length)} of {filteredCourses.length})
                      </span>
                    </button>
                  )}
                  <Link
                    href="/courses"
                    className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-violet-700 hover:bg-violet-800 dark:bg-violet-600 dark:hover:bg-violet-500 shadow-md shadow-violet-950/20 transition-all flex items-center gap-1.5"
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
      {/* SECTION 5: COMMUNITY & DESKTOP COMPANION MODULE */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] flex flex-col justify-between space-y-4 shadow-xs">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-400 flex items-center justify-center">
              <Monitor className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-white">Edclipse Desktop Control Center</h3>
            <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
              Accelerate your workflow with local RTX-powered AI transcription, offline media caching, and real-time session telemetry on Windows 11.
            </p>
          </div>
          <div className="pt-2">
            <Link
              href="/desktop"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-400 hover:underline"
            >
              <span>View Desktop Specs (Tauri v2 Native)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] flex flex-col justify-between space-y-4 shadow-xs">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
              <MessageSquare className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-stone-900 dark:text-white">Peer Discussion &amp; Instructor Support</h3>
            <p className="text-xs text-stone-600 dark:text-zinc-400 leading-relaxed">
              Every course includes lecture-synced timestamped notes, question-and-answer threads with verified staff, and peer project review.
            </p>
          </div>
          <div className="pt-2 flex items-center gap-3">
            <Link
              href="/contact"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-700 dark:text-zinc-300 hover:underline"
            >
              <span>Contact Support</span>
            </Link>
            <span className="text-stone-300 dark:text-zinc-700">•</span>
            <a
              href="https://discord.gg/edclipse"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
            >
              <span>Join Discord Community</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
