"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Play,
  Clock,
  Layers,
  Search,
  BookOpen,
  ArrowRight,
  Sparkles,
  CheckCircle2,
  Tag as TagIcon,
  X,
  Compass,
  SlidersHorizontal,
  Filter,
} from "lucide-react";
import { SessionUser } from "@/lib/types";
import { formatDuration, formatTime } from "@/lib/utils";
import { formatMoney } from "@/lib/payments/regional";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { CourseCardSkeleton, DashboardHeroSkeleton } from "@/components/ui/Skeleton";
import { MembershipChips } from "@/components/commerce/MembershipChips";

function formatTrialDuration(val?: number, unit?: string, daysFallback?: number): string {
  if (val && unit) {
    const u = unit.toUpperCase() === "HOURS" ? (val === 1 ? "Hour" : "Hours") : (val === 1 ? "Day" : "Days");
    return `${val}-${u.replace(/s$/, "")}`;
  }
  const d = daysFallback || 3;
  return `${d}-Day`;
}

interface CourseTagItem {
  id: string;
  name: string;
  slug: string;
  color?: string | null;
}

interface CourseItem {
  id: string;
  title: string;
  slug: string;
  description?: string;
  thumbnailUrl?: string;
  category?: string;
  tags?: string;
  courseTags?: CourseTagItem[];
  priceMinor?: number;
  currency?: string;
  accessDurationDays?: number;
  isEnrolled?: boolean;
  entitlement?: {
    enrollmentType: string;
    expiresAt: string | null;
    isUnlimited: boolean;
    status: string;
    consumesFreeSlot: boolean;
  } | null;
  sectionsCount: number;
  totalLectures: number;
  totalDuration: number;
  completedLectures: number;
  progressPercentage: number;
  lastWatchedLecture?: {
    id: string;
    title: string;
    sectionTitle: string;
    currentPosition: number;
    duration: number;
  } | null;
}

interface SearchSuggestion {
  id: string;
  title: string;
  slug: string;
  category?: string;
  priceMinor?: number;
  tags?: CourseTagItem[];
}

type FilterTab = "ALL" | "IN_PROGRESS" | "COMPLETED" | "NOT_STARTED";

export function StudentDashboardClient({ user }: { user: SessionUser | null }) {
  const router = useRouter();
  const [courses, setCourses] = useState<CourseItem[]>([]);
  const [heroCourse, setHeroCourse] = useState<CourseItem | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [membershipData, setMembershipData] = useState<any>(null);

  // Search & Suggestions state
  const [searchQuery, setSearchQuery] = useState("");
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Tab & Tag filter state
  const [activeTab, setActiveTab] = useState<FilterTab>("ALL");
  const [selectedTagSlug, setSelectedTagSlug] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState<boolean>(false);
  const [visibleCount, setVisibleCount] = useState<number>(8);

  useEffect(() => {
    async function loadData() {
      try {
        const [coursesRes, meRes] = await Promise.all([
          fetch("/api/courses", { cache: "no-store" }),
          fetch("/api/auth/me", { cache: "no-store" }),
        ]);

        if (coursesRes.ok) {
          const data = await coursesRes.json();
          const loadedCourses: CourseItem[] = data.courses || [];
          setCourses(loadedCourses);

          // Find authoritative continue course
          const inProgress = loadedCourses.filter(
            (c) => c.isEnrolled && c.progressPercentage > 0 && c.progressPercentage < 100
          );
          if (inProgress.length > 0) {
            setHeroCourse(inProgress[0]);
          } else if (data.heroContinueCourse) {
            setHeroCourse(data.heroContinueCourse);
          } else if (loadedCourses.some((c) => c.isEnrolled)) {
            setHeroCourse(loadedCourses.find((c) => c.isEnrolled) || null);
          }
        }

        if (meRes.ok) {
          const meData = await meRes.json();
          setMembershipData(meData.user || null);
        }
      } catch (err) {
        console.error("Dashboard data load error:", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  // Debounced search query
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.trim().length < 2) {
      setSuggestions([]);
      setShowSuggestions(false);
      setActiveSuggestionIndex(-1);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`/api/courses/search?q=${encodeURIComponent(searchQuery.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setSuggestions(data.suggestions || []);
          setShowSuggestions(true);
          setActiveSuggestionIndex(-1);
        }
      } catch (err) {
        console.error("Live search failed:", err);
      } finally {
        setIsSearching(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Click outside to close suggestions
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Keyboard navigation for suggestions
  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions || suggestions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveSuggestionIndex((prev) =>
        prev < suggestions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveSuggestionIndex((prev) =>
        prev > 0 ? prev - 1 : suggestions.length - 1
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (activeSuggestionIndex >= 0 && activeSuggestionIndex < suggestions.length) {
        const selected = suggestions[activeSuggestionIndex];
        setShowSuggestions(false);
        router.push(`/courses/${selected.slug}`);
      }
    } else if (e.key === "Escape") {
      setShowSuggestions(false);
    }
  };

  // Collect all unique tags across enrolled courses
  const allUniqueTags = useMemo(() => {
    const map = new Map<string, CourseTagItem>();
    for (const c of courses) {
      if (c.isEnrolled && c.courseTags && Array.isArray(c.courseTags)) {
        for (const ct of c.courseTags) {
          if (ct && ct.slug && !map.has(ct.slug)) {
            map.set(ct.slug, ct);
          }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [courses]);

  // Collect all unique categories across enrolled courses
  const allUniqueCategories = useMemo(() => {
    const set = new Set<string>();
    for (const c of courses) {
      if (c.isEnrolled && c.category && c.category.trim()) {
        set.add(c.category.trim());
      }
    }
    return Array.from(set).sort();
  }, [courses]);

  // Filtered courses based on search, tabs, category, and tags
  // Platform Invariant: My Learning displays ONLY courses the student is actively enrolled in!
  const filteredCourses = useMemo(() => {
    return courses.filter((c) => {
      // Must be an actively enrolled course
      if (!c.isEnrolled) return false;

      // 1. Text Search Filter (matches title, description, category, and tags)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesTitle = c.title.toLowerCase().includes(q);
        const matchesDesc = c.description?.toLowerCase().includes(q);
        const matchesCat = c.category?.toLowerCase().includes(q);
        const matchesTags = c.courseTags?.some(
          (t) => t.name.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q)
        );
        if (!matchesTitle && !matchesDesc && !matchesCat && !matchesTags) {
          return false;
        }
      }

      // 2. Tab Filter
      if (activeTab === "IN_PROGRESS") {
        if (c.progressPercentage === 0 || c.progressPercentage >= 100) {
          return false;
        }
      } else if (activeTab === "COMPLETED") {
        if (c.progressPercentage < 100) {
          return false;
        }
      } else if (activeTab === "NOT_STARTED") {
        if (c.progressPercentage > 0) {
          return false;
        }
      }

      // 3. Category Filter
      if (selectedCategory) {
        if (!c.category || c.category.toLowerCase() !== selectedCategory.toLowerCase()) {
          return false;
        }
      }

      // 4. Tag Filter
      if (selectedTagSlug) {
        const hasTag = c.courseTags?.some((t) => t.slug === selectedTagSlug);
        if (!hasTag) return false;
      }

      return true;
    });
  }, [courses, searchQuery, activeTab, selectedCategory, selectedTagSlug]);

  if (isLoading) {
    return (
      <div className="space-y-10">
        <DashboardHeroSkeleton />
        <div className="space-y-4">
          <div className="h-6 w-32 bg-stone-200 dark:bg-zinc-800 rounded animate-pulse" />
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            <CourseCardSkeleton />
            <CourseCardSkeleton />
            <CourseCardSkeleton />
            <CourseCardSkeleton />
          </div>
        </div>
      </div>
    );
  }

  const firstName = user?.name ? user.name.split(" ")[0] : "Student";

  return (
    <div className="space-y-8">
      {/* 1. Compact Dashboard Welcome & Live Search Hero */}
      <section className="relative rounded-2xl border border-stone-200 dark:border-[#272732] bg-white dark:bg-[#12121a] p-5 sm:p-7 shadow-sm overflow-hidden">
        <div className="absolute inset-0 overflow-hidden rounded-2xl pointer-events-none">
          <div className="absolute top-0 right-0 w-80 h-80 bg-violet-600/10 dark:bg-violet-600/15 rounded-full blur-3xl -mr-16 -mt-16" />
        </div>

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-medium text-violet-600 dark:text-violet-400 uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                <span>My Learning</span>
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-zinc-100">
              Welcome back, {firstName}
            </h1>
            <p className="text-xs text-stone-600 dark:text-zinc-400">
              Continue where you left off or review your enrolled technical tracks.
            </p>
          </div>

          {/* Interactive Live Search with Suggestions Dropdown */}
          <div ref={searchContainerRef} className="relative w-full md:w-80 shrink-0">
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-stone-400 dark:text-zinc-400" />
              <input
                type="text"
                placeholder="Search courses, tags, or topics..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => {
                  if (suggestions.length > 0) setShowSuggestions(true);
                }}
                onKeyDown={handleSearchKeyDown}
                className="w-full bg-stone-50 dark:bg-zinc-950/80 border border-stone-200 dark:border-zinc-700/80 focus:border-violet-500 rounded-xl pl-10 pr-9 py-2.5 text-xs text-stone-900 dark:text-zinc-100 placeholder:text-stone-400 dark:placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-violet-500 transition-all shadow-inner"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery("");
                    setShowSuggestions(false);
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600 dark:text-zinc-500 dark:hover:text-zinc-300 cursor-pointer"
                  title="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Suggestions Dropdown */}
            {showSuggestions && (
              <div className="absolute left-0 right-0 mt-2 bg-white dark:bg-zinc-900 border border-stone-200 dark:border-zinc-700/90 rounded-xl shadow-2xl overflow-hidden z-50 animate-fade-in divide-y divide-stone-100 dark:divide-zinc-800">
                <div className="p-2 text-[10px] uppercase font-mono text-stone-500 dark:text-zinc-400 tracking-wider flex justify-between items-center bg-stone-50 dark:bg-zinc-950/50">
                  <span>Course Suggestions ({suggestions.length})</span>
                  <span className="text-stone-400 dark:text-zinc-500">↑↓ navigate • ↵ select</span>
                </div>

                {suggestions.length === 0 ? (
                  <div className="p-4 text-center text-xs text-stone-500 dark:text-zinc-400">
                    No courses match &quot;{searchQuery}&quot;
                  </div>
                ) : (
                  <div className="max-h-64 overflow-y-auto divide-y divide-stone-100 dark:divide-zinc-800/60">
                    {suggestions.map((item, idx) => (
                      <Link
                        key={item.id}
                        href={`/courses/${item.slug}`}
                        onClick={() => setShowSuggestions(false)}
                        className={`block p-3 text-left transition-colors ${
                          idx === activeSuggestionIndex
                            ? "bg-violet-50 dark:bg-violet-950/50 text-violet-900 dark:text-white"
                            : "hover:bg-stone-50 dark:hover:bg-zinc-800/70 text-stone-800 dark:text-zinc-200"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-medium text-xs truncate">{item.title}</p>
                          {item.category && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-400 shrink-0">
                              {item.category}
                            </span>
                          )}
                        </div>

                        {item.tags && item.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1.5">
                            {item.tags.slice(0, 3).map((t) => (
                              <span
                                key={t.id}
                                className="text-[9px] px-1.5 py-0.2 rounded bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/40 text-violet-800 dark:text-violet-300 font-mono"
                              >
                                #{t.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Membership & Allowance Strip (if active) */}
      {membershipData && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-xs">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <span
              className={`w-2 h-2 rounded-full ${
                membershipData.membership?.isActive
                  ? "bg-emerald-500 animate-pulse"
                  : "bg-stone-400 dark:bg-zinc-500"
              }`}
            />
            <span className="font-semibold text-stone-800 dark:text-zinc-200">
              {membershipData.membership?.isUnlimited
                ? "Unlimited Membership Access"
                : membershipData.membership?.isActive
                ? `Membership Active • ${membershipData.membership?.daysRemaining || 0} days remaining`
                : membershipData.trial?.isActive
                ? `${formatTrialDuration(membershipData.trial?.durationValue, membershipData.trial?.durationUnit, membershipData.trial?.durationDays)} Trial Active`
                : !membershipData.trial?.used
                ? `Free Tier • 1-Time ${formatTrialDuration(membershipData.trial?.durationValue, membershipData.trial?.durationUnit, membershipData.trial?.durationDays)} Trial Available`
                : "Free Tier • Pay-As-You-Go"}
            </span>
            {membershipData.membership?.isActive && (
              <>
                <span className="text-stone-300 dark:text-zinc-600 hidden sm:inline">•</span>
                <span className="text-stone-500 dark:text-zinc-400">
                  Included Courses:{" "}
                  <strong className="text-stone-800 dark:text-zinc-200 font-mono">
                    {membershipData.freeCourseAllowance?.isUnlimited
                      ? "Unlimited"
                      : `${membershipData.freeCourseAllowance?.used || 0} / ${
                          membershipData.freeCourseAllowance?.total || 0
                        } used`}
                  </strong>
                </span>
              </>
            )}
          </div>

          <Link
            href="/account"
            className="text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300 font-medium inline-flex items-center gap-1 shrink-0 transition-colors"
          >
            <span>Account Details &rarr;</span>
          </Link>
        </div>
      )}

      {/* 3. Continue Learning Hero Section */}
      {heroCourse && heroCourse.isEnrolled && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono font-medium text-violet-600 dark:text-violet-400 uppercase tracking-wider">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Continue Learning</span>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-stone-200 dark:border-[#272732] bg-white dark:bg-[#12121a] p-6 sm:p-7 shadow-sm">
            <div className="relative z-10 flex flex-col md:flex-row gap-6 items-start md:items-center justify-between">
              {/* Left / Center content */}
              <div className="flex-1 space-y-3.5 max-w-3xl xl:max-w-4xl">
                <div className="flex flex-wrap items-center gap-2">
                  {heroCourse.category && (
                    <span className="inline-block px-2.5 py-0.5 text-[11px] font-medium text-violet-800 dark:text-violet-300 bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/40 rounded-full">
                      {heroCourse.category}
                    </span>
                  )}
                  {heroCourse.courseTags &&
                    heroCourse.courseTags.slice(0, 2).map((t) => (
                      <span
                        key={t.id}
                        className="text-[10px] px-2 py-0.5 rounded-full bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-300 font-mono"
                      >
                        #{t.name}
                      </span>
                    ))}
                </div>

                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-stone-900 dark:text-zinc-100 mb-1.5">
                    {heroCourse.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-stone-500 dark:text-zinc-400">
                    <span>{heroCourse.sectionsCount} Sections</span>
                    <span>•</span>
                    <span>{heroCourse.totalLectures} Lectures</span>
                    <span>•</span>
                    <span className="flex items-center gap-1 font-mono">
                      <Clock className="w-3 h-3 text-stone-400 dark:text-zinc-500" />
                      {formatDuration(heroCourse.totalDuration)}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex justify-between items-center text-xs text-stone-600 dark:text-zinc-400">
                    <span>
                      Progress ({heroCourse.completedLectures} of {heroCourse.totalLectures}{" "}
                      lectures completed)
                    </span>
                    <span className="font-semibold text-stone-800 dark:text-zinc-200">
                      {heroCourse.progressPercentage}%
                    </span>
                  </div>
                  <ProgressBar progress={heroCourse.progressPercentage} size="md" />
                </div>

                {/* Continue prompt info */}
                {heroCourse.lastWatchedLecture && (
                  <div className="bg-stone-50 dark:bg-zinc-950/60 border border-stone-200 dark:border-zinc-800/90 rounded-xl p-3 text-xs text-stone-700 dark:text-zinc-300 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <span className="text-stone-400 dark:text-zinc-500 block text-[10px] uppercase font-mono tracking-wider">
                        Next up:
                      </span>
                      <p className="font-medium text-stone-900 dark:text-zinc-200 truncate mt-0.5">
                        &quot;{heroCourse.lastWatchedLecture.title}&quot;
                      </p>
                    </div>
                    {heroCourse.lastWatchedLecture.currentPosition > 0 && (
                      <span className="font-mono text-xs text-violet-700 dark:text-violet-400 shrink-0 bg-violet-100 dark:bg-violet-950/40 px-2.5 py-1 rounded-lg">
                        Resume from {formatTime(heroCourse.lastWatchedLecture.currentPosition)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Action Button */}
              <div className="shrink-0 w-full sm:w-auto">
                <Link
                  href={
                    heroCourse.lastWatchedLecture
                      ? `/learn/${heroCourse.slug}/${heroCourse.lastWatchedLecture.id}`
                      : `/courses/${heroCourse.slug}`
                  }
                  className="btn-specular w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 bg-violet-600 hover:bg-violet-700 text-white font-medium text-sm rounded-xl shadow-lg shadow-violet-600/25 transition-transform active:scale-95 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>Continue Learning</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* 4. Your Courses Section with Tabs and Dynamic Tag Filters */}
      <section className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center justify-between w-full sm:w-auto">
            <div>
              <h3 className="text-lg font-bold text-stone-900 dark:text-zinc-100">Your Enrolled Courses</h3>
              <p className="text-xs text-stone-500 dark:text-zinc-400 mt-0.5">
                Filter by learning status or explore specific technical topics.
              </p>
            </div>
            <Link
              href="/my-learning/library"
              className="sm:hidden text-xs font-semibold text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300 flex items-center gap-1 transition-colors"
            >
              <span>Library</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Link
              href="/my-learning/library"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/50 border border-violet-200 dark:border-violet-800/40 text-violet-700 dark:text-violet-300 text-xs font-semibold transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Full Library</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            {/* Status Filter Tabs */}
            <div className="max-w-full min-w-0 flex items-center gap-1 bg-stone-100 dark:bg-zinc-900 border border-stone-200 dark:border-zinc-800 p-1 rounded-xl shrink-0 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "IN_PROGRESS", label: "In Progress" },
                  { id: "COMPLETED", label: "Completed" },
                  { id: "NOT_STARTED", label: "Not Started" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    activeTab === tab.id
                      ? "bg-violet-600 text-white shadow-xs"
                      : "text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200 hover:bg-stone-200/60 dark:hover:bg-zinc-800/60"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Collapsible Advanced Filters Toggle */}
            {(allUniqueCategories.length > 0 || allUniqueTags.length > 0) && (
              <button
                type="button"
                onClick={() => setShowAdvancedFilters((prev) => !prev)}
                className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-all flex items-center gap-1.5 cursor-pointer ${
                  selectedCategory || selectedTagSlug || showAdvancedFilters
                    ? "bg-violet-100 dark:bg-violet-950/60 border-violet-300 dark:border-violet-800/60 text-violet-800 dark:text-violet-300 shadow-xs"
                    : "bg-white dark:bg-zinc-900 border-stone-200 dark:border-zinc-800 text-stone-600 dark:text-zinc-400 hover:text-stone-900 dark:hover:text-zinc-200"
                }`}
                title="Toggle Category & Tag Filters"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>Filters</span>
                {(selectedCategory || selectedTagSlug) && (
                  <span className="w-1.5 h-1.5 rounded-full bg-violet-500 animate-pulse" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Advanced Filters Panel */}
        {showAdvancedFilters && (allUniqueCategories.length > 0 || allUniqueTags.length > 0) && (
          <div className="p-3.5 bg-stone-50 dark:bg-zinc-900/60 border border-stone-200 dark:border-zinc-800/80 rounded-2xl animate-fade-in flex flex-wrap items-center gap-3">
            {/* Category Select */}
            {allUniqueCategories.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-stone-500 dark:text-zinc-400 uppercase">Category:</span>
                <select
                  value={selectedCategory || "ALL"}
                  onChange={(e) => setSelectedCategory(e.target.value === "ALL" ? null : e.target.value)}
                  className="bg-white dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-stone-800 dark:text-zinc-200 focus:outline-none focus:border-violet-500"
                >
                  <option value="ALL">All Categories</option>
                  {allUniqueCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Tag Select */}
            {allUniqueTags.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-stone-500 dark:text-zinc-400 uppercase">Topic Tag:</span>
                <select
                  value={selectedTagSlug || "ALL"}
                  onChange={(e) => setSelectedTagSlug(e.target.value === "ALL" ? null : e.target.value)}
                  className="bg-white dark:bg-zinc-950 border border-stone-200 dark:border-zinc-800 rounded-lg px-2.5 py-1 text-xs text-stone-800 dark:text-zinc-200 focus:outline-none focus:border-violet-500"
                >
                  <option value="ALL">All Topic Tags</option>
                  {allUniqueTags.map((tag) => (
                    <option key={tag.id} value={tag.slug}>
                      #{tag.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Clear Filters Button */}
            {(selectedCategory || selectedTagSlug) && (
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory(null);
                  setSelectedTagSlug(null);
                }}
                className="text-xs text-violet-600 dark:text-violet-400 hover:text-violet-700 dark:hover:text-violet-300 font-medium ml-auto cursor-pointer flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Reset Filters</span>
              </button>
            )}
          </div>
        )}

        {/* Active Filter Badges */}
        {(selectedCategory || selectedTagSlug) && !showAdvancedFilters && (
          <div className="flex items-center gap-2 flex-wrap text-xs">
            <span className="text-stone-500 dark:text-zinc-500 text-[11px] font-mono">Active Filters:</span>
            {selectedCategory && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/50 text-violet-800 dark:text-violet-300 text-xs font-medium">
                <span>Category: {selectedCategory}</span>
                <button
                  type="button"
                  onClick={() => setSelectedCategory(null)}
                  className="hover:text-stone-900 dark:hover:text-white cursor-pointer"
                  title="Remove filter"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
            {selectedTagSlug && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/50 text-violet-800 dark:text-violet-300 text-xs font-medium">
                <span>Tag: #{allUniqueTags.find((t) => t.slug === selectedTagSlug)?.name || selectedTagSlug}</span>
                <button
                  type="button"
                  onClick={() => setSelectedTagSlug(null)}
                  className="hover:text-stone-900 dark:hover:text-white cursor-pointer"
                  title="Remove filter"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            )}
          </div>
        )}

        {/* Courses Cards Grid */}
        {filteredCourses.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-zinc-900/40 border border-stone-200 dark:border-zinc-800/80 rounded-2xl p-8 max-w-lg mx-auto shadow-xs">
            <BookOpen className="w-12 h-12 text-stone-400 dark:text-zinc-600 mx-auto mb-3" />
            <h4 className="text-base sm:text-lg font-semibold text-stone-900 dark:text-zinc-200">
              {searchQuery || activeTab !== "ALL" || selectedTagSlug
                ? "No matching courses found"
                : "Your Learning Library is Empty"}
            </h4>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-zinc-400 mt-1 max-w-sm mx-auto leading-relaxed">
              {searchQuery || activeTab !== "ALL" || selectedTagSlug
                ? "Try adjusting your search query, status tab, or topic filters."
                : "You haven't enrolled in any courses yet. Browse our technical curriculum or activate your free trial to begin."}
            </p>
            {searchQuery || activeTab !== "ALL" || selectedTagSlug ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setActiveTab("ALL");
                  setSelectedTagSlug(null);
                }}
                className="mt-5 px-4 py-2 text-xs font-medium text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/60 border border-violet-200 dark:border-violet-800/50 rounded-lg hover:bg-violet-100 dark:hover:bg-violet-900/60 transition-colors cursor-pointer"
              >
                Reset All Filters
              </button>
            ) : (
              <Link
                href="/courses"
                className="btn-specular mt-6 inline-flex items-center gap-2 px-6 py-2.5 bg-violet-600 hover:bg-violet-700 text-white font-medium text-xs sm:text-sm rounded-xl transition-colors shadow-lg shadow-violet-600/20"
              >
                <Compass className="w-4 h-4" />
                <span>Explore Catalog</span>
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
              {filteredCourses.slice(0, visibleCount).map((course) => (
                <div
                  key={course.id}
                  className="group flex flex-col bg-white dark:bg-[#12121a] border border-stone-200 dark:border-[#272732] hover:border-violet-300 dark:hover:border-zinc-700 rounded-2xl overflow-hidden shadow-xs hover:shadow-xl transition-all duration-200 hover:-translate-y-1 flex-1"
                >
                  {/* Course Thumbnail */}
                  <Link
                    href={`/courses/${course.slug}`}
                    className="block relative aspect-video w-full bg-stone-900 dark:bg-zinc-950 overflow-hidden cursor-pointer"
                    tabIndex={-1}
                    aria-label={`View ${course.title} overview`}
                  >
                    {course.thumbnailUrl ? (
                      <img
                        src={course.thumbnailUrl}
                        alt={course.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-violet-950/40 via-zinc-900 to-zinc-950 flex items-center justify-center text-zinc-600">
                        <Layers className="w-10 h-10 stroke-[1.5]" />
                      </div>
                    )}

                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 pointer-events-none">
                      {course.category && (
                        <span className="px-2 py-0.5 text-[10px] font-semibold text-zinc-200 bg-black/70 backdrop-blur-md rounded border border-white/10">
                          {course.category}
                        </span>
                      )}
                    </div>

                    <div className="absolute top-2.5 right-2.5 pointer-events-none">
                      {course.isEnrolled ? (
                        <span className="px-2 py-0.5 text-[10px] font-semibold text-emerald-300 bg-emerald-950/80 backdrop-blur-md rounded border border-emerald-500/40 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                          <span>Enrolled</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[10px] font-semibold text-zinc-300 bg-black/80 backdrop-blur-md rounded border border-zinc-700">
                          {course.priceMinor === 0
                            ? "Free"
                            : formatMoney({
                                amountMinor: course.priceMinor || 0,
                                currency: course.currency || "USD",
                                showFree: true,
                              })}
                        </span>
                      )}
                    </div>
                  </Link>

                  {/* Content */}
                  <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                    <div className="space-y-2">
                      <Link
                        href={`/courses/${course.slug}`}
                        className="block group/title focus:outline-none"
                      >
                        <h4 className="font-semibold text-sm sm:text-base text-stone-900 dark:text-zinc-100 group-hover/title:text-violet-600 dark:group-hover/title:text-violet-400 transition-colors line-clamp-2">
                          {course.title}
                        </h4>
                      </Link>

                      {course.description && (
                        <p className="text-xs text-stone-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                          {course.description}
                        </p>
                      )}

                      {/* Tag badges */}
                      {course.courseTags && course.courseTags.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {course.courseTags.slice(0, 3).map((tag) => (
                            <span
                              key={tag.id}
                              className="text-[9px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-zinc-800 text-stone-600 dark:text-zinc-400 border border-stone-200 dark:border-zinc-700/50 font-mono"
                            >
                              #{tag.name}
                            </span>
                          ))}
                          {course.courseTags.length > 3 && (
                            <span className="text-[9px] px-1 py-0.5 text-stone-400 dark:text-zinc-500 font-mono">
                              +{course.courseTags.length - 3}
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex items-center gap-2 text-xs text-stone-400 dark:text-zinc-500 pt-1 font-mono">
                        <span>{course.sectionsCount} Sections</span>
                        <span>•</span>
                        <span>{course.totalLectures} Lectures</span>
                        <span>•</span>
                        <span>{formatDuration(course.totalDuration)}</span>
                      </div>

                      {/* Truthful membership eligibility chips (omitted for free courses) */}
                      {!course.isEnrolled && (
                        <MembershipChips
                          membershipOptions={(course as any).membershipOptions || (course as any).membershipAccessOptions}
                          isFree={course.priceMinor === 0 || (course as any).isFree}
                        />
                      )}
                    </div>

                    {/* Progress & Actions */}
                    <div className="space-y-3 pt-3 border-t border-stone-100 dark:border-zinc-800/80">
                      {course.isEnrolled && (
                        <div className="space-y-1">
                          <div className="flex justify-between items-center text-xs text-stone-500 dark:text-zinc-400">
                            <span>Progress</span>
                            <span className="font-mono font-medium text-stone-800 dark:text-zinc-200">
                              {course.progressPercentage}%
                            </span>
                          </div>
                          <ProgressBar progress={course.progressPercentage} size="sm" />
                        </div>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <Link
                          href={`/courses/${course.slug}`}
                          className="flex-1 py-2 px-3 text-center text-xs font-medium text-stone-700 dark:text-zinc-300 hover:text-stone-900 dark:hover:text-white bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 rounded-xl transition-colors"
                        >
                          Overview
                        </Link>

                        {course.isEnrolled ? (
                          <Link
                            href={
                              course.lastWatchedLecture
                                ? `/learn/${course.slug}/${course.lastWatchedLecture.id}`
                                : `/courses/${course.slug}`
                            }
                            className="btn-specular py-2 px-3.5 text-center text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 rounded-xl transition-colors flex items-center gap-1.5 shadow-sm"
                          >
                            <Play className="w-3 h-3 fill-current" />
                            <span>
                              {course.progressPercentage >= 100
                                ? "Review"
                                : course.progressPercentage > 0
                                ? "Continue"
                                : "Start"}
                            </span>
                          </Link>
                        ) : (
                          <Link
                            href={`/courses/${course.slug}`}
                            className="btn-specular py-2 px-3.5 text-center text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-colors flex items-center gap-1.5"
                          >
                            <span>Enroll</span>
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Show More Expansion & Dedicated Library Action */}
            <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-stone-200 dark:border-zinc-800/80">
              <span className="text-xs text-stone-500 dark:text-zinc-400 font-mono">
                Showing {Math.min(visibleCount, filteredCourses.length)} of {filteredCourses.length} enrolled course{filteredCourses.length !== 1 ? "s" : ""}
              </span>
              <div className="flex items-center gap-3">
                {visibleCount < filteredCourses.length && (
                  <button
                    type="button"
                    onClick={() => setVisibleCount((prev) => prev + 4)}
                    className="px-4 py-2 bg-stone-100 dark:bg-zinc-800 hover:bg-stone-200 dark:hover:bg-zinc-700 text-stone-800 dark:text-zinc-200 text-xs font-semibold rounded-xl border border-stone-200 dark:border-zinc-700 transition-colors cursor-pointer"
                  >
                    Show More ({filteredCourses.length - visibleCount} remaining)
                  </button>
                )}
                <Link
                  href="/my-learning/library"
                  className="btn-specular px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold rounded-xl shadow-md shadow-violet-900/20 flex items-center gap-1.5 transition-colors"
                >
                  <span>Explore Dedicated Library</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
